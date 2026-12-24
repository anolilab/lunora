import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { appendFileInside, assertNoSymlinkInside, writeFileInside, writeRootFor } from "../../src/util/no-follow-write";

let root: string;
let outside: string;
let victim: string;

describe("no-follow writes", () => {
    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), "lunora-no-follow-root-"));
        outside = mkdtempSync(join(tmpdir(), "lunora-no-follow-outside-"));
        victim = join(outside, "victim");
        writeFileSync(victim, "keep\n", "utf8");
    });

    afterEach(() => {
        rmSync(root, { force: true, recursive: true });
        rmSync(outside, { force: true, recursive: true });
    });

    it("creates missing parents and writes a regular file", () => {
        expect.assertions(1);

        writeFileInside(root, join(root, "a", "b", "file.json"), "{}\n");

        expect(readFileSync(join(root, "a", "b", "file.json"), "utf8")).toBe("{}\n");
    });

    it("overwrites an existing regular file and appends to one", async () => {
        expect.assertions(1);

        writeFileInside(root, "log.ndjson", "one\n");
        await appendFileInside(root, "log.ndjson", "two\n");

        expect(readFileSync(join(root, "log.ndjson"), "utf8")).toBe("one\ntwo\n");
    });

    it("refuses a file that is a symlink, for a write and for an append", async () => {
        expect.assertions(3);

        symlinkSync(victim, join(root, "file.json"));

        expect(() => {
            writeFileInside(root, "file.json", "x");
        }).toThrow("file.json is a symlink");
        await expect(appendFileInside(root, "file.json", "x")).rejects.toThrow("file.json is a symlink");
        expect(readFileSync(victim, "utf8")).toBe("keep\n");
    });

    it("refuses a dangling symlink, which would create its target", () => {
        expect.assertions(2);

        symlinkSync(join(outside, "created"), join(root, "file.json"));

        expect(() => {
            writeFileInside(root, "file.json", "x");
        }).toThrow("is a symlink");
        expect(existsSync(join(outside, "created"))).toBe(false);
    });

    it("refuses a parent directory that is a symlink, however deep", () => {
        expect.assertions(2);

        mkdirSync(join(root, "sdk"), { recursive: true });
        symlinkSync(outside, join(root, "sdk", "python"), "dir");

        expect(() => {
            writeFileInside(root, join("sdk", "python", "pkg", "api.py"), "x");
        }).toThrow("sdk/python is a symlink");
        expect(readdirSync(outside)).toStrictEqual(["victim"]);
    });

    it("refuses a path that leaves the root lexically", () => {
        expect.assertions(2);

        expect(() => assertNoSymlinkInside(root, join("..", "elsewhere"))).toThrow("is not inside");
        expect(() => assertNoSymlinkInside(root, root)).toThrow("is not inside");
    });

    it("roots a directory inside the project at the project, and one outside at itself", () => {
        expect.assertions(3);

        expect(writeRootFor(root, join("sdk", "python"))).toBe(root);
        expect(writeRootFor(root, join(outside, "out"))).toBe(join(outside, "out"));
        // Resolved before comparing, so `..` cannot make an outside path look inside.
        expect(writeRootFor(root, join(root, "..", "sibling"))).toBe(resolve(root, "..", "sibling"));
    });

    it("trusts the root itself when it sits behind a symlink", () => {
        expect.assertions(1);

        const linkedRoot = join(outside, "linked-root");

        symlinkSync(root, linkedRoot, "dir");
        writeFileInside(linkedRoot, "file.json", "ok\n");

        expect(readFileSync(join(root, "file.json"), "utf8")).toBe("ok\n");
    });
});
