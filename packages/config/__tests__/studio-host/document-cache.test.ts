import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import createStudioDocumentCache from "../../src/studio-host/document-cache";

describe(createStudioDocumentCache, () => {
    let root: string;

    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), "lunora-document-cache-"));
    });

    afterEach(() => {
        rmSync(root, { force: true, recursive: true });
    });

    it("renders once while .dev.vars is unchanged", async () => {
        expect.assertions(2);

        writeFileSync(join(root, ".dev.vars"), "LUNORA_ADMIN_TOKEN=one\n");

        let renders = 0;
        const current = createStudioDocumentCache(root, async () => {
            renders += 1;

            return `doc-${String(renders)}`;
        });

        await current();
        await current();

        await expect(current()).resolves.toBe("doc-1");
        expect(renders).toBe(1);
    });

    it("re-renders once .dev.vars is created", async () => {
        expect.assertions(2);

        let renders = 0;
        const current = createStudioDocumentCache(root, async () => {
            renders += 1;

            return `doc-${String(renders)}`;
        });

        await expect(current()).resolves.toBe("doc-1");

        writeFileSync(join(root, ".dev.vars"), "LUNORA_ADMIN_TOKEN=one\n");

        await expect(current()).resolves.toBe("doc-2");
    });

    it("stamps before rendering, so a write made during the render is picked up on the next call", async () => {
        expect.assertions(2);

        const path = join(root, ".dev.vars");

        writeFileSync(path, "LUNORA_ADMIN_TOKEN=one\n");

        let renders = 0;
        const current = createStudioDocumentCache(root, async () => {
            renders += 1;

            // A rotation landing after the stamp was taken; appending changes the size, so the stamp moves whatever the ctime resolution.
            if (renders === 1) {
                appendFileSync(path, "LUNORA_ADMIN_TOKEN=two\n");
            }

            return `doc-${String(renders)}`;
        });

        await expect(current()).resolves.toBe("doc-1");
        await expect(current()).resolves.toBe("doc-2");
    });

    it("shares one render between requests that arrive while it runs", async () => {
        expect.assertions(2);

        let renders = 0;
        const current = createStudioDocumentCache(root, async () => {
            renders += 1;

            return `doc-${String(renders)}`;
        });

        await expect(Promise.all([current(), current()])).resolves.toStrictEqual(["doc-1", "doc-1"]);
        expect(renders).toBe(1);
    });

    it("renders again after a render that failed", async () => {
        expect.assertions(2);

        let renders = 0;
        const current = createStudioDocumentCache(root, async () => {
            renders += 1;

            if (renders === 1) {
                throw new Error("token unreadable");
            }

            return `doc-${String(renders)}`;
        });

        await expect(current()).rejects.toThrow("token unreadable");
        await expect(current()).resolves.toBe("doc-2");
    });

    it("answers a renderer that throws before returning its promise with a rejection", async () => {
        expect.assertions(2);

        let renders = 0;
        const current = createStudioDocumentCache(root, () => {
            renders += 1;

            if (renders === 1) {
                throw new Error("token unreadable");
            }

            return Promise.resolve(`doc-${String(renders)}`);
        });

        await expect(current()).rejects.toThrow("token unreadable");
        await expect(current()).resolves.toBe("doc-2");
    });

    it("reports a failed render to the logger once, however many requests shared it", async () => {
        expect.assertions(1);

        const warnOnce = vi.fn<(message: string) => void>();
        const current = createStudioDocumentCache(
            root,
            async () => {
                throw new Error("token unreadable");
            },
            { warnOnce },
        );

        await Promise.allSettled([current(), current()]);

        expect(warnOnce.mock.calls).toStrictEqual([["[lunora] studio document failed to render: token unreadable"]]);
    });
});
