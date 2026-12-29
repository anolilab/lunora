import type { AgentMessagesReference, AgentToolEvent, FunctionReference } from "@lunora/client";
import { deriveToolEvents } from "@lunora/client";
import type { ComputedRef, MaybeRefOrGetter, Ref } from "vue";
import { computed, toValue } from "vue";

import type { AgentLiveEvent } from "./use-agent-chat";
import { useStream } from "./use-stream";
import { useSubscription } from "./use-subscription";

/**
 * An app stream reference that tees the agent's in-flight live events, keyed by
 * thread. Carries token deltas and tool progress events; this composable consumes
 * only the progress arm (`kind === "progress"`).
 */
type AgentLiveStreamReference = FunctionReference<"stream", { key: string }, AgentLiveEvent>;

/**
 * The `agents.*` reference surface the tool-events composable reads. A structural
 * subset of the generated `api.agents`, so the whole generated `api` object is
 * assignable.
 */
interface UseAgentToolEventsApi {
    agents: {
        agentMessages: AgentMessagesReference;
    };
}

interface UseAgentToolEventsOptions {
    /** The generated `api` — its `agents.agentMessages` query provides the durable tool lifecycle. */
    api: UseAgentToolEventsApi;
    /** History depth forwarded to `agents:agentMessages`. */
    limit?: number;

    /**
     * Optional live event stream — the same app stream function `useAgentChat`
     * uses. When supplied, ephemeral `ctx.reportProgress(...)` events for the
     * thread are surfaced as `{ type: "progress" }` entries; when omitted only the
     * durable lifecycle (call / result / awaiting-approval / awaiting-secret) is returned.
     */
    stream?: AgentLiveStreamReference;
    /** The thread whose tool activity to observe — may be a plain value, `ref`, or getter (a reactive source re-subscribes). */
    threadKey: MaybeRefOrGetter<string>;
}

interface UseAgentToolEventsResult {
    /** The history subscription error (an access denial, say), if the live channel reported one. */
    error: Ref<Error | undefined>;

    /**
     * The thread's tool events: the durable lifecycle (oldest first, by `seq`)
     * followed by any in-flight ephemeral progress events, recomputed from the live
     * subscription + stream. Treat as derived, not identity-stable.
     */
    events: ComputedRef<ReadonlyArray<AgentToolEvent>>;
}

/**
 * A placeholder stream reference so `useStream` is called unconditionally even
 * when the caller supplies no live stream. Paired with `"skip"` args, it never
 * opens a stream.
 */
const NO_STREAM_REF: AgentLiveStreamReference = { __lunoraRef: "" };

/**
 * A focused view of a thread's tool activity: tool calls, their results,
 * human-in-the-loop approval pauses, and live `ctx.reportProgress(...)` events —
 * without the full chat message surface. The Vue counterpart to React's
 * `useAgentToolEvents`, re-expressed as a `computed`.
 *
 * It composes the existing primitives rather than adding transport:
 * `useSubscription(api.agents.agentMessages)` for the durable lifecycle and
 * {@link useStream} over the optional app event stream for ephemeral progress.
 * Progress events are live-only (the durable path never emits them): they ride
 * the same sink as token deltas and are surfaced here, correlated to their tool
 * call by `toolCallId`. For the conversational surface (messages + streaming text
 * + approvals) use `useAgentChat`; this composable is the tool-observability slice.
 */
const useAgentToolEvents = (options: UseAgentToolEventsOptions): UseAgentToolEventsResult => {
    const { api, limit, stream: streamReference, threadKey } = options;

    const messagesArguments = (): { key: string; limit?: number } => {
        const key = toValue(threadKey);

        return limit === undefined ? { key } : { key, limit };
    };
    const { data: history, error } = useSubscription(api.agents.agentMessages, messagesArguments);

    // The event stream is optional: with no reference we pass the sentinel + "skip"
    // so `useStream` never opens a stream (and no progress events are surfaced).
    const streamArguments: "skip" | (() => { key: string }) =
        streamReference === undefined
            ? "skip"
            : () => {
                  return { key: toValue(threadKey) };
              };
    const { chunks } = useStream(streamReference ?? NO_STREAM_REF, streamArguments);

    const events = computed<ReadonlyArray<AgentToolEvent>>(() => deriveToolEvents(history.value, chunks.value, toValue(threadKey)));

    return { error, events };
};

export type { UseAgentToolEventsApi, UseAgentToolEventsOptions, UseAgentToolEventsResult };
export { useAgentToolEvents };

export { type AgentToolEvent } from "@lunora/client";
