"use client";

import type { AgentThreadRecord, AgentThreadStatus, FunctionReference, SubscriptionErrorCallback } from "@lunora/client";

import { useMutation } from "./use-mutation";
import useSubscription from "./use-subscription";

/**
 * The `agents.agentThread` reference the hook subscribes to for live thread state
 * (status + the in-flight `instanceId`). A structural subset of the generated
 * `api.agents` surface, so the whole generated `api` object is assignable.
 */
interface UseAgentApi {
    agents: {
        agentThread: FunctionReference<"query", { key: string }, Record<string, unknown> | undefined>;
    };
}

interface UseAgentOptions {
    /** The generated `api` — its `agents.agentThread` query drives live thread state. */
    api: UseAgentApi;

    /**
     * Optional app mutation over the agent's cancel path
     * (`ctx.agents.<name>.cancel(id)`). Called with `{ instanceId, threadKey }`.
     * When omitted (or no run is in flight) {@link UseAgentResult.cancel} is a
     * no-op.
     */
    cancel?: FunctionReference<"mutation">;

    /**
     * Called when the live thread subscription reports an error (a session
     * expiry, an RLS denial). Without it — and without reading `error` — such a
     * failure is invisible and `thread` / `status` freeze at their last value.
     */
    onError?: SubscriptionErrorCallback;

    /**
     * The app mutation that starts (or continues) a run — a thin wrapper over
     * `ctx.agents.<name>.run(...)`. Called with `{ threadKey, input }` merged with
     * {@link UseAgentOptions.runArgs} and the per-call args.
     */
    run: FunctionReference<"mutation">;
    /** Extra args merged into every `run` call (e.g. an `owner` or `title`). */
    runArgs?: Record<string, unknown>;
    /** The thread to observe and drive. */
    threadKey: string;
}

interface UseAgentResult {
    /**
     * Terminate the in-flight run and mark its thread `"cancelled"`. Resolves as a
     * no-op when no `cancel` mutation was supplied or no run is in flight.
     */
    cancel: () => Promise<void>;
    /** The live thread subscription's last error, or `undefined`. */
    error: Error | undefined;
    /** `true` while a `run` invocation is in flight. */
    pending: boolean;
    /** Start (or continue) a run with a user message; extra args merge over `runArgs`. */
    run: (input: string, args?: Record<string, unknown>) => Promise<void>;
    /** The live thread status, or `undefined` before the thread exists. */
    status: AgentThreadStatus | undefined;
    /** The live thread record (status, `instanceId`, …), or `undefined` before it exists. */
    thread: AgentThreadRecord | undefined;
}

/**
 * A placeholder mutation reference so `useMutation` is called unconditionally
 * (Rules of Hooks) even when the caller supplies no `cancel` mutation. Never
 * dispatched: `cancel()` short-circuits unless a real reference was provided.
 */
const NO_MUTATION_REF: FunctionReference<"mutation"> = { __lunoraRef: "" };

/**
 * A thin agent handle: live thread `status` plus `run` / `cancel`, without the
 * chat message surface. Composes `useSubscription(api.agents.agentThread)` for
 * live state and `useMutation` for the run/cancel writes. For the full
 * conversation surface (durable history + streaming + approvals) use
 * `useAgentChat`.
 *
 * `run` and `cancel` stay generic over the app-defined mutations that wrap
 * `ctx.agents.<name>.run` / `.cancel`, so the hook hard-codes no function names
 * beyond the `agents:*` surface.
 */
const useAgent = (options: UseAgentOptions): UseAgentResult => {
    const { api, cancel: cancelReference, onError, run: runReference, runArgs, threadKey } = options;

    const runMutation = useMutation(runReference);
    const cancelMutation = useMutation(cancelReference ?? NO_MUTATION_REF);
    const { data: threadData, error } = useSubscription(api.agents.agentThread, { key: threadKey }, { onError });

    const thread = threadData as unknown as AgentThreadRecord | undefined;
    const status = thread?.status;
    const instanceId = thread?.instanceId;

    const { mutate: runMutate } = runMutation;
    const { mutate: cancelMutate } = cancelMutation;

    const run = async (input: string, args?: Record<string, unknown>): Promise<void> => {
        await runMutate({ input, threadKey, ...runArgs, ...args });
    };

    const cancel = async (): Promise<void> => {
        // No cancel path, or no run to cancel — nothing to terminate.
        if (cancelReference === undefined || instanceId === undefined) {
            return;
        }

        await cancelMutate({ instanceId, threadKey });
    };

    return { cancel, error, pending: runMutation.pending, run, status, thread };
};

export type { UseAgentApi, UseAgentOptions, UseAgentResult };
export type { AgentThreadRecord, AgentThreadStatus } from "@lunora/client";
export { NO_MUTATION_REF, useAgent };
