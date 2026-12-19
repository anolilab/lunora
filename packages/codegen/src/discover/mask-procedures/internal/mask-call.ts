import type { CallExpression, Node as TsNode } from "ts-morph";
import { Node } from "ts-morph";

import type { MaskColumnMetadataIR } from "../../../ir";
import { propertyKeyName } from "../../ast";
import { wrappedCallsInChain } from "../../builder-chain";
import { resolvesToImportedName } from "../../callee";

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

export { hasComputedName, isMaskCall, maskCallsInChain, memberName, strategyOf };
