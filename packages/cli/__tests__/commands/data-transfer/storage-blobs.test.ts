/**
 * `listStorageObjects` — the cursored walk behind the import/backup idempotency
 * pre-flight. The paging itself is `shared/collect-pages.ts`; what is local here
 * is the adapter that renames the storage route's `objects` array to the walker's
 * `records`, which a silent typo would turn into "nothing is stored yet" and a
 * full re-upload of every blob.
 */
import { describe, expect, it, vi } from "vitest";

import type { StreamingFetchLike } from "../../../src/commands/data-transfer/shared";
import type { BlobUploadContext } from "../../../src/commands/data-transfer/storage-blobs";
import { listStorageObjects, uploadStorageBlob } from "../../../src/commands/data-transfer/storage-blobs";
import type { Logger } from "../../../src/util/logger";
import { HOSTILE_BODY, HOSTILE_BODY_INERT, TERMINAL_CONTROL } from "../../helpers/terminal-control";

const silentLogger: Logger = { error: () => {}, info: () => {}, success: () => {}, warn: () => {} };

const jsonResponse = (body: unknown): Response => Response.json(body, { headers: { "content-type": "application/json" }, status: 200 });

describe("listStorageObjects", () => {
    it("walks every page and returns the objects from all of them", async () => {
        expect.assertions(3);

        const fetchImpl = vi.fn<StreamingFetchLike>(async (input) =>
            input.includes("cursor=")
                ? jsonResponse({ objects: [{ key: "b" }], truncated: false })
                : jsonResponse({ cursor: "c1", objects: [{ key: "a" }], truncated: true }),
        );

        const context: BlobUploadContext = { baseUrl: "https://app.example", fetchImpl, token: "tkn" };

        await expect(listStorageObjects(context, "blobs/")).resolves.toStrictEqual([{ key: "a" }, { key: "b" }]);
        expect(fetchImpl).toHaveBeenCalledTimes(2);
        expect(String(fetchImpl.mock.calls[1]?.[0])).toContain("&cursor=c1");
    });

    it("throws on a failed page instead of returning a short list", async () => {
        expect.assertions(1);

        const context: BlobUploadContext = {
            baseUrl: "https://app.example",
            fetchImpl: async () => new Response("nope", { status: 500 }),
            token: "tkn",
        };

        await expect(listStorageObjects(context, "blobs/")).rejects.toThrow("storage list failed (HTTP 500)");
    });

    it("strips terminal control sequences from the worker's error body", async () => {
        expect.assertions(2);

        const context: BlobUploadContext = {
            baseUrl: "https://app.example",
            fetchImpl: async () => new Response(HOSTILE_BODY, { status: 500 }),
            token: "tkn",
        };
        const message = await listStorageObjects(context, "blobs/").then(
            () => "",
            (error_: unknown) => (error_ as Error).message,
        );

        expect(message).not.toMatch(TERMINAL_CONTROL);
        expect(message).toContain(HOSTILE_BODY_INERT);
    });

    it("fails a list answer that is not JSON without quoting the body", async () => {
        expect.assertions(1);

        const context: BlobUploadContext = { baseUrl: "https://app.example", fetchImpl: async () => new Response(HOSTILE_BODY, { status: 200 }), token: "tkn" };

        await expect(listStorageObjects(context, "blobs/")).rejects.toThrow(/^storage list is not JSON$/u);
    });

    it("strips terminal control sequences from the checksum a mismatched upload answer reports", async () => {
        expect.assertions(2);

        const context: BlobUploadContext = {
            baseUrl: "https://app.example",
            fetchImpl: async () => Response.json({ sha256: HOSTILE_BODY }),
            token: "tkn",
        };
        const message = await uploadStorageBlob(context, "blobs/a", Buffer.from("ab"), { id: "a", sha256: "f".repeat(64), size: 2 }, silentLogger).then(
            () => "",
            (error_: unknown) => (error_ as Error).message,
        );

        expect(message).not.toMatch(TERMINAL_CONTROL);
        expect(message).toBe(`blob upload verification failed: expected ${"f".repeat(64)}, got ${HOSTILE_BODY_INERT}`);
    });
});
