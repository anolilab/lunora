/**
 * A memoised answer reads symbols across files, so it is only valid within the program that answered it. An edit
 * to another file builds a new program and checker, and the unchanged file keeps its nodes: a cache keyed on the
 * node alone would keep serving the old program's answer.
 */
import type { Identifier } from "ts-morph";
import { Project, SyntaxKind } from "ts-morph";
import { describe, expect, it } from "vitest";

import memoPerChecker from "../../src/discover/checker-memo";

const fixture = (): { project: Project; use: Identifier } => {
    const project = new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: true });

    project.createSourceFile("/app/value.ts", `export const value = "first";\n`);

    const use = project
        .createSourceFile("/app/use.ts", `import { value } from "./value";\nexport const read = value;\n`)
        .getVariableDeclarationOrThrow("read")
        .getInitializerIfKindOrThrow(SyntaxKind.Identifier);

    return { project, use };
};

describe(memoPerChecker, () => {
    it("answers a node once per program", () => {
        expect.assertions(2);

        const { use } = fixture();
        let computed = 0;
        const typeText = memoPerChecker((identifier: Identifier) => {
            computed += 1;

            return identifier.getType().getText();
        });

        expect([typeText(use), typeText(use)]).toStrictEqual([`"first"`, `"first"`]);
        expect(computed).toBe(1);
    });

    it("answers again once an edit to another file builds a new program", () => {
        expect.assertions(1);

        const { project, use } = fixture();
        const typeText = memoPerChecker((identifier: Identifier) => identifier.getType().getText());

        typeText(use);
        project.getSourceFileOrThrow("/app/value.ts").replaceWithText(`export const value = "second";\n`);

        expect(typeText(use)).toBe(`"second"`);
    });

    it("keeps an `undefined` answer instead of computing it again", () => {
        expect.assertions(1);

        const { use } = fixture();
        let computed = 0;
        const nothing = memoPerChecker((_identifier: Identifier): string | undefined => {
            computed += 1;

            return undefined;
        });

        nothing(use);
        nothing(use);

        expect(computed).toBe(1);
    });
});
