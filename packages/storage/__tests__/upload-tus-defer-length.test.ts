/**
 * `maxFileSize` is enforced on the size a TUS request declares. A create with
 * `Upload-Defer-Length` declares none, and each later `PATCH` only its own
 * chunk, so such an upload could grow past the cap one chunk at a time. The
 * route refuses the header over every provider.
 */
import { MemoryStorage } from "@visulima/storage/provider/memory";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createR2BindingUploadStorage } from "../src/r2-binding-upload-storage";
import { createR2UploadStorage } from "../src/r2-s3-upload-storage";
import type { UploadStorage } from "../src/upload-handler";
import { createUploadHandler } from "../src/upload-handler";
import { createFakeR2S3 } from "./fake-r2-s3";
import { createFakeR2UploadBucket } from "./fake-r2-upload-bucket";
import { TUS_ENDPOINT, tusDriver } from "./tus-driver";

const CAP = 16;
const CHUNK = 12;

const PROVIDERS: [name: string, storage: () => UploadStorage][] = [
    ["MemoryStorage", () => new MemoryStorage({ path: "/upload" })],
    ["createR2BindingUploadStorage", () => createR2BindingUploadStorage(createFakeR2UploadBucket())],
    [
        "createR2UploadStorage",
        () => {
            vi.stubGlobal("fetch", createFakeR2S3("uploads").fetch);

            return createR2UploadStorage({ accessKeyId: "id", accountId: "acct", bucket: "uploads", path: "/upload", secretAccessKey: "secret" });
        },
    ],
];

describe.each(PROVIDERS)("a TUS upload's declared length over %s", (_name, makeStorage) => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("stores an upload that declares its Upload-Length within maxFileSize", async () => {
        expect.hasAssertions();

        const tus = tusDriver(createUploadHandler({ maxFileSize: CAP, silent: true, storage: makeStorage() }));
        const location = await tus.create(CHUNK);
        const response = await tus.patch(location, 0, new Uint8Array(CHUNK).fill(65));

        expect(response.status).toBe(204);
        expect(response.headers.get("upload-offset")).toBe(String(CHUNK));
    });

    it("refuses a create with Upload-Defer-Length (400) before a gate that admits everyone", async () => {
        expect.hasAssertions();

        const authorize = vi.fn<() => boolean>(() => true);
        const route = createUploadHandler({ authorize, maxFileSize: CAP, storage: makeStorage() });
        const created = await route.fetch(new Request(TUS_ENDPOINT, { headers: { "Tus-Resumable": "1.0.0", "Upload-Defer-Length": "1" }, method: "POST" }));

        expect(created.status).toBe(400);
        expect(created.headers.get("tus-resumable")).toBe("1.0.0");
        expect(created.headers.has("location")).toBe(false);
        await expect(created.json()).resolves.toMatchObject({ error: { message: expect.stringMatching(/Upload-Defer-Length/) } });
        expect(authorize).not.toHaveBeenCalled();
    });

    it("does not offer creation-defer-length on OPTIONS", async () => {
        expect.hasAssertions();

        const route = createUploadHandler({ maxFileSize: CAP, silent: true, storage: makeStorage() });
        const response = await route.fetch(new Request(TUS_ENDPOINT, { method: "OPTIONS" }));
        const extensions = (response.headers.get("tus-extension") ?? "").split(",").map((extension) => extension.trim());

        expect(extensions).toContain("creation");
        expect(extensions).not.toContain("creation-defer-length");
    });
});
