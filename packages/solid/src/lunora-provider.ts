import type { LunoraClient } from "@lunora/client";
import type { AuthSeed, InitialAuth } from "@lunora/client/auth";
import type { Context } from "solid-js";
import { createComponent, createMemo, untrack } from "solid-js";

import { LunoraAuthSeedContext, LunoraClientSwappedContext, LunoraContext, useLunoraAuthSeed } from "./context";
import type { SolidChildren, SolidElement } from "./solid-compat";
import { providerOf } from "./solid-compat";

/** Render `children` under `context` holding `value`. Lazy, as JSX children are: they must be created inside the provider. */
const within = <T>(context: Context<T>, value: T, children: () => SolidChildren): SolidChildren =>
    createComponent(providerOf(context), {
        get children() {
            return children();
        },
        value,
    });

/** Everything one client generation of the provider puts in context. */
const provideLunora = (client: LunoraClient, seed: AuthSeed | null, swapped: boolean, children: () => SolidChildren): SolidChildren =>
    within(LunoraContext, client, () => within(LunoraClientSwappedContext, swapped, () => within(LunoraAuthSeedContext, seed, children)));

export interface LunoraProviderProps {
    children: SolidChildren;

    /**
     * The framework-neutral transport. Build it once at the app root with
     * `new LunoraClient({ url })` (or `createServerClient` during SSR) and pass
     * it here — the provider does not own its lifecycle, so the same instance
     * survives across route navigations.
     */
    client: LunoraClient;

    /**
     * The session a server render already resolved, so `createAuth` and the auth gates render it on the server and
     * through hydration instead of `loading`. Pass the same value on both sides. Read once, when the provider is created.
     *
     * Display state only: `getCurrentUser()` still runs once a component subscribes and its answer replaces this, and
     * until then no queued write is replayed and no cached read is served on it.
     */
    initialAuth?: InitialAuth;
}

/**
 * Provides a {@link LunoraClient} to the Solid tree via {@link LunoraContext}.
 *
 * Solid's context is reactive-graph scoped rather than render scoped, so unlike
 * the React provider there is no QueryClient to detect or lazily create — the
 * adapter's reactive primitives (`createQuery`, `createMutation`,
 * `hydratePreloaded`) own their own signals and read the client straight from
 * context. Drop one of these at the root of your app:
 *
 * ```tsx
 * const client = new LunoraClient({ url: window.location.origin });
 *
 * render(() => (
 *     <LunoraProvider client={client}>
 *         <App />
 *     </LunoraProvider>
 * ), root);
 * ```
 *
 * Swapping the `client` prop for a different instance **remounts the subtree**
 * under the provider. Solid's providers read their value once, so the swap
 * cannot be pushed into primitives that already resolved the client; instead
 * every primitive below is disposed (its subscriptions on the old client torn
 * down) and recreated against the new client, starting from `undefined` — no
 * rows from the old client survive, and `hydratePreloaded` does not seed a value
 * preloaded for the client the provider first rendered with (not even after
 * swapping back to it). Local component state under the provider resets with
 * it. Re-reading the same instance is a no-op.
 *
 * Written with `createComponent` rather than JSX on purpose. Solid 1.x and 2.0
 * compile JSX against different runtimes (`solid-js/web` vs `@solidjs/web`), so
 * a JSX source file would force this package to ship two builds; `createComponent`
 * is exported from the `solid-js` root in both majors, and the provider component
 * itself is resolved per-major by {@link providerOf}.
 */
export const LunoraProvider = (props: LunoraProviderProps): SolidElement => {
    const client = createMemo(() => props.client);
    const inheritedSeed = useLunoraAuthSeed();
    // Bound to the client the provider was created with: a swapped-in client is another session's.
    const seed = untrack(() => (props.initialAuth === undefined ? inheritedSeed : { auth: props.initialAuth, client: props.client }));

    // Keyed on the client's identity, like `<Show keyed>`: a new client disposes
    // the previous generation's owner (and every subscription under it) and
    // renders the children afresh inside a provider carrying the new value.
    // Every generation after the first is "swapped" — sticky, because a value
    // preloaded for the first client is stale even after swapping back to it.
    let generation = 0;

    return createMemo<unknown>(() => {
        const current = client();
        const swapped = generation > 0;

        generation += 1;

        return untrack(() => provideLunora(current, seed, swapped, () => props.children));
    });
};
