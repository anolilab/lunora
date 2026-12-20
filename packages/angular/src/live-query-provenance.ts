import type { Signal } from "@angular/core";
import { DestroyRef, inject, signal } from "@angular/core";
import type { ArgsOf, FunctionReference, QueryProvenance } from "@lunora/client";
import { createQuerySubscription } from "@lunora/client/query";

import { resolveLunoraClient } from "./client";
import type { LiveQueryOptions } from "./live-query";
import { attachReactiveArgs, shouldOpenSubscription } from "./platform";

const LOADING: QueryProvenance = Object.freeze({ status: "loading" });

const ignore = (): void => {};

/**
 * `LiveQueryProvenanceOptions` is part of the experimental `@lunora/angular` API and may change without a major version bump.
 * @experimental
 */
export type LiveQueryProvenanceOptions = Omit<LiveQueryOptions, "keepWarmMs" | "onError">;

/**
 * Where the value of a live query comes from, as an Angular `signal`: `loading` (nothing held
 * yet), `cached` (a value the durable read cache restored from an earlier session that no server
 * frame has confirmed yet, with `cachedAt` its write time in epoch millis) or `complete` (a
 * server frame answered this session).
 *
 * A sibling of `liveQuery` for the same `(function, args, shardKey)`: the client keeps
 * one subscription per key, so mounting both adds no second one, and both read the client's own state.
 * It takes `liveQuery`'s arguments and options, except `keepWarmMs`: it holds nothing to keep warm and
 * never lengthens the window of the `liveQuery` beside it (while it is attached the query is not warm,
 * so the window restarts when it detaches). `args` may be a
 * plain value or a function/`Signal`, new args reset it to `loading` until the client answers for
 * them, and `"skip"` keeps it `loading` with no subscription.
 *
 * The status describes the value, not the link: it stays `complete` across a reconnect, so read
 * `connectionStatus` for liveness.
 * @experimental
 */
export const liveQueryProvenance = <F extends FunctionReference>(
    reference: F,
    args: ArgsOf<F> | "skip" | (() => ArgsOf<F> | "skip"),
    options: LiveQueryProvenanceOptions = {},
): Signal<QueryProvenance> => {
    const client = resolveLunoraClient(options.client);
    const fromInjectionContext = options.destroyRef === undefined;
    const destroyRef = options.destroyRef ?? inject(DestroyRef);

    const provenance = signal<QueryProvenance>(LOADING);

    const open = (currentArgs: ArgsOf<F> | "skip", registerCleanup: (unsubscribe: () => void) => void): void => {
        registerCleanup(
            createQuerySubscription<F>(
                client,
                reference,
                currentArgs,
                {
                    onData: ignore,
                    onProvenance: (value) => {
                        provenance.set(value);
                    },
                    onReset: () => {
                        provenance.set(LOADING);
                    },
                },
                // `keepWarmMs: 0`: this sibling holds nothing a consumer would show, so it must not lengthen the window of the value hook it rides beside.
                { keepWarmMs: 0, shardKey: options.shardKey },
            ),
        );
    };

    // No socket during SSR, exactly as `liveQuery` holds it.
    if (shouldOpenSubscription(fromInjectionContext, typeof args === "function" ? options.injector : undefined)) {
        if (typeof args === "function") {
            attachReactiveArgs(args as () => ArgsOf<F> | "skip", { destroyRef, injector: options.injector }, open);
        } else {
            open(args, (unsubscribe) => destroyRef.onDestroy(unsubscribe));
        }
    }

    return provenance.asReadonly();
};
