import type { DestroyRef, Signal } from "@angular/core";
import { computed, signal } from "@angular/core";
import type { FunctionReference, LunoraClient, OptimisticMessage, SubscriptionError, SubscriptionErrorCallback } from "@lunora/client";
import { maxSeq, reconcileOptimistic } from "@lunora/client";

import { createStreamingText } from "../../../shared/streaming-text";
import type { AgentChatMessage, AgentLiveEvent, AgentThreadRecord, AgentThreadStatus } from "./agent";
import { resolveLunoraClient } from "./client";
import { stream } from "./stream";
import { subscription } from "./subscription";

/** The `agents:agentMessages` reference — live durable thread history. */
type AgentMessagesReference = FunctionReference<"query", { key: string; limit?: number }, ReadonlyArray<Record<string, unknown>>>;

/** The `agents:agentResolveApproval` reference — resolves a human-in-the-loop tool approval. */
type AgentApprovalReference = FunctionReference<
    "mutation",
    { approvalSlot: string; decision: "approve" | "approve_for_thread" | "reject"; instanceId: string; note?: string; threadKey: string; toolCallId: string },
    { resolved: boolean }
>;

/**
 * The pending approval a decision answers: its `awaiting_approval` message, its `awaiting-approval` tool event or its
 * inbox item. A provider can reuse a tool-call id in a later turn, so a decision names the approval's slot as well.
 */
type AgentApprovalTarget = Pick<AgentChatMessage, "approvalSlot" | "toolCallId">;

/** The `agents:agentSupplySecret` reference — stores a person's value for a paused `requestSecretTool` call. */
type AgentSupplySecretReference = FunctionReference<"mutation", { secret: string; threadKey: string; toolCallId: string }, { resolved: boolean }>;

/** The `agents:agentDeclineSecret` reference — refuses a paused `requestSecretTool` call. */
type AgentDeclineSecretReference = FunctionReference<"mutation", { threadKey: string; toolCallId: string }, { resolved: boolean }>;

/** The `agents:agentThread` reference — live thread status + in-flight `instanceId`. */
type AgentThreadReference = FunctionReference<"query", { key: string }, Record<string, unknown> | undefined>;

/** A tool approved for the rest of a thread, as `agents:agentApprovalGrants` lists it. */
interface AgentApprovalGrant {
    createdAt: number;
    toolName: string;
}

/** The `agents:agentApprovalGrants` reference — live thread-scoped approval grants. */
type AgentApprovalGrantsReference = FunctionReference<"query", { key: string }, ReadonlyArray<AgentApprovalGrant>>;

/** The `agents:agentRevokeApprovalGrant` reference — removes a thread-scoped approval grant. */
type AgentRevokeApprovalGrantReference = FunctionReference<"mutation", { threadKey: string; toolName: string }, { revoked: boolean }>;

/**
 * An app stream reference that tees the agent's in-flight live events, keyed by
 * thread. Carries token deltas and — since `ctx.reportProgress` rides the same
 * sink — tool progress events; this primitive consumes only the token arm.
 * @experimental
 */
type AgentTokenStreamReference = FunctionReference<"stream", { key: string }, AgentLiveEvent>;

/**
 * The `agents.*` reference surface the chat primitive reads. A structural subset
 * of the generated `api.agents`, so the whole generated `api` object is
 * assignable.
 * @experimental
 */
interface AgentChatApi {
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

/**
 * `AgentChatOptions` is part of the experimental `@lunora/angular` API and may change without a major version bump.
 * @experimental
 */
interface AgentChatOptions {
    /** The generated `api` — its `agents.*` surface provides history, thread state, and approval resolution. */
    api: AgentChatApi;

    /**
     * Optional app mutation over the agent's cancel path
     * (`ctx.agents.<name>.cancel(id)`). Called with `{ instanceId, threadKey }`.
     * When omitted (or no run is in flight) {@link AgentChatResult.cancel} is a
     * no-op.
     */
    cancel?: FunctionReference<"mutation">;

    /** Client to bind to. Defaults to the injected `LUNORA_CLIENT`. */
    client?: LunoraClient;

    /**
     * `DestroyRef` whose `onDestroy` tears the subscriptions + stream down. Defaults
     * to `inject(DestroyRef)` — the calling component/service.
     */
    destroyRef?: DestroyRef;
    /** History depth forwarded to `agents:agentMessages`. */
    limit?: number;

    /**
     * Called when the live history, thread, or grants subscription reports an error (a
     * session expiry, an RLS denial). Without it — and without reading `error` —
     * such a failure is invisible and `messages` / `status` are cleared until a later frame arrives.
     */
    onError?: SubscriptionErrorCallback;

    /**
     * The app mutation that starts (or continues) a run — a thin wrapper over
     * `ctx.agents.<name>.run(...)`. Called with `{ threadKey, input }` merged with
     * {@link AgentChatOptions.sendArgs} and the per-call args.
     */
    send: FunctionReference<"mutation">;
    /** Extra args merged into every `send` call (e.g. an `owner` or `title`). */
    sendArgs?: Record<string, unknown>;

    /**
     * Optional live token-delta stream — an app stream function that tees the
     * agent's in-flight deltas. When omitted {@link AgentChatResult.streamingText}
     * stays empty and the UI updates message-by-message from durable history.
     */
    stream?: AgentTokenStreamReference;
    /** The thread to observe and continue. */
    threadKey: string;
}

/**
 * `AgentChatResult` is part of the experimental `@lunora/angular` API and may change without a major version bump.
 * @experimental
 */
interface AgentChatResult {
    /** The tools approved for the rest of this thread, live. Empty until the grants subscription answers. */
    approvalGrants: Signal<ReadonlyArray<AgentApprovalGrant>>;

    /** Approve a paused human-in-the-loop tool call (optionally with a note). */
    approve: (approval: AgentApprovalTarget, note?: string) => Promise<void>;

    /**
     * Approve a paused tool call and grant that tool for the rest of the thread, so
     * later calls to it run without pausing. Undo with {@link AgentChatResult.revokeGrant}.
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
    error: Signal<SubscriptionError | undefined>;
    /** Durable thread history (oldest first) plus any un-acknowledged optimistic user turns. */
    messages: Signal<ReadonlyArray<AgentChatMessage>>;
    /** Reject a paused human-in-the-loop tool call (optionally with a reason). */
    reject: (approval: AgentApprovalTarget, note?: string) => Promise<void>;
    /** Remove a thread-scoped approval grant so the tool's gate applies again to later calls. */
    revokeGrant: (toolName: string) => Promise<void>;
    /** Start (or continue) a run with a user message; extra args merge over `sendArgs`. Appends an optimistic user turn. */
    send: (input: string, args?: Record<string, unknown>) => Promise<void>;
    /** The live thread status, or `undefined` before the thread exists. */
    status: Signal<AgentThreadStatus | undefined>;

    /** The in-flight turn's streamed text — live-only, empty once the turn persists to `messages`. */
    streamingText: Signal<string>;

    /**
     * Give a paused `requestSecretTool` call its value. Always sent online-only: the
     * value is never queued, persisted or replayed, and the call rejects with
     * `OFFLINE_NOT_QUEUED` while the connection is down. The service keeps no copy;
     * a failure rethrows the original error.
     */
    supplySecret: (toolCallId: string, secret: string) => Promise<void>;
}

/**
 * A placeholder stream reference so the stream primitive is called unconditionally
 * even when the caller supplies no token stream. Paired with `"skip"` args, it
 * never opens a stream.
 */
const NO_STREAM_REF: AgentTokenStreamReference = { __lunoraRef: "" };

/** Stable empty grant list, so the un-loaded grants subscription doesn't churn the computed's identity. */
const EMPTY_GRANTS: ReadonlyArray<AgentApprovalGrant> = [];

/**
 * A first-class agent chat surface: live durable history + in-flight token
 * streaming + the send / approve / reject / secret / cancel writes, keyed by `threadKey` —
 * the Angular counterpart to React's `useAgentChat`, re-expressed with signals.
 *
 * It composes the existing primitives rather than adding transport:
 * `subscription(api.agents.agentMessages)` for durable history,
 * `subscription(api.agents.agentThread)` for live status + the in-flight
 * `instanceId`, {@link stream} over an app token stream for in-flight deltas, and
 * the client's own `mutation` for the writes (`api.agents.agentResolveApproval` for
 * approvals; app-defined wrappers for `send`/`cancel`). Only the `agents:*` surface
 * is hard-coded — `send`/`cancel`/`stream` stay generic references.
 *
 * A `send` optimistically appends the user turn so it renders immediately; the
 * optimistic row clears once the durable history carries the acknowledged turn.
 * `streamingText` is live-only: it holds the current turn's streamed text and
 * empties as soon as that turn's assistant message lands in `messages` (the
 * persisted message is the source of truth), consistent with the loop's
 * replay-safe, live-only delta design.
 *
 * Call from an injection context (component/service field or constructor); pass an
 * explicit `client` / `destroyRef` to drive it outside one (e.g. in a test).
 * @experimental
 */
const agentChat = (options: AgentChatOptions): AgentChatResult => {
    const { api, cancel: cancelReference, limit, onError, send: sendReference, sendArgs, stream: streamReference, threadKey } = options;

    const client = resolveLunoraClient(options.client);
    // Forward the caller's `destroyRef` verbatim (`undefined` when they are in an
    // injection context) rather than a resolved one: each child primitive then
    // injects its own and keeps its SSR platform gate, because an explicitly
    // passed `destroyRef` marks a manual-lifetime caller that drives the socket
    // itself and bypasses that gate (see `shouldOpenSubscription`).
    const { destroyRef } = options;

    const messagesArguments = limit === undefined ? { key: threadKey } : { key: threadKey, limit };
    const { data: history, error: historyError } = subscription(api.agents.agentMessages, messagesArguments, { client, destroyRef, onError });
    const { data: threadData, error: threadError } = subscription(api.agents.agentThread, { key: threadKey }, { client, destroyRef, onError });
    // Named for the return key it feeds; `error` itself is taken by the `catch`
    // binding in `send` below.
    const { data: grantsData, error: grantsError } = subscription(api.agents.agentApprovalGrants, { key: threadKey }, { client, destroyRef, onError });

    const subscriptionError = computed(() => historyError() ?? threadError() ?? grantsError());

    // The token stream is optional: with no reference we pass the sentinel + "skip"
    // so the stream primitive never opens a stream (and `streamingText` stays empty).
    const streamArguments: "skip" | { key: string } = streamReference === undefined ? "skip" : { key: threadKey };
    const { chunks } = stream(streamReference ?? NO_STREAM_REF, streamArguments, { client, destroyRef });

    const optimistic = signal<ReadonlyArray<OptimisticMessage>>([]);
    // A monotonic id source for optimistic rows — primitive-instance local.
    let nextId = 0;

    const thread = computed(() => threadData() as unknown as AgentThreadRecord | undefined);
    const status = computed(() => thread()?.status);

    const durable = computed(() => (history() ?? []) as unknown as ReadonlyArray<AgentChatMessage>);

    // Merge durable history with the optimistic user turns the server hasn't
    // acknowledged yet (reconciled purely in the computed — no effect churn).
    const messages = computed<ReadonlyArray<AgentChatMessage>>(() => {
        const rows = durable();
        const visible = reconcileOptimistic(optimistic(), rows);

        if (visible.length === 0) {
            return rows;
        }

        // Base synthetic seqs above the highest real durable seq (not just
        // `rows.length`, which can under-count when durable rows have gaps) so an
        // optimistic row's placeholder seq never collides with a real one.
        const maxDurableSeq = maxSeq(rows);

        return [
            ...rows,
            ...visible.map<AgentChatMessage>((pending, index) => {
                return {
                    content: pending.content,
                    optimistic: true,
                    role: "user",
                    seq: maxDurableSeq + 1 + index,
                };
            }),
        ];
    });

    // The in-flight turn is the one whose assistant message hasn't persisted yet:
    // each completed turn persists exactly one assistant row, so `turn >= <count of
    // durable assistant rows>` isolates deltas that have NOT been superseded. Once
    // the turn's message lands the count advances and its deltas fall away — the
    // persisted message becomes the source of truth. Token deltas only — progress
    // events (`kind === "progress"`) ride the same stream but carry no turn text;
    // `agentToolEvents` surfaces those. Folded incrementally: re-joining every chunk per
    // token is quadratic in the reply.
    const foldStreamingText = createStreamingText();
    const streamingText = computed<string>(() => {
        const assistantCount = durable().filter((message) => message.role === "assistant").length;

        return foldStreamingText(chunks(), threadKey, assistantCount);
    });

    const send = async (input: string, arguments_?: Record<string, unknown>): Promise<void> => {
        const id = nextId;

        nextId += 1;

        // Capture the reconcile baseline: the highest durable `seq` present now, so
        // only a matching user row that lands AFTER this send retires the row.
        const maxDurableSeqAtSend = maxSeq(durable());

        // Prune already-acknowledged optimistic rows as we add the new one, so the
        // list stays bounded without a history-dependent effect.
        optimistic.set([...reconcileOptimistic(optimistic(), durable()), { content: input, id, maxDurableSeqAtSend }]);

        try {
            await client.mutation(sendReference, { input, threadKey, ...sendArgs, ...arguments_ });
        } catch (error) {
            // The mutation never landed, so no durable user turn will ever
            // reconcile this optimistic row away — drop it by id so a failed
            // send doesn't leave a permanent ghost message, then rethrow so
            // the caller can surface the failure.
            optimistic.set(optimistic().filter((pending) => pending.id !== id));

            throw error;
        }
    };

    const resolveApproval = async (decision: "approve" | "approve_for_thread" | "reject", approval: AgentApprovalTarget, note?: string): Promise<void> => {
        const instanceId = thread()?.instanceId;

        if (instanceId === undefined) {
            throw new Error(`agentChat: cannot ${decision} — no in-flight run (thread has no instanceId)`);
        }

        const { approvalSlot, toolCallId } = approval;

        if (approvalSlot === undefined || toolCallId === undefined) {
            throw new Error(`agentChat: cannot ${decision} — pass the pending approval, which carries its toolCallId and approvalSlot`);
        }

        await client.mutation(api.agents.agentResolveApproval, {
            approvalSlot,
            decision,
            instanceId,
            threadKey,
            toolCallId,
            ...(note === undefined ? {} : { note }),
        });
    };

    const approve = async (approval: AgentApprovalTarget, note?: string): Promise<void> => resolveApproval("approve", approval, note);

    const approveForThread = async (approval: AgentApprovalTarget, note?: string): Promise<void> => resolveApproval("approve_for_thread", approval, note);

    const reject = async (approval: AgentApprovalTarget, note?: string): Promise<void> => resolveApproval("reject", approval, note);

    // No optimistic delete: the grants subscription re-pushes the list once the revoke commits.
    const revokeGrant = async (toolName: string): Promise<void> => {
        await client.mutation(api.agents.agentRevokeApprovalGrant, { threadKey, toolName });
    };

    const supplySecret = async (toolCallId: string, secret: string): Promise<void> => {
        await client.mutation(api.agents.agentSupplySecret, { secret, threadKey, toolCallId }, { onlineOnly: true });
    };

    const declineSecret = async (toolCallId: string): Promise<void> => {
        await client.mutation(api.agents.agentDeclineSecret, { threadKey, toolCallId });
    };

    const cancel = async (): Promise<void> => {
        const instanceId = thread()?.instanceId;

        // No cancel path, or no run to cancel — nothing to terminate.
        if (cancelReference === undefined || instanceId === undefined) {
            return;
        }

        await client.mutation(cancelReference, { instanceId, threadKey });
    };

    return {
        approvalGrants: computed<ReadonlyArray<AgentApprovalGrant>>(() => grantsData() ?? EMPTY_GRANTS),
        approve,
        approveForThread,
        cancel,
        declineSecret,
        error: subscriptionError,
        messages,
        reject,
        revokeGrant,
        send,
        status,
        streamingText,
        supplySecret,
    };
};

export type { AgentApprovalGrant, AgentApprovalTarget, AgentChatApi, AgentChatOptions, AgentChatResult, AgentTokenStreamReference };
export { agentChat };
