import type { LunoraClient, Unsubscribe } from "@lunora/client";
import type { Readable } from "svelte/store";
import { readable } from "svelte/store";

import type { FlagReadOptions, FlagSubscription, FlagValue } from "../../../shared/flag-subscription";
import { subscribeFlag } from "../../../shared/flag-subscription";
import { isBrowser } from "../../../shared/is-browser";
import { isClient } from "./agent";
import { getLunoraClient } from "./context";

/**
 * Open one flag subscription, gated on a browser `window`. The fail-open
 * contract itself lives in the shared {@link subscribeFlag}.
 *
 * `$flag` in a template subscribes during `renderToString`, so without the gate
 * the store opens a socket per server render, and a client built with a
 * relative/empty URL throws out of the render. It holds its default until
 * hydration.
 */
const openFlag = <T extends FlagValue>(client: LunoraClient, subscription: FlagSubscription<T>, set: (value: T) => void): Unsubscribe =>
    isBrowser() ? subscribeFlag<T>(client, subscription, set) : () => {};

/**
 * Open a single feature flag as a Svelte readable store, live over Lunora's
 * WebSocket. Read it with the `$store` idiom (`{$darkMode}`).
 *
 * The store holds `defaultValue` until the first evaluation lands, then the
 * server's resolved value — re-emitted whenever the provider re-evaluates (e.g. a
 * flag is toggled in Cloudflare Flagship). The flag's kind is inferred from
 * `defaultValue`'s runtime type, so `flag("dark", false)` reads a boolean and
 * `flag("hero", "control")` a string.
 *
 * The reactive channel is public, so the server evaluates every flag under the
 * socket's own verified identity — the targeting key your `defineFlags({
 * identify })` derives — and accepts no client-supplied targeting context. For
 * evaluation under a context you compute, call `ctx.flags.*` inside a query,
 * mutation, or action and return the resolved value.
 *
 * The subscription opens lazily on the first `$`-read and tears down when the
 * last subscriber detaches. Pass `client` explicitly, or omit it to resolve the
 * ambient client published by `setLunoraClient`. Evaluation never throws — a
 * provider error resolves the default (the same fail-open contract as `ctx.flags`).
 *
 * Pass a Standard Schema as `{ schema }` to check each value the provider
 * pushes: a value that fails it resolves the default and is logged.
 */
export function flag<T extends FlagValue>(key: string, defaultValue: T, options?: FlagReadOptions<T>): Readable<T>;
export function flag<T extends FlagValue>(client: LunoraClient, key: string, defaultValue: T, options?: FlagReadOptions<T>): Readable<T>;
export function flag<T extends FlagValue>(
    clientOrKey: LunoraClient | string,
    keyOrDefault: T | string,
    defaultOrOptions?: T | FlagReadOptions<T>,
    maybeOptions?: FlagReadOptions<T>,
): Readable<T> {
    const hasExplicitClient = isClient(clientOrKey);
    const client = hasExplicitClient ? clientOrKey : getLunoraClient();
    const key = (hasExplicitClient ? keyOrDefault : clientOrKey) as string;
    const defaultValue = (hasExplicitClient ? defaultOrOptions : keyOrDefault) as T;
    const options = (hasExplicitClient ? maybeOptions : defaultOrOptions) as FlagReadOptions<T> | undefined;

    return readable<T>(defaultValue, (set) => openFlag(client, { default: defaultValue, key, schema: options?.schema }, set));
}

/**
 * Open several feature flags at once as a single Svelte readable store of the
 * resolved record, live over Lunora's WebSocket.
 *
 * Pass a record of `key → defaultValue`; each flag's kind is inferred from its
 * default, and the store holds the same-shaped record with resolved values (the
 * defaults until each evaluation lands). This is the batched form of {@link flag}
 * — one store, one subscription per key, torn down together when the last
 * subscriber detaches. Like {@link flag} it evaluates under the socket's
 * server-verified identity only.
 *
 * Pass `client` explicitly, or omit it to resolve the ambient client published
 * by `setLunoraClient`.
 */
export function flags<T extends Record<string, FlagValue>>(flagDefaults: T): Readable<T>;
export function flags<T extends Record<string, FlagValue>>(client: LunoraClient, flagDefaults: T): Readable<T>;
export function flags<T extends Record<string, FlagValue>>(clientOrFlags: LunoraClient | T, maybeFlags?: T): Readable<T> {
    const hasExplicitClient = isClient(clientOrFlags);
    const client = hasExplicitClient ? clientOrFlags : getLunoraClient();
    const flagDefaults = (hasExplicitClient ? maybeFlags : clientOrFlags) as T;

    return readable<T>(flagDefaults, (set) => {
        let current = { ...flagDefaults };
        const unsubscribes: Unsubscribe[] = [];

        for (const [key, defaultValue] of Object.entries(flagDefaults)) {
            unsubscribes.push(
                openFlag(client, { default: defaultValue, key }, (next) => {
                    current = { ...current, [key]: next };
                    set(current);
                }),
            );
        }

        return () => {
            for (const unsubscribe of unsubscribes) {
                unsubscribe();
            }
        };
    });
}

export type { FlagReadOptions, FlagSchema, FlagValue } from "../../../shared/flag-subscription";
