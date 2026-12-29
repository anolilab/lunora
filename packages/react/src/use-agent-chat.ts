"use client";

import type {
    AgentApprovalGrant,
    AgentApprovalGrantsReference,
    AgentApprovalReference,
    AgentApprovalTarget,
    AgentChatMessage,
    AgentDeclineSecretReference,
    AgentMessagesReference,
    AgentRevokeApprovalGrantReference,
    AgentSupplySecretReference,
    AgentThreadReference,
    AgentTokenStreamReference,
    FunctionReference,
    OptimisticMessage,
    SubscriptionErrorCallback,
} from "@lunora/client";
import { maxSeq, mergeOptimistic, reconcileOptimistic } from "@lunora/client";
import { useRef, useState } from "react";

import { createStreamingText } from "../../../shared/streaming-text";
import { useLunora } from "./lunora-provider";
import type { AgentThreadRecord, AgentThreadStatus } from "./use-agent";
import { NO_MUTATION_REF } from "./use-agent";
import { useMutation } from "./use-mutation";
import { useStream } from "./use-stream";
import useSubscription from "./use-subscription";

/**
 * The `agents.*` reference surface the chat hook reads. A structural subset of
 * the generated `api.agents`, so the whole generated `api` object is assignable.
 */
interface UseAgentChatApi {
    agents: {
        agentApprovalGrants: AgentApprovalGrantsReference;
        agentDeclineSecret: AgentDeclineSecretReference;
        agentMessages: AgentMessagesReference;
        agentResolveApproval: AgentApprovalReference;
        agentRevokeApprovalGrant: AgentRevokeApprovalGrantReference;
        agentSupplySecret: AgentSupplySecretReference;
        agentThread: AgentThreadReference;
    };
}

interface UseAgentChatOptions {
    /** The generated `api` — its `agents.*` surface provides history, thread state, and approval resolution. */
    api: UseAgentChatApi;

    /**
     * Optional app mutation over the agent's cancel path
     * (`ctx.agents.<name>.cancel(id)`). Called with `{ instanceId, threadKey }`.
     * When omitted (or no run is in flight) {@link UseAgentChatResult.cancel} is a
     * no-op.
     */
    cancel?: FunctionReference<"mutation">;
    /** History depth forwarded to `agents:agentMessages`. */
    limit?: number;

    /**
     * Called when the live history, thread, or grants subscription reports an error (a
     * session expiry, an RLS denial). Without it — and without reading `error` —
     * such a failure is invisible and `messages` / `status` freeze at their last
     * value.
     */
    onError?: SubscriptionErrorCallback;

    /**
     * The app mutation that starts (or continues) a run — a thin wrapper over
     * `ctx.agents.<name>.run(...)`. Called with `{ threadKey, input }` merged with
     * {@link UseAgentChatOptions.sendArgs} and the per-call args.
     */
    send: FunctionReference<"mutation">;
    /** Extra args merged into every `send` call (e.g. an `owner` or `title`). */
    sendArgs?: Record<string, unknown>;

    /**
     * Optional live token-delta stream — an app stream function that tees the
     * agent's in-flight deltas. When omitted {@link UseAgentChatResult.streamingText}
     * stays empty and the UI updates message-by-message from durable history.
     */
    stream?: AgentTokenStreamReference;
    /** The thread to observe and continue. */
    threadKey: string;
}

interface UseAgentChatResult {
    /** The tools approved for the rest of this thread, live. Empty until the grants subscription answers. */
    approvalGrants: ReadonlyArray<AgentApprovalGrant>;

    /** Approve a paused human-in-the-loop tool call (optionally with a note). */
    approve: (approval: AgentApprovalTarget, note?: string) => Promise<void>;

    /**
     * Approve a paused tool call and grant that tool for the rest of the thread, so
     * later calls to it run without pausing. Undo with {@link UseAgentChatResult.revokeGrant}.
     */
    approveForThread: (approval: AgentApprovalTarget, note?: string) => Promise<void>;

    /**
     * Terminate the in-flight run and mark its thread `"cancelled"`. Resolves as a
     * no-op when no `cancel` mutation was supplied or no run is in flight.
     */
    cancel: () => Promise<void>;
    /** Refuse a paused `requestSecretTool` call: the run resumes with a "declined" result. */
    declineSecret: (toolCallId: string) => Promise<void>;
    /** The history, thread, or grants subscription's last error, or `undefined`. */
    error: Error | undefined;
    /** Durable thread history (oldest first) plus any un-acknowledged optimistic user turns. */
    messages: ReadonlyArray<AgentChatMessage>;
    /** Reject a paused human-in-the-loop tool call (optionally with a reason). */
    reject: (approval: AgentApprovalTarget, note?: string) => Promise<void>;
    /** Remove a thread-scoped approval grant so the tool's gate applies again to later calls. */
    revokeGrant: (toolName: string) => Promise<void>;
    /** Start (or continue) a run with a user message; extra args merge over `sendArgs`. Appends an optimistic user turn. */
    send: (input: string, args?: Record<string, unknown>) => Promise<void>;

    /** The live thread status, or `undefined` before the thread exists. */
    status: AgentThreadStatus | undefined;
    /** The in-flight turn's streamed text — live-only, empty once the turn persists to `messages`. */
    streamingText: string;

    /**
     * Give a paused `requestSecretTool` call its value. Always sent online-only: the
     * value is never queued, persisted or replayed, and the call rejects with
     * `OFFLINE_NOT_QUEUED` while the connection is down. The hook keeps no copy; a
     * failure rethrows the original error.
     */
    supplySecret: (toolCallId: string, secret: string) => Promise<void>;
}

/**
 * A placeholder stream reference so `useStream` is called unconditionally (Rules
 * of Hooks) even when the caller supplies no stream. Paired with `"skip"` args,
 * it never opens a stream.
 */
const NO_STREAM_REF: AgentTokenStreamReference = { __lunoraRef: "" };

/** Stable empty history so the un-loaded subscription doesn't churn the merged list identity. */
const EMPTY_MESSAGES: ReadonlyArray<Record<string, unknown>> = [];

/** Stable empty grant list for the same reason as {@link EMPTY_MESSAGES}. */
const EMPTY_GRANTS: ReadonlyArray<AgentApprovalGrant> = [];

/**
 * A first-class agent chat surface: live durable history + in-flight token
 * streaming + the send / approve / reject / secret / cancel writes, keyed by `threadKey`.
 *
 * It composes the existing primitives rather than adding transport:
 * `useSubscription(api.agents.agentMessages)` for durable history,
 * `useSubscription(api.agents.agentThread)` for live status + the in-flight
 * `instanceId`, {@link useStream} over an app token stream for in-flight deltas,
 * and `useMutation` for the writes (`api.agents.agentResolveApproval` for
 * approvals; app-defined wrappers for `send`/`cancel`). Only the `agents:*`
 * surface is hard-coded — `send`/`cancel`/`stream` stay generic references.
 *
 * A `send` optimistically appends the user turn so it renders immediately; the
 * optimistic row clears once the durable history carries the acknowledged turn.
 * `streamingText` is live-only: it holds the current turn's streamed text and
 * empties as soon as that turn's assistant message lands in `messages` (the
 * persisted message is the source of truth), consistent with the loop's
 * replay-safe, live-only delta design.
 */
const useAgentChat = (options: UseAgentChatOptions): UseAgentChatResult => {
    const { api, cancel: cancelReference, limit, onError, send: sendReference, sendArgs, stream: streamReference, threadKey } = options;

    const messagesArguments = limit === undefined ? { key: threadKey } : { key: threadKey, limit };
    const { data: history, error: historyError } = useSubscription(api.agents.agentMessages, messagesArguments, { onError });
    const { data: threadData, error: threadError } = useSubscription(api.agents.agentThread, { key: threadKey }, { onError });
    const { data: grantsData, error: grantsError } = useSubscription(api.agents.agentApprovalGrants, { key: threadKey }, { onError });

    // The token stream is optional: with no reference we pass the sentinel + "skip"
    // so `useStream` never opens a stream (and `streamingText` stays empty).
    const streamArguments = streamReference === undefined ? "skip" : { key: threadKey };
    const { chunks } = useStream(streamReference ?? NO_STREAM_REF, streamArguments);

    const sendMutation = useMutation(sendReference);
    const cancelMutation = useMutation(cancelReference ?? NO_MUTATION_REF);
    const approvalMutation = useMutation(api.agents.agentResolveApproval);
    const revokeMutation = useMutation(api.agents.agentRevokeApprovalGrant);
    const declineMutation = useMutation(api.agents.agentDeclineSecret);
    const client = useLunora();

    const [optimistic, setOptimistic] = useState<ReadonlyArray<OptimisticMessage>>([]);
    // A monotonic id source for optimistic rows — client-side only (the
    // replay-safety rule governs the durable loop, not this hook).
    const nextIdRef = useRef(0);

    // Optimistic rows belong to the thread they were sent in. `reconcileOptimistic`
    // retires them by comparing `maxDurableSeqAtSend` against durable `seq`s, and
    // `seq` is monotonic PER THREAD — so a row carried into another thread can never
    // be claimed there and renders as a ghost user bubble until that thread's `seq`
    // happens to pass the old thread's. Drop them DURING render (guarded by a ref)
    // so the first paint of the new thread never shows the previous thread's turn.
    const threadKeyRef = useRef(threadKey);

    // react-doctor-disable-next-line react-hooks-js/refs -- intentional: React's sanctioned "reset state when an input changes" pattern — compare a render-phase ref to the current thread key and set state during render, guarded so it runs once per change.
    if (threadKeyRef.current !== threadKey) {
        // react-doctor-disable-next-line react-hooks-js/refs -- intentional: writing the ref guard here is what makes the render-phase reset fire exactly once per thread change.
        threadKeyRef.current = threadKey;
        setOptimistic([]);
    }

    const thread = threadData as unknown as AgentThreadRecord | undefined;
    const status = thread?.status;
    const instanceId = thread?.instanceId;

    const durable = (history ?? EMPTY_MESSAGES) as unknown as ReadonlyArray<AgentChatMessage>;

    // Merge durable history with the optimistic user turns the server hasn't
    // acknowledged yet (reconciled in render — no effect, no setState churn).
    const messages = mergeOptimistic(durable, optimistic);

    // The in-flight turn is the one whose assistant message hasn't persisted yet:
    // each completed turn persists exactly one assistant row, so `turn >= <count of
    // durable assistant rows>` isolates deltas that have NOT been superseded. Once
    // the turn's message lands the count advances and its deltas fall away — the
    // persisted message becomes the source of truth.
    const assistantCount = durable.filter((message) => message.role === "assistant").length;
    // Token deltas only — progress events (`kind === "progress"`) ride the same
    // stream but carry no turn text; `useAgentToolEvents` surfaces those. Folded
    // incrementally: re-joining every chunk per token is quadratic in the reply.
    const [foldStreamingText] = useState(createStreamingText);
    const streamingText = foldStreamingText(chunks, threadKey, assistantCount);

    const { mutate: sendMutate } = sendMutation;
    const { mutate: cancelMutate } = cancelMutation;
    const { mutate: resolveMutate } = approvalMutation;
    const { mutate: revokeMutate } = revokeMutation;
    const { mutate: declineMutate } = declineMutation;

    const send = async (input: string, args?: Record<string, unknown>): Promise<void> => {
        const id = nextIdRef.current;

        nextIdRef.current += 1;

        // Capture the reconcile baseline: the highest durable `seq` present now, so
        // only a matching user row that lands AFTER this send retires the row.
        const maxDurableSeqAtSend = maxSeq(durable);

        // Prune already-acknowledged optimistic rows as we add the new one, so the
        // list stays bounded without a messages-dependent effect.
        setOptimistic((previous) => [...reconcileOptimistic(previous, durable), { content: input, id, maxDurableSeqAtSend }]);

        try {
            await sendMutate({ input, threadKey, ...sendArgs, ...args });
        } catch (error) {
            // The mutation never landed, so no durable user turn will ever
            // reconcile this optimistic row away — drop it by id so a failed send
            // doesn't leave a permanent ghost message, then rethrow so the caller
            // can surface the failure.
            setOptimistic((previous) => previous.filter((pending) => pending.id !== id));

            throw error;
        }
    };

    const resolve = async (decision: "approve" | "approve_for_thread" | "reject", approval: AgentApprovalTarget, note?: string): Promise<void> => {
        if (instanceId === undefined) {
            throw new Error(`useAgentChat: cannot ${decision} — no in-flight run (thread has no instanceId)`);
        }

        const { approvalSlot, toolCallId } = approval;

        if (approvalSlot === undefined || toolCallId === undefined) {
            throw new Error(`useAgentChat: cannot ${decision} — pass the pending approval, which carries its toolCallId and approvalSlot`);
        }

        await resolveMutate({ approvalSlot, decision, instanceId, threadKey, toolCallId, ...(note === undefined ? {} : { note }) });
    };

    const approve = (approval: AgentApprovalTarget, note?: string): Promise<void> => resolve("approve", approval, note);

    const approveForThread = (approval: AgentApprovalTarget, note?: string): Promise<void> => resolve("approve_for_thread", approval, note);

    const reject = (approval: AgentApprovalTarget, note?: string): Promise<void> => resolve("reject", approval, note);

    // No optimistic delete: the grants subscription re-pushes the list once the revoke commits.
    const revokeGrant = async (toolName: string): Promise<void> => {
        await revokeMutate({ threadKey, toolName });
    };

    const supplySecret = async (toolCallId: string, secret: string): Promise<void> => {
        // Straight through the client, not `useMutation`: that wrapper keeps each
        // call's variables (this secret) in TanStack's mutation cache, and it holds
        // a call until the browser is online, where `onlineOnly` must refuse it.
        await client.mutation(api.agents.agentSupplySecret, { secret, threadKey, toolCallId }, { onlineOnly: true });
    };

    const declineSecret = async (toolCallId: string): Promise<void> => {
        await declineMutate({ threadKey, toolCallId });
    };

    const cancel = async (): Promise<void> => {
        // No cancel path, or no run to cancel — nothing to terminate.
        if (cancelReference === undefined || instanceId === undefined) {
            return;
        }

        await cancelMutate({ instanceId, threadKey });
    };

    // History is the surface the user reads, so its failure wins when both fail.
    return {
        approvalGrants: grantsData ?? EMPTY_GRANTS,
        approve,
        approveForThread,
        cancel,
        declineSecret,
        error: historyError ?? threadError ?? grantsError,
        messages,
        reject,
        revokeGrant,
        send,
        status,
        streamingText,
        supplySecret,
    };
};

export type { UseAgentChatApi, UseAgentChatOptions, UseAgentChatResult };
export { NO_STREAM_REF, useAgentChat };

export {
    type AgentApprovalGrant,
    type AgentApprovalTarget,
    type AgentChatMessage,
    type AgentLiveEvent,
    type AgentProgressEvent,
    type AgentTokenDelta,
} from "@lunora/client";
