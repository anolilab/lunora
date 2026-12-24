/**
 * `lunora registry status` / `remove`: the way out after `add`. Runs a real `add`
 * against a temp registry, then asserts what `remove` deletes, what it refuses
 * and what it reports as left behind. Nothing may be deleted on a refusal.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { runAddCommand, runRegistryRemoveCommand, runRegistryStatusCommand } from "../../src/commands/registry/index";
import type { Logger } from "../../src/util/logger";
import { hashContent } from "../../src/util/registry-lock";

let registryRoot: string;
let workdir: string;
let lines: string[];

const logger = (): Logger => {
    const collect = (message: string): void => {
        lines.push(message);
    };

    return { error: collect, info: collect, success: collect, warn: collect };
};

/** A lock item record declaring `files` and nothing else. */
const recordOf = (files: string[]) => {
    return { bindings: [], deps: [], entrypointReexports: [], envVars: [], files, pnpmDeniedBuilds: [], requires: [] };
};

interface ItemSpec {
    files: Record<string, string>;
    manifest?: Record<string, unknown>;
    schema?: string;
}

/** Write one item into the temp registry; `files` maps destination path → content. */
const defineItem = (name: string, { files, manifest = {}, schema }: ItemSpec): void => {
    const directory = join(registryRoot, name);

    mkdirSync(directory, { recursive: true });

    const entries = Object.entries(files).map(([to, content], index) => {
        writeFileSync(join(directory, `file${String(index)}.ts`), content, "utf8");

        return { from: `file${String(index)}.ts`, merge: "create-or-skip", to };
    });

    if (schema !== undefined) {
        writeFileSync(join(directory, "schema.ts"), schema, "utf8");
        entries.push({ from: "schema.ts", merge: "schema-extension", to: `lunora/${name}/schema.ts` });
    }

    writeFileSync(join(directory, "registry.json"), JSON.stringify({ ...manifest, files: entries, name }), "utf8");
};

const write = (path: string, content: string): void => {
    mkdirSync(dirname(join(workdir, path)), { recursive: true });
    writeFileSync(join(workdir, path), content, "utf8");
};

const read = (path: string): string => readFileSync(join(workdir, path), "utf8");
const present = (path: string): boolean => existsSync(join(workdir, path));

const LOCK = "lunora/.lunora-registry.json";

const add = async (...names: string[]): Promise<void> => {
    const result = await runAddCommand({ cwd: workdir, from: registryRoot, logger: logger(), names, yes: true });

    expect(result.error).toBeUndefined();
};

const remove = async (names: string[], options: { dryRun?: boolean; force?: boolean } = {}) => {
    lines = [];

    return runRegistryRemoveCommand({ cwd: workdir, logger: logger(), names, ...options });
};

const status = async () => {
    const result = await runRegistryStatusCommand({ cwd: workdir, logger: logger() });

    return Object.fromEntries((result.data?.items ?? []).map((item) => [item.name, Object.fromEntries(item.files.map((file) => [file.path, file.state]))]));
};

describe("lunora registry status / remove", () => {
    beforeEach(() => {
        registryRoot = mkdtempSync(join(tmpdir(), "lunora-reg-"));
        workdir = mkdtempSync(join(tmpdir(), "lunora-proj-"));
        lines = [];
        write("package.json", JSON.stringify({ dependencies: {}, name: "demo" }, undefined, 4));
        write("wrangler.jsonc", `{ "name": "demo" }`);
        mkdirSync(join(workdir, "lunora"), { recursive: true });

        defineItem("foo", { files: { "lunora/foo/a.ts": "export const a = 1;\n", "lunora/foo/b.ts": "export const b = 1;\n" } });
    });

    afterEach(() => {
        rmSync(registryRoot, { force: true, recursive: true });
        rmSync(workdir, { force: true, recursive: true });
    });

    it("reports unchanged, edited and missing files", async () => {
        expect.hasAssertions();

        defineItem("bar", { files: { "lunora/bar/c.ts": "export const c = 1;\n" } });
        await add("foo", "bar");
        write("lunora/foo/a.ts", "export const a = 2;\n");
        rmSync(join(workdir, "lunora/foo/b.ts"));

        await expect(status()).resolves.toStrictEqual({
            bar: { "lunora/bar/c.ts": "unchanged" },
            foo: { "lunora/foo/a.ts": "edited", "lunora/foo/b.ts": "missing" },
        });
    });

    it("removes an item's files, their empty directory and the lock", async () => {
        expect.hasAssertions();

        await add("foo");

        const result = await remove(["foo"]);

        expect(result.code).toBe(0);
        expect(present("lunora/foo")).toBe(false);
        expect(present(LOCK)).toBe(false);
        expect(present("lunora")).toBe(true);
    });

    it("writes nothing under --dry-run", async () => {
        expect.hasAssertions();

        await add("foo");
        const lock = read(LOCK);

        const result = await remove(["foo"], { dryRun: true });

        expect(result.code).toBe(0);
        expect(present("lunora/foo/a.ts")).toBe(true);
        expect(read(LOCK)).toBe(lock);
    });

    it("deletes nothing when any named item has an edited file, unless forced", async () => {
        expect.hasAssertions();

        defineItem("bar", { files: { "lunora/bar/c.ts": "export const c = 1;\n" } });
        await add("foo", "bar");
        write("lunora/bar/c.ts", "export const c = 'mine';\n");
        const lock = read(LOCK);

        const refused = await remove(["foo", "bar"]);

        expect(refused.code).not.toBe(0);
        expect(present("lunora/foo/a.ts")).toBe(true);
        expect(present("lunora/foo/b.ts")).toBe(true);
        expect(present("lunora/bar/c.ts")).toBe(true);
        expect(read(LOCK)).toBe(lock);
        expect(lines.join("\n")).toContain("lunora/bar/c.ts");

        const forced = await remove(["foo", "bar"], { force: true });

        expect(forced.code).toBe(0);
        expect(present("lunora/bar/c.ts")).toBe(false);
    });

    it("refuses an item another installed item requires, even when forced", async () => {
        expect.hasAssertions();

        defineItem("top", { files: { "lunora/top/t.ts": "export const t = 1;\n" }, manifest: { requires: ["foo"] } });
        await add("top");

        const refused = await remove(["foo"], { force: true });

        expect(refused.code).not.toBe(0);
        expect(present("lunora/foo/a.ts")).toBe(true);
        expect(refused.error).toContain("top");

        const both = await remove(["foo", "top"]);

        expect(both.code).toBe(0);
        expect(present("lunora/foo/a.ts")).toBe(false);
    });

    it("keeps a file another installed item declares, even one it never wrote", async () => {
        expect.hasAssertions();

        // `two` declares the shared path with other content, so `add` skips it as
        // untracked and records no hash for it under `two`.
        defineItem("one", { files: { "lunora/ui/core.ts": "export const v = 1;\n", "lunora/ui/one.ts": "export const one = 1;\n" } });
        defineItem("two", { files: { "lunora/ui/core.ts": "export const v = 2;\n" } });
        await add("one");
        await add("two");

        await expect(remove(["one"])).resolves.toMatchObject({ code: 0 });

        expect(present("lunora/ui/core.ts")).toBe(true);
        expect(present("lunora/ui/one.ts")).toBe(false);
        // The provenance moves to the item still using the file, so it stays removable.
        await expect(status()).resolves.toStrictEqual({ two: { "lunora/ui/core.ts": "unchanged" } });

        await expect(remove(["two"])).resolves.toMatchObject({ code: 0 });

        expect(present("lunora/ui/core.ts")).toBe(false);
    });

    it("never deletes a file it did not write", async () => {
        expect.hasAssertions();

        write("lunora/foo/a.ts", "export const handwritten = true;\n");
        await add("foo");

        const result = await remove(["foo"], { force: true });

        expect(result.code).toBe(0);
        expect(read("lunora/foo/a.ts")).toContain("handwritten");
        expect(present("lunora/foo/b.ts")).toBe(false);
    });

    it("reports what it left in shared files without editing them", async () => {
        expect.hasAssertions();

        defineItem("res", {
            files: { "lunora/res/index.ts": "export const r = 1;\n" },
            manifest: {
                bindings: [{ path: ["r2_buckets"], value: [{ binding: "UPLOADS", bucket_name: "uploads" }] }],
                deps: { "left-pad": "1.3.0" },
                envVars: [{ name: "RES_SECRET" }],
            },
            schema: "export const res = { extension: {} };\n",
        });
        await add("res");
        const shared = ["package.json", "wrangler.jsonc", ".dev.vars", "lunora/schema.ts"];
        const before = shared.map((path) => read(path));

        const result = await remove(["res"]);

        expect(result.code).toBe(0);
        expect(shared.map((path) => read(path))).toStrictEqual(before);
        expect(present("lunora/res/index.ts")).toBe(false);
        // schema.ts still imports it, so deleting it would break the build.
        expect(present("lunora/res/schema.ts")).toBe(true);

        const report = result.data?.leftovers.join("\n") ?? "";

        expect(report).toContain("left-pad");
        expect(report).toContain("UPLOADS");
        expect(report).toContain("RES_SECRET");
        expect(report).toContain("lunora:add:res");
        expect(result.data?.kept.map((entry) => entry.path)).toContain("lunora/res/schema.ts");
    });

    it("deletes a schema extension source once lunora/schema.ts no longer imports it", async () => {
        expect.hasAssertions();

        defineItem("res", { files: {}, schema: "export const res = { extension: {} };\n" });
        await add("res");
        write("lunora/schema.ts", "export default {};\n");

        await expect(remove(["res"])).resolves.toMatchObject({ code: 0 });

        expect(present("lunora/res/schema.ts")).toBe(false);
    });

    it("does not report a resource that is already gone", async () => {
        expect.hasAssertions();

        defineItem("res", { files: { "lunora/res/index.ts": "export const r = 1;\n" }, manifest: { deps: { "left-pad": "1.3.0" } } });
        await add("res");
        write("package.json", JSON.stringify({ name: "demo" }));

        const result = await remove(["res"]);

        expect(result.data?.leftovers).toStrictEqual([]);
    });

    it("rejects a name that is not installed, including an inherited object key", async () => {
        expect.hasAssertions();

        await add("foo");

        await expect(remove(["foo", "nope"])).resolves.toMatchObject({ code: 5 });
        await expect(remove(["constructor"])).resolves.toMatchObject({ code: 5 });

        expect(present("lunora/foo/a.ts")).toBe(true);
    });

    it("refuses to remove while a lock entry predates the item record, until re-added", async () => {
        expect.hasAssertions();

        await add("foo");
        const lock = JSON.parse(read(LOCK)) as { items: Record<string, { files: Record<string, string> }> };

        write(LOCK, JSON.stringify({ items: { foo: { files: lock.items.foo?.files } }, version: 1 }));

        const refused = await remove(["foo"], { force: true });

        expect(refused.code).not.toBe(0);
        expect(refused.error).toContain("lunora registry add foo");
        expect(present("lunora/foo/a.ts")).toBe(true);
        await expect(status()).resolves.toStrictEqual({ foo: { "lunora/foo/a.ts": "unchanged", "lunora/foo/b.ts": "unchanged" } });

        await add("foo");

        await expect(remove(["foo"])).resolves.toMatchObject({ code: 0 });
    });

    it.each([
        ["invalid JSON", "<<<<<<< HEAD\n"],
        ["a newer version", JSON.stringify({ items: {}, version: 3 })],
        ["a path outside lunora/", JSON.stringify({ items: { foo: { files: { "../outside.ts": "x" }, manifest: recordOf([]) } }, version: 2 })],
        ["a backslash path", JSON.stringify({ items: { foo: { files: {}, manifest: recordOf([String.raw`lunora\..\outside.ts`]) } }, version: 2 })],
        ["an unsafe item name", JSON.stringify({ items: { "../foo": { files: {} } }, version: 2 })],
    ])("treats a lock with %s as an error, never as empty", async (_label, content) => {
        expect.hasAssertions();

        write(LOCK, content);

        const refused = await remove(["foo"]);
        const failed = await runRegistryStatusCommand({ cwd: workdir, logger: logger() });
        const added = await runAddCommand({ cwd: workdir, from: registryRoot, logger: logger(), names: ["foo"], yes: true });

        expect(refused.code).toBe(2);
        expect(refused.error).toContain(".lunora-registry.json");
        expect(failed.code).toBe(2);
        expect(added.code).not.toBe(0);
        expect(read(LOCK)).toBe(content);
        expect(present("lunora/foo/a.ts")).toBe(false);
    });

    it("refuses to delete through a symlinked directory", async () => {
        expect.hasAssertions();

        await add("foo");
        const outside = mkdtempSync(join(tmpdir(), "lunora-outside-"));

        writeFileSync(join(outside, "a.ts"), "export const a = 1;\n", "utf8");
        writeFileSync(join(outside, "b.ts"), "export const b = 1;\n", "utf8");
        rmSync(join(workdir, "lunora/foo"), { recursive: true });
        symlinkSync(outside, join(workdir, "lunora/foo"));

        const refused = await remove(["foo"], { force: true });

        expect(refused.code).not.toBe(0);
        expect(existsSync(join(outside, "a.ts"))).toBe(true);
        expect(existsSync(join(outside, "b.ts"))).toBe(true);

        rmSync(outside, { force: true, recursive: true });
    });

    it("never deletes lunora/schema.ts or the lock, however the lock spells them", async () => {
        expect.hasAssertions();

        // U+017F folds to "s" on a case-insensitive filesystem, so it names the same file there.
        const claimed = ["lunora/schema.ts", "lunora/\u017Fchema.ts", LOCK];

        write("lunora/schema.ts", "export default {};\n");
        write(LOCK, JSON.stringify({ items: { foo: { files: {}, manifest: recordOf(claimed) } }, version: 2 }));

        const result = await remove(["foo"], { force: true });

        expect(result.code).toBe(0);
        expect(result.data?.deleted).toStrictEqual([]);
        expect(result.data?.kept.map((entry) => entry.reason)).toStrictEqual(["a shared project file", "a shared project file"]);
        expect(present("lunora/schema.ts")).toBe(true);
    });

    it("keeps a file a worker entry imports, whether or not it calls createShardDO", async () => {
        expect.hasAssertions();

        write("wrangler.jsonc", `{ "name": "demo", "main": "./lunora/server.ts" }`);
        await add("foo");
        write("lunora/server.ts", `import { a } from "./foo/a";\n\nexport default defineApp(a);\n`);

        const result = await remove(["foo"]);

        expect(result.code).toBe(0);
        expect(result.data?.kept).toStrictEqual([{ path: "lunora/foo/a.ts", reason: "lunora/server.ts still imports it" }]);
        expect(present("lunora/foo/a.ts")).toBe(true);
        expect(present("lunora/foo/b.ts")).toBe(false);
    });

    it("does not count a commented-out import", async () => {
        expect.hasAssertions();

        await add("foo");
        write("lunora/schema.ts", `// import { a } from "./foo/a";\nexport default {};\n`);

        await expect(remove(["foo"])).resolves.toMatchObject({ code: 0 });

        expect(present("lunora/foo/a.ts")).toBe(false);
    });

    it("keeps what a file kept for another item imports", async () => {
        expect.hasAssertions();

        defineItem("react", { files: { "lunora/ui/core.ts": "export const v = 1;\n" } });
        defineItem("vue", { files: { "lunora/ui/core.ts": "export const v = 1;\n" } });
        await add("react", "vue");
        // A newer `react` splits its core; `vue` was not re-added, so it does not declare the new file.
        defineItem("react", {
            files: { "lunora/ui/core.ts": `export { v } from "./value";\n`, "lunora/ui/value.ts": "export const v = 2;\n" },
        });
        await add("react");

        await expect(remove(["react"])).resolves.toMatchObject({ code: 0 });

        expect(present("lunora/ui/core.ts")).toBe(true);
        expect(present("lunora/ui/value.ts")).toBe(true);
    });

    it("reports the incoming copy a conflicting add left behind", async () => {
        expect.hasAssertions();

        await add("foo");
        write("lunora/foo/a.ts", "export const a = 'mine';\n");
        defineItem("foo", { files: { "lunora/foo/a.ts": "export const a = 2;\n", "lunora/foo/b.ts": "export const b = 1;\n" } });
        await add("foo");

        const result = await remove(["foo"], { force: true });

        expect(result.data?.kept.map((entry) => entry.path)).toStrictEqual(["lunora/foo/a.ts.new"]);
        expect(present("lunora/foo/a.ts.new")).toBe(true);
    });

    it("ignores, rather than rejects, a path outside lunora/ in a record from an older CLI", async () => {
        expect.hasAssertions();

        write("src/ui.ts", "export const ui = 1;\n");
        write(LOCK, JSON.stringify({ items: { old: { files: { "src/ui.ts": hashContent("export const ui = 1;\n") } } }, version: 1 }));
        defineItem("old", { files: { "lunora/old/index.ts": "export const o = 1;\n" } });

        await add("old");

        await expect(remove(["old"])).resolves.toMatchObject({ code: 0 });

        expect(present("src/ui.ts")).toBe(true);
    });

    it("reports the real failure when add stops before lunora/ exists", async () => {
        expect.hasAssertions();

        rmSync(join(workdir, "lunora"), { recursive: true });
        defineItem("bad", { files: { "lunora/bad/index.ts": "export const x = 1;\n" } });
        rmSync(join(registryRoot, "bad", "file0.ts"));

        const result = await runAddCommand({ cwd: workdir, from: registryRoot, logger: logger(), names: ["bad"], yes: true });

        expect(result.error).toContain("file0.ts");
    });

    describe("a destination the checkout made a symlink", () => {
        let outside: string;

        beforeEach(() => {
            outside = mkdtempSync(join(tmpdir(), "lunora-reg-outside-"));
        });

        afterEach(() => {
            rmSync(outside, { force: true, recursive: true });
        });

        it.each([
            ["an item file", "lunora/foo/a.ts"],
            ["the registry lock", LOCK],
        ])("refuses to write %s through a dangling symlink, creating nothing outside", async (_label, linked) => {
            expect.assertions(3);

            mkdirSync(dirname(join(workdir, linked)), { recursive: true });
            symlinkSync(join(outside, "created"), join(workdir, linked));

            const result = await runAddCommand({ cwd: workdir, from: registryRoot, logger: logger(), names: ["foo"], yes: true });

            expect(result.error).toContain("is a symlink");
            expect(existsSync(join(outside, "created"))).toBe(false);
            // Refused before the first item file, not part-way down the plan.
            expect(present("lunora/foo/b.ts")).toBe(false);
        });

        it("refuses to remove when the lock is a symlink, before deleting any file", async () => {
            expect.assertions(5);

            await add("foo");

            const victim = join(outside, "victim.json");

            writeFileSync(victim, read(LOCK), "utf8");
            rmSync(join(workdir, LOCK));
            symlinkSync(victim, join(workdir, LOCK));

            const before = readFileSync(victim, "utf8");
            const result = await remove(["foo"]);

            expect(result.error).toContain("is a symlink");
            expect(readFileSync(victim, "utf8")).toBe(before);
            expect(present("lunora/foo/a.ts")).toBe(true);
            expect(present("lunora/foo/b.ts")).toBe(true);
        });
    });
});
