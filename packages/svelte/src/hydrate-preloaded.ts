import type { FunctionReference, LunoraClient, Preloaded, SubscriptionAnswerCallback, SubscriptionErrorCallback } from "@lunora/client";
import type { Readable } from "svelte/store";
import { readable } from "svelte/store";

import { isBrowser } from "../../../shared/is-browser";
import { getLunoraClient } from "./context";

/**
 * Hydrate a query store from a {@link Preloaded} token produced by
 * `preloadQuery` during SSR, then keep it live — the reactive-loader handoff.
 *
 * The store is seeded **synchronously** with `preloaded.value`, so the very
 * first read (`$store` during hydration) returns the server value with no
 * loading flash and no hydration mismatch — no `undefined` window (until an
 * identity is retired, see below) and no refetch. When the store gains its
 * first subscriber on the client, a live WS subscription attaches and every
 * subsequent delta re-emits, exactly like a plain `query` store. This is the
 * Svelte equivalent of React's `usePreloadedQuery`.
 *
 * Pass `client` explicitly, or omit it to resolve the ambient client published
 * by `setLunoraClient`. Pass `onError` to surface a subscription-scoped error the
 * server pushes (a session expiry, an RLS denial); without it such an error is
 * dropped and the store keeps rendering the SSR snapshot as if it were live.
 *
 * Note on SSR: `readable`'s start callback DOES run on the server — svelte's
 * server runtime resolves `{$store}` by subscribing to it — so the socket is
 * opened behind an explicit `isBrowser()` guard rather than left to the store's
 * laziness. On the server the store simply holds the seeded value. The token's
 * `value` is the single source of truth for the first paint either way.
 *
 * The preloaded value was read for whoever was signed in when the page loaded.
 * After a sign-out or user switch retires that identity
 * (`client.identityEpoch() > 0`), every `hydratePreloaded` store on the client
 * (subscribed then or later) stops using it and holds `undefined` until the live
 * value arrives — matching `@lunora/react`'s `usePreloadedQuery`, hence the
 * `Readable<T | undefined>` type.
 */
// eslint-disable-next-line import/prefer-default-export -- the package barrel re-exports every store by name; a default here would break the `import { hydratePreloaded } from "@lunora/svelte"` surface.
export const hydratePreloaded = <T>(
    preloaded: Preloaded<T>,
    client?: LunoraClient,
    options: { onAnswered?: SubscriptionAnswerCallback; onError?: SubscriptionErrorCallback } = {},
): Readable<T | undefined> => {
    const resolvedClient = client ?? getLunoraClient();
    const { args, functionPath, shardKey, value } = preloaded;
    const functionRef: FunctionReference = { __lunoraRef: functionPath };

    // Seed `readable` with the preloaded value so the synchronous first read
    // already has data; the WS opens only in the browser, after hydration.
    return readable<T | undefined>(resolvedClient.identityEpoch() === 0 ? value : undefined, (set) => {
        if (!isBrowser()) {
            return () => {};
        }

        const blank = (): void => {
            set(undefined);
        };

        // The store may have been created before an identity was retired and
        // only subscribed to after it.
        if (resolvedClient.identityEpoch() !== 0) {
            blank();
        }

        const offIdentity = resolvedClient.onIdentityChange(blank);
        const unsubscribe = resolvedClient.subscribe(
            functionRef,
            args,
            (next: unknown) => {
                set(next as T);
            },
            { onAnswered: options.onAnswered, onError: options.onError, shardKey },
        );

        return () => {
            offIdentity();
            unsubscribe();
        };
    });
};
