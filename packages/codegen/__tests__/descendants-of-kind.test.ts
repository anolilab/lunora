import { Node, Project, SyntaxKind } from "ts-morph";
import { describe, expect, it } from "vitest";

import { descendantsOfKind } from "../src/discover/ast";

const SOURCE = `
import { mutation } from "./_generated/server";

/** Counts with {@link mutation} and \`limit\`. */
export const add = mutation({
    handler: async (ctx, args: { limit: number }) => {
        const total = args.limit + 1;
        await ctx.db.insert("counters", { total, label: "sum" });
        return total;
    },
});
`;

const sourceFileOf = (code: string) => new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: true }).createSourceFile("file.ts", code);

describe(descendantsOfKind, () => {
    it("finds the nodes ts-morph's walk finds, in the same order, as the project's own wrappers", () => {
        expect.hasAssertions();

        for (const kind of [SyntaxKind.CallExpression, SyntaxKind.PropertyAccessExpression, SyntaxKind.StringLiteral, SyntaxKind.ReturnStatement]) {
            const sourceFile = sourceFileOf(SOURCE);
            const expected = sourceFile.getDescendantsOfKind(kind);
            const found = descendantsOfKind(sourceFile, kind);

            expect(found.map((node) => node.getText())).toStrictEqual(expected.map((node) => node.getText()));
            // The same objects, not lookalikes: callers compare nodes by identity and read their types and symbols.
            expect(found.every((node, index) => node === expected[index])).toBe(true);
        }
    });

    it("finds identifiers in code, not in doc comments", () => {
        expect.hasAssertions();

        const sourceFile = sourceFileOf(SOURCE);
        const names = descendantsOfKind(sourceFile, SyntaxKind.Identifier).map((node) => node.getText());

        expect(names).toContain("mutation");
        expect(names.filter((name) => name === "limit")).toHaveLength(2);
        // `{@link mutation}` in the JSDoc is not a use of the import.
        expect(names.filter((name) => name === "mutation")).toHaveLength(2);
    });

    it("searches only below the node it is given", () => {
        expect.hasAssertions();

        const handler = sourceFileOf(SOURCE).getFirstDescendantByKindOrThrow(SyntaxKind.ArrowFunction);

        expect(descendantsOfKind(handler, SyntaxKind.CallExpression).map((call) => call.getExpression().getText())).toStrictEqual(["ctx.db.insert"]);
    });

    it("returns wrappers the type checker can read", () => {
        expect.hasAssertions();

        const sourceFile = sourceFileOf(`const limit = 3;\nexport const doubled = limit * 2;\n`);
        const identifiers = descendantsOfKind(sourceFile, SyntaxKind.Identifier).filter((node) => node.getText() === "limit");

        expect(identifiers.map((node) => node.getType().getText())).toStrictEqual(["3", "3"]);
        expect(identifiers.every((node) => Node.isIdentifier(node) && node.getSymbol()?.getName() === "limit")).toBe(true);
    });
});
