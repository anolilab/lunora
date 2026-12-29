import type { CallExpression, Node as TsNode, Project } from "ts-morph";
import { Node } from "ts-morph";

import type { MaskColumnMetadataIR } from "../../../ir";
import { listLunoraSourceFiles, lunoraRelativePath, propertyKeyName } from "../../ast";
import { wrappedCallsInChain } from "../../builder-chain";
import exportedProcedureChains from "../../functions/exported-procedure-chains";

/**
 * The declared name of an object-literal member (`email: …`, `email() {}`,
 * `email`), or `undefined` for a member kind that has no static name. Read
 * through `propertyKeyName`, so a quoted key comes back unquoted. A computed
 * non-literal key still yields its bracketed source text rather than
 * `undefined`; callers reject those with {@link hasComputedName}.
 */
const memberName = (member: TsNode): string | undefined => {
    if (
        !Node.isPropertyAssignment(member) &&
        !Node.isShorthandPropertyAssignment(member) &&
        !Node.isMethodDeclaration(member) &&
        !Node.isGetAccessorDeclaration(member)
    ) {
        return undefined;
    }

    return propertyKeyName(member);
};

/**
 * Walk the table → column levels of a `mask(policies)` call, calling `visit` for each named column of each table whose
 * value is an object literal. A non-literal argument or table value visits nothing.
 */
const forEachMaskColumn = (maskCall: CallExpression, visit: (table: string, column: string, columnProperty: TsNode) => void): void => {
    const argument = maskCall.getArguments()[0];

    if (!argument || !Node.isObjectLiteralExpression(argument)) {
        return;
    }

    for (const tableProperty of argument.getProperties()) {
        const table = memberName(tableProperty);

        if (table === undefined || !Node.isPropertyAssignment(tableProperty)) {
            continue;
        }

        const initializer = tableProperty.getInitializer();

        if (!initializer || !Node.isObjectLiteralExpression(initializer)) {
            continue;
        }

        for (const columnProperty of initializer.getProperties()) {
            const column = memberName(columnProperty);

            if (column !== undefined) {
                visit(table, column, columnProperty);
            }
        }
    }
};

/**
 * Every `mask(...)` call carried through a `.use(mask(...))` step of the builder
 * chain rooted at `receiver`, terminal-first. Shares the chain walk with the RLS
 * twin and with `chainUsesWrappedCall`, so all three agree on aliases and on
 * seeing through a `(…)` / `as T` wrapper mid-chain.
 */
const maskCallsInChain = (receiver: TsNode): CallExpression[] => wrappedCallsInChain(receiver, "use", "mask");

/** One `.use(mask(...))` call, with the exported procedure it sits on and the file it is in. */
interface MaskCallSite {
    exportName: string;
    /** Relative to the `lunora/` directory, as the IR rows carry it. */
    file: string;
    maskCall: CallExpression;
}

/**
 * Every `mask(...)` call in the project's exported procedure builder chains, one file at a time. A generator so a
 * caller that only needs to know whether one exists stops reading source files at the first hit.
 */
const maskCallSites = function* (project: Project, lunoraDirectory: string): Generator<MaskCallSite> {
    for (const filePath of listLunoraSourceFiles(lunoraDirectory)) {
        const sourceFile = project.getSourceFile(filePath) ?? project.addSourceFileAtPath(filePath);
        const file = lunoraRelativePath(lunoraDirectory, filePath);

        for (const { name, receiver } of exportedProcedureChains(sourceFile)) {
            for (const maskCall of maskCallsInChain(receiver)) {
                yield { exportName: name, file, maskCall };
            }
        }
    }
};

/**
 * The masking strategy declared for one column property. A string-literal
 * initializer of `"redact"`/`"hash"` maps to that strategy; anything else (a
 * `(value, ctx) => …` function, a shorthand/method member, or a non-literal
 * reference) is `"custom"` — fail-closed: the studio preview renders a fixed
 * sentinel rather than guessing the closure's output.
 */
const strategyOf = (columnProperty: TsNode): MaskColumnMetadataIR["strategy"] => {
    if (Node.isPropertyAssignment(columnProperty)) {
        const initializer = columnProperty.getInitializer();

        if (initializer && Node.isStringLiteral(initializer)) {
            const literal = initializer.getLiteralText();

            if (literal === "redact" || literal === "hash") {
                return literal;
            }
        }
    }

    return "custom";
};

/**
 * True when `member` has a name `memberName` would resolve, but the name
 * is COMPUTED (`[expr]: …`) rather than a plain identifier/string/numeric
 * literal — e.g. `mask({ [tableName]: { email: "redact" } })`. Whether
 * ts-morph's `getName()` renders the bracketed source text or throws for such
 * a member, neither is a table/column name codegen can trust enumerating
 * against, so this is checked independently of `memberName` rather than
 * relying on it returning `undefined`. Covers every member kind `memberName`
 * accepts except `ShorthandPropertyAssignment`, which can't have a computed
 * name by grammar.
 */
const hasComputedName = (member: TsNode): boolean => {
    if (Node.isPropertyAssignment(member) || Node.isMethodDeclaration(member) || Node.isGetAccessorDeclaration(member)) {
        return Node.isComputedPropertyName(member.getNameNode());
    }

    return false;
};

export { forEachMaskColumn, hasComputedName, maskCallsInChain, maskCallSites, memberName, strategyOf };
