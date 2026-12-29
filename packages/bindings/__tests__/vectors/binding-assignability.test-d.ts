/**
 * The real Cloudflare `Vectorize` binding must satisfy {@link VectorizeIndexLike} with no cast: the assignment IS the assertion.
 *
 * Lives in `@lunora/bindings`, not `@lunora/platform` (which owns the type), because `platform` is zero-dependency and its
 * tsconfig cannot see `@cloudflare/workers-types`. Type-only: compiled by `lint:types`, skipped by vitest's `*.test.ts` glob.
 */
import type { VectorizeIndexLike } from "@lunora/platform";

declare const binding: Vectorize;

export const vectorizeBindingConforms: VectorizeIndexLike = binding;

/** `describe()` is optional on the projection; the real binding always has it. */
export const describeConforms =
    (real: Vectorize): NonNullable<VectorizeIndexLike["describe"]> =>
    () =>
        real.describe();
