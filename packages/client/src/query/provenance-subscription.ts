import type { FunctionReference, LunoraClient, QueryProvenance, Unsubscribe } from "../index";
import type { QuerySubscriptionOptions, ResolvedArgs } from "./query-subscription";
import { createQuerySubscription } from "./query-subscription";

/**
 * Held here rather than imported from the client's own provenance module: the adapters import this
 * entry, and sharing that module would split it out of the client chunk into one more file on the
 * Worker's startup path.
 */
const LOADING: QueryProvenance = Object.freeze({ status: "loading" });

const ignore = (): void => {};

/**
 * Open the subscription behind a provenance-only hook: it reports where a query's value comes from
 * (`onProvenance`, back to `loading` for skipped args) and ignores the value itself.
 *
 * It asks for `keepWarmMs: 0`: it holds nothing a consumer would show, so it must not lengthen the
 * window of the value hook it rides beside, and a `loading` reset is the answer for `"skip"`.
 */
const createProvenanceSubscription = <F extends FunctionReference>(
    client: LunoraClient,
    function_: F,
    args: ResolvedArgs<F>,
    onProvenance: (provenance: QueryProvenance) => void,
    options: Pick<QuerySubscriptionOptions, "shardKey"> = {},
): Unsubscribe =>
    createQuerySubscription<F>(
        client,
        function_,
        args,
        {
            onData: ignore,
            onProvenance,
            onReset: () => {
                onProvenance(LOADING);
            },
        },
        { keepWarmMs: 0, shardKey: options.shardKey },
    );

export { createProvenanceSubscription, LOADING };
