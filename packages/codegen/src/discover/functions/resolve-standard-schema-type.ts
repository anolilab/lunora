import type { Node, Type } from "ts-morph";

import type { StandardSchemaSide } from "../../parse-validator";
import { recordErasedOutput } from "../erased-returns";
import isAnyDegraded from "./internal/any-token";
import { canonicalTypeText } from "./internal/canonical-type-text";
import standardTypesSide from "./internal/standard-types-side";
import { expandUnreachableType, referencesUnreachableLocalType } from "./internal/type-expansion";

/** Whether `undefined extends type`. An `any` says nothing: it is a checker without tsconfig wiring. */
const admitsUndefined = (type: Type): boolean =>
    type.isUndefined() || type.isUnknown() || type.isVoid() || (type.isUnion() && type.getUnionTypes().some((member) => admitsUndefined(member)));

/**
 * Whether a caller may leave the key out. An input of bare `unknown` does not say: a coercing schema
 * (`z.coerce.number()`) declares it and rejects `undefined`, so the output answers, as the runtime
 * check does by parsing `undefined`.
 */
const inputAdmitsUndefined = (type: Type, node: Node): boolean => {
    if (!type.isUnknown()) {
        return admitsUndefined(type);
    }

    const output = standardTypesSide(node.getType(), node, "output");

    return output === undefined || admitsUndefined(output);
};

/** Renders one side as TS source, through the same guards as the handler-return path. */
const resolveText = (type: Type, node: Node, side: "input" | "output"): string | undefined => {
    const rendered = canonicalTypeText(type.getText(node));

    if (!rendered || rendered === "any" || rendered === "never" || isAnyDegraded(rendered)) {
        return undefined;
    }

    const filePath = node.getSourceFile().getFilePath();

    if (referencesUnreachableLocalType(type, node, filePath)) {
        const expanded = expandUnreachableType(type, node, filePath, 0, new Set<Type>());

        // Same silent downgrade as the handler-return path, reported the same
        // way: the caller turns `undefined` into `unknown` and nothing else says
        // a declared output type was dropped (issue #810). Only reported for
        // `.output(...)`; the same schema in a table or `.input(...)` is no return.
        if (expanded === undefined && side === "output") {
            recordErasedOutput(rendered);
        }

        return expanded === undefined ? undefined : canonicalTypeText(expanded);
    }

    return rendered;
};

/**
 * The inferred type of a `v.from(externalSchema)` argument, rendered for
 * `_generated/`.
 *
 * Reads `~standard.types.output` (or `.input`) off the wrapped schema — the
 * properties Standard Schema v1 exposes precisely so tooling can recover the
 * inferred types. `output` is what reaches the handler and what a row holds;
 * `input` is what a caller may send, which differs once the schema defaults or
 * transforms (zod `.default()`, `.transform()`), so procedure args render it.
 *
 * Runs the result through the same guards as the handler-return path: an
 * `any`-degraded render (checker without tsconfig wiring) falls back to
 * `unknown` rather than misleading, and a locally-declared type unreachable
 * from `_generated/` is structurally expanded rather than emitted as a bare
 * name that would not resolve. Returns `undefined` when nothing safe can be
 * produced, leaving the caller on `unknown`. Whether the side admits
 * `undefined` is reported either way, since it decides the key's optionality;
 * the whole result is `undefined` when the schema declares no `~standard.types`.
 */
const resolveStandardSchemaType = (node: Node, side: "input" | "output"): StandardSchemaSide | undefined => {
    const type = standardTypesSide(node.getType(), node, side);

    if (type === undefined) {
        return undefined;
    }

    return { acceptsUndefined: side === "input" ? inputAdmitsUndefined(type, node) : admitsUndefined(type), text: resolveText(type, node, side) };
};

export default resolveStandardSchemaType;
