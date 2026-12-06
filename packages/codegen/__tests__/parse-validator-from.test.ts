/**
 * Tests that discoverFunctions handles v.from(...) gracefully:
 * discovery succeeds and the arg is emitted with kind "from" (→ TypeScript type `unknown`).
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { Project } from "ts-morph";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import discoverFunctions from "../src/discover/functions";
import resolveStandardSchemaType from "../src/discover/functions/resolve-standard-schema-type";
import { renderArgsType, renderInsertInterface, validatorToType } from "../src/emit/shared";
import { setStandardTypeResolver } from "../src/parse-validator";

let workdir: string;

describe("v.from() in codegen", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-from-"));
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
        setStandardTypeResolver(undefined);
    });

    const writeFunction = (relative: string, source: string): void => {
        const full = join(workdir, relative);

        mkdirSync(dirname(full), { recursive: true });
        writeFileSync(full, source);
    };

    it("discovery succeeds and returns kind:from for v.from() args, adjacent v.* args unaffected", () => {
        expect.assertions(3);

        writeFunction(
            "messages.ts",
            `
            import { query } from "@lunora/server";
            const externalSchema = { "~standard": { version: 1, vendor: "fake", validate: (val) => ({ value: val }) } };
            export const list = query({
                args: { text: v.from(externalSchema), count: v.number() },
                handler: () => null,
            });
        `,
        );

        const project = new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: false });
        const result = discoverFunctions(project, workdir);

        expect(result).toHaveLength(1);
        // v.from() arg → kind: "from"
        expect(result[0]?.args.text).toEqual({ kind: "from" });
        // Adjacent v.number() arg still resolves correctly
        expect(result[0]?.args.count).toEqual({ kind: "number" });
    });

    it("recovers the wrapped schema's inferred type from ~standard.types.output", () => {
        expect.assertions(2);

        // `v.from()` is the advertised Standard Schema bridge
        // and works at runtime, but codegen typed every argument behind one as
        // `unknown` — which broke `ctx.run*` calls, made handler args implicitly
        // `any` under noImplicitAny, and gave generated clients untyped
        // arguments. Standard Schema v1 exposes `~standard.types` precisely so
        // tooling can recover the inferred type.
        setStandardTypeResolver(resolveStandardSchemaType);

        writeFunction(
            "messages.ts",
            `
            import { query, v } from "@lunora/server";

            interface Std<T> {
                "~standard": { types?: { input: T; output: T }; validate: (value: unknown) => { value: T }; vendor: string; version: 1 };
            }

            declare const emailSchema: Std<string>;

            export const list = query({
                args: { email: v.from(emailSchema), count: v.number() },
                handler: () => null,
            });
        `,
        );

        const project = new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: false });
        const [discovered] = discoverFunctions(project, workdir);

        expect(discovered?.args["email"]).toStrictEqual({ kind: "from", tsType: "string" });
        // The adjacent native validator is untouched.
        expect(discovered?.args["count"]).toStrictEqual({ kind: "number" });
    });

    it("records the schema input beside the output when a default or transform makes them differ", () => {
        expect.assertions(2);

        setStandardTypeResolver(resolveStandardSchemaType);

        writeFunction(
            "posts.ts",
            `
            import { query, v } from "@lunora/server";

            interface Std<I, O> {
                "~standard": { types?: { input: I; output: O }; validate: (value: unknown) => { value: O }; vendor: string; version: 1 };
            }

            declare const withDefault: Std<{ title: string; draft?: boolean }, { title: string; draft: boolean }>;
            declare const plain: Std<string, string>;

            export const create = query({ args: { post: v.from(withDefault), slug: v.from(plain) }, handler: () => null });
        `,
        );

        const project = new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: false });
        const [discovered] = discoverFunctions(project, workdir);

        expect(discovered?.args["post"]).toStrictEqual({
            inputTsType: "{ title: string; draft?: boolean; }",
            kind: "from",
            tsType: "{ title: string; draft: boolean; }",
        });
        // Identical sides record only the output.
        expect(discovered?.args["slug"]).toStrictEqual({ kind: "from", tsType: "string" });
    });

    it("falls back to `unknown` on whichever side cannot be rendered, never to the other side", () => {
        expect.assertions(2);

        setStandardTypeResolver(resolveStandardSchemaType);

        writeFunction(
            "counts.ts",
            `
            import { query, v } from "@lunora/server";

            interface Std<I, O> {
                "~standard": { types?: { input: I; output: O }; validate: (value: unknown) => { value: O }; vendor: string; version: 1 };
            }

            declare const anyToNumber: Std<any, number>;
            declare const stringToAny: Std<string, any>;

            export const count = query({ args: { parsed: v.from(anyToNumber), raw: v.from(stringToAny) }, handler: () => null });
        `,
        );

        const project = new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: false });
        const [discovered] = discoverFunctions(project, workdir);

        // A caller may send anything the schema accepts, so `number` would reject valid input.
        expect(discovered?.args["parsed"]).toStrictEqual({ inputTsType: "unknown", kind: "from", tsType: "number" });
        expect(discovered?.args["raw"]).toStrictEqual({ inputTsType: "string", kind: "from" });
    });

    it("renders the schema input for caller args, at any depth, and the output everywhere else", () => {
        expect.assertions(3);

        const post = { inputTsType: "{ draft?: boolean }", kind: "from", tsType: "{ draft: boolean }" } as const;
        const args = {
            nested: { kind: "object", shape: { list: { inner: post, kind: "array" }, maybe: { inner: post, kind: "optional" } } },
            post,
        } as const;

        expect(renderArgsType(args)).toBe("{ nested: { list: Array<{ draft?: boolean }>; maybe?: { draft?: boolean } }; post: { draft?: boolean } }");
        // A handler, a document and a declared output all see the parsed value.
        expect(validatorToType(args.nested, "output")).toBe("{ list: Array<{ draft: boolean }>; maybe?: { draft: boolean } }");
        expect(validatorToType(post, "output")).toBe("{ draft: boolean }");
    });

    it("makes a key optional on the side where the wrapped schema admits undefined", () => {
        expect.assertions(4);

        setStandardTypeResolver(resolveStandardSchemaType);

        writeFunction(
            "posts.ts",
            `
            import { query, v } from "@lunora/server";

            interface Std<I, O> {
                "~standard": { types?: { input: I; output: O }; validate: (value: unknown) => { value: O }; vendor: string; version: 1 };
            }

            declare const defaulted: Std<string | undefined, string>;
            declare const maybe: Std<number | undefined, number | undefined>;

            export const create = query({ args: { maybe: v.from(maybe), title: v.from(defaulted) }, handler: () => null });
        `,
        );

        // Without strict null checks `string | undefined` collapses to `string`
        // and there is nothing to detect.
        const project = new Project({ compilerOptions: { strict: true }, skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: false });
        const [discovered] = discoverFunctions(project, workdir);
        const args = discovered?.args ?? {};

        expect(args["title"]).toStrictEqual({ inputAcceptsUndefined: true, inputTsType: "string | undefined", kind: "from", tsType: "string" });
        expect(args["maybe"]).toStrictEqual({ acceptsUndefined: true, inputAcceptsUndefined: true, kind: "from", tsType: "number | undefined" });
        // A caller may omit both; the handler sees `title` filled in by the default.
        expect(renderArgsType(args)).toBe("{ maybe?: number | undefined; title?: string | undefined }");
        expect(validatorToType({ kind: "object", shape: args }, "output")).toBe("{ maybe?: number | undefined; title: string }");
    });

    it("keeps a key required when the schema takes bare `unknown` and its output rejects undefined", () => {
        expect.assertions(3);

        setStandardTypeResolver(resolveStandardSchemaType);

        writeFunction(
            "posts.ts",
            `
            import { query, v } from "@lunora/server";

            interface Std<I, O> {
                "~standard": { types?: { input: I; output: O }; validate: (value: unknown) => { value: O }; vendor: string; version: 1 };
            }

            declare const coerced: Std<unknown, number>;
            declare const opaque: Std<unknown, unknown>;

            export const create = query({ args: { count: v.from(coerced), payload: v.from(opaque) }, handler: () => null });
        `,
        );

        const project = new Project({ compilerOptions: { strict: true }, skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: false });
        const [discovered] = discoverFunctions(project, workdir);
        const args = discovered?.args ?? {};

        // A coercing schema declares `unknown` and still rejects `undefined`, as its parse does.
        expect(args["count"]).toStrictEqual({ inputTsType: "unknown", kind: "from", tsType: "number" });
        expect(args["payload"]).toStrictEqual({ acceptsUndefined: true, inputAcceptsUndefined: true, kind: "from" });
        expect(renderArgsType(args)).toBe("{ count: unknown; payload?: unknown }");
    });

    it("types an insert by what the schema accepts, and lets it omit a column the store fills", () => {
        expect.assertions(1);

        const post = { inputTsType: "{ draft?: boolean }", kind: "from", tsType: "{ draft: boolean }" } as const;
        const status = { inputAcceptsUndefined: true, inputTsType: "string | undefined", kind: "from", tsType: "string" } as const;
        const shape = { post, posts: { inner: post, kind: "array" }, status } as const;

        expect(
            renderInsertInterface({
                indexes: [],
                name: "posts",
                rankIndexes: [],
                relations: [],
                searchIndexes: [],
                shape,
                shardMode: "root",
                vectorIndexes: [],
            }),
        ).toBe(
            [
                "export interface Insert_posts {",
                '    _id?: Id<"posts">;',
                "    _creationTime?: number;",
                "    post: { draft?: boolean };",
                "    posts: Array<{ draft?: boolean }>;",
                "    status?: string | undefined;",
                "}",
            ].join("\n"),
        );
    });

    it("stays on `unknown` when the wrapped schema declares no ~standard.types", () => {
        expect.assertions(1);

        // `types` is OPTIONAL in the spec, so a schema that omits it genuinely
        // carries no recoverable type — falling back beats inventing one.
        setStandardTypeResolver(resolveStandardSchemaType);

        writeFunction(
            "notes.ts",
            `
            import { query, v } from "@lunora/server";

            declare const opaque: { "~standard": { validate: (value: unknown) => { value: unknown }; vendor: string; version: 1 } };

            export const list = query({ args: { note: v.from(opaque) }, handler: () => null });
        `,
        );

        const project = new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: false });
        const [discovered] = discoverFunctions(project, workdir);

        expect(discovered?.args["note"]).toStrictEqual({ kind: "from" });
    });
});
