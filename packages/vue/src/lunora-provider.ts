import type { LunoraClient } from "@lunora/client";
import type { AuthSeed, InitialAuth } from "@lunora/client/auth";
import { LunoraError } from "@lunora/errors";
import type { App, InjectionKey } from "vue";
import { inject, provide } from "vue";

/** Carries `initialAuth` beside the client. Provided per app, so one server request's seed never meets another's. */
const LUNORA_AUTH_SEED_KEY: InjectionKey<AuthSeed> = Symbol.for("@lunora/vue/auth-seed");

/**
 * Injection key carrying the {@link LunoraClient} down the component tree.
 * Exported so advanced consumers can inject it by hand; most apps use
 * {@link createLunora} or {@link provideLunora}.
 */
// A registered symbol, not a fresh one: a second copy of this package must inject the key the first copy provided.
export const LUNORA_INJECTION_KEY: InjectionKey<LunoraClient> = Symbol.for("@lunora/vue/client");

export interface ProvideLunoraOptions {
    /**
     * The session a server render already resolved, so `useAuth` and the auth gates render it on the server and
     * through hydration instead of `loading`. Pass the same value on both sides.
     *
     * Display state only: `getCurrentUser()` still runs once a component subscribes and its answer replaces this, and
     * until then no queued write is replayed and no cached read is served on it.
     */
    initialAuth?: InitialAuth;
}

/**
 * Vue plugin form: `app.use(createLunora(client))`. Mirrors the React
 * `LunoraProvider` — establishes the single app-wide client every composable
 * resolves through {@link useLunora}.
 *
 * The client is framework-neutral (`@lunora/client`): it owns the WebSocket
 * transport, subscription registry, offline queue, and delta-merge. This plugin
 * only wires it into Vue's `provide`/`inject` graph (read it with
 * {@link useLunora}); it adds no React, no store, and no extra reactivity layer.
 */
export const createLunora = (client: LunoraClient, { initialAuth }: ProvideLunoraOptions = {}): { install: (app: App) => void } => {
    return {
        install(app: App): void {
            app.provide(LUNORA_INJECTION_KEY, client);

            if (initialAuth !== undefined) {
                app.provide(LUNORA_AUTH_SEED_KEY, { auth: initialAuth, client });
            }
        },
    };
};

/**
 * Composition-API form: call inside a parent component's `setup()` to provide
 * the client to its subtree. The counterpart to `app.use(createLunora(client))`
 * when you'd rather scope the client to a subtree than the whole app. Must run
 * synchronously inside `setup()` (Vue's `provide` constraint).
 */
export const provideLunora = (client: LunoraClient, { initialAuth }: ProvideLunoraOptions = {}): void => {
    provide(LUNORA_INJECTION_KEY, client);

    if (initialAuth !== undefined) {
        provide(LUNORA_AUTH_SEED_KEY, { auth: initialAuth, client });
    }
};

/** The nearest `initialAuth`, for `useAuth` to hand the identity store. */
export const useLunoraAuthSeed = (): AuthSeed | undefined => inject(LUNORA_AUTH_SEED_KEY, undefined);

/**
 * Read the {@link LunoraClient} from the nearest provider — the Vue counterpart
 * to `@lunora/react`/`@lunora/solid`'s `useLunora`. Throws with a clear message
 * when called outside a `createLunora`/`provideLunora` scope so the failure
 * points at the missing provider rather than a later `undefined` deref.
 */
export const useLunora = (): LunoraClient => {
    const client = inject(LUNORA_INJECTION_KEY, undefined);

    if (!client) {
        throw new LunoraError(
            "INTERNAL",
            "useLunora(): no LunoraClient provided — call app.use(createLunora(client)) or provideLunora(client) in a parent setup().",
        );
    }

    return client;
};
