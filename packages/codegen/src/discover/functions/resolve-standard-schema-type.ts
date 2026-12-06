import type { Node, Type } from "ts-morph";

import { recordErasedOutput } from "../erased-returns";
import isAnyDegraded from "./internal/any-token";
import { canonicalTypeText } from "./internal/canonical-type-text";
import { expandUnreachableType, referencesUnreachableLocalType } from "./internal/type-expansion";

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
 * produced, leaving the caller on `unknown`.
 */
const resolveStandardSchemaType = (node: Node, side: "input" | "output" = "output"): string | undefined => {
    const standard = node.getType().getProperty("~standard");

    if (!standard) {
        return undefined;
    }

    const types = standard.getTypeAtLocation(node).getProperty("types");

    if (!types) {
        return undefined;
    }

    const property = types.getTypeAtLocation(node).getNonNullableType().getProperty(side);

    if (!property) {
        return undefined;
    }

    const outputType = property.getTypeAtLocation(node);
    const rendered = canonicalTypeText(outputType.getText(node));

    if (!rendered || rendered === "any" || rendered === "never" || isAnyDegraded(rendered)) {
        return undefined;
    }

    const filePath = node.getSourceFile().getFilePath();

    if (referencesUnreachableLocalType(outputType, node, filePath)) {
        const expanded = expandUnreachableType(outputType, node, filePath, 0, new Set<Type>());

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

export default resolveStandardSchemaType;
