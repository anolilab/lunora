import { existsSync, lstatSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ensureDevWorkerEnv } from "../src/dev-worker-env";

/**
 * `lunora env set` (or an editor) can save the dev-vars file after the startup helper read it and before the helper
 * replaces it. The replacement is the whole file, so the helper has to look again right before writing, or a credential
 * saved in between is silently dropped. The doubled `readFileSync` plays that other writer: it saves a new credential
 * when the helper reads the file for the Nth time.
 */
const concurrent = vi.hoisted(() => {
    return { onRead: undefined as undefined | ((count: number) => void), reads: 0, target: "" };
});

vi.mock(import("node:fs"), async (importOriginal) => {
    const original = await importOriginal();
    const watchedRead = ((path: Parameters<typeof original.readFileSync>[0], options?: Parameters<typeof original.readFileSync>[1]) => {
        if (String(path) === concurrent.target) {
            concurrent.reads += 1;
            concurrent.onRead?.(concurrent.reads);
        }

        return original.readFileSync(path, options as never);
    }) as typeof original.readFileSync;

    return { ...original, default: { ...original, readFileSync: watchedRead }, readFileSync: watchedRead };
});

/** Short literals, so the secret scanner has nothing to flag. */
const SAVED_KEY = "NEW_CREDENTIAL";
const SAVED_LINE = `${SAVED_KEY}=kept\n`;
const BASE_LINE = "LUNORA_ADMIN_TOKEN=abc\n";

describe("ensureDevWorkerEnv while another writer saves the file", () => {
    let root: string;
    const info = vi.fn<(message: string) => void>();

    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), "lunora-dev-worker-env-race-"));
        concurrent.target = join(root, ".dev.vars");
        concurrent.reads = 0;
        concurrent.onRead = undefined;
        info.mockClear();
        vi.stubEnv("CLOUDFLARE_ENV", "");
        writeFileSync(concurrent.target, BASE_LINE);
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        rmSync(root, { force: true, recursive: true });
    });

    it("keeps a credential saved between the helper's first read and its write", () => {
        expect.assertions(3);

        // The helper's second read is the one right before the write: the other writer saves just before it.
        concurrent.onRead = (count) => {
            if (count === 2) {
                writeFileSync(concurrent.target, BASE_LINE + SAVED_LINE);
            }
        };

        ensureDevWorkerEnv(root, info);

        const written = readFileSync(concurrent.target, "utf8");

        expect(written).toContain(SAVED_LINE.trim());
        expect(written).toMatch(/^WORKER_ENV="?development"?$/mu);
        expect(info).toHaveBeenCalledWith(expect.stringContaining("so the dev worker runs in development mode"));
    });

    it("leaves a file that keeps changing alone, rather than overwriting any version of it", () => {
        expect.assertions(3);

        concurrent.onRead = (count) => {
            writeFileSync(concurrent.target, `${BASE_LINE}CHANGE_${String(count)}=x\n`);
        };

        ensureDevWorkerEnv(root, info);

        expect(readFileSync(concurrent.target, "utf8")).not.toMatch(/WORKER_ENV/u);
        expect(info).toHaveBeenCalledTimes(1);
        expect(info).toHaveBeenCalledWith(expect.stringContaining("kept changing"));
    });

    it("never replaces a file that became a link between the reads, and leaves the link and its target intact", () => {
        expect.assertions(4);

        const other = join(root, "shared.vars");

        writeFileSync(other, BASE_LINE);

        // The second inspection is the one right before the write: the file has become a link to another file by then.
        concurrent.onRead = (count) => {
            if (count === 2) {
                rmSync(concurrent.target);
                symlinkSync(other, concurrent.target);
            }
        };

        ensureDevWorkerEnv(root, info);

        expect(lstatSync(concurrent.target).isSymbolicLink()).toBe(true);
        expect(readFileSync(other, "utf8")).toBe(BASE_LINE);
        expect(info).toHaveBeenCalledTimes(1);
        expect(info).toHaveBeenCalledWith(expect.stringContaining("is a link to another file"));
    });

    it("says the file changed, not that it is a link, when an editor replaced it with another regular file mid-look, and writes nothing", () => {
        expect.assertions(5);

        const replacement = `${BASE_LINE}EDITED=by-an-editor\n`;

        // The replacement is created while the old file still exists, so it has a different inode, then moved over it:
        // exactly what an editor's "safe write" does between the helper's two looks.
        concurrent.onRead = (count) => {
            if (count === 2) {
                writeFileSync(`${concurrent.target}.tmp`, replacement);
                renameSync(`${concurrent.target}.tmp`, concurrent.target);
            }
        };

        ensureDevWorkerEnv(root, info);

        expect(readFileSync(concurrent.target, "utf8")).toBe(replacement);
        expect(lstatSync(concurrent.target).isSymbolicLink()).toBe(false);
        expect(info).toHaveBeenCalledTimes(1);
        expect(info).toHaveBeenCalledWith(expect.stringContaining("changed while it was being looked at"));
        expect(info).not.toHaveBeenCalledWith(expect.stringContaining("link"));
    });

    it("skips the marker, without throwing or recreating the file, when the file is removed after the first read", () => {
        expect.assertions(3);

        concurrent.onRead = (count) => {
            if (count === 2) {
                rmSync(concurrent.target);
            }
        };

        expect(() => {
            ensureDevWorkerEnv(root, info);
        }).not.toThrow();
        expect(existsSync(concurrent.target)).toBe(false);
        expect(info).not.toHaveBeenCalled();
    });

    it("writes straight away when nothing else touches the file", () => {
        expect.assertions(1);

        ensureDevWorkerEnv(root, info);

        expect(readFileSync(concurrent.target, "utf8")).toMatch(/^WORKER_ENV="?development"?$/mu);
    });
});
