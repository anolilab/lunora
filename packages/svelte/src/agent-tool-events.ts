import type { AgentMessagesReference, AgentToolEvent, FunctionReference, LunoraClient } from "@lunora/client";
import { deriveToolEvents } from "@lunora/client";
import type { Readable } from "svelte/store";
import { derived } from "svelte/store";

import { isClient } from "./agent";
import type { AgentLiveEvent } from "./agent-chat";
import { getLunoraClient } from "./context";
import { stream } from "./stream";
import { subscription } from "./subscription";

/**
 * An app stream reference that tees the agent's in-flight live events, keyed by
 * thread. Carries token deltas and tool progress events; this handle consumes only
 * the progress arm (`kind === "progress"`).
 */
type AgentLiveStreamReference = FunctionReference<"stream", { key: string }, AgentLiveEvent>;

/**
 * The `agents.*` reference surface the tool-events handle reads. A structural
 * subset of the generated `api.agents`, so the whole generated `api` object is
 * assignable.
 */
interface AgentToolEventsApi {
    agents: {
        agentMessages: AgentMessagesReference;
    };
}

interface AgentToolEventsOptions {
    /** The generated `api` — its `agents.agentMessages` query provides the durable tool lifecycle. */
    api: AgentToolEventsApi;
    /** History depth forwarded to `agents:agentMessages`. */
    limit?: number;

    /**
     * Optional live event stream — the same app stream function `agentChat` uses.
     * When supplied, ephemeral `ctx.reportProgress(...)` events for the thread are
     * surfaced as `{ type: "progress" }` entries; when omitted only the durable
     * lifecycle (call / result / awaiting-approval / awaiting-secret) is returned.
     */
    stream?: AgentLiveStreamReference;
    /** The thread whose tool activity to observe. */
    threadKey: string;
}

interface AgentToolEventsHandle {
    /** Svelte readable store of the history subscription error (an access denial, say). Read with `$error`; opens with `events`. */
    error: Readable<Error | undefined>;

    /**
     * The thread's tool events: the durable lifecycle (oldest first, by `seq`)
     * followed by any in-flight ephemeral progress events, recomputed from the live
     * subscription + stream. Read with `$events`. With no `stream` reference only
     * the durable lifecycle is surfaced. Treat as derived, not identity-stable.
     */
    events: Readable<ReadonlyArray<AgentToolEvent>>;
}

/**
 * A placeholder stream reference so {@link stream} is opened unconditionally even
 * when the caller supplies no live stream. Paired with `"skip"` args, it never
 * opens a stream.
 */
const NO_STREAM_REF: AgentLiveStreamReference = { __lunoraRef: "" };

/**
 * A focused view of a thread's tool activity: tool calls, their results,
 * human-in-the-loop approval pauses, and live `ctx.reportProgress(...)` events —
 * without the full chat message surface. The Svelte counterpart to React's
 * `useAgentToolEvents`, re-expressed as a readable store you read with `$`.
 *
 * It composes the existing primitives rather than adding transport:
 * {@link subscription} over `api.agents.agentMessages` for the durable lifecycle
 * and {@link stream} over the optional app event stream for ephemeral progress,
 * combined through `derived`. Progress events are live-only (the durable path never
 * emits them): they ride the same sink as token deltas and are surfaced here,
 * correlated to their tool call by `toolCallId`. For the conversational surface
 * (messages + streaming text + approvals) use `agentChat`; this handle is the
 * tool-observability slice.
 *
 * The underlying subscription and stream are lazy — they open when `events` gains
 * its first subscriber and tear down when the last one leaves — so there is no
 * `teardown` to call (unlike the write-bearing `agentChat`).
 *
 * Pass `client` explicitly, or omit it to resolve the ambient client published by
 * `setLunoraClient`.
 */
export function agentToolEvents(options: AgentToolEventsOptions): AgentToolEventsHandle;
export function agentToolEvents(client: LunoraClient, options: AgentToolEventsOptions): AgentToolEventsHandle;
export function agentToolEvents(clientOrOptions: AgentToolEventsOptions | LunoraClient, maybeOptions?: AgentToolEventsOptions): AgentToolEventsHandle {
    const hasExplicitClient = isClient(clientOrOptions);
    const client = hasExplicitClient ? clientOrOptions : getLunoraClient();
    const options = (hasExplicitClient ? maybeOptions : clientOrOptions) as AgentToolEventsOptions;

    const { api, limit, stream: streamReference, threadKey } = options;

    const historyArgs = limit === undefined ? { key: threadKey } : { key: threadKey, limit };
    const { data, error } = subscription(client, api.agents.agentMessages, historyArgs);

    // The event stream is optional: with no reference we pass the sentinel + "skip"
    // so `stream` never opens a stream (and no progress events are surfaced). The
    // `chunks` store is lazy, so combining it into `events` opens it only when
    // `events` gains a subscriber.
    const streamArguments = streamReference === undefined ? "skip" : { key: threadKey };
    const streamHandle = stream(client, streamReference ?? NO_STREAM_REF, streamArguments);

    const events = derived([data, streamHandle.chunks], ([history, liveEvents]) => deriveToolEvents(history, liveEvents, threadKey));

    return { error, events };
}

export type { AgentToolEventsApi, AgentToolEventsHandle, AgentToolEventsOptions };

export { type AgentToolEvent } from "@lunora/client";
