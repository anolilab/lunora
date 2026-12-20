import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";
import { describe, expect, it } from "vitest";

const directory = dirname(fileURLToPath(import.meta.url));

/** The first fenced `tsx` block of the hook's doc comment, with the comment's ` * ` gutter removed. */
const documentedExample = (): string => {
    const source = readFileSync(join(directory, "../src/use-query-provenance.ts"), "utf8");
    const block = /```tsx\n([\s\S]*?)```/.exec(source)?.[1];

    if (block === undefined) {
        throw new Error("the hook's doc comment has no tsx example");
    }

    return block.replaceAll(/^ \* ?/gm, "");
};

/** What the example leaves to its surroundings: the generated API, a prop, and the two hooks, typed as the package types them. */
const PRELUDE = `
import type { QueryProvenance } from "../../client/src/types";

declare const api: { messages: { list: { __lunoraRef: "messages.list" } } };
declare const channelId: string;
declare const useQuery: (fn: unknown, args: unknown) => unknown;
declare const useQueryProvenance: (fn: unknown, args: unknown) => QueryProvenance;
export {};
`;

const diagnosticsOf = (snippet: string): string[] => {
    const fileName = join(directory, "documented-example.tsx");
    const text = `${PRELUDE}${snippet}`;
    const options: ts.CompilerOptions = {
        jsx: ts.JsxEmit.ReactJSX,
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        noEmit: true,
        skipLibCheck: true,
        strict: true,
        target: ts.ScriptTarget.ES2022,
        types: [],
    };
    const host = ts.createCompilerHost(options);
    const readFile = host.readFile.bind(host);
    const fileExists = host.fileExists.bind(host);

    host.fileExists = (path) => path === fileName || fileExists(path);
    host.readFile = (path) => (path === fileName ? text : readFile(path));
    host.getSourceFile = (
        (getSourceFile) => (path, languageVersion, onError, shouldCreate) =>
            path === fileName ? ts.createSourceFile(path, text, languageVersion) : getSourceFile(path, languageVersion, onError, shouldCreate)
    )(host.getSourceFile.bind(host));

    const program = ts.createProgram([fileName], options, host);

    return ts
        .getPreEmitDiagnostics(program, program.getSourceFile(fileName))
        .map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"));
};

describe("useQueryProvenance documentation", () => {
    it("shows an example that type-checks, narrowing the provenance before it reads `cachedAt`", () => {
        expect.assertions(2);

        const example = documentedExample();

        expect(example).toContain("useQueryProvenance(");
        expect(diagnosticsOf(example)).toStrictEqual([]);
    });

    it("catches the read of `cachedAt` that skips the narrowing", () => {
        expect.assertions(1);

        const diagnostics = diagnosticsOf("const { cachedAt } = useQueryProvenance(api.messages.list, { channelId });");

        expect(diagnostics.join("\n")).toContain("'cachedAt' does not exist");
    });
});
