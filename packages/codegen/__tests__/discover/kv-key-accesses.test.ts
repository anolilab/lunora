import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Project } from "ts-morph";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import discoverFunctions from "../../src/discover/functions";
import discoverKvKeyAccesses from "../../src/discover/kv-key-accesses";
import type { FunctionIR } from "../../src/ir";

let workdir: string;
let project: Project;

const write = (name: string, source: string): string => {
    const path = join(workdir, "lunora", name);

    writeFileSync(path, source, "utf8");

    return path;
};

describe("discoverKvKeyAccesses", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-kv-"));
        mkdirSync(join(workdir, "lunora"), { recursive: true });
        project = new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: false });
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    it("flags a direct ctx.kv.get(args.key)", () => {
        expect.assertions(2);

        write("read.ts", `export const read = query(async ({ ctx, args }) => { return ctx.kv.get(args.key); });`);

        const found = discoverKvKeyAccesses(project, join(workdir, "lunora"));

        expect(found).toHaveLength(1);
        expect(found[0]).toMatchObject({ scope: { kind: "export", name: "read" }, file: "read", line: 1, method: "get" });
    });

    it("flags a getMany handed the caller's key list", () => {
        expect.assertions(2);

        write("many.ts", `export const readMany = query(async ({ ctx, args }) => { return ctx.kv.getMany(args.keys); });`);

        const found = discoverKvKeyAccesses(project, join(workdir, "lunora"));

        expect(found).toHaveLength(1);
        expect(found[0]).toMatchObject({ scope: { kind: "export", name: "readMany" }, method: "getMany" });
    });

    it("flags a getMany whose mapped keys carry no identity prefix", () => {
        expect.assertions(1);

        write("many-unscoped.ts", `export const readMany = query(async ({ ctx, args }) => { return ctx.kv.getMany(args.ids.map((id) => \`item:\${id}\`)); });`);

        expect(discoverKvKeyAccesses(project, join(workdir, "lunora"))).toHaveLength(1);
    });

    it("ignores a getMany whose every key is prefixed by the caller's identity", () => {
        expect.assertions(1);

        write(
            "many-scoped.ts",
            `export const readMany = query(async ({ ctx, args }) => { return ctx.kv.getMany(args.ids.map((id) => \`\${ctx.auth.userId}:\${id}\`)); });`,
        );

        expect(discoverKvKeyAccesses(project, join(workdir, "lunora"))).toHaveLength(0);
    });

    it("flags a getMany that mixes an identity-prefixed key with a caller's key", () => {
        expect.assertions(2);

        write(
            "many-mixed.ts",
            `export const readMany = query(async ({ ctx, args }) => { return ctx.kv.getMany([\`\${ctx.auth.userId}:settings\`, args.key]); });`,
        );

        const found = discoverKvKeyAccesses(project, join(workdir, "lunora"));

        expect(found).toHaveLength(1);
        expect(found[0]).toMatchObject({ scope: { kind: "export", name: "readMany" }, method: "getMany" });
    });

    it("flags a mixed batch built in a local const", () => {
        expect.assertions(1);

        write(
            "many-mixed-const.ts",
            `export const readMany = query(async ({ ctx, args }) => { const keys = [\`\${ctx.auth.userId}:settings\`, args.key]; return ctx.kv.getMany(keys); });`,
        );

        expect(discoverKvKeyAccesses(project, join(workdir, "lunora"))).toHaveLength(1);
    });

    it("flags a spread of the caller's list next to an identity-prefixed key", () => {
        expect.assertions(1);

        write(
            "many-spread.ts",
            `export const readMany = query(async ({ ctx, args }) => { return ctx.kv.getMany([\`\${ctx.auth.userId}:settings\`, ...args.keys]); });`,
        );

        expect(discoverKvKeyAccesses(project, join(workdir, "lunora"))).toHaveLength(1);
    });

    it("flags a mixed batch wrapped in `as const` or parentheses", () => {
        expect.assertions(1);

        write(
            "many-asconst.ts",
            `export const readMany = query(async ({ ctx, args }) => { return ctx.kv.getMany([\`\${ctx.auth.userId}:settings\`, args.key] as const); });`,
        );
        write(
            "many-parens.ts",
            `export const readParens = query(async ({ ctx, args }) => { const keys = ([\`\${ctx.auth.userId}:settings\`, args.key]); return ctx.kv.getMany(keys); });`,
        );

        const found = discoverKvKeyAccesses(project, join(workdir, "lunora"));

        expect(found.map((access) => access.file).toSorted((a, b) => a.localeCompare(b))).toStrictEqual(["many-asconst", "many-parens"]);
    });

    it("flags a caller key inside an array spread into a batch, inline or through a const", () => {
        expect.assertions(2);

        write(
            "many-nested.ts",
            `export const readNested = query(async ({ ctx, args }) => { return ctx.kv.getMany([...[\`\${ctx.auth.userId}:own\`, args.other]]); });`,
        );
        write(
            "many-nested-const.ts",
            `export const readConst = query(async ({ ctx, args }) => { const mixed = [\`\${ctx.auth.userId}:own\`, args.other]; return ctx.kv.getMany([...mixed]); });`,
        );

        const found = discoverKvKeyAccesses(project, join(workdir, "lunora"));

        expect(found).toHaveLength(2);
        expect(found.map((access) => access.file).toSorted((a, b) => a.localeCompare(b))).toStrictEqual(["many-nested", "many-nested-const"]);
    });

    it("flags a caller key concatenated onto an identity-prefixed batch", () => {
        expect.assertions(2);

        write(
            "many-concat.ts",
            `export const readConcat = query(async ({ ctx, args }) => { return ctx.kv.getMany([\`\${ctx.auth.userId}:own\`].concat(args.keys)); });`,
        );
        write(
            "many-concat-const.ts",
            `export const readConcatConst = query(async ({ ctx, args }) => { const own = [\`\${ctx.auth.userId}:own\`]; return ctx.kv.getMany(own.concat([args.other])); });`,
        );

        const found = discoverKvKeyAccesses(project, join(workdir, "lunora"));

        expect(found).toHaveLength(2);
        expect(found.map((access) => access.file).toSorted((a, b) => a.localeCompare(b))).toStrictEqual(["many-concat", "many-concat-const"]);
    });

    it("flags a caller's list used as the receiver of a concat of identity-prefixed keys", () => {
        expect.assertions(1);

        write(
            "many-concat-receiver.ts",
            `export const readConcat = query(async ({ ctx, args }) => { return ctx.kv.getMany(args.keys.concat([\`\${ctx.auth.userId}:own\`])); });`,
        );

        expect(discoverKvKeyAccesses(project, join(workdir, "lunora"))).toHaveLength(1);
    });

    describe("a batch passed to getMany by contract is an array", () => {
        const discover = (body: string): number => {
            write("batch.ts", `export const read = query(async ({ ctx, args }) => { ${body} });`);

            return discoverKvKeyAccesses(project, join(workdir, "lunora")).length;
        };

        it.each([
            ["a caller key pushed onto a const batch", `const keys = [\`\${ctx.auth.userId}:own\`]; keys.push(args.key); return ctx.kv.getMany(keys);`],
            ["a caller key unshifted onto a const batch", `const keys = [\`\${ctx.auth.userId}:own\`]; keys.unshift(args.key); return ctx.kv.getMany(keys);`],
            [
                "a caller key spliced into a const batch",
                `const keys = [\`\${ctx.auth.userId}:own\`]; keys.splice(0, 0, args.key); return ctx.kv.getMany(keys);`,
            ],
            [
                "a caller key written by index into a const batch",
                `const keys = [\`\${ctx.auth.userId}:own\`]; keys[1] = args.key; return ctx.kv.getMany(keys);`,
            ],
            ["a caller list spread into a push", `const keys = [\`\${ctx.auth.userId}:own\`]; keys.push(...args.keys); return ctx.kv.getMany(keys);`],
            ["a concat held in a const", `const keys = [\`\${ctx.auth.userId}:own\`].concat(args.keys); return ctx.kv.getMany(keys);`],
            ["a spread argument of a concat", `return ctx.kv.getMany(["fixed"].concat(...[\`\${ctx.auth.userId}:own\`, args.key]));`],
            ["a concat of a single identity-prefixed key onto the caller's list", `return ctx.kv.getMany(args.keys.concat(\`\${ctx.auth.userId}:own\`));`],
        ])("flags %s", (_name, body) => {
            expect.assertions(1);

            expect(discover(body)).toBe(1);
        });

        it.each([
            [
                "identity-prefixed keys pushed onto a const batch",
                `const keys = [\`\${ctx.auth.userId}:own\`]; keys.push(\`\${ctx.auth.userId}:\${args.name}\`); return ctx.kv.getMany(keys);`,
            ],
            [
                "a held concat of identity-prefixed keys",
                `const keys = [\`\${ctx.auth.userId}:a\`].concat([\`\${ctx.auth.userId}:\${args.name}\`]); return ctx.kv.getMany(keys);`,
            ],
            ["a concat of only identity-prefixed keys", `return ctx.kv.getMany([\`\${ctx.auth.userId}:a\`].concat(\`\${ctx.auth.userId}:b\`));`],
        ])("ignores %s", (_name, body) => {
            expect.assertions(1);

            expect(discover(body)).toBe(0);
        });
    });

    it("flags a caller key left in a batch by filter, slice or sort", () => {
        expect.assertions(1);

        write(
            "many-filter.ts",
            `export const readFilter = query(async ({ ctx, args }) => { return ctx.kv.getMany([\`\${ctx.auth.userId}:own\`, args.key].filter(Boolean)); });`,
        );
        write(
            "many-slice.ts",
            `export const readSlice = query(async ({ ctx, args }) => { const keys = [\`\${ctx.auth.userId}:own\`, args.key]; return ctx.kv.getMany(keys.slice(0, 10)); });`,
        );
        write(
            "many-sort.ts",
            `export const readSort = query(async ({ ctx, args }) => { return ctx.kv.getMany([\`\${ctx.auth.userId}:own\`, args.key].toSorted()); });`,
        );

        expect(
            discoverKvKeyAccesses(project, join(workdir, "lunora"))
                .map((access) => access.file)
                .toSorted((a, b) => a.localeCompare(b)),
        ).toStrictEqual(["many-filter", "many-slice", "many-sort"]);
    });

    it("flags a caller key in an array flattened into the batch", () => {
        expect.assertions(1);

        write(
            "many-flat.ts",
            `export const readFlat = query(async ({ ctx, args }) => { return ctx.kv.getMany([[\`\${ctx.auth.userId}:own\`, args.key], [\`\${ctx.auth.userId}:more\`]].flat()); });`,
        );

        expect(discoverKvKeyAccesses(project, join(workdir, "lunora"))).toHaveLength(1);
    });

    it("flags a flatMap that returns the caller's entry beside an identity-prefixed one", () => {
        expect.assertions(1);

        write(
            "many-flatmap.ts",
            `export const readArrow = query(async ({ ctx, args }) => { return ctx.kv.getMany(args.ids.flatMap((id) => [\`\${ctx.auth.userId}:\${id}\`, id])); });`,
        );
        write(
            "many-flatmap-block.ts",
            `export const readBlock = query(async ({ ctx, args }) => { return ctx.kv.getMany(args.ids.flatMap((id) => { return [\`\${ctx.auth.userId}:\${id}\`, \`raw:\${id}\`]; })); });`,
        );

        expect(
            discoverKvKeyAccesses(project, join(workdir, "lunora"))
                .map((access) => access.file)
                .toSorted((a, b) => a.localeCompare(b)),
        ).toStrictEqual(["many-flatmap", "many-flatmap-block"]);
    });

    it("ignores filtered, flattened and flatMapped batches whose every entry is identity-prefixed", () => {
        expect.assertions(1);

        write(
            "many-kept-scoped.ts",
            `export const readKept = query(async ({ ctx, args }) => { const own = [\`\${ctx.auth.userId}:a\`, \`\${ctx.auth.userId}:\${args.name}\`]; return ctx.kv.getMany([own.filter(Boolean), [\`\${ctx.auth.userId}:b\`]].flat().concat(args.ids.flatMap((id) => [\`\${ctx.auth.userId}:\${id}\`, \`\${ctx.auth.userId}:x:\${id}\`]))); });`,
        );

        expect(discoverKvKeyAccesses(project, join(workdir, "lunora"))).toHaveLength(0);
    });

    it("ignores a concatenation whose every entry is identity-prefixed", () => {
        expect.assertions(1);

        write(
            "many-concat-scoped.ts",
            `export const readConcat = query(async ({ ctx, args }) => { return ctx.kv.getMany([\`\${ctx.auth.userId}:own\`].concat([\`\${ctx.auth.userId}:\${args.name}\`])); });`,
        );

        expect(discoverKvKeyAccesses(project, join(workdir, "lunora"))).toHaveLength(0);
    });

    it("ignores a scalar key built by string concat after the caller's identity", () => {
        expect.assertions(1);

        write("scalar-concat.ts", `export const read = query(async ({ ctx, args }) => { return ctx.kv.get(ctx.auth.userId.concat(":", args.name)); });`);

        expect(discoverKvKeyAccesses(project, join(workdir, "lunora"))).toHaveLength(0);
    });

    it("flags a scalar read whose key comes from a destructure default the caller supplies", () => {
        expect.assertions(1);

        write("scalar-default.ts", `export const read = query(async ({ ctx, args }) => { const [key = args.key] = [undefined]; return ctx.kv.get(key); });`);

        expect(discoverKvKeyAccesses(project, join(workdir, "lunora"))).toHaveLength(1);
    });

    it("ignores a batch whose every entry is identity-prefixed, listed or spread", () => {
        expect.assertions(1);

        write(
            "many-all-scoped.ts",
            `export const readMany = query(async ({ ctx, args }) => { const keys = [\`\${ctx.auth.userId}:settings\`, \`\${ctx.auth.userId}:\${args.name}\`, ...args.ids.map((id) => \`\${ctx.auth.userId}:\${id}\`)]; return ctx.kv.getMany(keys); });`,
        );

        expect(discoverKvKeyAccesses(project, join(workdir, "lunora"))).toHaveLength(0);
    });

    describe("a key held in a reassigned binding", () => {
        const discover = (body: string): number => {
            write("reassigned.ts", `export const read = query(async ({ ctx, args }) => { ${body} });`);

            return discoverKvKeyAccesses(project, join(workdir, "lunora")).length;
        };

        it.each([
            ["a let declared empty and assigned the caller's key", "let key; key = args.key; return ctx.kv.get(key);"],
            ["a let whose default is replaced by the caller's key on one path", 'let key = "default"; if (args.n) { key = args.key; } return ctx.kv.get(key);'],
            ["a batch reassigned to the caller's list", `let keys = [\`\${ctx.auth.userId}:own\`]; keys = args.keys; return ctx.kv.getMany(keys);`],
            ["a key filled in by a logical assignment", 'let key = ""; key ||= args.key; return ctx.kv.get(key);'],
            ["a parenthesised write of the caller's key", 'let key = "default"; (key) = args.key; return ctx.kv.get(key);'],
            ["a shared prefix extended by a self-concatenation of the caller's input", 'let key = "shared:"; key = key + args.name; return ctx.kv.get(key);'],
            ["a shared prefix extended by a compound assignment of the caller's input", 'let key = "shared:"; key += args.name; return ctx.kv.get(key);'],
            [
                "an identity prefix that one branch replaces with a shared one before the caller's input is appended",
                `let key = \`\${ctx.auth.userId}:\`; if (args.shared) { key = "shared:"; } key += args.name; return ctx.kv.get(key);`,
            ],
            [
                "a destructuring write beside an initializer that holds the caller's value",
                `let key = \`\${ctx.auth.userId}:\${args.name}\`; ({ key } = args); return ctx.kv.get(key);`,
            ],
            [
                "a for-of write beside an initializer that holds the caller's value",
                `let key = \`\${ctx.auth.userId}:\${args.name}\`; for (key of ["a"]) { await ctx.kv.get("x"); } return ctx.kv.get(key);`,
            ],
            [
                "a batch assigned a filtered mix of an identity-prefixed key and the caller's",
                `let keys; keys = [\`\${ctx.auth.userId}:own\`, args.key].filter(Boolean); return ctx.kv.getMany(keys);`,
            ],
        ])("flags %s", (_name, body) => {
            expect.assertions(1);

            expect(discover(body)).toBe(1);
        });

        it.each([
            [
                "a let reassigned only to an identity-prefixed key",
                `let key = "default"; if (args.n) { key = \`\${ctx.auth.userId}:\${args.n}\`; } return ctx.kv.get(key);`,
            ],
            ["a let reassigned only to other literals", 'let key = "a"; key = "b"; return ctx.kv.get(key);'],
            [
                "a let whose identity prefix is extended by a self-concatenation",
                `let key = \`\${ctx.auth.userId}:\`; key = key + args.name; return ctx.kv.get(key);`,
            ],
            [
                "a let whose identity prefix is extended by a self-referencing template",
                `let key = \`\${ctx.auth.userId}:\`; key = \`\${key}\${args.name}\`; return ctx.kv.get(key);`,
            ],
            [
                "a batch assigned only filtered identity-prefixed keys",
                `let keys; keys = [\`\${ctx.auth.userId}:a\`, \`\${ctx.auth.userId}:\${args.name}\`].filter(Boolean); return ctx.kv.getMany(keys);`,
            ],
            [
                "a let whose identity prefix is extended by a compound assignment",
                `let key = \`\${ctx.auth.userId}:\`; key += args.name; return ctx.kv.get(key);`,
            ],
        ])("ignores %s", (_name, body) => {
            expect.assertions(1);

            expect(discover(body)).toBe(0);
        });
    });

    it("flags a put with an args-derived key", () => {
        expect.assertions(2);

        write("put.ts", `export const save = mutation(async ({ ctx, args }) => { await ctx.kv.put(args.key, args.value); });`);

        const found = discoverKvKeyAccesses(project, join(workdir, "lunora"));

        expect(found).toHaveLength(1);
        expect(found[0]).toMatchObject({ scope: { kind: "export", name: "save" }, method: "put" });
    });

    it("flags a delete with an args-derived key", () => {
        expect.assertions(2);

        write("del.ts", `export const remove = mutation(async ({ ctx, args }) => { await ctx.kv.delete(args.key); });`);

        const found = discoverKvKeyAccesses(project, join(workdir, "lunora"));

        expect(found).toHaveLength(1);
        expect(found[0]).toMatchObject({ scope: { kind: "export", name: "remove" }, method: "delete" });
    });

    it("flags an args value reached through one local const hop", () => {
        expect.assertions(1);

        write("hop.ts", `export const save = mutation(async ({ ctx, args }) => { const k = args.key; await ctx.kv.put(k, args.value); });`);

        expect(discoverKvKeyAccesses(project, join(workdir, "lunora"))).toHaveLength(1);
    });

    it("flags an args value destructured from args at the body level", () => {
        expect.assertions(1);

        write("destructure.ts", `export const save = mutation(async ({ ctx, args }) => { const { key } = args; await ctx.kv.get(key); });`);

        expect(discoverKvKeyAccesses(project, join(workdir, "lunora"))).toHaveLength(1);
    });

    it("flags a destructured args key whose name an inner function reuses for an unrelated value", () => {
        expect.assertions(1);

        write(
            "inner-shadow.ts",
            `export const read = query(async ({ ctx, args }) => { const { key } = args; const fixed = () => { const { key } = { key: "x" }; return key; }; fixed(); await ctx.kv.get(key); });`,
        );

        expect(discoverKvKeyAccesses(project, join(workdir, "lunora"))).toHaveLength(1);
    });

    it("ignores a body-destructured args value composed after a ctx-scoped prefix", () => {
        expect.assertions(1);

        write(
            "destructure-scoped.ts",
            `export const read = query(async ({ ctx, args }) => { const { key } = args; await ctx.kv.get(\`\${ctx.auth.userId}/\${key}\`); });`,
        );

        expect(discoverKvKeyAccesses(project, join(workdir, "lunora"))).toHaveLength(0);
    });

    it("flags a key prefixed only by a server-trusted non-identity ctx value", () => {
        expect.assertions(1);

        write("env-prefix.ts", `export const read = query(async ({ ctx, args }) => { return ctx.kv.get(\`\${ctx.env.PREFIX}/\${args.key}\`); });`);

        expect(discoverKvKeyAccesses(project, join(workdir, "lunora"))).toHaveLength(1);
    });

    it("ignores a key scoped by the caller's own identity", () => {
        expect.assertions(1);

        write("own-prefix.ts", `export const read = query(async ({ ctx, args }) => { return ctx.kv.get(\`\${ctx.auth.userId}/\${args.key}\`); });`);

        expect(discoverKvKeyAccesses(project, join(workdir, "lunora"))).toHaveLength(0);
    });

    it("flags a caller key that only falls back to the caller's identity", () => {
        expect.assertions(1);

        write("fallback.ts", `export const read = query(async ({ ctx, args }) => { return ctx.kv.get(args.key ?? ctx.auth.userId); });`);

        expect(discoverKvKeyAccesses(project, join(workdir, "lunora"))).toHaveLength(1);
    });

    it("ignores an identity-prefixed key read inside a db write's arguments", () => {
        expect.assertions(1);

        write(
            "nested-in-write.ts",
            `export const save = mutation(async ({ ctx, args }) => { await ctx.db.patch(args.id, { v: await ctx.kv.get(\`\${ctx.auth.userId}:\${args.k}\`) }); });`,
        );

        expect(discoverKvKeyAccesses(project, join(workdir, "lunora"))).toHaveLength(0);
    });

    it("flags a key read off a row whose owner filter only falls back to the caller", () => {
        expect.assertions(1);

        write(
            "owner-fallback.ts",
            `export const read = query(async ({ ctx, args }) => { const row = await ctx.db.files.findFirst({ where: { ownerId: args.ownerId ?? ctx.auth.userId } }); return ctx.kv.get(row.key); });`,
        );

        expect(discoverKvKeyAccesses(project, join(workdir, "lunora"))).toHaveLength(1);
    });

    it("flags a caller key composed with an identity local passed into a db write", () => {
        expect.assertions(1);

        write(
            "write-local.ts",
            `export const save = mutation(async ({ ctx, args }) => { const actorId = ctx.auth.userId; return ctx.kv.get(\`\${args.key}:\${await ctx.db.patch(args.id, { actorId })}\`); });`,
        );

        expect(discoverKvKeyAccesses(project, join(workdir, "lunora"))).toHaveLength(1);
    });

    it("flags a caller key that only falls back to an identity local", () => {
        expect.assertions(1);

        write("local-fallback.ts", `export const read = query(async ({ ctx, args }) => { const uid = ctx.auth.userId; return ctx.kv.get(args.key ?? uid); });`);

        expect(discoverKvKeyAccesses(project, join(workdir, "lunora"))).toHaveLength(1);
    });

    it("flags a caller key that only falls back to a key read off an owned row", () => {
        expect.assertions(1);

        write(
            "row-fallback.ts",
            `export const read = query(async ({ ctx, args }) => { return ctx.kv.get(args.key ?? (await ctx.db.files.findFirst({ where: { ownerId: ctx.auth.userId } })).key); });`,
        );

        expect(discoverKvKeyAccesses(project, join(workdir, "lunora"))).toHaveLength(1);
    });

    it("ignores a key read off an owned row through findFirstOrThrow", () => {
        expect.assertions(1);

        write(
            "or-throw.ts",
            `export const read = query(async ({ ctx, args }) => { const row = await ctx.db.files.findFirstOrThrow({ where: { ownerId: ctx.auth.userId, id: args.id } }); return ctx.kv.get(row.key); });`,
        );

        expect(discoverKvKeyAccesses(project, join(workdir, "lunora"))).toHaveLength(0);
    });

    it("ignores a key destructured off an owned row", () => {
        expect.assertions(1);

        write(
            "owned-destructure.ts",
            `export const read = query(async ({ ctx, args }) => { const { key } = await ctx.db.files.findFirst({ where: { ownerId: ctx.auth.userId, id: args.id } }); return ctx.kv.get(key); });`,
        );

        expect(discoverKvKeyAccesses(project, join(workdir, "lunora"))).toHaveLength(0);
    });

    it("flags a key destructured off an object that only carries the identity beside it", () => {
        expect.assertions(1);

        write(
            "sibling-destructure.ts",
            `export const read = query(async ({ ctx, args }) => { const { key } = { key: args.key, ownerId: ctx.auth.userId }; return ctx.kv.get(key); });`,
        );

        expect(discoverKvKeyAccesses(project, join(workdir, "lunora"))).toHaveLength(1);
    });

    it("ignores a key scoped by a server-trusted ctx value", () => {
        expect.assertions(1);

        write("scoped.ts", `export const read = query(async ({ ctx, args }) => { return ctx.kv.get(\`\${ctx.auth.userId}:\${args.id}\`); });`);

        expect(discoverKvKeyAccesses(project, join(workdir, "lunora"))).toHaveLength(0);
    });

    it("ignores a ctx-scoped key reached through one local const hop", () => {
        expect.assertions(1);

        write("scoped-hop.ts", `export const read = query(async ({ ctx, args }) => { const k = \`\${ctx.auth.userId}:\${args.id}\`; return ctx.kv.get(k); });`);

        expect(discoverKvKeyAccesses(project, join(workdir, "lunora"))).toHaveLength(0);
    });

    it("ignores a key prefixed by a locally-bound ctx identity (two hops)", () => {
        expect.assertions(1);

        // ctx identity bound to `userId` first, then composed into the key — the
        // identity reaches ctx one hop deeper than the key template itself.
        write(
            "identity-prefix.ts",
            `export const read = query(async ({ ctx, args }) => { const userId = ctx.auth.userId ?? "anon"; const k = \`\${userId}:\${args.id}\`; return ctx.kv.get(k); });`,
        );

        expect(discoverKvKeyAccesses(project, join(workdir, "lunora"))).toHaveLength(0);
    });

    it("ignores a fixed literal key", () => {
        expect.assertions(1);

        write("fixed.ts", `export const read = query(async ({ ctx }) => { return ctx.kv.get("feature-flags"); });`);

        expect(discoverKvKeyAccesses(project, join(workdir, "lunora"))).toHaveLength(0);
    });

    it("ignores a non-kv receiver with the same method name", () => {
        expect.assertions(1);

        write("other.ts", `export const read = action(async ({ ctx, args }) => { return ctx.storage.x.get(args.key); });`);

        expect(discoverKvKeyAccesses(project, join(workdir, "lunora"))).toHaveLength(0);
    });

    it("attaches the enclosing procedure's visibility when `functions` is supplied", () => {
        expect.assertions(2);

        write("cache.ts", `export const warmCache = internalMutation(async ({ ctx, args }) => { await ctx.kv.put(args.cacheKey, args.blob); });`);

        const functions: FunctionIR[] = [
            { args: {}, exportName: "warmCache", filePath: "cache", kind: "mutation", returnType: "unknown", visibility: "internal" },
        ];
        const found = discoverKvKeyAccesses(project, join(workdir, "lunora"), functions);

        expect(found).toHaveLength(1);
        expect(found[0]).toMatchObject({ visibility: "internal" });
    });

    it("stamps the visibility of a procedure exported under another name", () => {
        expect.assertions(2);

        // `export { warm as warmCache }`: attribution names the site `warmCache`,
        // and discovery now registers the function under that same name, so the
        // internal stamp applies instead of the site reading as unattributed.
        write(
            "cache.ts",
            `import { internalMutation } from "@lunora/server";
const warm = internalMutation(async ({ ctx, args }) => { await ctx.kv.put(args.cacheKey, args.blob); });
export { warm as warmCache };`,
        );

        const functions = discoverFunctions(project, join(workdir, "lunora"));
        const found = discoverKvKeyAccesses(project, join(workdir, "lunora"), functions);

        expect(functions.map((entry) => [entry.exportName, entry.visibility])).toEqual([["warmCache", "internal"]]);
        expect(found).toMatchObject([{ scope: { kind: "export", name: "warmCache" }, visibility: "internal" }]);
    });

    it("leaves visibility undefined when the access can't be attributed to a supplied function", () => {
        expect.assertions(2);

        write("orphan.ts", `export const orphan = query(async ({ ctx, args }) => { return ctx.kv.get(args.key); });`);

        const found = discoverKvKeyAccesses(project, join(workdir, "lunora"), []);

        expect(found).toHaveLength(1);
        expect(found[0]?.visibility).toBeUndefined();
    });

    it("ignores ctx.kv.list (takes a prefix, not a per-entry key)", () => {
        expect.assertions(1);

        write("list.ts", `export const all = query(async ({ ctx, args }) => { return ctx.kv.list({ prefix: args.prefix }); });`);

        expect(discoverKvKeyAccesses(project, join(workdir, "lunora"))).toHaveLength(0);
    });

    // `keys.d.v2.ts` is a file TypeScript 5 classes as a declaration file, yet
    // codegen discovers it and it holds real code. A shortcut keyed on
    // `isDeclarationFile()` treated its `let owner` as never reassigned, so the
    // ctx-scoped initializer hid the args-derived reassignment.
    it.each(["keys.ts", "keys.d.v2.ts"])("flags a ctx-scoped `let` later reassigned from args, in %s", (name) => {
        expect.assertions(1);

        write(
            name,
            `export const leak = query(async ({ ctx, args }) => {
  let owner = ctx.auth.userId;
  owner = args.victim;
  return ctx.kv.get(\`\${owner}/\${args.name}\`);
});`,
        );

        expect(discoverKvKeyAccesses(project, join(workdir, "lunora"))).toHaveLength(1);
    });
});

describe("discoverKvKeyAccesses identity-bound guard", () => {
    const HELPER = `const requireMember = async (ctx, channelId) => {
  const member = await ctx.db.members.findFirst({ where: { userId: ctx.auth.userId, channelId } });
  if (!member) {
    throw new Error("forbidden");
  }
};`;
    const handler = (guard: string): string => `${HELPER}
export const cached = query(async ({ ctx, args }) => {
  const message = await ctx.db.get("messages", args.messageId);
  if (!message) {
    throw new Error("not found");
  }
  ${guard}
  return ctx.kv.get(message.cacheKey);
});`;

    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-kv-guard-"));
        mkdirSync(join(workdir, "lunora"), { recursive: true });
        project = new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: false });
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    it("accepts a helper guard that checks the caller against the row before the sink", () => {
        expect.assertions(1);

        write("chat.ts", handler("await requireMember(ctx, message.channelId);"));

        expect(discoverKvKeyAccesses(project, join(workdir, "lunora"))).toHaveLength(0);
    });

    it("reports a helper guard whose argument does not reference the row", () => {
        expect.assertions(1);

        write("chat.ts", handler("await requireMember(ctx, args.channelId);"));

        expect(discoverKvKeyAccesses(project, join(workdir, "lunora"))).toHaveLength(1);
    });
});
