"use client";

import type { Unsubscribe } from "@lunora/client";
import { stableWireKey } from "@lunora/wire";
import { useEffect, useRef, useState } from "react";

import type { FlagReadOptions, FlagValue } from "../../../shared/flag-subscription";
import { flagKind, subscribeFlag } from "../../../shared/flag-subscription";
import { useLunora } from "./lunora-provider";

/**
 * Subscribe to a single feature flag, live over Lunora's WebSocket.
 *
 * Returns `defaultValue` until the first evaluation lands, then the server's
 * resolved value — re-pushed whenever the provider re-evaluates (e.g. a flag is
 * toggled in Cloudflare Flagship). The flag's kind is inferred from
 * `defaultValue`'s runtime type, so `useFlag("dark", false)` reads a boolean and
 * `useFlag("hero", "control")` a string.
 *
 * The reactive channel is public, so the server evaluates every flag under the
 * socket's own verified identity — the targeting key your `defineFlags({
 * identify })` derives — and accepts no client-supplied targeting context. For
 * evaluation under a context you compute, call `ctx.flags.*` inside a query,
 * mutation, or action and return the resolved value.
 *
 * Evaluation runs through whatever OpenFeature provider the app wired in
 * `lunora/flags.ts`; the read never throws — a provider error resolves the
 * default (the same fail-open contract as server-side `ctx.flags`).
 *
 * Pass a Standard Schema as `{ schema }` to check each value the provider
 * pushes: a value that fails it resolves the default and is logged. The schema
 * is read when the subscription opens, so a new schema object on each render
 * does not re-subscribe.
 */
const useFlag = <T extends FlagValue>(key: string, defaultValue: T, options: FlagReadOptions<T> = {}): T => {
    const client = useLunora();
    const [value, setValue] = useState<T>(defaultValue);

    const type = flagKind(defaultValue);

    // A different key/type is a different flag. Reset to this flag's default
    // DURING render (guarded by a ref) so the first paint after the change
    // never commits the previous flag's resolved value — which would flash the
    // wrong experiment arm. The effect below re-subscribes and also seeds the
    // default; doing it here as well closes the one-frame gap before that
    // effect runs. Same render-phase reset pattern usePaginatedCore uses.
    const resetKey = `${key}::${type}`;
    const resetKeyRef = useRef(resetKey);

    // react-doctor-disable-next-line react-hooks-js/refs -- intentional: React's sanctioned "reset state when an input changes" pattern — compare a render-phase ref to the current reset key and set state during render, guarded so it runs once per change.
    if (resetKeyRef.current !== resetKey) {
        // react-doctor-disable-next-line react-hooks-js/refs -- intentional: writing the ref guard here is what makes the render-phase reset fire exactly once per input change.
        resetKeyRef.current = resetKey;
        setValue(defaultValue);
    }

    // The subscription holds `default` for the server-side fallback and the schema-failure
    // fallback, so a changed default (same key and kind) must re-subscribe or those keep the
    // old one. Encoded structurally so an equal fresh object literal does not, and with the wire
    // key so a default holding a `Date` or a `bigint` hashes instead of throwing during render.
    const defaultSpec = stableWireKey(defaultValue);

    // The latest default, read at subscribe time so re-creating an equal default
    // (a fresh object/array literal) doesn't churn the subscription.
    const latestDefault = useRef(defaultValue);
    const latestSchema = useRef(options.schema);

    useEffect(() => {
        latestDefault.current = defaultValue;
        latestSchema.current = options.schema;
    });

    useEffect(() => {
        let cancelled = false;
        const currentDefault = latestDefault.current;

        // A different key is a different flag — drop the prior value so the UI
        // shows this flag's default until its first evaluation lands.
        setValue(currentDefault);

        // `subscribeFlag` owns the fail-open contract (attach throw and
        // server-pushed provider error both resolve the default).
        const unsubscribe = subscribeFlag<T>(client, { default: currentDefault, key, schema: latestSchema.current }, (next) => {
            if (!cancelled) {
                setValue(next);
            }
        });

        return () => {
            cancelled = true;
            unsubscribe();
        };
    }, [client, key, type, defaultSpec]);

    return value;
};

/**
 * Subscribe to several feature flags at once, live over Lunora's WebSocket.
 *
 * Pass a record of `key → defaultValue`; each flag's kind is inferred from its
 * default, and the result is the same-shaped record with resolved values (the
 * defaults until each evaluation lands). This is the batched form of
 * {@link useFlag} — one effect manages one subscription per key, so it stays
 * rules-of-hooks-safe even as the flag set changes between renders. Like
 * {@link useFlag} it evaluates under the socket's server-verified identity only.
 */
const useFlags = <T extends Record<string, FlagValue>>(flags: T): T => {
    const client = useLunora();
    const [values, setValues] = useState<T>(flags);

    // The flag set is identified by its keys + defaults; an equal-but-new object
    // doesn't re-subscribe.
    const spec = stableWireKey(flags);

    // Reset to the new defaults DURING render (guarded by a ref) when the flag
    // set changes, so the first paint returns a record shaped like the new
    // `flags` — not the previous state object, which would be missing the new
    // keys and still carry the old ones (violating the declared `T`).
    // The effect below also seeds the defaults; this closes the one-frame gap.
    const resetKeyRef = useRef(spec);

    // react-doctor-disable-next-line react-hooks-js/refs -- intentional: React's sanctioned "reset state when an input changes" pattern — compare a render-phase ref to the current reset key and set state during render, guarded so it runs once per change.
    if (resetKeyRef.current !== spec) {
        // react-doctor-disable-next-line react-hooks-js/refs -- intentional: writing the ref guard here is what makes the render-phase reset fire exactly once per input change.
        resetKeyRef.current = spec;
        setValues(flags);
    }

    const latestFlags = useRef(flags);

    useEffect(() => {
        latestFlags.current = flags;
    });

    useEffect(() => {
        let cancelled = false;
        const currentFlags = latestFlags.current;

        // Reset to defaults so a changed flag set never shows another set's values.
        setValues(currentFlags);

        const unsubscribes: Unsubscribe[] = [];

        for (const [key, defaultValue] of Object.entries(currentFlags)) {
            unsubscribes.push(
                subscribeFlag(client, { default: defaultValue, key }, (next) => {
                    if (!cancelled) {
                        setValues((previous) => {
                            return { ...previous, [key]: next };
                        });
                    }
                }),
            );
        }

        return () => {
            cancelled = true;

            for (const unsubscribe of unsubscribes) {
                unsubscribe();
            }
        };
    }, [client, spec]);

    return values;
};

export type { FlagReadOptions, FlagSchema, FlagValue } from "../../../shared/flag-subscription";
export { useFlag, useFlags };
