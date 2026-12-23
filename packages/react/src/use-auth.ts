"use client";

import { getIdentityStore } from "@lunora/client/auth";
import { useSyncExternalStore } from "react";

import { useLunora, useLunoraAuthSeed } from "./lunora-provider";
import type { UseAuthResult } from "./types";

/**
 * Token + identity plumbing. The token lives on the shared `LunoraClient`;
 * `setToken(jwt, userId)` after a sign-in makes subsequent RPC calls carry the
 * `Authorization` header. `user` and `status` come from the framework-agnostic
 * per-client identity store in `@lunora/client/auth` — the same store Vue,
 * Solid, Svelte and Angular read, so all five agree on what "authenticated"
 * means rather than each keeping a private copy of the resolve logic.
 *
 * `status` is the value to branch on: `user` is `null` both when signed out and
 * when a held credential's identity endpoint could not be reached. See the
 * contract documented on `AuthStatus`.
 *
 * Multiple `useAuth` instances stay in sync: token, user and status are all read
 * through `useSyncExternalStore` over the shared client and its identity store,
 * so a `setToken` from one component re-renders every mounted hook.
 */
const useAuth = (): UseAuthResult => {
    const client = useLunora();
    const store = getIdentityStore(client, useLunoraAuthSeed());

    // No manual memoization: React Compiler (enabled in the build) stabilises
    // these callbacks, and the store's own members are stable per client, so
    // `useSyncExternalStore` keeps a steady subscription.
    const token = useSyncExternalStore(
        (onChange) => client.onAuthTokenChange(onChange),
        () => client.getAuthToken(),
        () => client.getAuthToken(),
    );

    // Server snapshot: the provider's `initialAuth`, or the loading branch. Never
    // the store's live value: a boundary that hydrates after the first resolve
    // landed still has to agree with the markup the server sent.
    const user = useSyncExternalStore(store.subscribe, store.getUser, () => store.initial.user);
    const status = useSyncExternalStore(store.subscribe, store.getStatus, () => store.initial.status);

    const setToken = (next: string | null, subject: string | null): void => {
        client.setAuthToken(next, subject);
    };

    return { setToken, status, token, user };
};

export default useAuth;
