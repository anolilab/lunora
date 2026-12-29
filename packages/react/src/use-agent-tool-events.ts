"use client";

import type { AgentMessagesReference, AgentTokenStreamReference, AgentToolEvent } from "@lunora/client";
import { deriveToolEvents } from "@lunora/client";

import { NO_STREAM_REF } from "./use-agent-chat";
import { useStream } from "./use-stream";
import useSubscription from "./use-subscription";

/**
 * The `agents.*` reference surface the tool-events hook reads. A structural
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
    stream?: AgentTokenStreamReference;
    /** The thread whose tool activity to observe. */
    threadKey: string;
}

interface UseAgentToolEventsResult {
    /** The history subscription error (an access denial, say), if the live channel reported one. */
    error: Error | undefined;

    /**
     * The thread's tool events: the durable lifecycle (oldest first, by `seq`)
     * followed by any in-flight ephemeral progress events. Rebuilt each render
     * from the live subscription + stream — treat as derived, not identity-stable.
     */
    events: ReadonlyArray<AgentToolEvent>;
}

/**
 * A focused view of a thread's tool activity: tool calls, their results,
 * human-in-the-loop approval pauses, and live `ctx.reportProgress(...)` events —
 * without the full chat message surface. Composes the existing primitives:
 * `useSubscription(api.agents.agentMessages)` for the durable lifecycle and
 * {@link useStream} over the optional app event stream for ephemeral progress.
 *
 * Progress events are live-only (the durable path never emits them): they ride
 * the same sink as token deltas and are surfaced here, correlated to their tool
 * call by `toolCallId`. For the conversational surface (messages + streaming
 * text + approvals) use `useAgentChat`; this hook is the tool-observability slice.
 */
const useAgentToolEvents = (options: UseAgentToolEventsOptions): UseAgentToolEventsResult => {
    const { api, limit, stream: streamReference, threadKey } = options;

    const messagesArguments = limit === undefined ? { key: threadKey } : { key: threadKey, limit };
    const { data: history, error } = useSubscription(api.agents.agentMessages, messagesArguments);

    // The event stream is optional: with no reference we pass the sentinel + "skip"
    // so `useStream` never opens a stream (and no progress events are surfaced).
    const streamArguments = streamReference === undefined ? "skip" : { key: threadKey };
    const { chunks } = useStream(streamReference ?? NO_STREAM_REF, streamArguments);

    const events = deriveToolEvents(history, chunks, threadKey);

    return { error, events };
};

export type { UseAgentToolEventsApi, UseAgentToolEventsOptions, UseAgentToolEventsResult };
export { useAgentToolEvents };

export { type AgentToolEvent } from "@lunora/client";
