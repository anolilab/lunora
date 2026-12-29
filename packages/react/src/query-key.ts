import { stableWireKey } from "@lunora/wire";
import type { QueryKey } from "@tanstack/react-query";

/**
 * Pure, transport-free query-key helpers shared by the client hooks
 * (`./cache.js`) and the server entry (`./server.js`). The runtime imports are
 * `stableWireKey` and the key builders from `@lunora/client/query`, both pure,
 * so importing this module server-side still never pulls in the
 * browser-oriented subscription registry or a `LunoraClient` instance.
 */

/**
 * Stringify a queryKey into a stable index / effect dep-list key, so two args
 * objects with the same contents but different identity don't trigger a
 * re-attach. Encoded with `stableWireKey` (not raw `JSON.stringify`) so args
 * hash identically regardless of property insertion order, matching how
 * TanStack hashes query keys, and so a wire-typed arg (`bigint`, `Date`,
 * bytes, …) hashes to a distinct stable token instead of throwing.
 */
const serializeQueryKey = (queryKey: QueryKey): string => stableWireKey(queryKey);

export { serializeQueryKey };

// The key shape is the framework-neutral contract in `@lunora/client/query`;
// re-exported so the hooks and the server entry keep one import site.
export { lunoraQueryKey, lunoraQueryKeyFromArgsKey } from "@lunora/client/query";
export { stableWireKey } from "@lunora/wire";
