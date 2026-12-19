import type { ArgsOf, FunctionReference, QueryProvenance } from "@lunora/client";
import { createQuerySubscription } from "@lunora/client/query";
import { stableWireKey } from "@lunora/wire";
import type { MaybeRefOrGetter, Ref } from "vue";
import { shallowRef, toValue, watch } from "vue";

import { isBrowser } from "../../../shared/is-browser";
import { useLunora } from "./lunora-provider";
import type { UseQueryProvenanceOptions } from "./types";

const LOADING: QueryProvenance = Object.freeze({ status: "loading" });

const ignore = (): void => {};

/**
 * Where the value of a live query comes from, as a `ref`: `loading` (nothing held yet), `cached`
 * (a value the durable read cache restored from an earlier session that no server frame has
 * confirmed yet, with `cachedAt` its write time in epoch millis) or `complete` (a server frame
 * answered this session).
 *
 * A sibling of `useQuery` for the same `(function, args, shardKey)`: the client keeps
 * one subscription per key, so mounting both adds no second one, and both read the client's own state.
 * `args` may be a plain value, a `ref` or a getter, exactly as
 * for `useQuery`: new args reset it to `loading` until the client answers for them, and `"skip"`
 * keeps it `loading` with no subscription.
 *
 * The status describes the value, not the link: it stays `complete` across a reconnect, so read
 * `useConnectionStatus` for liveness. Call inside `setup()` or any active effect scope.
 */
const useQueryProvenance = <F extends FunctionReference>(
    function_: F,
    args: MaybeRefOrGetter<ArgsOf<F> | "skip">,
    options: UseQueryProvenanceOptions = {},
): Ref<QueryProvenance> => {
    const client = useLunora();
    const provenance = shallowRef<QueryProvenance>(LOADING) as Ref<QueryProvenance>;

    // Keyed on the args' content, as `useQuery` is, so a getter that re-runs for equal args keeps the subscription.
    watch(
        () => stableWireKey(toValue(args)),
        (_key, _previousKey, onCleanup) => {
            // Client-only: see `useQuery`'s guard for the SSR rationale.
            if (!isBrowser()) {
                return;
            }

            // No reset to `loading` first: attaching replays the client's answer for the new args, so a
            // second, equal-status notification would only wake every reader twice.
            onCleanup(
                createQuerySubscription(
                    client,
                    function_,
                    toValue(args),
                    {
                        onData: ignore,
                        onProvenance: (value) => {
                            provenance.value = value;
                        },
                        onReset: () => {
                            provenance.value = LOADING;
                        },
                    },
                    { shardKey: options.shardKey },
                ),
            );
        },
        { immediate: true },
    );

    return provenance;
};

export default useQueryProvenance;
