/**
 * The real Cloudflare `KVNamespace` must satisfy {@link KVNamespaceLike} with no cast: an app passes
 * `env.KV` straight to `createKv({ namespace })`. The array overload of `get` is declared by hand, so
 * this is what stops it drifting from the published types.
 *
 * `getWithMetadata` is not pinned: its `options` union admits `"arrayBuffer"`, which Cloudflare's
 * overloads for that method do not, so the whole interface does not conform yet. That predates the
 * array overload and wants its own change.
 *
 * Type-only, and compiled by `lint:types` rather than run (vitest's `*.test.ts` glob skips it): the
 * assignment IS the assertion.
 */
import type { KVNamespaceLike } from "@lunora/platform";

declare const binding: KVNamespace;

const kvBindingConforms: Pick<KVNamespaceLike, "delete" | "get" | "list" | "put"> = binding;

export default kvBindingConforms;
