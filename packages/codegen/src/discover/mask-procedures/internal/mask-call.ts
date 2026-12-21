import type { CallExpression, Node as TsNode, Project } from "ts-morph";
import { Node } from "ts-morph";

import type { MaskColumnMetadataIR } from "../../../ir";
import { listLunoraSourceFiles, lunoraRelativePath, propertyKeyName } from "../../ast";
import { wrappedCallsInChain } from "../../builder-chain";
import { resolvesToImportedName } from "../../callee";
import exportedProcedureChains from "../../functions/exported-procedure-chains";

/**
 * True when `node` is a `CallExpression` whose callee resolves to the name
 * `"mask"` — a bare identifier (`mask(policies)`), a property access
 * (`maskModule.mask(policies)`), or an import alias (`import { mask as hide }`
 * called as `hide(policies)`). Matched by name (not import origin) so the check
 * is robust even when ts-morph has degraded type info — exactly the discipline
 * `discover/rls-procedures` uses for `rls`, and it shares the same helper.
 */
const isMaskCall = (node: TsNode): boolean => {
    if (!Node.isCallExpression(node)) {
        return false;
    }

    return resolvesToImportedName(node.getExpression(), "mask");
};

/**
 * The declared name of an object-literal member (`email: …`, `email() {}`,
 * `email`), or `undefined` for a member kind that has no static name.
 *
 * A string-literal key is read through its literal VALUE, not `getName()`.
 * `getName()` renders the name node's source text, so `mask({ "users": … })`
 * came back as `"users"` with the quote characters attached — a table name that
 * matches nothing. That is not cosmetic: `assertNoMaskedShapeTable` keys its
 * masked-column map on this string and looks it up by `ShapeIR.table`, which is
 * always unquoted, so the lookup missed and the fail-closed guard let a
 * `defineShape` replicating a masked column through. `LUNORA_MASK_METADATA` and
 * the PII strategy lint keyed off the same string and missed for the same
 * reason. Quoting a key is ordinary TypeScript, so nothing warned.
 *
 * A string-literal key is read through `propertyKeyName`, the one helper every
 * discover pass uses for this. A COMPUTED key over a non-literal expression
 * still resolves to its bracketed source text rather than `undefined` — deliberate, and `hasComputedName` below
 * rejects those independently rather than relying on this returning `undefined`.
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

export type { MaskCallSite };
export { hasComputedName, isMaskCall, maskCallsInChain, maskCallSites, memberName, strategyOf };
