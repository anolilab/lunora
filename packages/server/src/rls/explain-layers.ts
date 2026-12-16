/**
 * The order of a chain's `rls()` and `mask()` steps, as the access explainer needs it.
 *
 * Consecutive `rls()` steps build one `ctx.db` wrapper; a `mask()` that wraps `ctx.db` ends it, and
 * the next `rls()` step wraps the mask instead (see `RLS_CHAIN_SYMBOL` in `./middleware`). Which
 * wrapper a step lands in decides what reaches the `.rls("required")` guard and which policy a write
 * checks first, so the explainer needs the steps in order — including inside a composed bundle, whose
 * flat rls and mask tags lose it. A mask's `bypass` rides along: a mask that a caller bypasses wraps
 * nothing, so it ends no wrapper. A `storageRules()` step is recorded too: it replaces `ctx.db` only on a
 * request that has `ctx.storage`, which the explainer cannot tell, and then splits the chain as a mask does.
 */
import { readMaskTag } from "../mask/policy-tag";
import type { RlsTag } from "./policy-tag";
import { readRlsTags } from "./policy-tag";
import type { PolicyContext, Role } from "./types";

type ExplainLayer =
    | {
          readonly bypass?: (context: PolicyContext) => boolean;
          /** The masked column names per table, as the mask's tag carries them. */
          readonly columns: ReadonlyMap<string, ReadonlySet<string>>;
          readonly kind: "mask";
          readonly roles: ReadonlyArray<Role>;
      }
    | { readonly kind: "rls"; readonly tag: RlsTag }
    | { readonly kind: "storage" };

const LAYERS_TAG = Symbol.for("lunora.rls.explain-layers");

/** Attach the ordered layers to a middleware function. Returns the same reference. */
const tagExplainLayers = <M extends object>(middleware: M, layers: ReadonlyArray<ExplainLayer>): M => {
    Object.defineProperty(middleware, LAYERS_TAG, { configurable: true, enumerable: false, value: layers });

    return middleware;
};

/**
 * The layers a middleware carries. A middleware stamped by neither `mask()` nor the composer gives its
 * rls tags, then a mask without a bypass when it carries a mask tag.
 */
const readExplainLayers = (middleware: unknown): ReadonlyArray<ExplainLayer> => {
    if (middleware === null || (typeof middleware !== "function" && typeof middleware !== "object")) {
        return [];
    }

    const stamped = (middleware as Record<PropertyKey, unknown>)[LAYERS_TAG] as ReadonlyArray<ExplainLayer> | undefined;

    if (stamped !== undefined) {
        return stamped;
    }

    const rlsLayers = readRlsTags(middleware).map((tag): ExplainLayer => {
        return { kind: "rls", tag };
    });

    const maskTag = readMaskTag(middleware);

    return maskTag === undefined ? rlsLayers : [...rlsLayers, { columns: maskTag.columns, kind: "mask", roles: [] }];
};

export type { ExplainLayer };
export { readExplainLayers, tagExplainLayers };
