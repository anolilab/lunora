"use client";

import type { FunctionReference, Preloaded, SubscriptionAnswerCallback, SubscriptionErrorCallback } from "@lunora/client";
import { useQuery as useTanStackQuery } from "@tanstack/react-query";
import { useEffect, useState, useSyncExternalStore } from "react";

import { getSubscriptionRegistry, keepClientSharing, lunoraQueryKey, serializeQueryKey } from "./cache";
import { useLunora, useLunoraClientSwapped, useLunoraQueryClient } from "./lunora-provider";
import useLatestCallback from "./use-latest-callback";

/**
 * Hydrate a query from a {@link Preloaded} token produced by `preloadQuery`
 * during SSR, then keep it live.
 *
 * The first render returns the preloaded value (TanStack's `initialData`),
 * so the server markup and the initial client markup match — no hydration
 * mismatch, no loading flash. After mount, a WS subscription attaches so
 * later server pushes update the value just like `useQuery`.
 *
 * The {@link Preloaded} token's `value` seeds `initialData`; we don't need a
 * full dehydrate/hydrate dance because the consumer hands us the resolved
 * value directly. Apps that want to share a pre-populated QueryClient across
 * many preloaded queries can pass their own `queryClient` to `LunoraProvider`
 * and hydrate it themselves via TanStack's `hydrate(qc, dehydratedState)`.
 *
 * Pass `onError` to surface a subscription-scoped error the server pushes (a
 * session expiry, an RLS denial). Without it such an error is dropped and the
 * hook keeps rendering the SSR snapshot as if it were live.
 *
 * The preloaded value was read for whoever was signed in when the page loaded.
 * After a sign-out or user switch retires an identity (`client.identityEpoch()`
 * above `0`), every `usePreloadedQuery` on the client (mounted then or later)
 * stops using it and returns `undefined` until the live value arrives. So does
 * every one under a `LunoraProvider` whose `client` was swapped, mounted before
 * or after the swap — hence the `T | undefined` return type. A token
 * preloaded after the switch (a client-side navigation that preloads again) is
 * ignored too and costs a loading flash: the hook cannot tell which identity a
 * token was read under.
 */
const usePreloadedQuery = function <T>(
    preloaded: Preloaded<T>,
    options: { onAnswered?: SubscriptionAnswerCallback; onError?: SubscriptionErrorCallback } = {},
): T | undefined {
    const client = useLunora();
    const queryClient = useLunoraQueryClient();

    // The attach effect keys on the serialized query key, so an inline `onError`
    // must not change its identity.
    const stableOnAnswered = useLatestCallback(options.onAnswered);
    const stableOnError = useLatestCallback(options.onError);

    // Read from the client itself, not counted per instance or per registry: a
    // component that mounts (or remounts) after a user switch must see the
    // switch too, including one made before any provider listened. The preloaded
    // value was rendered for the identity the page loaded under, so it is used
    // only while the client has retired no identity since.
    const registry = getSubscriptionRegistry(client);
    const identityEpoch = useSyncExternalStore(
        registry.subscribeIdentityEpoch,
        () => client.identityEpoch(),
        () => 0,
    );

    // Likewise bound to the client the page loaded with: after a provider
    // `client` swap the value belongs to the previous client, whether this hook
    // mounted before the swap (`mountClient`) or after it (the provider's flag).
    const [mountClient] = useState(client);
    const clientSwapped = useLunoraClientSwapped();

    const { args, functionPath, shardKey } = preloaded;
    const value = identityEpoch === 0 && !clientSwapped && client === mountClient ? preloaded.value : undefined;
    // Both values are consumed structurally (TanStack hashes `queryKey`; the
    // effect keys off `serializeQueryKey(queryKey)`, a content hash), so a fresh
    // reference each render is fine — React Compiler auto-memoizes these
    // derivations, so no manual `useMemo` is needed.
    const functionRef: FunctionReference = { __lunoraRef: functionPath };
    const queryKey = lunoraQueryKey(functionRef, args, shardKey);

    // The client is intentionally excluded from the cache key: a non-serializable client object would break cache identity and thrash the cache. Swapping the provider's `client` does not remount this subtree; `LunoraProvider` clears the `["lunora", …]` entries on a swap instead.

    /* eslint-disable @tanstack/query/exhaustive-deps -- queryClient is provider-stable and not serializable, so it cannot be a queryKey member; queryKey is this key */
    const { data } = useTanStackQuery<T>(
        {
            // Seed the cache with the server value so the first paint doesn't
            // re-fetch. TanStack treats `initialData` as fresh — the WS push from
            // the registry is what supplies subsequent updates.
            initialData: value,
            // Runs only once the preloaded value is withheld (a user switch or a
            // client swap): the live subscription's first push supplies it, and
            // HTTP only when there is no socket.
            queryFn: async ({ signal }) =>
                registry.liveValue(queryClient, queryKey, signal, { fetch: async () => client.query(functionRef, args, { shardKey }) as Promise<T>, shardKey }),
            queryKey,
            staleTime: Number.POSITIVE_INFINITY,
            structuralSharing: keepClientSharing,
        },
        queryClient,
    );
    /* eslint-enable @tanstack/query/exhaustive-deps */

    useEffect(
        () => registry.attach(queryClient, queryKey, functionRef, args, shardKey, { onAnswered: stableOnAnswered, onError: stableOnError }),
        // react-doctor-disable-next-line react-doctor/exhaustive-deps -- intentional: the WS subscription re-attaches only when the serialized query key (a stable content hash) or the client changes — not on every fresh `functionRef`/`args`/`shardKey` identity. `stableOnAnswered` and `stableOnError` are ref-backed and never change. `client` is a dependency, so a provider `client` swap re-attaches to the new client.
        [client, queryClient, serializeQueryKey(queryKey), stableOnAnswered, stableOnError],
    );

    // TanStack types `data` as `T | undefined` even with `initialData` because
    // the option could be a falsy value. We always pass the preloaded `value`,
    // so the only way `data` is genuinely absent from the cache is the consumer
    // preloading an explicit `undefined` — fall back to `value` in exactly that
    // case. A `??` here would also coalesce `null`, but `null` is a normal
    // Lunora query result (document deleted, access revoked): a live push of
    // `null` must pass through, not resurrect the stale preloaded value.
    // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- intentional: a live null push must pass through, not fall back to the stale preloaded value
    return data === undefined ? value : data;
};

/**
 * The PLAN4 §1 framework-neutral name for the preloaded-hydration handoff:
 * `hydratePreloaded(preloaded)` seeds the SSR value on the first paint, then
 * attaches a live WS subscription on mount. It is a thin alias of
 * {@link usePreloadedQuery} so the React adapter exposes the same
 * `hydratePreloaded` primitive every other adapter (Solid, Svelte, Vue) will,
 * while existing callers of `usePreloadedQuery` keep working unchanged.
 *
 * It carries React's Rules-of-Hooks contract (it calls hooks internally), so
 * call it like a hook — at the top level of a component, unconditionally.
 */
const hydratePreloaded = function <T>(
    preloaded: Preloaded<T>,
    options: { onAnswered?: SubscriptionAnswerCallback; onError?: SubscriptionErrorCallback } = {},
): T | undefined {
    // react-doctor-disable-next-line react-doctor/rules-of-hooks -- `hydratePreloaded` is a deliberate hook alias (documented above): it carries React's Rules-of-Hooks contract and must be called like a hook. The lowercase name is the framework-neutral public primitive every adapter exposes; renaming it to `use*` would break the cross-adapter API.
    return usePreloadedQuery(preloaded, options);
};

export { hydratePreloaded, usePreloadedQuery };
