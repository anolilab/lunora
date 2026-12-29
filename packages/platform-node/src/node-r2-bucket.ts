/**
 * `createNodeR2Bucket` — a Node implementation of the `R2BucketLike` structural
 * contract (`@lunora/platform`) over the local filesystem, so `@lunora/storage`'s
 * `createStorage({ bucket, bucketName })` runs on the Node host.
 *
 * # The invariant
 *
 * **An object is exactly one file carrying a valid trailer. There is no partial
 * state and no fallback.** `directory/key` holds
 *
 * ```
 * <body bytes> <trailer JSON> <uint32be trailer length> "LNR1"
 * ```
 *
 * so the single `rename` that publishes the bytes publishes their checksum,
 * size and content-type with them, and `readTrailerFrom` is a total predicate:
 * anything that is not a well-formed object reads back as absent, never as an
 * object with guessed metadata. `head` reads the trailer only (two small
 * positioned reads); `get` holds that one handle and streams the requested
 * range through it, so neither reopens the path and neither materialises the
 * object. (The sidecar layout this replaced, and why, is in `plans/234`.)
 *
 * Because `get` holds a descriptor, the object it returns is **read once** and
 * reading closes it — `arrayBuffer()`, `text()` and draining or cancelling
 * `body` all release, and a second read raises rather than silently reopening
 * the path. R2's own body is single-use for the same reason. An object that is
 * never read at all is closed by a `FinalizationRegistry` when it is collected,
 * so a caller that fetches and discards cannot walk to `EMFILE`; that path is
 * bounded rather than prompt, so `head` is still the right call when only
 * metadata is wanted.
 *
 * # Key grammar and the key → path mapping
 *
 * `.lunora-tmp` is reserved at every depth — it is the staging tree puts are
 * renamed out of. Keys are otherwise rejected unless every `/`-separated
 * segment is a plain name: no empty, `.` or `..` segments, no backslash (a
 * separator on Windows), no NUL or other control character, no leading `/`,
 * and no more than 1024 bytes — the same grammar `@lunora/storage` enforces.
 *
 * That confines every key to the bucket directory. Staying *injective* inside
 * it takes more, because filesystems fold names the way R2 does not: a
 * case-insensitive volume (APFS by default, and NTFS) makes `A` and `a` one
 * file, Windows strips a trailing `.` or space, and `x:y` names an NTFS
 * alternate data stream. Each segment is therefore percent-escaped on exactly
 * those characters (`encodeSegment`) and decoded back on the way out, so two
 * distinct keys are always two distinct files. Lowercase keys — the
 * overwhelming majority — pass through byte-identical, so the bucket directory
 * stays browsable.
 *
 * # Limits R2 enforces, enforced here
 *
 * A put this host accepts has to be one R2 would accept, or an app is written
 * against a bucket more permissive than the one it deploys to. So `put` refuses
 * `customMetadata` over R2's summed 2048-byte ceiling, verifies a declared
 * `sha256` against the bytes it actually received and stores nothing on a
 * mismatch, and — because R2 has no directories — never lets a deleted key's
 * empty directory stand in the way of a later object at that prefix, nor lets
 * `delete` of a prefix escape as a raw `fs` error rather than the no-op R2
 * makes of a key it does not hold.
 *
 * Not emulated: multipart upload (`createMultipartUpload`/`resumeMultipartUpload`
 * are absent, so `@lunora/storage` throws its clear "binding does not support
 * multipart" error) and S3 presigned URLs (those need real R2 credentials anyway).
 */

import { createHash, randomUUID } from "node:crypto";
import type { FileHandle } from "node:fs/promises";
import { lstat, mkdir, open, readdir, rename, rmdir, stat, unlink } from "node:fs/promises";
import { dirname, join, sep } from "node:path";

import { LunoraError } from "@lunora/errors";
import type { R2BucketLike, R2ConditionalLike, R2ObjectBodyLike, R2ObjectLike, R2PutBodyLike, R2PutOptionsLike, R2RangeLike } from "@lunora/platform";

import { hasControlChar } from "../../../shared/hmac-url";
import { toArrayBuffer } from "./to-array-buffer";

/** Scratch tree for atomic put staging (rename-in is atomic on POSIX). */
const TMP_DIR = ".lunora-tmp";

/** Trailer sentinel — distinguishes a bucket object from an unrelated file dropped into the directory. */
const MAGIC = "LNR1";

/** `uint32be` trailer length + {@link MAGIC}. */
const FOOTER_SIZE = 8;

/** Matches `@lunora/storage`'s ceiling, so the two layers agree on what a key may be. */
const MAX_KEY_LENGTH = 1024;

/** The name limit every filesystem this runs on shares. Applied to the ESCAPED segment. */
const MAX_SEGMENT_BYTES = 255;

/**
 * R2's ceiling on `customMetadata`, measured over the SUM of every entry's key
 * and value bytes — not per entry. Probed against Miniflare's R2 emulator: one
 * entry totalling 2048 bytes is accepted, 2049 is not, and two entries of 1003
 * bytes each (2006 in total) are accepted while two of 1303 are not. Over it R2
 * answers `Your metadata headers exceed the maximum allowed metadata size.
 * (10012)` and stores nothing.
 */
const MAX_CUSTOM_METADATA_BYTES = 2048;

/** Per-object metadata, persisted in the object file's trailer. */
interface NodeObjectMeta {
    customMetadata?: Record<string, string>;
    httpMetadata?: { contentType?: string };
    sha256Hex: string;
    size: number;
    uploaded: string;
}

/** Options for {@link createNodeR2Bucket}. */
interface NodeR2BucketOptions {
    /** The bucket directory — created on first write. Objects live here, one file per key. */
    directory: string;
}

/**
 * Characters escaped in a path segment, and why each one folds:
 *
 * - `%` — the escape character itself, so the encoding stays reversible.
 * - `A-Z` — a case-insensitive volume (APFS by default, so most dev machines,
 * and NTFS) maps `A` and `a` to one file. Real R2 keeps them as two keys.
 * - `:` — an NTFS alternate-data-stream separator; `x:y` writes a stream on `x`.
 *
 * Trailing `.` and space are handled separately: Windows strips them from a
 * name, so `a.` and `a` collide, but only at the end of a segment.
 */
const ESCAPED_IN_SEGMENT = /[%A-Z:]/g;

/** Percent-escape one path segment so distinct keys stay distinct files on every filesystem. */
const encodeSegment = (segment: string): string => {
    const escaped = segment.replaceAll(ESCAPED_IN_SEGMENT, (character) => `%${character.codePointAt(0)?.toString(16).padStart(2, "0").toUpperCase() ?? ""}`);
    const last = escaped.at(-1);

    return last === "." || last === " " ? `${escaped.slice(0, -1)}%${last.codePointAt(0)?.toString(16).padStart(2, "0").toUpperCase() ?? ""}` : escaped;
};

/**
 * Inverse of {@link encodeSegment}, or `undefined` when the name is not
 * something this bucket wrote.
 *
 * `decodeURIComponent` throws `URIError` on a stray `%` — and a bucket directory
 * is a directory, so a hand-dropped file called `100%` is entirely possible.
 * Throwing there took down the whole of `list()`, which contradicts the design
 * one function over: `readTrailer` returns `undefined` for unrelated files
 * precisely so they drop out of the page instead of failing it.
 */
const decodeSegment = (segment: string): string | undefined => {
    try {
        return decodeURIComponent(segment);
    } catch {
        return undefined;
    }
};

/**
 * Map an R2 key onto a path relative to the bucket directory.
 *
 * Lowercase keys — the overwhelming majority — pass through byte-identical, so
 * the bucket directory stays browsable; only the segments that would otherwise
 * fold pick up escapes.
 */
const encodeKey = (key: string): string =>
    key
        .split("/")
        .map((segment) => encodeSegment(segment))
        .join("/");

/** Shared encoder for measuring UTF-8 byte length (not UTF-16 `String.length`). */
const R2_KEY_ENCODER = new TextEncoder();

/**
 * UTF-8 byte length of a key. R2's ceiling is documented in **bytes**, and this
 * emulator states that it applies "the same ceiling and control-character rule
 * `@lunora/storage` applies, so a key accepted on one target is accepted on the
 * other" — which only holds if both measure the same way.
 */
const r2ByteLength = (value: string): number => R2_KEY_ENCODER.encode(value).length;

/**
 * Reject keys that would leave the bucket directory or collide inside it. Every
 * segment must be a plain name: `a/./b` and `a//b` would otherwise resolve to
 * the same file as `a/b`, and `..\\outside` escapes the directory entirely on
 * Windows, where `\` is a separator `split("/")` cannot see. Filesystem folding
 * (case, trailing dot) is handled by {@link encodeSegment}, not here.
 */
const validateKey = (key: string): void => {
    if (typeof key !== "string" || key.length === 0) {
        throw new LunoraError("VALIDATION_ERROR", "@lunora/platform-node: R2 key must be a non-empty string");
    }

    // The same ceiling and control-character rule `@lunora/storage` applies, so a
    // key accepted on one target is accepted on the other. Divergent key grammar
    // per host is the thing the platform-parity convention exists to prevent —
    // and without the ceiling an over-long key surfaces as a raw `ENAMETOOLONG`.
    if (r2ByteLength(key) > MAX_KEY_LENGTH) {
        throw new LunoraError("VALIDATION_ERROR", `@lunora/platform-node: R2 key exceeds ${String(MAX_KEY_LENGTH)}-byte limit`);
    }

    if (key.includes("\0")) {
        throw new LunoraError("VALIDATION_ERROR", "@lunora/platform-node: R2 key contains a NUL byte");
    }

    // `hasControlChar` is the canonical detector in `shared/hmac-url.ts`, shared
    // with `@lunora/storage`'s `validateKey` rather than re-derived here.
    if (hasControlChar(key)) {
        throw new LunoraError("VALIDATION_ERROR", "@lunora/platform-node: R2 key contains a control character (including CR/LF)");
    }

    if (key.includes("\\")) {
        throw new LunoraError("VALIDATION_ERROR", "@lunora/platform-node: R2 key contains a backslash (a path separator on Windows)");
    }

    if (key.startsWith("/")) {
        throw new LunoraError("VALIDATION_ERROR", "@lunora/platform-node: R2 key must not start with `/`");
    }

    for (const segment of key.split("/")) {
        // Checked on the ENCODED segment, not the raw one. Escaping triples an
        // uppercase character (`A` -> `%41`), so a key well inside the 1024-byte
        // contract limit could still exceed the filesystem's 255-byte name limit
        // and surface as a raw `ENAMETOOLONG` from `rename` — exactly what the
        // ceiling above exists to prevent, one layer down.
        if (Buffer.byteLength(encodeSegment(segment), "utf8") > MAX_SEGMENT_BYTES) {
            throw new LunoraError(
                "VALIDATION_ERROR",
                `@lunora/platform-node: R2 key segment "${segment}" exceeds ${String(MAX_SEGMENT_BYTES)} bytes once escaped for the filesystem`,
            );
        }

        if (segment === "" || segment === "." || segment === "..") {
            throw new LunoraError("VALIDATION_ERROR", `@lunora/platform-node: R2 key has an empty, \`.\` or \`..\` path segment ("${key}")`);
        }

        // Reserved at every depth, not just the first: the listing walk skips the
        // staging tree wherever it appears, so a key like `a/.lunora-tmp/b` would
        // otherwise be writable and readable but invisible to `list()` — and
        // anything that reconciles through `list` would quietly lose it.
        if (segment === TMP_DIR) {
            throw new LunoraError("VALIDATION_ERROR", `@lunora/platform-node: R2 key is reserved (no segment may be "${TMP_DIR}")`);
        }
    }
};

/**
 * Refuse `customMetadata` over R2's ceiling, so a put that this host accepts is
 * one R2 would accept. Measured the way R2 measures it — the summed UTF-8
 * length of every key and value — and raised before anything is staged, because
 * R2 stores nothing on this failure either.
 */
const validateCustomMetadata = (customMetadata: Record<string, string> | undefined): void => {
    if (customMetadata === undefined) {
        return;
    }

    let total = 0;

    for (const [name, value] of Object.entries(customMetadata)) {
        total += Buffer.byteLength(name, "utf8") + Buffer.byteLength(value, "utf8");
    }

    if (total > MAX_CUSTOM_METADATA_BYTES) {
        throw new LunoraError(
            "VALIDATION_ERROR",
            `@lunora/platform-node: R2 customMetadata is ${String(total)} bytes, over the ${String(MAX_CUSTOM_METADATA_BYTES)}-byte ceiling R2 applies to the summed keys and values — your metadata headers exceed the maximum allowed metadata size`,
        );
    }
};

/** A SHA-256 in the hex form R2 accepts: 64 hex digits, either case. */
const SHA256_HEX = /^[\da-f]{64}$/;

/** Lowercase hex of a caller-declared SHA-256, which R2 accepts as hex or as a 32-byte buffer. */
const normalizeSha256 = (sha256: ArrayBuffer | string): string => {
    if (typeof sha256 === "string") {
        const hex = sha256.toLowerCase();

        if (!SHA256_HEX.test(hex)) {
            throw new LunoraError("VALIDATION_ERROR", "@lunora/platform-node: R2 put sha256 must be 64 hex characters or a 32-byte buffer");
        }

        return hex;
    }

    if (sha256.byteLength !== 32) {
        throw new LunoraError("VALIDATION_ERROR", "@lunora/platform-node: R2 put sha256 must be 64 hex characters or a 32-byte buffer");
    }

    return Buffer.from(sha256).toString("hex");
};

/** True when an `fs/promises` error is a missing path. */
const isMissing = (error: unknown): boolean => error instanceof Error && "code" in error && (error as NodeJS.ErrnoException).code === "ENOENT";

/**
 * True when an `fs/promises` error under `root` means the path holds nothing.
 * `ENOTDIR` does when a leading segment names an object, but it is also what every
 * path reports when the bucket root itself is a file. That is a broken bucket,
 * not an empty one.
 */
const isAbsent = async (error: unknown, root: string): Promise<boolean> => {
    if (isMissing(error)) {
        return true;
    }

    if (!(error instanceof Error && "code" in error && (error as NodeJS.ErrnoException).code === "ENOTDIR")) {
        return false;
    }

    const stats = await stat(root);

    return stats.isDirectory();
};

/**
 * Name the one filesystem limitation the key grammar cannot rule out: a key and
 * a prefix of it cannot both be objects, because one has to be a directory to
 * hold the other. `a/b` then `a`, or the reverse, are both legal in R2 and
 * neither is representable here — which is worth saying rather than letting
 * `EISDIR`/`EEXIST`/`ENOTDIR` out of an `fs` call the caller never made.
 */
const asKeyCollision = (key: string, error: unknown): unknown => {
    const code = error instanceof Error && "code" in error ? (error as NodeJS.ErrnoException).code : undefined;

    if (code === "EEXIST" || code === "EISDIR" || code === "ENOTDIR") {
        return new LunoraError(
            "VALIDATION_ERROR",
            `@lunora/platform-node: R2 key "${key}" collides with an existing object at one of its path prefixes — this host stores one file per key, so a key and a prefix of it cannot both hold objects`,
        );
    }

    return error;
};

/** Serialize a trailer: the metadata JSON, its length, and the sentinel. */
const encodeTrailer = (meta: NodeObjectMeta): Buffer => {
    const json = Buffer.from(JSON.stringify(meta), "utf8");
    const footer = Buffer.alloc(FOOTER_SIZE);

    footer.writeUInt32BE(json.byteLength, 0);
    footer.write(MAGIC, 4, "ascii");

    return Buffer.concat([json, footer]);
};

/** True when a parsed trailer carries the fields every projection reads. */
const isObjectMeta = (value: unknown): value is NodeObjectMeta => {
    if (typeof value !== "object" || value === null) {
        return false;
    }

    const candidate = value as Partial<NodeObjectMeta>;

    return typeof candidate.sha256Hex === "string" && typeof candidate.size === "number" && typeof candidate.uploaded === "string";
};

/**
 * Read an object's trailer through an already-open handle, or `undefined` when
 * the file is not one of ours.
 *
 * Every rejection is the same answer — "no object here" — including a trailer
 * that carries the magic but whose JSON is corrupt or the wrong shape. Letting
 * that one throw instead would make a single damaged file take down `list()`
 * for the whole bucket, and `get`/`head` would report it as an error rather
 * than the absence it is indistinguishable from.
 */
const readTrailerFrom = async (handle: FileHandle): Promise<{ bodySize: number; meta: NodeObjectMeta } | undefined> => {
    const stats = await handle.stat();

    if (!stats.isFile() || stats.size < FOOTER_SIZE) {
        return undefined;
    }

    const footer = Buffer.alloc(FOOTER_SIZE);

    await handle.read(footer, 0, FOOTER_SIZE, stats.size - FOOTER_SIZE);

    if (footer.toString("ascii", 4, FOOTER_SIZE) !== MAGIC) {
        return undefined;
    }

    const trailerLength = footer.readUInt32BE(0);
    const bodySize = stats.size - FOOTER_SIZE - trailerLength;

    if (trailerLength === 0 || bodySize < 0) {
        return undefined;
    }

    const trailer = Buffer.alloc(trailerLength);
    const { bytesRead } = await handle.read(trailer, 0, trailerLength, bodySize);

    if (bytesRead !== trailerLength) {
        return undefined;
    }

    let parsed: unknown;

    try {
        parsed = JSON.parse(trailer.toString("utf8"));
    } catch {
        return undefined;
    }

    return isObjectMeta(parsed) ? { bodySize, meta: parsed } : undefined;
};

/** Open an object file for reading, or `undefined` when the key holds no object. The handle is the caller's to close. */
const openObject = async (filePath: string, root: string): Promise<{ bodySize: number; handle: FileHandle; meta: NodeObjectMeta } | undefined> => {
    let handle: FileHandle;

    try {
        handle = await open(filePath, "r");
    } catch (error: unknown) {
        if (await isAbsent(error, root)) {
            return undefined;
        }

        throw error;
    }

    try {
        const stored = await readTrailerFrom(handle);

        if (stored === undefined) {
            await handle.close();

            return undefined;
        }

        return { ...stored, handle };
    } catch (error: unknown) {
        await handle.close();

        throw error;
    }
};

/**
 * Closes the handle behind an object body that was never read.
 *
 * Reading always releases deterministically; this only covers the case where the
 * returned object becomes unreachable with none of its accessors called. Without
 * it a caller that fetches objects and drops them walks to `EMFILE`, because
 * nothing else in the process holds a reference that would close the descriptor.
 * Collection timing is the GC's, so this bounds the leak rather than removing
 * it — `head` is still the right call when only metadata is wanted.
 */
const unreadBodies = new FinalizationRegistry<{ close: () => Promise<void> }>((held) => {
    held.close().catch(() => undefined);
});

/** Metadata-only read: opens, reads the trailer, closes. */
const readTrailer = async (filePath: string, root: string): Promise<{ bodySize: number; meta: NodeObjectMeta } | undefined> => {
    const opened = await openObject(filePath, root);

    if (opened === undefined) {
        return undefined;
    }

    await opened.handle.close();

    return { bodySize: opened.bodySize, meta: opened.meta };
};

/** Build the body-free {@link R2ObjectLike} projection for a key from its trailer. */
const toObject = (key: string, meta: NodeObjectMeta): R2ObjectLike => {
    const { sha256Hex } = meta;
    // One decode feeds both encodings the contract derives from `checksums`.
    const digest = Buffer.from(sha256Hex, "hex");

    return {
        checksums: { sha256: toArrayBuffer(digest) },
        customMetadata: meta.customMetadata,
        etag: sha256Hex,
        httpEtag: `"${sha256Hex}"`,
        httpMetadata: meta.httpMetadata,
        key,
        sha256: sha256Hex,
        sha256Base64: digest.toString("base64"),
        size: meta.size,
        uploaded: new Date(meta.uploaded),
    };
};

/** Clamp a caller-supplied byte count into `[0, limit]`, treating a non-finite one as absent. */
const clamp = (value: number | undefined, fallback: number, limit: number): number => {
    if (value === undefined || !Number.isFinite(value)) {
        return fallback;
    }

    return Math.min(Math.max(0, Math.floor(value)), limit);
};

/** Resolve an {@link R2RangeLike} into absolute `[start, end)` body offsets. */
const resolveRange = (bodySize: number, range?: R2RangeLike): { end: number; start: number } => {
    if (range === undefined) {
        return { end: bodySize, start: 0 };
    }

    // Every arm clamps, so a `NaN` offset/length cannot reach `Buffer.alloc` and
    // surface as a raw `ERR_OUT_OF_RANGE` from somewhere the caller can't place.
    if ("suffix" in range) {
        return { end: bodySize, start: bodySize - clamp(range.suffix, bodySize, bodySize) };
    }

    const start = clamp(range.offset, 0, bodySize);
    const end = range.length === undefined || !Number.isFinite(range.length) ? bodySize : Math.min(start + clamp(range.length, 0, bodySize), bodySize);

    return { end, start };
};

/**
 * Stream one window of an open object file as a web `ReadableStream`, closing
 * the handle when the stream ends, errors, or is cancelled.
 *
 * Written over the file stream's async iterator rather than `Readable.toWeb`,
 * which Node still marks experimental below 22.17 while this package supports
 * ^22.15.
 */
const streamSlice = (handle: FileHandle, start: number, end: number, release: () => Promise<void>): ReadableStream => {
    const source: AsyncIterator<Buffer> = handle.createReadStream({ autoClose: false, end: end - 1, start })[Symbol.asyncIterator]();

    return new ReadableStream({
        cancel: async () => {
            await source.return?.();
            await release();
        },
        pull: async (controller) => {
            let result;

            try {
                result = await source.next();
            } catch (error: unknown) {
                await release();

                throw error;
            }

            if (result.done === true) {
                controller.close();
                await release();
            } else {
                controller.enqueue(result.value);
            }
        },
    });
};

/** Read one window of an open object file. Only the requested bytes are ever in memory. */
const readSlice = async (handle: FileHandle, start: number, end: number): Promise<Buffer> => {
    const length = end - start;

    if (length <= 0) {
        return Buffer.alloc(0);
    }

    const buffer = Buffer.alloc(length);
    const { bytesRead } = await handle.read(buffer, 0, length, start);

    return buffer.subarray(0, bytesRead);
};

/** Yield every supported R2 put body as byte chunks, without collecting them. */
const toChunks = async function* (body: ReadableStream | ArrayBuffer | ArrayBufferView | Blob | string | null): AsyncGenerator<Uint8Array> {
    if (body === null) {
        return;
    }

    if (typeof body === "string") {
        yield new TextEncoder().encode(body);

        return;
    }

    if (body instanceof ArrayBuffer) {
        yield new Uint8Array(body);

        return;
    }

    if (ArrayBuffer.isView(body)) {
        yield new Uint8Array(body.buffer, body.byteOffset, body.byteLength);

        return;
    }

    if (body instanceof Blob) {
        yield* toChunks(body.stream());

        return;
    }

    if (body instanceof ReadableStream) {
        for await (const chunk of body) {
            if (chunk instanceof Uint8Array) {
                yield chunk;
            } else if (chunk instanceof ArrayBuffer) {
                yield new Uint8Array(chunk);
            } else {
                throw new LunoraError("VALIDATION_ERROR", "@lunora/platform-node: R2 put stream must yield byte chunks");
            }
        }

        return;
    }

    throw new LunoraError("VALIDATION_ERROR", "@lunora/platform-node: unsupported R2 put body");
};

/** UTF-8 byte order, which is codepoint order and the order R2 lists in. `<` on strings orders by UTF-16 unit, which puts astral keys before U+E000..U+FFFF. */
const byCodepoint = (a: string, b: string): number => Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));

/** The entries of one bucket directory as decoded names, in key order; unrelated and staging names drop out. */
const readSegments = async (path: string, root: string): Promise<{ isDirectory: boolean; name: string; sortKey: string }[]> => {
    let entries;

    try {
        entries = await readdir(path, { withFileTypes: true });
    } catch (error: unknown) {
        if (await isAbsent(error, root)) {
            return [];
        }

        throw error;
    }

    const segments = [];

    for (const entry of entries) {
        // A name that does not decode was not written by this bucket, so it drops
        // out the same way an unrelated file without a trailer does.
        const text = entry.name === TMP_DIR ? undefined : decodeSegment(entry.name);

        if (text !== undefined) {
            const isDirectory = entry.isDirectory();

            // A directory's keys all continue with `/`, which is what orders it
            // against its siblings (`a.b` sorts before everything under `a/`).
            segments.push({ isDirectory, name: entry.name, sortKey: isDirectory ? `${text}/` : text });
        }
    }

    // Order is by decoded key, not file name: escaping moves `A` (`%41`) around.
    return segments.toSorted((a, b) => byCodepoint(a.sortKey, b.sortKey));
};

/** True when any key lives under `path`; stops at the first one. */
const hasAnyKey = async (path: string, root: string): Promise<boolean> => {
    for (const segment of await readSegments(path, root)) {
        // eslint-disable-next-line no-await-in-loop -- stops at the first key, so siblings are not read ahead
        if (!segment.isDirectory || (await hasAnyKey(join(path, segment.name), root))) {
            return true;
        }
    }

    return false;
};

/** The common prefix `key` rolls up into: everything through the first `delimiter` after `prefix`. */
const commonPrefixOf = (key: string, prefix: string, delimiter: string | undefined): string | undefined => {
    if (delimiter === undefined || !key.startsWith(prefix)) {
        return undefined;
    }

    const at = key.slice(prefix.length).indexOf(delimiter);

    return at === -1 ? undefined : key.slice(0, prefix.length + at + delimiter.length);
};

/**
 * List keys under `prefix` in key order, touching only the directories the
 * prefix, the cursor and the page need. Collects up to `limit + 1` keys after
 * `after` (the extra one decides `truncated`) and, with a delimiter, every
 * common prefix - collapsing a subdirectory to one entry without descending
 * when the delimiter already occurs in its path.
 */
const walkUnder = async (
    directory: string,
    { after, delimiter, limit, prefix }: { after: string | undefined; delimiter: string | undefined; limit: number; prefix: string },
): Promise<{ keys: string[]; prefixes: Set<string> }> => {
    const keys: string[] = [];
    const prefixes = new Set<string>();
    // Complete leading segments of the prefix select the directory to start in.
    // Keys never hold empty, `.`, `..`, staging or backslash segments, so a prefix
    // that does matches nothing (and must not walk outside the bucket).
    const leading = prefix.split("/").slice(0, -1);

    if (leading.some((segment) => segment === "" || segment === "." || segment === ".." || segment === TMP_DIR || segment.includes("\\"))) {
        return { keys, prefixes };
    }

    // Whether a directory (`full` ends in `/`) can hold anything this listing wants.
    const wanted = (full: string): boolean =>
        (full.startsWith(prefix) || prefix.startsWith(full)) &&
        (delimiter !== undefined || after === undefined || byCodepoint(full, after) > 0 || after.startsWith(full));

    // Without a delimiter nothing past the page can change the answer.
    const pageIsFull = (): boolean => delimiter === undefined && keys.length > limit;
    const wantsKey = (key: string): boolean => key.startsWith(prefix) && keys.length <= limit && (after === undefined || byCodepoint(key, after) > 0);

    const walk = async (path: string, relative: string): Promise<void> => {
        for (const segment of await readSegments(path, directory)) {
            const full = relative + segment.sortKey;

            if (pageIsFull()) {
                return;
            }

            const rolled = commonPrefixOf(full, prefix, delimiter);

            if (segment.isDirectory && rolled !== undefined) {
                // eslint-disable-next-line no-await-in-loop -- key order matters, and a directory husk must not yield a prefix
                if (await hasAnyKey(join(path, segment.name), directory)) {
                    prefixes.add(rolled);
                }
            } else if (segment.isDirectory) {
                if (wanted(full)) {
                    // eslint-disable-next-line no-await-in-loop -- strictly in key order so the walk can stop at the page bound
                    await walk(join(path, segment.name), full);
                }
            } else if (rolled !== undefined) {
                prefixes.add(rolled);
            } else if (wantsKey(full)) {
                keys.push(full);
            }
        }
    };

    // The root walk never follows a symlink (`Dirent.isDirectory()` is false for one), so
    // a prefix must not either: every selected component has to be a real directory.
    let start = directory;

    for (const segment of leading) {
        start = join(start, encodeSegment(segment));

        let stats;

        try {
            // eslint-disable-next-line no-await-in-loop -- each component is checked before descending into it
            stats = await lstat(start);
        } catch (error: unknown) {
            // A segment longer than the filesystem allows (`ENAMETOOLONG`) can hold no stored key, since
            // `validateKey` rejects it on write: like a missing component, it is an empty page.
            const code = error instanceof Error && "code" in error ? (error as NodeJS.ErrnoException).code : undefined;

            // eslint-disable-next-line no-await-in-loop -- runs only on the error that ends the loop
            if (code === "ENAMETOOLONG" || (await isAbsent(error, directory))) {
                return { keys, prefixes };
            }

            throw error;
        }

        if (!stats.isDirectory()) {
            return { keys, prefixes };
        }
    }

    await walk(
        leading.length === 0 ? directory : join(directory, ...leading.map((segment) => encodeSegment(segment))),
        leading.length === 0 ? "" : `${leading.join("/")}/`,
    );

    return { keys, prefixes };
};

/**
 * Errors `unlinkIfPresent` reads as "no object at this path".
 *
 * `ENOENT` is the obvious one. The rest are what `unlink` says about a
 * DIRECTORY — `EPERM` on macOS, `EISDIR` on Linux, `ENOTDIR` when a parent of
 * the path is a file — and a directory is never an object: it is the prefix
 * holding other keys, or the husk one left behind. R2 answers a delete of a key
 * it does not hold by doing nothing, so letting a raw `fs` code out here made
 * `delete("a")` after `put("a/b")` throw where R2 succeeds, and made
 * `flushDeferredDeletes` log "object leaked" for an object that never existed.
 */
const ABSENT_UNLINK_CODES = new Set(["EISDIR", "ENOENT", "ENOTDIR", "EPERM"]);

const unlinkIfPresent = async (path: string): Promise<void> => {
    try {
        await unlink(path);
    } catch (error: unknown) {
        const code = error instanceof Error && "code" in error ? (error as NodeJS.ErrnoException).code : undefined;

        if (code === undefined || !ABSENT_UNLINK_CODES.has(code)) {
            throw error;
        }
    }
};

/**
 * Remove `path` and each ancestor up to (but never including) `root` that is
 * now an empty directory.
 *
 * A directory in this tree is never an object — it exists only to hold the keys
 * under a prefix, so once the last of them is gone it is a husk. Leaving it
 * made the bucket contradict itself: `put("a/b")`, `delete("a/b")`, `put("a")`
 * reported that `a` "collides with an existing object at one of its path
 * prefixes" while `list()` returned nothing, and R2 accepts that same sequence.
 * Any keyspace that reuses a prefix after cleanup (`users/<id>` after
 * `users/<id>/avatar`) hits it.
 */
const pruneEmptyDirectories = async (path: string, root: string): Promise<void> => {
    let current = path;

    while (current !== root && current.startsWith(`${root}${sep}`)) {
        try {
            // eslint-disable-next-line no-await-in-loop -- strictly sequential: a parent cannot be empty until its child is gone
            await rmdir(current);
        } catch (error: unknown) {
            // `ENOENT` is the ordinary case one level in: `delete` has just
            // unlinked the object file, so its own path is gone and its parent
            // is the first directory worth trying. Anything else — a file, or a
            // prefix still holding objects — means this level is occupied, and
            // then no ancestor of it is empty either.
            if (!isMissing(error)) {
                return;
            }
        }

        current = dirname(current);
    }
};

/**
 * Move a staged object file into place: the one operation that publishes it.
 * Body and metadata are in this file together, so there is no window where
 * they disagree.
 */
const publish = async (temporaryPath: string, filePath: string, key: string): Promise<void> => {
    try {
        await rename(temporaryPath, filePath);
    } catch {
        // Two recoverable states, both left by an object that is gone: an
        // EMPTY directory sitting where this key goes (the husk of a
        // deleted key under this prefix — R2 has no directories, so it
        // cannot be a real collision), and a parent a concurrent
        // `delete`'s prune removed between the `mkdir` above and here.
        // Clear both and publish once more; a prefix still holding
        // objects fails `rmdir` and then fails the retry, which is the
        // genuine collision `asKeyCollision` is there to name.
        try {
            await rmdir(filePath);
        } catch {
            // Not an empty directory — the retry reports what it is.
        }

        try {
            await mkdir(dirname(filePath), { recursive: true });
            await rename(temporaryPath, filePath);
        } catch (retryError: unknown) {
            await unlinkIfPresent(temporaryPath);

            throw asKeyCollision(key, retryError);
        }
    }
};

/** The tail of the conditional puts queued per key; each waits for the one before it. */
const keyLocks = new Map<string, Promise<unknown>>();

const withKeyLock = async <T>(key: string, function_: () => Promise<T>): Promise<T> => {
    const previous = keyLocks.get(key) ?? Promise.resolve();
    const run = previous.then(function_, function_);
    const settled = run.catch(() => undefined);

    keyLocks.set(key, settled);

    try {
        return await run;
    } finally {
        if (keyLocks.get(key) === settled) {
            keyLocks.delete(key);
        }
    }
};

/**
 * R2's etag preconditions against the object at `filePath`: `etagMatches` needs
 * the object to exist with that etag, `etagDoesNotMatch` needs it absent or
 * carrying another etag, and `"*"` stands for any etag.
 */
const meetsCondition = async (filePath: string, root: string, condition: R2ConditionalLike): Promise<boolean> => {
    const stored = await readTrailer(filePath, root);
    const etag = stored?.meta.sha256Hex;
    const matches = (expected: string): boolean => etag !== undefined && (expected === "*" || expected === etag);

    if (condition.etagMatches !== undefined && !matches(condition.etagMatches)) {
        return false;
    }

    return condition.etagDoesNotMatch === undefined || !matches(condition.etagDoesNotMatch);
};

/**
 * Create an `R2BucketLike` over the local filesystem. Any object shape
 * `createStorage({ bucket, bucketName })` accepts — `put`/`get`/`head`/`delete`/`list` —
 * maps directly onto a file operation.
 */
const createNodeR2Bucket = (options: NodeR2BucketOptions): R2BucketLike => {
    const { directory } = options;

    return {
        delete: async (keys: string | string[]): Promise<void> => {
            const all = typeof keys === "string" ? [keys] : keys;

            // Validated up front, so a bad key in a batch deletes nothing.
            for (const key of all) {
                validateKey(key);
            }

            for (const key of all) {
                const filePath = join(directory, encodeKey(key));

                // eslint-disable-next-line no-await-in-loop -- one file at a time, as the prune below walks shared parents
                await withKeyLock(key, async () => {
                    await unlinkIfPresent(filePath);
                    // Starting at the key's own path, not its parent: the key may itself
                    // be an empty directory left by an earlier prefix, and the unlink
                    // above reads that as "no object here" rather than removing it.
                    await pruneEmptyDirectories(filePath, directory);
                });
            }
        },

        get: async (key: string, getOptions?: { range?: R2RangeLike }): Promise<R2ObjectBodyLike | null> => {
            validateKey(key);

            const opened = await openObject(join(directory, encodeKey(key)), directory);

            if (opened === undefined) {
                return null; // eslint-disable-line unicorn/no-null -- the R2 binding answers `null` for a missing object
            }

            // The body is read through the handle the trailer came from, never by
            // reopening the path. An overwrite between the two would otherwise
            // serve the *new* file's bytes — trailer included — under the old
            // one's size and checksum. On POSIX the `rename` that publishes a new
            // version swaps the directory entry while this handle keeps pointing
            // at the version whose metadata was returned.
            const { bodySize, handle, meta } = opened;
            const { end, start } = resolveRange(bodySize, getOptions?.range);

            // Registered against a token rather than the returned object, so the
            // registry's own reference does not keep that object alive.
            const token = {};

            let released = false;
            const release = async (): Promise<void> => {
                if (!released) {
                    released = true;
                    unreadBodies.unregister(token);
                    await handle.close();
                }
            };

            // Reading closes the handle, so an object is read once — matching R2,
            // whose `body` is a stream that cannot be consumed twice either.
            const claim = (): void => {
                if (released) {
                    throw new LunoraError("BAD_REQUEST", `@lunora/platform-node: R2 object "${key}" body has already been consumed`);
                }
            };

            const readWhole = async (): Promise<Buffer> => {
                claim();

                try {
                    return await readSlice(handle, start, end);
                } finally {
                    await release();
                }
            };

            const object: R2ObjectBodyLike = {
                ...toObject(key, meta),
                arrayBuffer: async (): Promise<ArrayBuffer> => toArrayBuffer(await readWhole()),
                // A getter, so a caller that only reads metadata or calls
                // `text()` never opens a stream — an eagerly-built one that
                // nobody drains holds the descriptor until the process exits.
                get body(): ReadableStream {
                    claim();

                    if (end <= start) {
                        // Nothing to stream, so release now — the returned empty
                        // stream has no end event to hang the close off.
                        release().catch(() => undefined);

                        return new Blob([]).stream();
                    }

                    return streamSlice(handle, start, end, release);
                },
                text: async (): Promise<string> => {
                    const whole = await readWhole();

                    return whole.toString("utf8");
                },
            };

            unreadBodies.register(object, { close: release }, token);

            return object;
        },

        head: async (key: string): Promise<R2ObjectLike | null> => {
            validateKey(key);

            const stored = await readTrailer(join(directory, encodeKey(key)), directory);

            return stored === undefined ? null : toObject(key, stored.meta); // eslint-disable-line unicorn/no-null -- the R2 binding answers `null` for a missing object
        },

        list: async (listOptions: { cursor?: string; delimiter?: string; limit?: number; prefix?: string; startAfter?: string } = {}) => {
            const limit = Math.max(1, clamp(listOptions.limit, 1000, 1000));

            if (listOptions.prefix?.includes("\0")) {
                throw new LunoraError("VALIDATION_ERROR", "@lunora/platform-node: R2 list prefix contains a NUL byte");
            }

            const prefix = listOptions.prefix ?? "";
            const { delimiter } = listOptions;

            // `startAfter` and `cursor` are the same operation on a sorted key
            // list — resume strictly after a key — and R2 honours both when both
            // are given. The later of the two wins, which is the cursor whenever
            // a caller has begun paging: a cursor names a position inside an
            // in-progress listing, so rewinding to `startAfter` would re-serve
            // keys already delivered.
            //
            // Ignoring `startAfter` here would not be a slow path, it would be a
            // wrong one: a caller using it to seek into a large prefix would
            // silently get the front of the listing instead, and once more keys
            // precede the seek point than `limit` admits, the keys it asked for
            // never appear at all.
            let after = listOptions.cursor;

            if (listOptions.startAfter !== undefined && (after === undefined || byCodepoint(listOptions.startAfter, after) > 0)) {
                after = listOptions.startAfter;
            }

            const { keys, prefixes } = await walkUnder(directory, { after, delimiter, limit, prefix });
            const page = keys.slice(0, limit);
            const truncated = keys.length > limit;
            // Keys the delimiter rolled up. R2 does not drop them — it returns
            // the common prefix (through the delimiter) in `delimitedPrefixes`,
            // which is the entire point of asking for a delimiter.
            const delimitedPrefixes = delimiter === undefined ? undefined : [...prefixes].toSorted(byCodepoint);

            // A key can vanish (or turn out to be an unrelated file) between the
            // walk and the trailer read; those drop out of the page rather than
            // failing the whole listing.
            const found = await Promise.all(
                page.map(async (key) => {
                    const stored = await readTrailer(join(directory, encodeKey(key)), directory);

                    return stored === undefined ? undefined : toObject(key, stored.meta);
                }),
            );
            const objects = found.filter((object) => object !== undefined);

            // The cursor is the last key *considered*, not the last object
            // *returned*. Those differ whenever an entry drops out above, and
            // taking it from `objects` then rewinds the next page over keys
            // already served — or, if the whole page dropped out, hands back
            // `undefined` while claiming `truncated`, which strands the caller.
            return { cursor: truncated ? page.at(-1) : undefined, delimitedPrefixes, objects, truncated };
        },

        put: (async (key: string, body: R2PutBodyLike, putOptions?: R2PutOptionsLike & { onlyIf?: R2ConditionalLike }): Promise<R2ObjectLike | null> => {
            validateKey(key);
            validateCustomMetadata(putOptions?.customMetadata);

            // Normalised before a byte is staged so a malformed digest fails the
            // same way an over-large metadata block does — with nothing written.
            const declaredSha256 = putOptions?.sha256 === undefined ? undefined : normalizeSha256(putOptions.sha256);
            const filePath = join(directory, encodeKey(key));
            const temporaryPath = join(directory, TMP_DIR, randomUUID());

            try {
                await mkdir(dirname(filePath), { recursive: true });
            } catch (error: unknown) {
                throw asKeyCollision(key, error);
            }

            await mkdir(dirname(temporaryPath), { recursive: true });

            const hash = createHash("sha256");
            let size = 0;
            let meta: NodeObjectMeta;

            try {
                const handle = await open(temporaryPath, "w");

                try {
                    for await (const chunk of toChunks(body)) {
                        hash.update(chunk);
                        size += chunk.byteLength;
                        await handle.write(chunk);
                    }

                    const sha256Hex = hash.digest("hex");

                    // A declared digest makes the write a CHECKED one on R2, and
                    // it has to be one here too. Recording the digest of
                    // whatever bytes arrived instead published a corrupt object
                    // under a verified write, and then reported a `head()`
                    // checksum contradicting the one the caller declared — while
                    // the same call against R2 stores nothing at all. Raised
                    // here, before the trailer and therefore before the rename,
                    // so the staged file is discarded by the handler below.
                    if (declaredSha256 !== undefined && declaredSha256 !== sha256Hex) {
                        throw new LunoraError(
                            "VALIDATION_ERROR",
                            `@lunora/platform-node: the SHA-256 checksum you specified for R2 key "${key}" did not match what we received. You provided a SHA-256 checksum with value: ${declaredSha256}. Actual SHA-256 was: ${sha256Hex}`,
                        );
                    }

                    meta = {
                        customMetadata: putOptions?.customMetadata,
                        httpMetadata: putOptions?.httpMetadata,
                        sha256Hex,
                        size,
                        uploaded: new Date().toISOString(),
                    };

                    await handle.write(encodeTrailer(meta));
                } finally {
                    await handle.close();
                }
            } catch (error: unknown) {
                await unlinkIfPresent(temporaryPath);

                throw error;
            }

            const onlyIf = putOptions?.onlyIf;

            // Every publication and delete of a key shares one lock: a conditional
            // write must not check the ETag while an ordinary write or delete lands
            // between the check and the rename.
            return withKeyLock(key, async () => {
                if (onlyIf !== undefined && !(await meetsCondition(filePath, directory, onlyIf))) {
                    await unlinkIfPresent(temporaryPath);

                    return null; // eslint-disable-line unicorn/no-null -- the R2 binding answers `null` for a missing object
                }

                await publish(temporaryPath, filePath, key);

                return toObject(key, meta);
            });
        }) as R2BucketLike["put"],
    };
};

export { createNodeR2Bucket };
export type { NodeR2BucketOptions };
