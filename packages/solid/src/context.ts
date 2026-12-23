import type { LunoraClient } from "@lunora/client";
import type { AuthSeed } from "@lunora/client/auth";
import { LunoraError } from "@lunora/errors";
import type { Context } from "solid-js";
import { useContext } from "solid-js";

import { sharedContext } from "./shared-context";

/**
 * Solid context carrying the framework-neutral {@link LunoraClient}. Every
 * reactive primitive in this adapter (`createQuery`, `createMutation`,
 * `hydratePreloaded`) reads the client from here, so a single
 * `<LunoraProvider client={…}>` at the root of the tree wires the whole app.
 *
 * Defaults to `undefined` so {@link useLunora} can throw a helpful error when a
 * primitive is used outside a provider rather than dereferencing it. Solid 2
 * refuses to hand back an `undefined` default at all — see {@link useLunora}.
 */
export const LunoraContext: Context<LunoraClient | undefined> = sharedContext<LunoraClient | undefined>("lunora-client", undefined);

/**
 * `true` under a `<LunoraProvider>` whose `client` has changed since it first
 * rendered, even if it later swapped back. A server-preloaded value belongs to
 * that first client and is stale after any swap, so `hydratePreloaded` must not
 * seed it. Internal: not re-exported.
 */
export const LunoraClientSwappedContext: Context<boolean> = sharedContext<boolean>("lunora-client-swapped", false);

/**
 * The provider's `initialAuth` with the client it came with, read by `createAuth`. Context, so one server render's seed
 * never meets another's. Internal: not re-exported.
 */
// eslint-disable-next-line unicorn/no-null -- Solid 2 throws when a context whose default is `undefined` is read with no provider above
export const LunoraAuthSeedContext: Context<AuthSeed | null> = sharedContext<AuthSeed | null>("lunora-auth-seed", null);

/** The nearest `initialAuth`, for `createAuth` to hand the identity store. */
export const useLunoraAuthSeed = (): AuthSeed | null => useContext(LunoraAuthSeedContext);

/** Whether the nearest `<LunoraProvider>` has swapped its `client` since it first rendered. */
export const useLunoraClientSwapped = (): boolean => {
    try {
        return useContext(LunoraClientSwappedContext);
    } catch {
        // Solid 2 throws when no owner is present; no provider means no swap.
        return false;
    }
};

/**
 * Read the {@link LunoraClient} from the nearest `<LunoraProvider>`.
 *
 * Throws when called outside a provider — the client is required to open the
 * HTTP/WS transport, so there is no sensible fallback. The React adapter's
 * `useLunora` has the same contract.
 */
export const useLunora = (): LunoraClient => {
    let client: LunoraClient | undefined;

    try {
        client = useContext(LunoraContext);
    } catch {
        /*
         * Solid 1.x returns the `undefined` default when no provider is above
         * the call; Solid 2 throws instead — `ContextNotFoundError` for a
         * default it considers absent, `NoOwnerError` when there is no reactive
         * owner at all. Both mean "no provider", which is what the guard below
         * reports by name. Without this, a 2.x user who forgets the provider
         * gets a bare framework error and none of the guidance.
         */
        client = undefined;
    }

    if (!client) {
        throw new LunoraError("INTERNAL", "useLunora must be used inside <LunoraProvider />");
    }

    return client;
};
