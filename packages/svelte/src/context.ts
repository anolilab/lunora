import type { LunoraClient } from "@lunora/client";
import type { AuthSeed, InitialAuth } from "@lunora/client/auth";
import { LunoraError } from "@lunora/errors";
import { getContext, setContext } from "svelte";

/**
 * Context key for the per-app {@link LunoraClient}. A `Symbol` (not a string)
 * so it can never collide with another library's context entry.
 */
// A registered symbol, not a fresh one: a second copy of this package must read the key the first copy wrote (see `react/src/shared-context.ts`).
const LUNORA_CONTEXT_KEY = Symbol.for("@lunora/svelte/client");

/** Carries `initialAuth` beside the client. Component context, so one server render's seed never meets another's. */
const LUNORA_AUTH_SEED_KEY = Symbol.for("@lunora/svelte/auth-seed");

export interface SetLunoraClientOptions {
    /**
     * The session a server render already resolved, so `auth()` and `authGate()` report it on the server and through
     * hydration instead of `loading`. Pass the same value on both sides.
     *
     * Display state only: `getCurrentUser()` still runs once a store is read in the browser and its answer replaces
     * this, and until then no queued write is replayed and no cached read is served on it.
     */
    initialAuth?: InitialAuth;
}

/**
 * Publish a {@link LunoraClient} on the Svelte component context so that
 * descendant components can read it with {@link getLunoraClient} (or implicitly,
 * via the default-client lookups inside `query`/`mutation`/`hydratePreloaded`).
 *
 * Call this once, high in the tree (typically your root `+layout.svelte` or
 * `App.svelte`), during component initialisation — `setContext` must run while
 * the component is being constructed, exactly like React's provider mounts once.
 * This is the Svelte analogue of mounting `LunoraProvider`.
 */
export const setLunoraClient = (client: LunoraClient, { initialAuth }: SetLunoraClientOptions = {}): LunoraClient => {
    setContext(LUNORA_CONTEXT_KEY, client);

    if (initialAuth !== undefined) {
        setContext<AuthSeed>(LUNORA_AUTH_SEED_KEY, { auth: initialAuth, client });
    }

    return client;
};

/**
 * Read the {@link LunoraClient} published by {@link setLunoraClient} from the
 * nearest ancestor. Throws if no provider is mounted, mirroring `useLunora`'s
 * "must be used inside a LunoraProvider" guard so the failure is loud and
 * early rather than a confusing `undefined` deref later.
 *
 * Must be called during component initialisation (Svelte's `getContext`
 * constraint); the live stores returned by `query`/`hydratePreloaded` resolve
 * the client eagerly at call time for exactly this reason.
 */
export const getLunoraClient = (): LunoraClient => {
    const client = getContext<LunoraClient | undefined>(LUNORA_CONTEXT_KEY);

    if (!client) {
        throw new LunoraError("INTERNAL", "getLunoraClient(): no LunoraClient in context — call setLunoraClient(client) in an ancestor component first.");
    }

    return client;
};

/** The nearest `initialAuth`, for `auth()` to hand the identity store. Same call-time constraint as {@link getLunoraClient}. */
export const getLunoraAuthSeed = (): AuthSeed | undefined => getContext<AuthSeed | undefined>(LUNORA_AUTH_SEED_KEY);
