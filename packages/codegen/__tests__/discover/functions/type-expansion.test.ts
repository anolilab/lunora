/**
 * The three checker-driven predicates deciding how a handler's return type is
 * rendered into `_generated/`.
 *
 * Every failure here is silent. `containsUnencodableMember` waving through a
 * value `encodeWire` refuses types a call that can only fail at runtime;
 * `expandUnreachableType` emitting a bare local name puts a TS2304 in generated
 * output while `lunora codegen` exits 0; and either one recursing without a
 * bound hangs the generator. `discoverFunctions` reaches these through several
 * layers of unwrapping, so the contracts are pinned directly — especially the
 * bounds and the decline cases, which the end-to-end specs do not reach.
 *
 * Fixtures are modules (`export {};`), not scripts: a script-mode file declares
 * GLOBAL names, which both `classifyType` and `isGloballyDeclared` trust and
 * never descend into, so a script fixture makes every assertion here vacuous.
 */
import type { Node, Type } from "ts-morph";
import { Project } from "ts-morph";
import { describe, expect, it } from "vitest";

import { containsUnencodableMember, expandUnreachableType, referencesUnreachableLocalType } from "../../../src/discover/functions/internal/type-expansion";

interface Subject {
    node: Node;
    path: string;
    type: Type;
}

/** The type of `declare const subject: …` in a module-mode `/app/handler.ts`, plus any sibling modules. */
const subjectOf = (source: string, siblings: Record<string, string> = {}): Subject => {
    const project = new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: true });

    for (const [path, text] of Object.entries(siblings)) {
        project.createSourceFile(path, text, { overwrite: true });
    }

    const file = project.createSourceFile("/app/handler.ts", `export {};\n${source}`, { overwrite: true });
    const declaration = file.getVariableDeclarationOrThrow("subject");

    return { node: declaration, path: file.getFilePath(), type: declaration.getType() };
};

const expand = (source: string, siblings: Record<string, string> = {}): string | undefined => {
    const { node, path, type } = subjectOf(source, siblings);

    return expandUnreachableType(type, node, path, 0, new Set<Type>());
};

const unreachable = (source: string, siblings: Record<string, string> = {}): boolean => {
    const { node, path, type } = subjectOf(source, siblings);

    return referencesUnreachableLocalType(type, node, path);
};

/** The diagnostic codes a strict compile of `source` raises — to check a rendering means what it says, not only that it parses. */
const typeErrorsIn = (source: string): number[] => {
    const project = new Project({ compilerOptions: { strict: true }, skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: true });

    return project
        .createSourceFile("/probe.ts", `export {};\n${source}`)
        .getPreEmitDiagnostics()
        .map((diagnostic) => diagnostic.getCode());
};

const unencodable = (source: string, siblings: Record<string, string> = {}): boolean => {
    const { node, type } = subjectOf(source, siblings);

    return containsUnencodableMember(type, node, 0, new Set<Type>());
};

/**
 * `levels` named interfaces, each nesting the next — `L0 { a: L1 }` … the last
 * holding `leaf`. Named at every step on purpose: an anonymous `{ a: { a: … } }`
 * is one type the checker prints verbatim in a single hop, so it never costs a
 * level of expansion depth and cannot exercise the ceiling.
 */
const nestedInterfaces = (levels: number, leaf = "string"): string => {
    const declarations = Array.from({ length: levels }, (_unused, index) => {
        const next = index + 1 < levels ? `L${String(index + 1)}` : leaf;

        return `interface L${String(index)} { a: ${next} }`;
    });

    return `${declarations.join("\n")}\ndeclare const subject: L0;`;
};

/**
 * A sibling module whose exported factory returns a NON-exported alias the
 * checker inlines — `@lunora/values`'s `ObjectShapeType`/`OptionalizeShape` pair,
 * reduced to the two lines that matter.
 *
 * Two properties make it the #810 reproduction rather than a paraphrase: the
 * aliases are unexported (so `isExportedFromItsModule` is false), and the
 * checker prints their STRUCTURE — an intersection of an optional half and a
 * required half — never their names.
 */
const INLINED_SHAPE_MODULE: Record<string, string> = {
    "/app/shape.ts": [
        "type OptionalizeShape<M> = { [K in keyof M as undefined extends M[K] ? K : never]?: M[K] } & { [K in keyof M as undefined extends M[K] ? never : K]: M[K] };",
        "type ObjectShapeType<S> = OptionalizeShape<{ [K in keyof S]: S[K] }>;",
        "export declare function make(): ObjectShapeType<{ title: string; body: string | undefined }> | null;",
    ].join("\n"),
};

/** The same chain, exported from a sibling module the handler does NOT import (so it prints as its own `import(…)` qualifier). */
const nestedModule = (levels: number, leaf: string): Record<string, string> => {
    const declarations = Array.from({ length: levels }, (_unused, index) => {
        const next = index + 1 < levels ? `L${String(index + 1)}` : leaf;

        return `export interface L${String(index)} { a: ${next} }`;
    });

    return { "/app/deep.ts": `${declarations.join("\n")}\nexport class Money { format(): string { return ""; } }` };
};

describe("expandUnreachableType", () => {
    it("expands a locally declared interface to its structure", () => {
        expect.assertions(1);

        expect(expand(`interface Local { id: string; count: number }\ndeclare const subject: Local;`)).toBe("{ id: string; count: number }");
    });

    it("expands to the depth ceiling and declines one level past it", () => {
        expect.assertions(2);

        // MAX_EXPANSION_DEPTH is 8, counted from the depth 0 the callers pass.
        expect(expand(nestedInterfaces(8))).toBe("{ a: { a: { a: { a: { a: { a: { a: { a: string } } } } } } } }");
        expect(expand(nestedInterfaces(9))).toBeUndefined();
    });

    it("terminates on a self-referential type instead of recursing forever", () => {
        expect.assertions(2);

        // The `seen` set answers before the depth ceiling does; either way the
        // contract is that it returns rather than blowing the stack.
        expect(expand(`interface Tree { value: string; child: Tree }\ndeclare const subject: Tree;`)).toBeUndefined();
        expect(expand(`interface Tree { value: string; child?: Tree }\ndeclare const subject: Tree;`)).toBeUndefined();
    });

    it("quotes a property name that is not a JS identifier as JSON, rather than splicing it raw", () => {
        expect.assertions(1);

        // The injection guard: `a; b` spliced bare would close the member list
        // and inject a second one into `_generated/*`.
        expect(expand(`interface Weird { "a; b": string; ok: number }\ndeclare const subject: Weird;`)).toBe(`{ "a; b": string; ok: number }`);
    });

    it("renders an optional member as `name?: T`, dropping the `| undefined` the checker re-adds", () => {
        expect.assertions(1);

        // `b: number | undefined` is optional by the union test, not the question
        // token — and both spellings must lose the explicit `undefined`.
        expect(expand(`interface O { a?: string; b: number | undefined }\ndeclare const subject: O;`)).toBe("{ a?: string; b?: number }");
    });

    it("renders a member-less object as `{}`", () => {
        expect.assertions(1);

        expect(expand(`interface Empty {}\ndeclare const subject: Empty;`)).toBe("{}");
    });

    it("parenthesises a union element type before the array suffix", () => {
        expect.assertions(1);

        expect(expand(`interface A { x: string }\ndeclare const subject: (A | number)[];`)).toBe("(number | { x: string })[]");
    });

    it("expands an enum by VALUE — the whole enum as a union, a member as its literal", () => {
        expect.assertions(3);

        const statusEnum = `enum Status { Done = "done", Open = "open" }`;

        expect(expand(`${statusEnum}\ndeclare const subject: Status;`)).toBe(`"done" | "open"`);
        expect(expand(`${statusEnum}\ndeclare const subject: Status.Done;`)).toBe(`"done"`);
        expect(expand(`enum Level { Low = 1, High = 2 }\ndeclare const subject: Level.High;`)).toBe("2");
    });

    it("declines a class instance, and any container carrying one", () => {
        expect.assertions(3);

        const money = `class Money { format(): string { return ""; } }`;

        expect(expand(`${money}\ndeclare const subject: Money;`)).toBeUndefined();
        expect(expand(`${money}\ndeclare const subject: Money[];`)).toBeUndefined();
        expect(expand(`${money}\ninterface Plain { id: string }\ndeclare const subject: Money | Plain;`)).toBeUndefined();
    });

    it("declines a shape structural expansion cannot reproduce — an index signature", () => {
        expect.assertions(1);

        expect(expand(`interface Bag { [key: string]: number }\ndeclare const subject: Bag;`)).toBeUndefined();
    });

    it("expands a global mapped alias over a local type to the shape it resolves to", () => {
        expect.assertions(3);

        expect(expand(`type Post = { id: string; body: string };\ndeclare const subject: Omit<Post, "body">[];`)).toBe("{ id: string }[]");
        expect(expand(`interface Post { id: string; body: string }\ndeclare const subject: Partial<Post>;`)).toBe("{ id?: string; body?: string }");
        expect(
            expand(`import type { Author } from "./types";\ndeclare const subject: Pick<Author, "name">;`, {
                "/app/types.ts": `export interface Author { name: string; email: string }`,
            }),
        ).toBe("{ name: string }");
    });

    it("keeps a global generic expansion cannot reproduce by name, over expanded arguments", () => {
        expect.assertions(3);

        const record = expand(`interface Post { id: string }\ndeclare const subject: Record<string, Post>;`);

        expect(record).toBe("Record<string, { id: string }>");
        expect(expand(`interface Post { id: string }\ndeclare const subject: Map<string, Post>;`)).toBe("Map<string, { id: string }>");
        expect(typeErrorsIn(`declare const probe: ${String(record)};`)).toStrictEqual([]);
    });

    it("keeps `Required`'s removed optionality when expanding a mapped alias", () => {
        expect.assertions(1);

        expect(expand(`interface Post { id?: string; body: string }\ndeclare const subject: Required<Post>;`)).toBe("{ id: string; body: string }");
    });

    it("keeps the global name of a mapped type whose keys are not literals, rather than writing `{}`", () => {
        expect.assertions(2);

        expect(expand(`interface Post { id: string }\ndeclare const subject: Record<\`k\${string}\`, Post>;`)).toBe(`Record<\`k\${string}\`, { id: string }>`);
        expect(expand(`interface Post { id: string }\ndeclare const subject: Record<symbol, Post>;`)).toBe("Record<symbol, { id: string }>");
    });

    it("declines a generic declared inside a global namespace or an ambient module, whose bare name does not resolve", () => {
        expect.assertions(2);

        expect(
            expand(`interface Post { id: string }\ndeclare const subject: App.Paged<Post>;`, {
                "/app/globals.d.ts": `declare namespace App { interface Paged<T> { [key: string]: T } }`,
            }),
        ).toBeUndefined();
        expect(
            expand(`interface Post { id: string }\ndeclare const subject: import("virtual:thing").Page<Post>;`, {
                "/app/ambient.d.ts": `declare module "virtual:thing" { interface Page<T> { [key: string]: T } }`,
            }),
        ).toBeUndefined();
    });

    it("qualifies a type the handler imports, keeping the alias rather than flattening it", () => {
        expect.assertions(1);

        // The qualifier names the file the specifier RESOLVED to, carrying the
        // extension that file is emitted as — `./types` resolves to `types.ts`,
        // emitted as `.js`. `_generated/` output is consumed under NodeNext,
        // where the extension is mandatory, so the written spelling would not
        // resolve there.
        expect(expand(`import type { Post } from "./types";\ndeclare const subject: Post;`, { "/app/types.ts": `export interface Post { id: string }` })).toBe(
            `import("./types.js").Post`,
        );
    });

    it("expands a non-exported type from another module, which has no `import(…)` qualifier", () => {
        expect.assertions(2);

        const hidden = { "/app/types.ts": `interface Hidden { id: string }\nexport declare function make(): Hidden;` };
        const shown = { "/app/types.ts": `export interface Shown { id: string }\nexport declare function make(): Shown;` };

        expect(expand(`import { make } from "./types";\ndeclare const subject: ReturnType<typeof make>;`, hidden)).toBe("{ id: string }");
        // The exported control keeps the checker's own qualifier rather than
        // expanding — the fix is narrow to declarations a module keeps to itself.
        expect(expand(`import { make } from "./types";\ndeclare const subject: ReturnType<typeof make>;`, shown)).toBe('import("./types").Shown');
    });

    it("keeps a non-exported alias the checker INLINED verbatim, rather than expanding it", () => {
        expect.assertions(1);

        // The other half of the rule above, and the half that got lost (#810).
        // "Not exported from its own module" does not imply "printed bare": an
        // alias the checker has already inlined prints as its STRUCTURE, which is
        // self-contained and needs no renaming at all.
        //
        // This is the shape `v.object(...)` infers — a mapped type split into an
        // optional half and a required half — so answering `expand` here erased
        // the return type of every `Infer<v.object(…)>` procedure to `unknown`.
        expect(expand(`import { make } from "./shape";\ndeclare const subject: ReturnType<typeof make>;`, INLINED_SHAPE_MODULE)).toBe(
            "({ body?: string | undefined; } & { title: string; }) | null",
        );
    });

    it("still expands a non-exported name carrying a `$`, which is both an identifier character and a regex anchor", () => {
        expect.assertions(1);

        // The bare-name test builds a pattern from the name. `$` is legal in an
        // identifier (and TypeScript itself mints `Foo$1` when two declarations
        // collide), so an unescaped one would anchor at end-of-input, match
        // nothing, and wave the bare name through as "already inlined" — a
        // TS2304 in `_generated/`, which is precisely what #781 closed.
        expect(
            expand(`import { make } from "./types";\ndeclare const subject: ReturnType<typeof make>;`, {
                "/app/types.ts": `interface Page$1 { id: string }\nexport declare function make(): Page$1;`,
            }),
        ).toBe("{ id: string }");
    });

    it("declines an inlined alias whose text spells a module-scoped value name", () => {
        expect.assertions(2);

        // An inlined alias is self-contained only in TYPE space. Its text can
        // still carry a VALUE name — the unique-symbol brand's `[brand]` key, a
        // `typeof helper` — that resolves nowhere from `_generated/`: a TS2304
        // with `lunora codegen` exiting 0. `unknown` compiles; that text does not.
        expect(
            expand(`import { make } from "./leaf";\ndeclare const subject: ReturnType<typeof make>;`, {
                "/app/leaf.ts": [
                    "declare const brand: unique symbol;",
                    "type Id = string & { readonly [brand]: true };",
                    "interface Leaf { id: Id; name: string }",
                    "export declare function make(): Leaf;",
                ].join("\n"),
            }),
        ).toBeUndefined();
        expect(
            expand(`import { make } from "./helper";\ndeclare const subject: ReturnType<typeof make>;`, {
                "/app/helper.ts": ["declare function helper(): void;", "type Holder = { run: typeof helper };", "export declare function make(): Holder;"].join(
                    "\n",
                ),
            }),
        ).toBeUndefined();
    });

    it("keeps a symbol-keyed property whose key is GLOBAL", () => {
        expect.assertions(1);

        // `Symbol.iterator` resolves from anywhere, so a type naming it is as
        // printable from `_generated/` as from the handler.
        expect(expand(`declare const subject: { [Symbol.iterator](): Iterator<string> } | null;`)).toBe("{ [Symbol.iterator](): Iterator<string>; } | null");
    });

    it("expands an INTERSECTION rather than declining it", () => {
        expect.assertions(2);

        // `expandObjectType`'s `isObject()` guard is false for an intersection, so
        // before this branch existed an intersection reaching expansion returned
        // `undefined` and the caller fell back to `unknown` — the failure mode
        // behind #810, independent of which classification sent it here.
        expect(expand(`interface A { a: string }\ninterface B { b: number }\ntype Both = A & B;\ndeclare const subject: Both;`)).toBe(
            "{ a: string } & { b: number }",
        );
        // `[]` binds tighter than `&`, so an unparenthesised element would read
        // as `{ a: string } & ({ b: number }[])` — a different type that compiles.
        expect(expand(`interface A { a: string }\ninterface B { b: number }\ntype Both = A & B;\ndeclare const subject: Both[];`)).toBe(
            "({ a: string } & { b: number })[]",
        );
    });

    it("parenthesises a FUNCTION-type member of an intersection or array, keeping the type it describes", () => {
        expect.assertions(4);

        // `=>` binds looser than `&` and `[]`, so unparenthesised text reads as a
        // function RETURNING `void & { meta: … }` (or `void[]`) — a different
        // type that compiles, so no gate downstream would notice.
        const intersection = expand(`interface Inner { v: string }\ndeclare const subject: { f: (() => void) & { meta: Inner } };`);
        const array = expand(`interface Inner { v: string }\ndeclare const subject: { fs: (() => string)[]; inner: Inner };`);

        expect(intersection).toBe("{ f: (() => void) & { meta: { v: string } } }");
        expect(array).toBe("{ fs: (() => string)[]; inner: { v: string } }");

        // And the text means what the checker meant: `meta` is on the function,
        // and the array holds functions.
        expect(typeErrorsIn(`declare const r: ${String(intersection)};\nconst meta: string = r.f.meta.v;\nr.f();`)).toStrictEqual([]);
        expect(typeErrorsIn(`declare const r: ${String(array)};\nconst first: string | undefined = r.fs[0]?.();`)).toStrictEqual([]);
    });

    it("expands an anonymous object that embeds an unreachable local interface", () => {
        expect.assertions(1);

        expect(expand(`interface PostDoc { id: string }\ndeclare const subject: { post: PostDoc };`)).toBe("{ post: { id: string } }");
    });

    it("does NOT decline a function-valued member — encodability is containsUnencodableMember's job", () => {
        expect.assertions(2);

        const source = `interface WithFn { go: () => void; id: string }\ndeclare const subject: WithFn;`;

        // Pinning the division of labour: expansion prints the callable
        // verbatim, and `unwrapHandlerReturn` runs the encodability guard first,
        // so this rendering never reaches `_generated/` on its own.
        expect(expand(source)).toBe("{ go: () => void; id: string }");
        expect(unencodable(source)).toBe(true);
    });
});

/** `Post` and `Tag`, declared in the handler's own module — the names a tuple element must not leak. */
const LOCAL_POST_AND_TAG = "interface Post { id: string }\ninterface Tag { name: string }";

describe("expandUnreachableType over tuples", () => {
    const expandTuple = (subject: string): string | undefined => expand(`${LOCAL_POST_AND_TAG}\ndeclare const subject: ${subject};`);

    it("expands each element of a tuple over a local type", () => {
        expect.assertions(2);

        const rendered = expandTuple("[Post, number]");

        expect(rendered).toBe("[{ id: string }, number]");
        expect(typeErrorsIn(`declare const probe: ${String(rendered)};\nconst check: [{ id: string }, number] = probe;`)).toStrictEqual([]);
    });

    it("keeps `readonly` and writes a rest element with its array suffix", () => {
        expect.assertions(3);

        expect(expandTuple("readonly [Post, ...Tag[]]")).toBe("readonly [{ id: string }, ...{ name: string }[]]");
        expect(expandTuple("[Post, ...Tag[], number]")).toBe("[{ id: string }, ...{ name: string }[], number]");
        expect(expandTuple("[Post, ...(Tag | null)[]]")).toBe("[{ id: string }, ...(null | { name: string })[]]");
    });

    it("keeps labels, and an optional element's `| undefined` as the checker prints it", () => {
        expect.assertions(4);

        expect(expandTuple("[post: Post, count?: number]")).toBe("[post: { id: string }, count?: number | undefined]");
        expect(expandTuple("[post: Post, ...tags: Tag[]]")).toBe("[post: { id: string }, ...tags: { name: string }[]]");
        // Unlabelled, the optional marker follows the element, which has to be grouped first.
        expect(expandTuple("[Post, Tag?]")).toBe("[{ id: string }, (undefined | { name: string })?]");
        // The same form the checker prints for a tuple it can name outright.
        expect(expand(`declare const subject: readonly [label: string, count?: number];`)).toBe("readonly [label: string, count?: number | undefined]");
    });

    it("drops the checker's missing marker from an optional element under exactOptionalPropertyTypes, keeping a written `undefined`", () => {
        expect.assertions(4);

        const project = new Project({
            compilerOptions: { exactOptionalPropertyTypes: true, strict: true },
            skipAddingFilesFromTsConfig: true,
            useInMemoryFileSystem: true,
        });
        const file = project.createSourceFile(
            "/app/handler.ts",
            `export {};\n${LOCAL_POST_AND_TAG}\ndeclare const implicit: [Post?];\ndeclare const written: [(Post | undefined)?];\ndeclare const labelled: [post: Post, count?: number];`,
        );
        const expandExact = (name: string): string | undefined => {
            const declaration = file.getVariableDeclarationOrThrow(name);

            return expandUnreachableType(declaration.getType(), declaration, file.getFilePath(), 0, new Set<Type>());
        };
        const implicit = expandExact("implicit");

        expect(implicit).toBe("[{ id: string }?]");
        expect(expandExact("written")).toBe("[(undefined | { id: string })?]");
        expect(expandExact("labelled")).toBe("[post: { id: string }, count?: number]");

        // `[undefined]` must stay a type error, as it is against the handler's own `[Post?]`.
        const probe = new Project({
            compilerOptions: { exactOptionalPropertyTypes: true, strict: true },
            skipAddingFilesFromTsConfig: true,
            useInMemoryFileSystem: true,
        });

        expect(
            probe
                .createSourceFile("/probe.ts", `export {};\nconst probe: ${String(implicit)} = [undefined];`)
                .getPreEmitDiagnostics()
                .map((diagnostic) => diagnostic.getCode()),
        ).toStrictEqual([2322]);
    });

    it("drops the labels of a tuple that labels only some elements, which older compilers reject", () => {
        expect.assertions(1);

        expect(expandTuple("[post: Post, number]")).toBe("[{ id: string }, number]");
    });

    it("compiles every rendering to the tuple it describes", () => {
        expect.assertions(2);

        const cases = ["readonly [Post, ...Tag[]]", "[post: Post, count?: number]", "[Post, Tag?]", "[Post, ...Tag[], number]"];
        const renderings = cases.map((subject) => expandTuple(subject));
        // Each probe is assigned back to the source tuple, so a rendering that compiles to some OTHER type still fails.
        const probes = renderings.map(
            (rendered, index) =>
                `declare const probe${String(index)}: ${String(rendered)};\nconst check${String(index)}: ${String(cases[index])} = probe${String(index)};`,
        );

        expect(renderings).not.toContain(undefined);
        expect(typeErrorsIn(`${LOCAL_POST_AND_TAG}\n${probes.join("\n")}`)).toStrictEqual([]);
    });

    it("writes an array of tuples without grouping a mutable tuple, and groups a readonly one", () => {
        expect.assertions(3);

        expect(expandTuple("[Post, number][]")).toBe("[{ id: string }, number][]");

        const readonlyElements = expandTuple("(readonly [Post])[]");

        // Ungrouped, `readonly [A][]` is a readonly ARRAY of mutable tuples.
        expect(readonlyElements).toBe("(readonly [{ id: string }])[]");
        expect(typeErrorsIn(`declare const probe: ${String(readonlyElements)};\nprobe[0] = [{ id: "" }];`)).toStrictEqual([]);
    });

    it("expands a tuple nested in a Record, a Map, an Omit result and an object", () => {
        expect.assertions(4);

        expect(expandTuple("Record<string, [Post, number]>")).toBe("Record<string, [{ id: string }, number]>");
        expect(expandTuple("Map<string, [Post, Tag]>")).toBe("Map<string, [{ id: string }, { name: string }]>");
        expect(expandTuple(`Omit<{ pair: [Post, Tag]; x: string }, "x">`)).toBe("{ pair: [{ id: string }, { name: string }] }");
        expect(expandTuple("{ page: [Post, ...Tag[]] | null }")).toBe("{ page: null | [{ id: string }, ...{ name: string }[]] }");
    });

    it("expands a local alias of a tuple, and qualifies an imported one", () => {
        expect.assertions(2);

        expect(expand(`${LOCAL_POST_AND_TAG}\ntype Pair = [Post, number];\ndeclare const subject: Pair[];`)).toBe("[{ id: string }, number][]");
        expect(
            expand(`import type { Pair } from "./pair";\ndeclare const subject: [Pair, number];`, {
                "/app/pair.ts": `interface Post { id: string }\nexport type Pair = [Post, number];`,
            }),
        ).toBe(`[import("./pair.js").Pair, number]`);
    });

    it("renders an enum element by value", () => {
        expect.assertions(1);

        expect(expand(`enum Status { Done = "done", Open = "open" }\ndeclare const subject: [Status.Done, number];`)).toBe(`["done", number]`);
    });

    it("declines a tuple carrying a class instance, while expanding the same tuple over a plain type", () => {
        expect.assertions(2);

        expect(expandTuple("[Post, Tag]")).toBe("[{ id: string }, { name: string }]");
        expect(expand(`class Money { format(): string { return ""; } }\ndeclare const subject: [Money, number];`)).toBeUndefined();
    });
});

describe("expandUnreachableType property order", () => {
    /** Expands `subject` after the checker has resolved `keys` first, so the key literals exist in `keys`' order. */
    const expandAfterKeys = (source: string, siblings: Record<string, string> = {}): { checkerOrder: string[]; expanded: string | undefined } => {
        const project = new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: true });

        for (const [path, text] of Object.entries(siblings)) {
            project.createSourceFile(path, text, { overwrite: true });
        }

        const file = project.createSourceFile("/app/handler.ts", `export {};\n${source}`, { overwrite: true });

        file.getVariableDeclarationOrThrow("keys").getType().getText();

        const declaration = file.getVariableDeclarationOrThrow("subject");
        const type = declaration.getType();

        return {
            checkerOrder: type.getProperties().map((property) => property.getName()),
            expanded: expandUnreachableType(type, declaration, file.getFilePath(), 0, new Set<Type>()),
        };
    };

    it("writes a mapped type's properties in the order the mapped interface declares them", () => {
        expect.assertions(2);

        const { checkerOrder, expanded } = expandAfterKeys(`interface Row { b: string; a: number; c: boolean; x: null }
declare const keys: "c" | "a" | "b";
type View = Omit<Row, "x">;
declare const subject: View;`);

        // The checker's own order follows the key literals, which is what made the expansion unstable.
        expect(checkerOrder).toStrictEqual(["c", "a", "b"]);
        expect(expanded).toBe("{ b: string; a: number; c: boolean }");
    });

    it("orders a Pick by declaration, not by the keys it names", () => {
        expect.assertions(1);

        const { expanded } = expandAfterKeys(`interface Row { b: string; a: number; c: boolean }
declare const keys: "c" | "b";
type View = Pick<Row, "c" | "b">;
declare const subject: View;`);

        expect(expanded).toBe("{ b: string; c: boolean }");
    });

    it("orders an Omit over an intersection of two files' interfaces by file, then by position", () => {
        expect.assertions(1);

        const { expanded } = expandAfterKeys(
            `import type { Other } from "./b";
interface Local { z: string; y: number }
declare const keys: "y" | "x" | "z";
type View = Omit<Local & Other, "w">;
declare const subject: View;`,
            { "/app/b.ts": "interface B { x: boolean; w: string }\nexport type Other = B;\n" },
        );

        expect(expanded).toBe("{ x: boolean; z: string; y: number }");
    });

    it("keeps optional members optional and drops readonly, as before", () => {
        expect.assertions(1);

        const { expanded } = expandAfterKeys(`interface Row { readonly b?: string; a: number; x: null }
declare const keys: "a" | "b";
type View = Omit<Row, "x">;
declare const subject: View;`);

        expect(expanded).toBe("{ b?: string; a: number }");
    });

    it("still declines a type with an index signature or a call signature", () => {
        expect.assertions(2);

        expect(
            expandAfterKeys(`interface Row { b: string; [key: string]: string }
declare const keys: "b";
declare const subject: Row;`).expanded,
        ).toBeUndefined();
        expect(
            expandAfterKeys(`interface Row { b: string; (): void }
declare const keys: "b";
declare const subject: Row;`).expanded,
        ).toBeUndefined();
    });

    it("puts properties with no declaration last, by name", () => {
        expect.assertions(1);

        const { expanded } = expandAfterKeys(`interface Local { z: string }
declare const keys: "b" | "a";
declare const subject: { [K in "b" | "a"]: Local };`);

        expect(expanded).toBe("{ a: { z: string }; b: { z: string } }");
    });

    it("keeps an interface chain across two files in the checker's order, own members first", () => {
        expect.assertions(1);

        const { expanded } = expandAfterKeys(
            `import type { Decision } from "./spend";
interface Status extends Decision { periodStart: number; warnCustomized: boolean }
declare const keys: "warnMinor" | "level" | "capMinor";
declare const subject: Status;`,
            {
                "/app/spend.ts":
                    "interface Limits { capMinor: number; warnMinor: number }\nexport interface Decision extends Limits { level: string; spendMinor: number }\n",
            },
        );

        expect(expanded).toBe("{ periodStart: number; warnCustomized: boolean; level: string; spendMinor: number; capMinor: number; warnMinor: number }");
    });

    // A known limit, not a wish: an object spread of a mapped type is an object
    // literal type, not a mapped one, so it keeps the checker's order, and that
    // order is still the key literals'. Sorting object literals too would move
    // every `{ ...doc, extra }` across files.
    it("leaves a spread of a mapped type in the checker's (key literal) order", () => {
        expect.assertions(2);

        const { checkerOrder, expanded } = expandAfterKeys(`interface Row { b: string; a: number; c: boolean; x: null }
interface Local { z: string }
declare const keys: "c" | "a" | "b";
declare const view: Omit<Row, "x">;
const spread = { ...view, d: null as unknown as Local };
declare const subject: typeof spread;`);

        expect(checkerOrder).toStrictEqual(["d", "c", "a", "b"]);
        expect(expanded).toBe("{ d: { z: string }; c: boolean; a: number; b: string }");
    });

    it("leaves a plain interface in its declared order", () => {
        expect.assertions(1);

        const { expanded } = expandAfterKeys(`interface Row { b: string; a: number }
declare const keys: "a" | "b";
declare const subject: Row;`);

        expect(expanded).toBe("{ b: string; a: number }");
    });
});

describe("referencesUnreachableLocalType", () => {
    it("is true for a type declared in the handler's own module", () => {
        expect.assertions(1);

        expect(unreachable(`interface Local { id: string }\ndeclare const subject: Local;`)).toBe(true);
    });

    it("is false for a shape naming only globals", () => {
        expect.assertions(1);

        expect(unreachable(`declare const subject: { at: Date; ids: string[] };`)).toBe(false);
    });

    it("is false when the checker already prints the type as its own `import(…)` qualifier", () => {
        expect.assertions(1);

        // Not imported at the handler, so the printed text is self-contained and
        // resolves from `_generated/` unchanged.
        expect(unreachable(`declare const subject: import("./types").Post;`, { "/app/types.ts": `export interface Post { id: string }` })).toBe(false);
    });

    it("is true for a type another module does NOT export — there is no `import(…)` qualifier for the checker to print", () => {
        expect.assertions(1);

        // The `import("…").X` form is spelled as an export access, so a module
        // that keeps a declaration to itself has no such spelling and the checker
        // falls back to the bare name. Treating "not imported here" as "already
        // self-contained" put that bare name into `api.ts` AND `functions.ts` as a
        // TS2304 while `lunora codegen` exited 0.
        expect(
            unreachable(`import { make } from "./types";\ndeclare const subject: ReturnType<typeof make>;`, {
                "/app/types.ts": `interface Hidden { id: string }\nexport declare function make(): Hidden;`,
            }),
        ).toBe(true);
    });

    it("is false for a non-exported alias the checker INLINED — there is no name in the text to rename", () => {
        expect.assertions(1);

        // The paired half of the case above, and the one that was over-caught
        // (#810): "not exported from its own module" was read as "printed bare",
        // but the checker prints an already-inlined alias as its structure. The
        // text is then self-contained, and answering `true` sent it to an
        // expander that cannot reproduce an intersection — so the whole return
        // type became `unknown`, silently, with codegen exiting 0.
        expect(unreachable(`import { make } from "./shape";\ndeclare const subject: ReturnType<typeof make>;`, INLINED_SHAPE_MODULE)).toBe(false);
    });

    it("is false for a member of an ambient `declare module` block, which is exported without the keyword", () => {
        expect.assertions(1);

        expect(
            unreachable(`declare const subject: import("virtual:thing").Thing;`, {
                "/app/ambient.d.ts": `declare module "virtual:thing" { interface Thing { id: string } }`,
            }),
        ).toBe(false);
    });

    it("is true for a type the handler IMPORTS — the checker prints it bare, which does not resolve", () => {
        expect.assertions(1);

        expect(
            unreachable(`import type { Post } from "./types";\ndeclare const subject: Post;`, { "/app/types.ts": `export interface Post { id: string }` }),
        ).toBe(true);
    });

    it("descends tuple elements, rest elements included", () => {
        expect.assertions(3);

        expect(unreachable(`interface Post { id: string }\ndeclare const subject: [Post, number];`)).toBe(true);
        expect(unreachable(`interface Tag { name: string }\ndeclare const subject: readonly [string, ...Tag[]];`)).toBe(true);
        expect(unreachable(`declare const subject: [label: string, count?: number];`)).toBe(false);
    });

    it("descends the arguments of a global alias the checker prints by name", () => {
        expect.assertions(2);

        // `Omit<Post, "body">` resolves to a mapped type with no type arguments of
        // its own; `Post` is only reachable through the alias's arguments.
        expect(unreachable(`type Post = { id: string; body: string };\ndeclare const subject: Omit<Post, "body">;`)).toBe(true);
        expect(unreachable(`interface Post { id: string }\ndeclare const subject: Record<string, Post>;`)).toBe(true);
    });

    it("descends object properties, so an anonymous wrapper around an unreachable type is caught", () => {
        expect.assertions(1);

        expect(unreachable(`interface PostDoc { id: string }\ndeclare const subject: { post: PostDoc };`)).toBe(true);
    });

    it("terminates on a self-referential type", () => {
        expect.assertions(1);

        expect(unreachable(`interface Tree { value: string; child: Tree }\ndeclare const subject: Tree;`)).toBe(true);
    });
});

describe("containsUnencodableMember", () => {
    it("is false for the built-ins encodeWire supports", () => {
        expect.assertions(1);

        // Globals are trusted and NOT descended into: walking `Date`'s members
        // would report it unencodable on the strength of `getTime()`.
        expect(unencodable(`declare const subject: { at: Date; blob: Uint8Array; seen: Map<string, number>; set: Set<string> };`)).toBe(false);
    });

    it("is true for a class instance reached through a plain object member", () => {
        expect.assertions(1);

        expect(unencodable(`class Money { format(): string { return ""; } }\ninterface Wrap { at: Money }\ndeclare const subject: Wrap;`)).toBe(true);
    });

    it("is true for a class carried inside a supported container", () => {
        expect.assertions(2);

        const money = `class Money { format(): string { return ""; } }`;

        expect(unencodable(`${money}\ndeclare const subject: Map<string, Money>;`)).toBe(true);
        expect(unencodable(`${money}\ndeclare const subject: Money[];`)).toBe(true);
    });

    it("is true for a class or a function carried in a tuple element", () => {
        expect.assertions(3);

        expect(unencodable(`class Money { format(): string { return ""; } }\ndeclare const subject: [Money, number];`)).toBe(true);
        expect(unencodable(`interface Post { id: string }\ndeclare const subject: [Post, (() => void)?];`)).toBe(true);
        expect(unencodable(`interface Post { id: string }\ndeclare const subject: readonly [Post, ...Post[]];`)).toBe(false);
    });

    it("is true for a callable member", () => {
        expect.assertions(1);

        expect(unencodable(`interface WithFn { go: () => void; id: string }\ndeclare const subject: WithFn;`)).toBe(true);
    });

    it("walks a mapped type over a user type, though `lib` declares the mapping", () => {
        expect.assertions(2);

        expect(unencodable(`class Money { amount = 1; format(): string { return ""; } }\ndeclare const subject: Omit<Money, "amount">;`)).toBe(true);
        expect(unencodable(`interface Post { id: string; run: () => void }\ndeclare const subject: Pick<Post, "run">;`)).toBe(true);
    });

    it("is false for an index signature — a Record-shaped return encodes fine", () => {
        expect.assertions(2);

        expect(unencodable(`declare const subject: Record<string, number>;`)).toBe(false);
        expect(unencodable(`interface Bag { [key: string]: number }\ndeclare const subject: Bag;`)).toBe(false);
    });

    it("terminates on a self-referential type while still finding the unencodable member", () => {
        expect.assertions(1);

        expect(unencodable(`interface Tree { child: Tree; go: () => void }\ndeclare const subject: Tree;`)).toBe(true);
    });

    it("finds a class however deeply it is nested", () => {
        expect.assertions(3);

        // This walk used to stop at `MAX_EXPANSION_DEPTH` and answer "encodable"
        // for whatever it had not looked at, so a class below that depth reached
        // `api.ts` verbatim and published its methods to clients for a value
        // `encodeWire` throws on.
        expect(unencodable(`declare const subject: import("./deep").L0;`, nestedModule(8, "Money"))).toBe(true);
        expect(unencodable(`declare const subject: import("./deep").L0;`, nestedModule(9, "Money"))).toBe(true);
        expect(unencodable(`declare const subject: import("./deep").L0;`, nestedModule(14, "Money"))).toBe(true);
    });

    it("walks a shared subtype once, not once per path", () => {
        expect.assertions(2);

        // `seen` is per-PATH, so without a memo a shared subtype is re-walked
        // once per path that reaches it — exponential in paths, not linear in
        // types. This shape took 1.7s at 10 levels and did not finish at 12
        // while the ceiling was 8 (the ceiling was capping the blowup, not the
        // depth), so raising the ceiling exposed it.
        const wide = (levels: number, properties: number): string => {
            const declarations = Array.from({ length: levels }, (_unused, index) => {
                const next = index + 1 < levels ? `L${String(index + 1)}` : "string";
                const members = Array.from({ length: properties }, (_v, slot) => `p${String(slot)}: ${next}`).join("; ");

                return `interface L${String(index)} { ${members} }`;
            });

            return `${declarations.join("\n")}\ndeclare const subject: L0;`;
        };

        const started = Date.now();

        expect(unencodable(wide(12, 6))).toBe(false);
        // Generous — the point is linear-vs-exponential, not a timing budget.
        expect(Date.now() - started).toBeLessThan(10_000);
    });

    it("does not refuse ordinary deep types", () => {
        expect.assertions(3);

        // Refusing at `MAX_EXPANSION_DEPTH` was far more aggressive than it
        // looked: the walk spends two units per nesting level (one for the
        // property, one for the `T | undefined` union or the array element), so
        // the real budget was four. A five-level optional settings blob came
        // back `unknown`, with no diagnostic — the same silent failure this
        // check exists to prevent. The ceiling is now stack insurance only;
        // `seen` is what terminates recursion.
        expect(unencodable(`declare const subject: import("./deep").L0;`, nestedModule(8, "string"))).toBe(false);
        expect(unencodable(`declare const subject: import("./deep").L0;`, nestedModule(14, "string"))).toBe(false);
        expect(unencodable(`declare const subject: { v?: { v?: { v?: { v?: { v?: string } } } } };`)).toBe(false);
    });
});
