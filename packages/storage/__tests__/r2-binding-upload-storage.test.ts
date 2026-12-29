/**
 * The binding-backed upload provider, driven through `createUploadHandler` over
 * an in-memory R2 binding (see `fake-r2-upload-bucket.ts`).
 */
import type { File as UploadFile } from "@visulima/storage";
import { createChunkedRestAdapter, createTusAdapter, UploadControl } from "@visulima/storage-client";
import { afterEach, describe, expect, expectTypeOf, it, vi } from "vitest";

import type { R2BindingUploadStorageOptions, R2UploadBucket } from "../src/r2-binding-upload-storage";
import { createR2BindingUploadStorage, R2_PART_SIZE } from "../src/r2-binding-upload-storage";
import { createUploadContext, createUploadHandler } from "../src/upload-handler";
import { chunkedRest, routedFetch, uploadId } from "./chunked-rest-driver";
import { createFakeR2UploadBucket } from "./fake-r2-upload-bucket";
import type { TusDriver } from "./tus-driver";
import { tusDriver } from "./tus-driver";
import { pattern, sameBytes } from "./upload-pattern";

const ENDPOINT = "https://test.local/upload";
const STATE_PREFIX = "_lunora/uploads/";
const B64 = (value: string): string => Buffer.from(value).toString("base64");

const handlerOver = (bucket: R2UploadBucket) => createUploadHandler({ silent: true, storage: createR2BindingUploadStorage(bucket) });

type Handler = ReturnType<typeof handlerOver>;

/** Upload `bytes` from `from` in chunks of `chunkSize`, asserting each PATCH's offset. */
const sendChunks = async (driver: TusDriver, location: string, bytes: Uint8Array<ArrayBuffer>, chunkSize: number, from = 0, until = bytes.byteLength) => {
    let offset = from;

    while (offset < until) {
        const chunk = bytes.slice(offset, Math.min(offset + chunkSize, until));
        // eslint-disable-next-line no-await-in-loop -- TUS chunks are sequential
        const response = await driver.patch(location, offset, chunk);

        offset += chunk.byteLength;

        expect(response.status).toBe(204);
        expect(Number(response.headers.get("upload-offset"))).toBe(offset);
    }
};

/** The `Upload-Offset` a response reports. */
const offsetOf = async (response: Promise<Response>): Promise<string | null> => {
    const resolved = await response;

    return resolved.headers.get("upload-offset");
};

const storedObject = (bucket: ReturnType<typeof createFakeR2UploadBucket>, location: string) => bucket.objects.get(location.split("/").pop() ?? "");

/** The upload's state object, as the provider stored it. */
const readState = (
    bucket: ReturnType<typeof createFakeR2UploadBucket>,
    location: string,
): { file: { bytesWritten: number }; upload: Record<string, unknown> } => {
    const object = bucket.objects.get(`${STATE_PREFIX}${location.split("/").pop() ?? ""}.json`);

    return JSON.parse(new TextDecoder().decode(object?.bytes)) as { file: { bytesWritten: number }; upload: Record<string, unknown> };
};

/** A body that hands over `first`, then waits for `release()` before sending `rest`. */
const pausedBody = (first: Uint8Array, rest: Uint8Array) => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
        release = resolve;
    });
    let pulled = 0;
    const body = new ReadableStream<Uint8Array>({
        async pull(controller) {
            if (pulled === 0) {
                pulled += 1;
                controller.enqueue(first);

                return;
            }

            await gate;
            controller.enqueue(rest);
            controller.close();
        },
    });

    return {
        body,
        pulled: () => pulled,
        release: () => {
            release();
        },
    };
};

const stateKeys = (bucket: ReturnType<typeof createFakeR2UploadBucket>): string[] => [...bucket.objects.keys()].filter((key) => key.startsWith(STATE_PREFIX));

describe(createR2BindingUploadStorage, () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });

    it("types its options: the declared ones keep their types, unknown ones are refused (#1040)", () => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();

        // @ts-expect-error -- `allowMIME` is a string[]
        createR2BindingUploadStorage(bucket, { allowMIME: 123 });
        // @ts-expect-error -- `filename` is a function
        createR2BindingUploadStorage(bucket, { filename: 42 });
        // @ts-expect-error -- not an option of this provider
        createR2BindingUploadStorage(bucket, { notAnOption: true });

        expectTypeOf<R2BindingUploadStorageOptions["filename"]>().toEqualTypeOf<((file: UploadFile) => string) | undefined>();
        expectTypeOf<NonNullable<R2BindingUploadStorageOptions["onCreate"]>>().parameter(0).toEqualTypeOf<UploadFile>();
        expectTypeOf<R2BindingUploadStorageOptions>().not.toHaveProperty("metaStorage");

        expect(createR2BindingUploadStorage(bucket, { allowMIME: ["image/*"], filename: (file) => `uploads/${file.id}` })).toBeDefined();
    });

    it("stores each caller's upload under the key `filename` builds from the grant's context (#1040)", async () => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();
        const caller = createUploadContext<{ userId: string }>();
        const handler = createUploadHandler({
            authorize: ({ request }) => caller.grant({ userId: request.headers.get("x-user") ?? "" }),
            storage: createR2BindingUploadStorage(bucket, {
                filename: (file) => `uploads/${caller.get().userId}/${file.id}`,
            }),
        });
        const response = await handler.fetch(
            new Request(ENDPOINT, { headers: { "Tus-Resumable": "1.0.0", "Upload-Length": "5", "x-user": "alice" }, method: "POST" }),
        );
        const id = (response.headers.get("location") ?? "").split("/").pop() ?? "";
        const patched = await tusDriver(handler).patch(`${ENDPOINT}/${id}`, 0, pattern(5));

        expect(patched.status).toBe(204);
        expect(bucket.objects.has(`uploads/alice/${id}`)).toBe(true);
    });

    it("uploads in odd-sized chunks under 5 MiB, coalescing them into equal 5 MiB parts and a short last part", async () => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();
        const driver = tusDriver(handlerOver(bucket));
        const total = 2 * R2_PART_SIZE + 123_457;
        const bytes = pattern(total);
        const location = await driver.create(total, { filename: "video.mp4", filetype: "video/mp4" });

        await sendChunks(driver, location, bytes, 1_000_003);

        const object = storedObject(bucket, location);

        expect(sameBytes(object?.bytes, bytes)).toBe(true);
        expect(object?.contentType).toBe("video/mp4");
        // Two full parts, then the remainder: R2's equal-size rule holds.
        expect(bucket.partSizes).toStrictEqual([[R2_PART_SIZE, R2_PART_SIZE, 123_457]]);
        expect(bucket.openUploads.size).toBe(0);

        // Only the (compacted) state object is left: every buffered segment is gone.
        expect(stateKeys(bucket)).toStrictEqual([`${STATE_PREFIX}${location.split("/").pop() ?? ""}.json`]);

        const head = await driver.head(location);

        expect(head.headers.get("upload-offset")).toBe(String(total));
        expect(head.headers.get("upload-length")).toBe(String(total));
    });

    it("writes a file smaller than one part with a single put, never starting a multipart upload", async () => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();
        const driver = tusDriver(handlerOver(bucket));
        const bytes = pattern(300_001);
        const location = await driver.create(bytes.byteLength);

        await sendChunks(driver, location, bytes, 64 * 1024 + 3);

        expect(sameBytes(storedObject(bucket, location)?.bytes, bytes)).toBe(true);
        expect(bucket.partSizes).toStrictEqual([]);
    });

    it("finishes a file that is an exact multiple of the part size without an empty last part", async () => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();
        const driver = tusDriver(handlerOver(bucket));
        const bytes = pattern(2 * R2_PART_SIZE);
        const location = await driver.create(bytes.byteLength);

        await sendChunks(driver, location, bytes, 3 * 1024 * 1024);

        expect(sameBytes(storedObject(bucket, location)?.bytes, bytes)).toBe(true);
        expect(bucket.partSizes).toStrictEqual([[R2_PART_SIZE, R2_PART_SIZE]]);
    });

    it("finishes a zero-byte upload at creation", async () => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();
        const driver = tusDriver(handlerOver(bucket));
        const location = await driver.create(0, { filename: "empty.txt" });

        expect(sameBytes(storedObject(bucket, location)?.bytes, new Uint8Array(0))).toBe(true);
        await expect(offsetOf(driver.head(location))).resolves.toBe("0");
    });

    it("resumes on a new provider instance (an isolate hop) from the offset stored in the bucket", async () => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();
        const total = R2_PART_SIZE + 2_000_000;
        const bytes = pattern(total);
        const first = tusDriver(handlerOver(bucket));
        const location = await first.create(total);

        // 6.2 MB lands on isolate A: one part stored, the rest buffered as a segment.
        await sendChunks(first, location, bytes, 1_234_567, 0, 6_200_000);

        // Isolate B: a fresh provider and handler over the same binding.
        const second = tusDriver(handlerOver(bucket));
        const head = await second.head(location);

        expect(head.status).toBe(200);
        expect(Number(head.headers.get("upload-offset"))).toBe(6_200_000);

        await sendChunks(second, location, bytes, 777_777, 6_200_000);

        expect(sameBytes(storedObject(bucket, location)?.bytes, bytes)).toBe(true);
        expect(bucket.partSizes).toStrictEqual([[R2_PART_SIZE, 2_000_000]]);
    });

    const statusOf = async (response: Promise<Response>): Promise<number> => {
        const resolved = await response;

        return resolved.status;
    };

    it.each([
        [
            "lacks a field the provider reads",
            (state: { upload: Record<string, unknown> }) => {
                return { ...state, upload: { ...state.upload, segments: undefined } };
            },
        ],
        [
            "carries a field of the wrong type",
            (state: { upload: Record<string, unknown> }) => {
                return { ...state, upload: { ...state.upload, parts: "none" } };
            },
        ],
        [
            "declares no size",
            (state: { file: Record<string, unknown> }) => {
                return { ...state, file: { ...state.file, size: undefined } };
            },
        ],
        [
            "carries a negative byte count",
            (state: { file: Record<string, unknown> }) => {
                return { ...state, file: { ...state.file, bytesWritten: -1 } };
            },
        ],
        [
            "is stored under another upload's id",
            (state: { file: Record<string, unknown> }) => {
                return { ...state, file: { ...state.file, id: "another-upload" } };
            },
        ],
        ["is not an upload state at all", () => ["old", "shape"]],
    ])("treats a stored state that %s as no upload, so a resume answers 404 and the client restarts", async (_name, rewrite) => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();
        const bytes = pattern(1000);
        const driver = tusDriver(handlerOver(bucket));
        const location = await driver.create(bytes.byteLength);

        await sendChunks(driver, location, bytes, 400, 0, 400);

        const key = `${STATE_PREFIX}${location.split("/").pop() ?? ""}.json`;

        await expect(statusOf(driver.head(location))).resolves.toBe(200);

        // An upload started before a deploy that changed the state's shape.
        await bucket.put(key, JSON.stringify(rewrite(readState(bucket, location))));

        const resumed = tusDriver(handlerOver(bucket));

        await expect(statusOf(resumed.head(location))).resolves.toBe(404);
        await expect(statusOf(resumed.patch(location, 400, bytes.slice(400, 800)))).resolves.toBe(404);
        expect(bucket.objects.has(key)).toBe(true);
    });

    it("treats a stored state that is not JSON as no upload", async () => {
        expect.assertions(1);

        const bucket = createFakeR2UploadBucket();
        const driver = tusDriver(handlerOver(bucket));
        const location = await driver.create(1000);

        await bucket.put(`${STATE_PREFIX}${location.split("/").pop() ?? ""}.json`, "{not json");

        await expect(statusOf(driver.head(location))).resolves.toBe(404);
    });

    it("surfaces a failed read of the stored state as an error, not as no upload", async () => {
        expect.assertions(2);

        const bucket = createFakeR2UploadBucket();
        const driver = tusDriver(handlerOver(bucket));
        const location = await driver.create(1000);
        const stateKey = `${STATE_PREFIX}${location.split("/").pop() ?? ""}.json`;
        const get = bucket.get.bind(bucket);

        vi.spyOn(bucket, "get").mockImplementation(async (key, options) => {
            const object = await get(key, options);

            if (key === stateKey && object !== null) {
                return { ...object, text: () => Promise.reject(new Error("R2 body read failed")) };
            }

            return object;
        });

        const status = await statusOf(driver.head(location));

        expect(status).not.toBe(404);
        expect(status).toBeGreaterThanOrEqual(500);
    });

    it("drives a whole upload from the TUS client with its default 5 MiB chunks", async () => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();
        const handler = handlerOver(bucket);

        vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
            const request = input instanceof Request ? input : new Request(input, init);
            const url = new URL(request.url);

            return handler.fetch(new Request(`https://test.local${url.pathname}${url.search}`, request));
        });

        const bytes = pattern(R2_PART_SIZE + 1_500_000);
        const adapter = createTusAdapter({ control: new UploadControl(), endpoint: ENDPOINT });
        const result = await adapter.upload(new File([bytes], "client.bin", { type: "application/octet-stream" }));

        expect(result.bytesWritten).toBe(bytes.byteLength);
        expect([...bucket.objects.values()].some((object) => object.bytes.byteLength === bytes.byteLength)).toBe(true);
        expect(bucket.partSizes).toStrictEqual([[R2_PART_SIZE, 1_500_000]]);
    });

    it("answers a PATCH at the wrong offset with 409 and leaves the upload as it was", async () => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();
        const driver = tusDriver(handlerOver(bucket));
        const bytes = pattern(1_000_000);
        const location = await driver.create(bytes.byteLength);

        await sendChunks(driver, location, bytes, 400_000, 0, 400_000);

        // A replayed chunk, and a skipped-ahead one.
        await expect(driver.patch(location, 0, bytes.slice(0, 400_000))).resolves.toHaveProperty("status", 409);
        await expect(driver.patch(location, 800_000, bytes.slice(800_000))).resolves.toHaveProperty("status", 409);
        await expect(offsetOf(driver.head(location))).resolves.toBe("400000");

        await sendChunks(driver, location, bytes, 400_000, 400_000);

        expect(sameBytes(storedObject(bucket, location)?.bytes, bytes)).toBe(true);
    });

    it("refuses a second PATCH while another one for the same upload is still streaming: 423 in the isolate, 409 from another", async () => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();
        const driver = tusDriver(handlerOver(bucket));
        // A second handler over the same bucket stands in for another isolate:
        // it does not share the TUS handler's in-memory lock, so only the
        // provider's lease in the bucket stops it.
        const elsewhere = tusDriver(handlerOver(bucket));
        const bytes = pattern(600_000);
        const location = await driver.create(bytes.byteLength);

        let release: (() => void) | undefined;
        const gate = new Promise<void>((resolve) => {
            release = resolve;
        });
        let pulled = 0;
        const slowBody = new ReadableStream<Uint8Array>({
            async pull(controller) {
                if (pulled === 0) {
                    pulled += 1;
                    controller.enqueue(bytes.slice(0, 300_000));

                    return;
                }

                await gate;
                controller.enqueue(bytes.slice(300_000));
                controller.close();
            },
        });

        const inFlight = driver.patch(location, 0, slowBody);

        // Let the first request take the lease and start reading.
        await vi.waitFor(() => {
            expect(pulled).toBe(1);
        });

        // Same isolate: `@visulima/storage`'s TUS handler refuses it before the provider.
        await expect(driver.patch(location, 0, bytes)).resolves.toHaveProperty("status", 423);
        // Another isolate: the provider's lease refuses it.
        await expect(elsewhere.patch(location, 0, bytes)).resolves.toHaveProperty("status", 409);

        release?.();

        const finished = await inFlight;

        expect(finished.status).toBe(204);
        expect(sameBytes(storedObject(bucket, location)?.bytes, bytes)).toBe(true);
    });

    it("lets a new request take over a lease that expired (a writer that died mid-request)", async () => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();
        const driver = tusDriver(handlerOver(bucket));
        const bytes = pattern(500_000);
        const location = await driver.create(bytes.byteLength);
        const id = location.split("/").pop() ?? "";
        const stateKey = `${STATE_PREFIX}${id}.json`;
        const stored = bucket.objects.get(stateKey);
        const state = JSON.parse(new TextDecoder().decode(stored?.bytes)) as { upload: Record<string, unknown> };

        // A lock left behind by an isolate that never came back.
        state.upload.lock = { expiresAt: Date.now() - 1, token: "dead-writer" };
        await bucket.put(stateKey, JSON.stringify(state));

        await sendChunks(driver, location, bytes, 500_000);

        expect(sameBytes(storedObject(bucket, location)?.bytes, bytes)).toBe(true);
    });

    it("keeps the bytes that arrived before the client dropped, so the upload resumes from there", async () => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();
        const driver = tusDriver(handlerOver(bucket));
        const total = R2_PART_SIZE + 1_000_000;
        const bytes = pattern(total);
        const location = await driver.create(total);
        const received = R2_PART_SIZE + 250_000;
        const piece = 64 * 1024;
        let sent = 0;
        // Arrives as a network body does, in small chunks, then breaks off.
        const droppingBody = new ReadableStream<Uint8Array>({
            pull(controller) {
                if (sent >= received) {
                    controller.error(new Error("connection reset"));

                    return;
                }

                controller.enqueue(bytes.slice(sent, Math.min(sent + piece, received)));
                sent += piece;
            },
        });

        const dropped = await driver.patch(location, 0, droppingBody);

        expect(dropped.status).toBeGreaterThanOrEqual(400);

        // Upstream reads the body through Node's `Readable.fromWeb`, which drops
        // what it read ahead when the body errors; everything before that is kept.
        const offset = Number(await offsetOf(driver.head(location)));

        expect(offset).toBeGreaterThan(R2_PART_SIZE);
        expect(offset).toBeLessThanOrEqual(received);

        await sendChunks(driver, location, bytes, 500_000, offset);

        expect(sameBytes(storedObject(bucket, location)?.bytes, bytes)).toBe(true);
    });

    it("refuses a chunk that runs past the declared length (413) without moving the offset", async () => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();
        const driver = tusDriver(handlerOver(bucket));
        const location = await driver.create(1000);

        await expect(driver.patch(location, 0, pattern(1001))).resolves.toHaveProperty("status", 413);
        await expect(offsetOf(driver.head(location))).resolves.toBe("0");
    });

    it("aborts an unfinished upload on DELETE and removes everything it stored", async () => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();
        const driver = tusDriver(handlerOver(bucket));
        const bytes = pattern(R2_PART_SIZE + 700_000);
        const location = await driver.create(2 * R2_PART_SIZE);

        await sendChunks(driver, location, bytes, 2_000_000);

        // A part is stored on an open multipart upload, and a segment waits.
        expect(bucket.openUploads.size).toBe(1);
        expect(stateKeys(bucket).length).toBeGreaterThan(1);

        const deleted = await driver.delete(location);

        expect(deleted.status).toBe(204);
        expect(bucket.openUploads.size).toBe(0);
        expect([...bucket.objects.keys()]).toStrictEqual([]);
        await expect(driver.head(location)).resolves.toHaveProperty("status", 404);
    });

    it("sweeps a consumed segment left by a failed cleanup when the upload is aborted", async () => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();
        const deleteObjects = bucket.delete.bind(bucket);
        let failures = 2;

        bucket.delete = async (keys) => {
            if (failures > 0) {
                failures -= 1;

                throw new Error("R2 delete unavailable");
            }

            return deleteObjects(keys);
        };

        const driver = tusDriver(handlerOver(bucket));
        const size = R2_PART_SIZE + 1024;
        const location = await driver.create(size);

        // Leave a segment, then complete a part from it. Both consumed-segment deletions fail.
        await sendChunks(driver, location, pattern(1024), 1024);
        await sendChunks(driver, location, pattern(R2_PART_SIZE), R2_PART_SIZE, 1024);

        const leftoverSegments = [...bucket.objects.keys()].filter((key) => key.startsWith(STATE_PREFIX) && !key.endsWith(".json"));

        expect(leftoverSegments).toHaveLength(1);

        const deleted = await driver.delete(location);

        expect(deleted.status).toBe(204);
        expect([...bucket.objects.keys()]).toStrictEqual([]);
    });

    it("refuses to delete a finished upload through the route", async () => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();
        const driver = tusDriver(handlerOver(bucket));
        const location = await driver.create(4);

        await sendChunks(driver, location, pattern(4), 4);

        await expect(driver.delete(location)).resolves.toHaveProperty("status", 400);
        expect(sameBytes(storedObject(bucket, location)?.bytes, pattern(4))).toBe(true);
    });

    it("advertises only the TUS extensions it can honor", async () => {
        expect.hasAssertions();

        const response = await handlerOver(createFakeR2UploadBucket()).fetch(new Request(ENDPOINT, { method: "OPTIONS" }));
        const extensions = response.headers.get("tus-extension")?.split(",") ?? [];

        expect(extensions).toContain("creation");
        expect(extensions).toContain("termination");
        expect(extensions).not.toContain("creation-defer-length");
        expect(extensions).not.toContain("concatenation");
        expect(extensions).not.toContain("checksum");
    });

    it("stores a multipart-form upload in one request", async () => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();
        const handler = createUploadHandler({ protocol: "multipart", silent: true, storage: createR2BindingUploadStorage(bucket) });
        const bytes = pattern(70_000);
        const form = new FormData();

        form.append("file", new Blob([bytes], { type: "image/png" }), "photo.png");

        const response = await handler.fetch(new Request(ENDPOINT, { body: form, method: "POST" }));

        expect(response.status).toBe(200);

        const stored = [...bucket.objects.entries()].find(([key]) => !key.startsWith(STATE_PREFIX));

        expect(sameBytes(stored?.[1].bytes, bytes)).toBe(true);
        expect(stored?.[1].contentType).toBe("image/png");
    });

    it("keeps metadata updates and upload progress apart under the state object's compare-and-swap", async () => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();
        const storage = createR2BindingUploadStorage(bucket);
        const file = await storage.create({ metadata: { name: "notes.txt" }, size: 10 });

        await storage.write({ body: new Blob([pattern(4)]).stream() as never, contentLength: 4, id: file.id, start: 0 });

        const updated = await storage.update({ id: file.id }, { bytesWritten: 0, metadata: { label: "draft" }, size: 99 });

        expect(updated.bytesWritten).toBe(4);
        expect(updated.size).toBe(10);
        expect(updated.metadata).toStrictEqual({ label: "draft", name: "notes.txt" });

        const listed = await storage.list();

        expect(listed.map((entry) => entry.id)).toStrictEqual([file.id]);
    });

    it("refuses a create whose declared size is negative, missing or not an integer", async () => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();
        const storage = createR2BindingUploadStorage(bucket);

        // The provider is the last line: whatever reaches it without a usable
        // size is refused, so no byte limit can be skipped.
        for (const size of [-1, 1.5, Number.NaN, undefined, "", "-1"]) {
            // eslint-disable-next-line no-await-in-loop -- one create per case
            await expect(storage.create({ metadata: { name: "a.bin" }, size })).rejects.toMatchObject({ UploadErrorCode: "InvalidFileSize" });
        }

        expect([...bucket.objects.keys()]).toStrictEqual([]);
    });

    it("never lets Upload-Length: -1 store more than the cap (regression)", async () => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();
        const handler = createUploadHandler({
            maxFileSize: 1024 * 1024,
            maxFileSizeFor: () => 10,
            silent: true,
            storage: createR2BindingUploadStorage(bucket),
        });
        const created = await handler.fetch(
            new Request(ENDPOINT, {
                headers: { "Tus-Resumable": "1.0.0", "Upload-Length": "-1", "Upload-Metadata": `filename ${B64("a.bin")}` },
                method: "POST",
            }),
        );

        expect(created.status).toBe(413);
        expect([...bucket.objects.keys()]).toStrictEqual([]);
    });

    it("keeps a finished file when expiration sweeps its upload state (regression)", async () => {
        expect.hasAssertions();

        // Freeze the clock for the upload, then jump past the 1 ms max age. With a
        // real clock, a slow runner (CI under coverage) could let the state expire
        // between create and PATCH, answering 410 to the upload itself.
        vi.useFakeTimers({ now: Date.now(), toFake: ["Date"] });

        try {
            const bucket = createFakeR2UploadBucket();
            const handler = createUploadHandler({ silent: true, storage: createR2BindingUploadStorage(bucket, { expiration: { maxAge: 1 } }) });
            const driver = tusDriver(handler);
            const location = await driver.create(5, { filename: "a.txt" });

            await sendChunks(driver, location, pattern(5), 5);
            vi.setSystemTime(Date.now() + 60_000);

            // The expired state answers "gone", and is dropped; the file stays.
            const head = await driver.head(location);

            expect([404, 410]).toContain(head.status);

            await vi.waitFor(() => {
                expect(stateKeys(bucket)).toStrictEqual([]);
            });

            expect(sameBytes(storedObject(bucket, location)?.bytes, pattern(5))).toBe(true);
        } finally {
            vi.useRealTimers();
        }
    });

    it("stops a writer whose lease was taken over: it neither stores parts nor finishes (regression)", async () => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();
        const driver = tusDriver(handlerOver(bucket));
        const bytes = pattern(R2_PART_SIZE + 1000);
        const location = await driver.create(bytes.byteLength);
        const paused = pausedBody(bytes.slice(0, 1000), bytes.slice(1000));
        const inFlight = driver.patch(location, 0, paused.body);

        await vi.waitFor(() => {
            expect(paused.pulled()).toBe(1);
            expect(readState(bucket, location).upload.lock).toBeDefined();
        });

        // Another request took the upload over after this one's lease lapsed.
        const id = location.split("/").pop() ?? "";
        const state = readState(bucket, location);

        state.upload.lock = { expiresAt: Date.now() + 60_000, token: "someone-else" };
        await bucket.put(`${STATE_PREFIX}${id}.json`, JSON.stringify(state));

        paused.release();

        await expect(inFlight).resolves.toHaveProperty("status", 409);
        expect(storedObject(bucket, location)).toBeUndefined();
        expect(bucket.openUploads.size).toBe(0);
    });

    it("records progress after every part, so a killed request loses at most the part in flight", async () => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();
        const driver = tusDriver(handlerOver(bucket));
        const bytes = pattern(2 * R2_PART_SIZE + 10);
        const location = await driver.create(bytes.byteLength);
        const cut = R2_PART_SIZE + 100;
        const paused = pausedBody(bytes.slice(0, cut), bytes.slice(cut));
        const inFlight = driver.patch(location, 0, paused.body);

        // Mid-request, with one part stored and the rest held up.
        await vi.waitFor(() => {
            expect(readState(bucket, location).file.bytesWritten).toBe(R2_PART_SIZE);
        });

        paused.release();

        await expect(inFlight).resolves.toHaveProperty("status", 204);
        expect(sameBytes(storedObject(bucket, location)?.bytes, bytes)).toBe(true);
    });

    it("joins waiting segments once there are too many, so tiny chunks cannot pile them up", async () => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();
        const driver = tusDriver(handlerOver(bucket));
        const bytes = pattern(30_000);
        const location = await driver.create(bytes.byteLength + 1);

        await sendChunks(driver, location, bytes, 1000);

        expect(stateKeys(bucket).length).toBeLessThanOrEqual(1 + 8);

        await sendChunks(driver, location, pattern(bytes.byteLength + 1), 1, bytes.byteLength);

        expect(sameBytes(storedObject(bucket, location)?.bytes, pattern(bytes.byteLength + 1))).toBe(true);
    });

    it("reads the waiting segments back concurrently, not one round trip after another", async () => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();
        const { get } = bucket;
        let inFlight = 0;
        let peak = 0;

        bucket.get = async (...arguments_: Parameters<typeof get>) => {
            inFlight += 1;
            peak = Math.max(peak, inFlight);

            // Yield once, so a read started before this one settles is counted.
            await Promise.resolve();

            try {
                return await get(...arguments_);
            } finally {
                inFlight -= 1;
            }
        };

        const driver = tusDriver(handlerOver(bucket));
        const bytes = pattern(4000);
        const location = await driver.create(bytes.byteLength);

        await sendChunks(driver, location, bytes, 1000);

        expect(peak).toBe(3);
        expect(sameBytes(storedObject(bucket, location)?.bytes, bytes)).toBe(true);
    });

    it("keeps each scope's upload state apart: another scope cannot read the upload (#1053)", async () => {
        expect.assertions(3);

        const bucket = createFakeR2UploadBucket();
        let scope = "alice/";
        const storage = createR2BindingUploadStorage(bucket, { stateScope: () => scope });
        const file = await storage.create({ metadata: { name: "a.bin" }, size: 4 });

        expect([...bucket.objects.keys()].some((key) => key.startsWith(`${STATE_PREFIX}alice/`))).toBe(true);

        scope = "bob/";

        await expect(storage.update({ id: file.id }, { metadata: { label: "x" } })).rejects.toThrow(/Not found/u);

        scope = "alice/";
        const owned = await storage.update({ id: file.id }, { metadata: { label: "owner" } });

        expect(owned.id).toBe(file.id);
    });

    it("lists the uploads under the unscoped root only, so a scoped upload is not listed (#1053)", async () => {
        expect.assertions(1);

        const bucket = createFakeR2UploadBucket();
        const storage = createR2BindingUploadStorage(bucket, { stateScope: () => "alice/" });

        await storage.create({ metadata: { name: "a.bin" }, size: 4 });

        await expect(storage.list()).resolves.toStrictEqual([]);
    });

    it("refuses a scope that does not end in a slash, since two scopes could then share one key", async () => {
        expect.assertions(1);

        const storage = createR2BindingUploadStorage(createFakeR2UploadBucket(), { stateScope: () => "alice" });

        await expect(storage.create({ metadata: { name: "a.bin" }, size: 4 })).rejects.toThrow(/must end in "\/"/u);
    });

    it("refuses an object name under the upload state prefix", async () => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();
        const storage = createR2BindingUploadStorage(bucket, { filename: () => `${STATE_PREFIX}victim.json` });

        await expect(storage.create({ metadata: { name: "a.bin" }, size: 4 })).rejects.toMatchObject({ UploadErrorCode: "InvalidFileName" });
        expect([...bucket.objects.keys()]).toStrictEqual([]);
    });

    it("lets only one of two racing creates for a client-named id through; the other is a 409", async () => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();
        const storage = createR2BindingUploadStorage(bucket);
        const init = { id: "same-upload-id", metadata: { name: "a.bin" }, size: 10 };
        const results = await Promise.allSettled([storage.create(init), storage.create(init)]);

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        expect(results.filter((result) => result.status === "rejected")).toStrictEqual([
            expect.objectContaining({ reason: expect.objectContaining({ UploadErrorCode: "FileConflict" }) }),
        ]);
        expect(stateKeys(bucket)).toStrictEqual([`${STATE_PREFIX}same-upload-id.json`]);
    });

    it("restarts a client-named upload whose stored state is unreadable, and still refuses a readable one", async () => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();
        const storage = createR2BindingUploadStorage(bucket);
        const init = { id: "named-upload", metadata: { name: "a.bin" }, size: 10 };
        const key = `${STATE_PREFIX}named-upload.json`;

        await storage.create(init);

        // A readable state is never replaced.
        await expect(storage.create(init)).rejects.toMatchObject({ UploadErrorCode: "FileConflict" });

        await bucket.put(key, "{not json");

        await expect(storage.create(init)).resolves.toMatchObject({ id: "named-upload" });
        await expect(storage.getMeta("named-upload")).resolves.toMatchObject({ id: "named-upload", bytesWritten: 0 });
        await expect(storage.create(init)).rejects.toMatchObject({ UploadErrorCode: "FileConflict" });
    });

    it("keeps a failed part upload from being stored as an oversized segment; the next PATCH resumes at the last part", async () => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();
        let uploads = 0;
        // The second part upload fails, as an R2 call can.
        const flaky: R2UploadBucket = {
            ...bucket,
            resumeMultipartUpload: (key, multipartUploadId) => {
                const upload = bucket.resumeMultipartUpload(key, multipartUploadId);

                return {
                    ...upload,
                    abort: upload.abort,
                    complete: upload.complete,
                    key: upload.key,
                    uploadId: upload.uploadId,
                    uploadPart: async (partNumber, value) => {
                        uploads += 1;

                        if (uploads === 2) {
                            throw new Error("R2 is unavailable");
                        }

                        return upload.uploadPart(partNumber, value);
                    },
                };
            },
        };
        const driver = tusDriver(handlerOver(flaky));
        const bytes = pattern(2 * R2_PART_SIZE + 100);
        const location = await driver.create(bytes.byteLength);
        const failed = await driver.patch(location, 0, bytes);

        expect(failed.status).toBeGreaterThanOrEqual(500);

        // The state stopped at the part it recorded, unlocked, with nothing waiting.
        const state = readState(bucket, location);

        expect(state.file.bytesWritten).toBe(R2_PART_SIZE);
        expect(state.upload.lock).toBeUndefined();
        expect(state.upload.segments).toStrictEqual([]);

        for (const key of stateKeys(bucket)) {
            expect(bucket.objects.get(key)?.bytes.byteLength ?? 0).toBeLessThan(R2_PART_SIZE);
        }

        await expect(offsetOf(driver.head(location))).resolves.toBe(String(R2_PART_SIZE));

        await sendChunks(driver, location, bytes, 2 * R2_PART_SIZE, R2_PART_SIZE);

        expect(sameBytes(storedObject(bucket, location)?.bytes, bytes)).toBe(true);
        expect(bucket.partSizes).toStrictEqual([[R2_PART_SIZE, R2_PART_SIZE, 100]]);
    });

    it("buffers a small finished file in get(), streams any size from getStream(), and refuses a large get() (413)", async () => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();
        const storage = createR2BindingUploadStorage(bucket);
        const small = await storage.create({ id: "small-file", metadata: { name: "s.bin" }, size: 4 });

        await storage.write({ body: new Blob([pattern(4)]).stream() as never, contentLength: 4, id: small.id, start: 0 });

        const read = await storage.get({ id: small.id });

        expect(sameBytes(read.content, pattern(4))).toBe(true);

        // A finished upload of 33 MiB: stored directly, its state marked complete.
        const size = 33 * 1024 * 1024;
        const large = await storage.create({ id: "large-file", metadata: { name: "l.bin" }, size });
        const stateKey = `${STATE_PREFIX}${large.id}.json`;
        const state = JSON.parse(new TextDecoder().decode(bucket.objects.get(stateKey)?.bytes)) as { file: Record<string, unknown> };

        state.file.bytesWritten = size;
        state.file.status = "completed";
        await bucket.put(stateKey, JSON.stringify(state));
        await bucket.put(large.name, new Uint8Array(size).fill(9));

        await expect(storage.get({ id: large.id })).rejects.toMatchObject({ UploadErrorCode: "RequestEntityTooLarge" });

        const { size: streamedSize, stream } = await storage.getStream({ id: large.id });
        let received = 0;

        for await (const chunk of stream) {
            received += (chunk as Uint8Array).byteLength;
        }

        expect(streamedSize).toBe(size);
        expect(received).toBe(size);
    });
});

describe("chunked REST over the R2 binding", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    const chunkedHandlerOver = (bucket: R2UploadBucket): Handler =>
        createUploadHandler({ protocol: "chunked-rest", silent: true, storage: createR2BindingUploadStorage(bucket) });

    /** The stored object of a chunked-REST upload, keyed by its id. */
    const storedUpload = (bucket: ReturnType<typeof createFakeR2UploadBucket>, location: string) => bucket.objects.get(uploadId(location));

    it("stores the chunk list of an upload sent in many small chunks as one range", async () => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();
        const driver = chunkedRest(chunkedHandlerOver(bucket));
        const total = 200;
        const bytes = pattern(total);
        const location = await driver.create(total);

        for (let offset = 0; offset < total - 1; offset += 1) {
            // eslint-disable-next-line no-await-in-loop -- chunks are sent in order
            await expect(driver.patch(location, offset, bytes.slice(offset, offset + 1))).resolves.toHaveProperty("status", 202);
        }

        // Upstream merges the chunk list into ranges, so the state object stays small however many chunks arrive.
        const { file } = readState(bucket, uploadId(location)) as unknown as { file: { metadata: Record<string, unknown> } };

        expect(file.metadata).toMatchObject({ _chunks: [{ length: total - 1, offset: 0 }] });
        await expect(driver.patch(location, total - 1, bytes.slice(total - 1))).resolves.toHaveProperty("status", 200);
        expect(sameBytes(storedUpload(bucket, location)?.bytes, bytes)).toBe(true);
    });

    it("uploads in-order chunks across a part boundary and reports the upload complete", async () => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();
        const driver = chunkedRest(chunkedHandlerOver(bucket));
        const total = R2_PART_SIZE + 1_234_567;
        const bytes = pattern(total);
        const location = await driver.create(total, "video/mp4");
        const chunkSize = 2_000_003;

        for (let offset = 0; offset < total; offset += chunkSize) {
            const end = Math.min(offset + chunkSize, total);
            // eslint-disable-next-line no-await-in-loop -- chunks are sent in order
            const response = await driver.patch(location, offset, bytes.slice(offset, end));

            expect(response.status).toBe(end === total ? 200 : 202);
            expect(response.headers.get("x-upload-offset")).toBe(String(end));
            expect(response.headers.get("x-upload-complete")).toBe(end === total ? "true" : "false");
        }

        const object = storedUpload(bucket, location);

        expect(sameBytes(object?.bytes, bytes)).toBe(true);
        expect(object?.contentType).toBe("video/mp4");
        expect(bucket.partSizes).toStrictEqual([[R2_PART_SIZE, 1_234_567]]);

        const head = await driver.head(location);

        expect(head.status).toBe(200);
        expect(head.headers.get("x-upload-complete")).toBe("true");
    });

    it("refuses an out-of-order chunk with 409 and never reports the upload complete before every byte is stored", async () => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();
        const driver = chunkedRest(chunkedHandlerOver(bucket));
        const bytes = pattern(10);
        const location = await driver.create(10);

        // The second half first: the provider streams in order and cannot take it.
        const ahead = await driver.patch(location, 5, bytes.slice(5));

        expect(ahead.status).toBe(409);
        await expect(ahead.json()).resolves.toMatchObject({ error: { code: "FileConflict" } });
        expect(storedUpload(bucket, location)).toBeUndefined();

        // The first half: stored, and the refused chunk counts for nothing.
        const first = await driver.patch(location, 0, bytes.slice(0, 5));

        expect(first.status).toBe(202);
        expect(first.headers.get("x-upload-offset")).toBe("5");
        expect(first.headers.get("x-upload-complete")).toBe("false");

        const midway = await driver.head(location);

        expect(midway.headers.get("x-upload-complete")).toBe("false");
        expect(midway.headers.get("x-upload-offset")).toBe("5");
        expect(storedUpload(bucket, location)).toBeUndefined();

        // Resent in order, the second half finishes the upload.
        const second = await driver.patch(location, 5, bytes.slice(5));

        expect(second.status).toBe(200);
        expect(second.headers.get("x-upload-complete")).toBe("true");
        expect(sameBytes(storedUpload(bucket, location)?.bytes, bytes)).toBe(true);
    });

    it("refuses a chunk that overlaps bytes already stored (409) without claiming the overlap", async () => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();
        const driver = chunkedRest(chunkedHandlerOver(bucket));
        const bytes = pattern(10);
        const location = await driver.create(10);

        await expect(driver.patch(location, 0, bytes.slice(0, 5))).resolves.toHaveProperty("status", 202);
        // Starts inside the stored prefix and runs to the end.
        await expect(driver.patch(location, 3, bytes.slice(3))).resolves.toHaveProperty("status", 409);

        const head = await driver.head(location);

        expect(head.headers.get("x-upload-complete")).toBe("false");
        expect(head.headers.get("x-upload-offset")).toBe("5");
        expect(storedUpload(bucket, location)).toBeUndefined();
    });

    it("refuses a second PATCH while another one for the same upload is still streaming (409), and stores nothing corrupt", async () => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();
        const driver = chunkedRest(chunkedHandlerOver(bucket));
        const bytes = pattern(1000);
        const location = await driver.create(1000);
        const streaming = pausedBody(bytes.slice(0, 200), bytes.slice(200, 500));
        const inFlight = driver.patch(location, 0, streaming.body, 500);

        await vi.waitFor(() => {
            expect(streaming.pulled()).toBe(1);
        });

        // Same offset while the first holds the upload's lease.
        const concurrent = await driver.patch(location, 0, bytes.slice(0, 500));

        expect(concurrent.status).toBe(409);

        streaming.release();

        const first = await inFlight;

        expect(first.status).toBe(202);
        expect(first.headers.get("x-upload-offset")).toBe("500");

        const rest = await driver.patch(location, 500, bytes.slice(500));

        expect(rest.status).toBe(200);
        expect(sameBytes(storedUpload(bucket, location)?.bytes, bytes)).toBe(true);
    });

    it("keeps the bytes of a chunk cut off mid-body, and completes after the client resumes from HEAD", async () => {
        expect.hasAssertions();

        const bucket = createFakeR2UploadBucket();
        const driver = chunkedRest(chunkedHandlerOver(bucket));
        const total = R2_PART_SIZE + 1_000_000;
        const bytes = pattern(total);
        const location = await driver.create(total);
        const cutAt = R2_PART_SIZE + 256 * 1024;
        const piece = 64 * 1024;
        let sent = 0;
        // Arrives the way a connection delivers it: in small pieces, then a reset.
        const droppingBody = new ReadableStream<Uint8Array>({
            async pull(controller) {
                await new Promise((resolve) => {
                    setTimeout(resolve, 0);
                });

                if (sent >= cutAt) {
                    controller.error(new Error("connection reset"));

                    return;
                }

                controller.enqueue(bytes.slice(sent, sent + piece));
                sent += piece;
            },
        });

        // Declares the whole file as one chunk, then drops past the first part.
        const dropped = await driver.patch(location, 0, droppingBody, total);

        expect(dropped.status).toBeGreaterThanOrEqual(400);

        // The provider keeps what it consumed before the reset: at least the
        // first whole part, never more than arrived.
        const resumeAt = await driver.head(location);
        const received = Number(resumeAt.headers.get("x-upload-offset"));

        expect(received).toBeGreaterThanOrEqual(R2_PART_SIZE);
        expect(received).toBeLessThanOrEqual(cutAt);
        expect(resumeAt.headers.get("x-upload-complete")).toBe("false");

        const rest = await driver.patch(location, received, bytes.slice(received));

        expect(rest.status).toBe(200);
        expect(rest.headers.get("x-upload-complete")).toBe("true");
        expect(sameBytes(storedUpload(bucket, location)?.bytes, bytes)).toBe(true);

        const head = await driver.head(location);

        expect(head.headers.get("x-upload-complete")).toBe("true");
    });

    it("reports the stored prefix as X-Upload-Offset, and the upload complete once every byte is stored", async () => {
        expect.hasAssertions();

        // The provider declares `sequentialWrites`, so upstream takes the
        // offset and completion from its `bytesWritten`, not from the chunk list.
        const driver = chunkedRest(chunkedHandlerOver(createFakeR2UploadBucket()));
        const bytes = pattern(15);
        const location = await driver.create(15);
        const progress = (response: Response): [string | null, string | null] => [
            response.headers.get("x-upload-offset"),
            response.headers.get("x-upload-complete"),
        ];

        expect(progress(await driver.patch(location, 0, bytes.slice(0, 5)))).toStrictEqual(["5", "false"]);
        expect(progress(await driver.patch(location, 5, bytes.slice(5, 10)))).toStrictEqual(["10", "false"]);
        expect(progress(await driver.head(location))).toStrictEqual(["10", "false"]);
        expect(progress(await driver.patch(location, 10, bytes.slice(10)))).toStrictEqual(["15", "true"]);
        expect(progress(await driver.head(location))).toStrictEqual(["15", "true"]);
    });

    describe("the bundled chunked-REST client (@visulima/storage-client)", () => {
        const clientOver = (bucket: ReturnType<typeof createFakeR2UploadBucket>, chunkSize: number) => {
            const route = routedFetch(chunkedHandlerOver(bucket));

            vi.stubGlobal("fetch", route.fetch);

            return { adapter: createChunkedRestAdapter({ chunkSize, endpoint: ENDPOINT, retry: false }), requests: route.requests };
        };

        it("completes a one-chunk upload without ever sending a GET (the route is write-only)", async () => {
            expect.hasAssertions();

            const bucket = createFakeR2UploadBucket();
            const bytes = pattern(300_001);
            const { adapter, requests } = clientOver(bucket, bytes.byteLength);
            const result = await adapter.upload(new File([bytes], "one.bin", { type: "application/octet-stream" }));

            expect(result.bytesWritten).toBe(bytes.byteLength);
            expect(result.status).toBe("completed");
            expect(sameBytes(bucket.objects.get(result.id)?.bytes, bytes)).toBe(true);
            expect(requests.filter((request) => request.startsWith("GET"))).toStrictEqual([]);
        });

        // The client sends one chunk at a time since storage-client 1.0.8, so its chunks arrive in
        // the order the provider's lease takes them; four in parallel used to race into a 409.
        it("sends a multi-chunk upload, which arrives intact", async () => {
            expect.hasAssertions();

            const bucket = createFakeR2UploadBucket();
            const bytes = pattern(400_000);
            const { adapter } = clientOver(bucket, 100_000);
            const result = await adapter.upload(new File([bytes], "four.bin", { type: "application/octet-stream" }));

            expect(result).toMatchObject({ status: "completed" });
            expect(sameBytes(bucket.objects.get(result.id)?.bytes, bytes)).toBe(true);
        });

        it("resumes an upload whose chunks are all stored, and the client resolves it completed", async () => {
            expect.hasAssertions();

            const bucket = createFakeR2UploadBucket();
            const bytes = pattern(10);
            const driver = chunkedRest(chunkedHandlerOver(bucket));
            const location = await driver.create(10);

            await expect(driver.patch(location, 0, bytes)).resolves.toHaveProperty("status", 200);

            const route = routedFetch(chunkedHandlerOver(bucket));

            vi.stubGlobal("fetch", route.fetch);

            const resumeFrom = {
                addEntry: async () => undefined,
                findEntry: async () => {
                    return {
                        createdAt: Date.now(),
                        endpoint: ENDPOINT,
                        fingerprint: "f",
                        protocol: "chunked-rest" as const,
                        size: 10,
                        uploadUrl: uploadId(location),
                    };
                },
                removeEntry: async () => undefined,
            };
            const adapter = createChunkedRestAdapter({ chunkSize: 10, endpoint: ENDPOINT, retry: false, urlStorage: resumeFrom as never });
            const put = vi.spyOn(bucket, "put");
            // Different bytes from the stored ones, so a write would show.
            const other = pattern(10).map((byte) => 255 - byte);
            const result = await adapter.upload(new File([other], "done.bin", { type: "application/octet-stream" }));

            expect(result).toMatchObject({ bytesWritten: 10, id: uploadId(location), status: "completed" });

            // `HEAD` reports the whole file received and complete, so the
            // client sends no chunk; its `/metadata` read gets the route's 405.
            const head = await driver.head(location);

            expect(JSON.parse(head.headers.get("x-received-chunks") ?? "null")).toStrictEqual([{ length: 10, offset: 0 }]);
            expect(route.requests.filter((request) => request.startsWith("PATCH"))).toStrictEqual([]);
            expect(route.requests.filter((request) => request.startsWith("GET"))).toStrictEqual([`GET /upload/${uploadId(location)}/metadata`]);
            expect(put).not.toHaveBeenCalled();
            expect(sameBytes(bucket.objects.get(uploadId(location))?.bytes, bytes)).toBe(true);
        });
    });
});
