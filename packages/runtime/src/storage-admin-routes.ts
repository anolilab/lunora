/**
 * The `/_lunora/admin/storage*` route cluster. One driver per pathname backing
 * the studio's file browser: list / delete / upload (sharing `/_lunora/admin/storage` by
 * method), a signed-URL minter, and the bucket-name list for the bucket picker.
 *
 * Every handler is closure-free of the worker's internals — it reaches the
 * admin-token gate, the option registry, and the request helpers through the
 * injected {@link StorageAdminRouteDeps}, so this module never imports runtime
 * values from `create-worker` (only its types, erased at build).
 */
import { toHex } from "../../../shared/hex";
import type {
    StorageDeleteFn as StorageDeleteFunction,
    StorageDownloadFn as StorageDownloadFunction,
    StorageListFn as StorageListFunction,
    StorageSignedUrlFn as StorageSignedUrlFunction,
    StorageUploadFn as StorageUploadFunction,
} from "./create-worker";
import { LunoraError } from "./errors";
import { assertMethod } from "./method-guard";

const STORAGE_PATH = "/_lunora/admin/storage";
const STORAGE_OBJECT_PATH = "/_lunora/admin/storage/object";
const STORAGE_URL_PATH = "/_lunora/admin/storage/url";
const STORAGE_BUCKETS_PATH = "/_lunora/admin/storage/buckets";

// `@lunora/storage`'s `buildSignedUrl` rejects an `expiresInSeconds` over 7 days;
// mirror that ceiling so an over-max request is clamped, not a 500.
const MAX_STORAGE_EXPIRES_IN_SECONDS = 7 * 24 * 60 * 60;

/**
 * Body budget for an object upload, declared by this route the way the KV value
 * PUT declares its own (`KV_VALUE_MAX_BODY_BYTES`). The shared 1 MiB default is
 * a JSON-request cap; a blob migration (`lunora import --with-storage`) moves
 * real files, and a 1 MiB ceiling would push nearly every photo onto the
 * signed-URL fallback. 32 MiB is what the isolate can buffer and digest
 * comfortably inside the Workers memory limit.
 */
const STORAGE_UPLOAD_MAX_BODY_BYTES: number = 32 * 1_048_576;

/** Methods `/_lunora/admin/storage/url` will sign. Anything else is a 400, not a signed `DELETE`. */
const SIGNABLE_METHODS = new Set(["GET", "PUT"]);

/** The worker internals the storage routes reach through injection rather than closure. */
interface StorageAdminRouteDeps {
    /** Admin-token gate (throws 403). Used directly by the buckets route (which has no `requireAdminOption` value to gate). */
    assertAdmin: (request: Request) => void;

    /**
     * Root-only gate for the signed-URL route: a signed URL outlives the request
     * that minted it, so a named admin token could otherwise keep storage access
     * past its revocation.
     */
    assertRootAdmin: (request: Request) => void;
    /** Parse the shared `limit` / `offset` paging params. */
    parsePaging: (request: Request) => { limit?: number; offset?: number };
    /** Read a query param, collapsing missing/empty to `undefined`. */
    queryParameter: (url: URL, name: string) => string | undefined;
    /** Read the request body as bytes under the given size limit (defaults to the runtime's shared cap). */
    readBodyBytes: (request: Request, limit?: number) => Promise<ArrayBuffer>;
    /** Admin-gate + require a configured option, else throw the `*_NOT_CONFIGURED` error. */
    requireAdminOption: <T>(request: Request, value: T | undefined, notConfigured: { code: string; message: string }) => T;
    /** The storage admin options off `WorkerOptions`. */
    storage: {
        storageBuckets?: string[];
        storageDelete?: StorageDeleteFunction;
        storageDownload?: StorageDownloadFunction;
        storageList?: StorageListFunction;
        storageSignedUrl?: StorageSignedUrlFunction;
        storageUpload?: StorageUploadFunction;
    };
}

/**
 * Build the `/_lunora/admin/storage*` route map merged into the worker's internal
 * route table.
 */
const buildStorageAdminRoutes = (deps: StorageAdminRouteDeps): Record<string, (request: Request) => Promise<Response> | Response> => {
    const { assertAdmin, parsePaging, queryParameter, readBodyBytes, requireAdminOption, storage } = deps;

    /** Read a required `key` off the request URL or throw a 400. */
    const requireStorageKey = (url: URL): string => {
        const key = queryParameter(url, "key");

        if (key === undefined) {
            throw new LunoraError("Storage endpoint requires a `key` query parameter", { code: "BAD_REQUEST", status: 400 });
        }

        return key;
    };

    /**
     * Read the optional `bucket` off the request URL, answering 404 for a name
     * not in `storageBuckets`. The generated bucket picker resolves an unknown
     * name to the DEFAULT bucket, so a typo, a case difference or an unbound
     * bucket would silently retarget the request, a `delete` or
     * `lunora import --with-storage --bucket` included. With no declared list
     * the name is forwarded as is.
     */
    const requireKnownBucket = (url: URL): string | undefined => {
        const bucket = queryParameter(url, "bucket");
        const declared = storage.storageBuckets;

        if (bucket === undefined || declared === undefined || declared.length === 0) {
            return bucket;
        }

        if (!declared.includes(bucket)) {
            throw new LunoraError(`Unknown storage bucket \`${bucket}\``, { code: "NOT_FOUND", status: 404 });
        }

        return bucket;
    };

    const handleStorageList = async (request: Request): Promise<Response> => {
        const storageList = requireAdminOption(request, storage.storageList, {
            code: "STORAGE_NOT_CONFIGURED",
            message: "storage endpoint requires a `storageList` function on the worker",
        });

        const url = new URL(request.url);
        const result = await storageList(queryParameter(url, "prefix"), {
            bucket: requireKnownBucket(url),
            cursor: queryParameter(url, "cursor"),
            ...parsePaging(request),
        });

        return Response.json(result);
    };

    const handleStorageBuckets = (request: Request): Response => {
        assertMethod(request, "GET", "Storage-buckets");

        assertAdmin(request);

        // Always 200 (even with no buckets configured) so the studio simply hides
        // the picker rather than treating absence as an error.
        return Response.json({ buckets: storage.storageBuckets ?? [] });
    };

    const handleStorageDelete = async (request: Request): Promise<Response> => {
        const storageDelete = requireAdminOption(request, storage.storageDelete, {
            code: "STORAGE_DELETE_NOT_CONFIGURED",
            message: "storage delete requires a `storageDelete` function on the worker",
        });

        const url = new URL(request.url);
        const key = requireStorageKey(url);

        await storageDelete(key, { bucket: requireKnownBucket(url) });

        return Response.json({ deleted: true, key });
    };

    const handleStorageUpload = async (request: Request): Promise<Response> => {
        const storageUpload = requireAdminOption(request, storage.storageUpload, {
            code: "STORAGE_UPLOAD_NOT_CONFIGURED",
            message: "storage upload requires a `storageUpload` function on the worker",
        });

        const url = new URL(request.url);
        const key = requireStorageKey(url);
        // Resolved before the body is read, not at the call below: a 404-able
        // bucket name is knowable from the URL alone, and buffering up to 32 MiB
        // to then refuse it wastes the isolate's memory budget on a request that
        // was never going to land.
        const bucket = requireKnownBucket(url);
        // The entry-point `Content-Length` guard already rejects an oversized
        // declared length for PUT; reading the buffer here is the authoritative
        // size check the runtime owns (R2 enforces its own ceilings downstream).
        const body = await readBodyBytes(request, STORAGE_UPLOAD_MAX_BODY_BYTES);
        const headerContentType = request.headers.get("content-type");
        const contentType = headerContentType === null || headerContentType === "" ? undefined : headerContentType;

        // Optional size/SHA-256 (base16) verification runs BEFORE any write, so a
        // corrupt or truncated transfer fails closed.
        const expectedSha256 = queryParameter(url, "expectedSha256");
        const expectedSize = queryParameter(url, "expectedSize");
        let sha256: string | undefined;

        if (expectedSha256 !== undefined || expectedSize !== undefined) {
            const digest = await crypto.subtle.digest("SHA-256", body);
            sha256 = toHex(digest);

            const sizeMismatch = expectedSize !== undefined && body.byteLength !== Number(expectedSize);
            const hashMismatch = expectedSha256 !== undefined && sha256 !== expectedSha256.toLowerCase();

            if (sizeMismatch || hashMismatch) {
                throw new LunoraError("Upload failed verification — the body did not match the declared size or SHA-256 checksum, so nothing was written", {
                    code: "STORAGE_CHECKSUM_MISMATCH",
                    status: 400,
                });
            }
        }

        // Hand the digest we just computed to storage so R2 records it. Without
        // that, a later `list()`/`head()` reports no checksum and every
        // downstream integrity check degrades to comparing sizes.
        const result = await storageUpload(key, body, { bucket, contentType, sha256 });

        // Echo the computed hash only when verification was requested — the
        // importer uses it to confirm the blob landed byte-identical.
        return Response.json(sha256 === undefined ? result : { ...result, sha256 });
    };

    /**
     * Dispatch the storage endpoint by method so `GET` (list), `PUT`/`POST`
     * (upload), and `DELETE` (delete) share one pathname.
     */
    const handleStorage = async (request: Request): Promise<Response> => {
        switch (request.method) {
            case "DELETE": {
                return handleStorageDelete(request);
            }
            case "GET": {
                return handleStorageList(request);
            }
            case "POST":
            case "PUT": {
                return handleStorageUpload(request);
            }
            default: {
                throw new LunoraError("Storage endpoint requires GET, PUT, POST, or DELETE", { code: "METHOD_NOT_ALLOWED", status: 405 });
            }
        }
    };

    /**
     * Stream one object's bytes back under the admin bearer — the read half of
     * the verified upload. `lunora backup restore --bucket` pulls a snapshot
     * through here rather than through a signed URL, so a restore works on any
     * deployment with a bucket bound, not only on one that also configured a
     * URL signing secret.
     *
     * The body is passed through as a stream: a snapshot is arbitrarily large
     * and must never be buffered in the isolate on its way out.
     */
    const handleStorageObject = async (request: Request): Promise<Response> => {
        assertMethod(request, "GET", "Storage-object");

        const storageDownload = requireAdminOption(request, storage.storageDownload, {
            code: "STORAGE_DOWNLOAD_NOT_CONFIGURED",
            message: "storage download requires a `storageDownload` function on the worker",
        });

        const url = new URL(request.url);
        const key = requireStorageKey(url);
        const object = await storageDownload(key, { bucket: requireKnownBucket(url) });

        if (!object?.body) {
            throw new LunoraError(`No object at key ${key}`, { code: "STORAGE_OBJECT_NOT_FOUND", status: 404 });
        }

        return new Response(object.body, {
            headers: {
                // The stored type is whatever an uploader pinned, and this answers
                // from the app origin: always a download, never a page.
                "content-disposition": "attachment",
                "content-type": object.httpMetadata?.contentType ?? "application/octet-stream",
                "x-content-type-options": "nosniff",
                ...(object.size === undefined ? {} : { "content-length": String(object.size) }),
            },
            status: 200,
        });
    };

    const handleStorageSignedUrl = async (request: Request): Promise<Response> => {
        assertMethod(request, "GET", "Storage URL");
        deps.assertRootAdmin(request);

        const storageSignedUrl = requireAdminOption(request, storage.storageSignedUrl, {
            code: "STORAGE_URL_NOT_CONFIGURED",
            message: "storage URL endpoint requires a `storageSignedUrl` function on the worker",
        });

        const url = new URL(request.url);
        const key = requireStorageKey(url);
        // Optional share-link lifetime; a non-numeric/absent value leaves the host's
        // default. `@lunora/storage`'s `buildSignedUrl` THROWS above its 7-day max,
        // so clamp here to keep an over-max request a valid URL rather than a 500.
        const expiresInRaw = Number(queryParameter(url, "expiresIn") ?? "");
        const expiresInSeconds = Number.isFinite(expiresInRaw) && expiresInRaw > 0 ? Math.min(expiresInRaw, MAX_STORAGE_EXPIRES_IN_SECONDS) : undefined;
        // Optional HTTP method for the presigned URL — the importer uses `PUT` for
        // large blobs that exceed the worker's body-size cap. Validated against an
        // allowlist rather than cast: the value is caller-supplied, and the
        // host's `storageSignedUrl` may be any signer, not only `buildSignedUrl`
        // (which refuses anything but GET/PUT itself).
        const methodRaw = queryParameter(url, "method");

        if (methodRaw !== undefined && !SIGNABLE_METHODS.has(methodRaw)) {
            throw new LunoraError("Storage URL `method` must be GET or PUT", { code: "BAD_REQUEST", status: 400 });
        }

        const method = methodRaw as "GET" | "PUT" | undefined;
        const contentType = queryParameter(url, "contentType");
        // The origin this request reached the worker on, read off the request URL (never
        // a client header): a signer with no declared base signs against it, the host
        // the signed-URL route then verifies.
        const signedUrl = await storageSignedUrl(key, { bucket: requireKnownBucket(url), contentType, expiresInSeconds, method, origin: url.origin });

        return Response.json({ key, url: signedUrl });
    };

    return {
        [STORAGE_BUCKETS_PATH]: handleStorageBuckets,
        [STORAGE_OBJECT_PATH]: handleStorageObject,
        [STORAGE_PATH]: handleStorage,
        [STORAGE_URL_PATH]: handleStorageSignedUrl,
    };
};

export type { StorageAdminRouteDeps };
export { buildStorageAdminRoutes, STORAGE_BUCKETS_PATH, STORAGE_PATH, STORAGE_UPLOAD_MAX_BODY_BYTES, STORAGE_URL_PATH };
