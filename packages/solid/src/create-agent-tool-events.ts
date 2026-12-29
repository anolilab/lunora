import type { AgentMessagesReference, AgentToolEvent, FunctionReference } from "@lunora/client";
import { deriveToolEvents } from "@lunora/client";
import type { Accessor } from "solid-js";
import { createMemo } from "solid-js";

import type { MaybeAccessor } from "./create-agent";
import { resolveMaybe } from "./create-agent";
import type { AgentLiveEvent } from "./create-agent-chat";
import { createStream } from "./create-stream";
import { createSubscription } from "./create-subscription";

/**
 * An app stream reference that tees the agent's in-flight live events, keyed by
 * thread. Carries token deltas and tool progress events; this primitive consumes
 * only the progress arm (`kind === "progress"`).
 */
type AgentLiveStreamReference = FunctionReference<"stream", { key: string }, AgentLiveEvent>;

/**
 * The `agents.*` reference surface the tool-events primitive reads. A structural
 * subset of the generated `api.agents`, so the whole generated `api` object is
 * assignable.
 */
interface CreateAgentToolEventsApi {
    agents: {
        agentMessages: AgentMessagesReference;
    };
}

interface CreateAgentToolEventsOptions {
    /** The generated `api` — its `agents.agentMessages` query provides the durable tool lifecycle. */
    api: CreateAgentToolEventsApi;
    /** History depth forwarded to `agents:agentMessages`. */
    limit?: number;

    /**
     * Optional live event stream — the same app stream function `createAgentChat`
     * uses. When supplied, ephemeral `ctx.reportProgress(...)` events for the
     * thread are surfaced as `{ type: "progress" }` entries; when omitted only the
     * durable lifecycle (call / result / awaiting-approval / awaiting-secret) is returned.
     */
    stream?: AgentLiveStreamReference;
    /** The thread whose tool activity to observe — a plain value or accessor (an accessor re-subscribes on change). */
    threadKey: MaybeAccessor<string>;
}

interface CreateAgentToolEventsResult {
    /** The history subscription error (an access denial, say), if the live channel reported one. */
    error: Accessor<Error | undefined>;

    /**
     * The thread's tool events: the durable lifecycle (oldest first, by `seq`)
     * followed by any in-flight ephemeral progress events, recomputed from the live
     * subscription + stream. Treat as derived, not identity-stable.
     */
    events: Accessor<ReadonlyArray<AgentToolEvent>>;
}

/**
 * A placeholder stream reference so `createStream` is called unconditionally even
 * when the caller supplies no live stream. Paired with `"skip"` args, it never
 * opens a stream.
 */
const NO_STREAM_REF: AgentLiveStreamReference = { __lunoraRef: "" };

/**
 * A focused view of a thread's tool activity: tool calls, their results,
 * human-in-the-loop approval pauses, and live `ctx.reportProgress(...)` events —
 * without the full chat message surface. The Solid counterpart to React's
 * `useAgentToolEvents`, re-expressed as a memo.
 *
 * It composes the existing primitives rather than adding transport:
 * `createSubscription(api.agents.agentMessages)` for the durable lifecycle and
 * {@link createStream} over the optional app event stream for ephemeral progress.
 * Progress events are live-only (the durable path never emits them): they ride
 * the same sink as token deltas and are surfaced here, correlated to their tool
 * call by `toolCallId`. For the conversational surface (messages + streaming text
 * + approvals) use `createAgentChat`; this primitive is the tool-observability slice.
 */
const createAgentToolEvents = (options: CreateAgentToolEventsOptions): CreateAgentToolEventsResult => {
    const { api, limit, stream: streamReference, threadKey } = options;

    const messagesArguments = (): { key: string; limit?: number } => {
        const key = resolveMaybe(threadKey);

        return limit === undefined ? { key } : { key, limit };
    };
    const { data: history, error } = createSubscription(api.agents.agentMessages, messagesArguments);

    // The event stream is optional: with no reference we pass the sentinel + "skip"
    // so `createStream` never opens a stream (and no progress events are surfaced).
    const streamArguments: "skip" | (() => { key: string }) =
        streamReference === undefined
            ? "skip"
            : () => {
                  return { key: resolveMaybe(threadKey) };
              };
    const { chunks } = createStream(streamReference ?? NO_STREAM_REF, streamArguments);

    const events = createMemo<ReadonlyArray<AgentToolEvent>>(() => deriveToolEvents(history(), chunks(), resolveMaybe(threadKey)));

    return { error, events };
};

export type { CreateAgentToolEventsApi, CreateAgentToolEventsOptions, CreateAgentToolEventsResult };
export { createAgentToolEvents };

export { type AgentToolEvent } from "@lunora/client";
