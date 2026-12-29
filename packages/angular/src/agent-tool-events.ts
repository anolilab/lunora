import type { DestroyRef, Signal } from "@angular/core";
import { computed } from "@angular/core";
import type { AgentMessagesReference, AgentTokenStreamReference, AgentToolEvent, LunoraClient, SubscriptionError } from "@lunora/client";
import { deriveToolEvents } from "@lunora/client";

import { NO_STREAM_REF } from "./agent-chat";
import { resolveLunoraClient } from "./client";
import { stream } from "./stream";
import { subscription } from "./subscription";

/**
 * The `agents.*` reference surface the tool-events primitive reads. A structural
 * subset of the generated `api.agents`, so the whole generated `api` object is
 * assignable.
 * @experimental
 */
interface AgentToolEventsApi {
    agents: {
        agentMessages: AgentMessagesReference;
    };
}

/**
 * `AgentToolEventsOptions` is part of the experimental `@lunora/angular` API and may change without a major version bump.
 * @experimental
 */
interface AgentToolEventsOptions {
    /** The generated `api` — its `agents.agentMessages` query provides the durable tool lifecycle. */
    api: AgentToolEventsApi;

    /** Client to bind to. Defaults to the injected `LUNORA_CLIENT`. */
    client?: LunoraClient;

    /**
     * `DestroyRef` whose `onDestroy` tears the subscription + stream down. Defaults
     * to `inject(DestroyRef)` — the calling component/service.
     */
    destroyRef?: DestroyRef;
    /** History depth forwarded to `agents:agentMessages`. */
    limit?: number;

    /**
     * Optional live event stream — the same app stream function `agentChat` uses.
     * When supplied, ephemeral `ctx.reportProgress(...)` events for the thread are
     * surfaced as `{ type: "progress" }` entries; when omitted only the durable
     * lifecycle (call / result / awaiting-approval / awaiting-secret) is returned.
     */
    stream?: AgentTokenStreamReference;
    /** The thread whose tool activity to observe. */
    threadKey: string;
}

/**
 * `AgentToolEventsResult` is part of the experimental `@lunora/angular` API and may change without a major version bump.
 * @experimental
 */
interface AgentToolEventsResult {
    /** The history subscription error (an access denial, say), if the live channel reported one. */
    error: Signal<SubscriptionError | undefined>;

    /**
     * The thread's tool events: the durable lifecycle (oldest first, by `seq`)
     * followed by any in-flight ephemeral progress events, recomputed from the live
     * subscription + stream. Treat as derived, not identity-stable.
     */
    events: Signal<ReadonlyArray<AgentToolEvent>>;
}

/**
 * A focused view of a thread's tool activity: tool calls, their results,
 * human-in-the-loop approval pauses, and live `ctx.reportProgress(...)` events —
 * without the full chat message surface. The Angular counterpart to React's
 * `useAgentToolEvents`, re-expressed as a `computed` signal.
 *
 * It composes the existing primitives rather than adding transport:
 * `subscription(api.agents.agentMessages)` for the durable lifecycle and
 * {@link stream} over the optional app event stream for ephemeral progress.
 * Progress events are live-only (the durable path never emits them): they ride the
 * same sink as token deltas and are surfaced here, correlated to their tool call by
 * `toolCallId`. For the conversational surface (messages + streaming text +
 * approvals) use `agentChat`; this primitive is the tool-observability slice.
 *
 * Call from an injection context (component/service field or constructor); pass an
 * explicit `client` / `destroyRef` to drive it outside one (e.g. in a test).
 * @experimental
 */
const agentToolEvents = (options: AgentToolEventsOptions): AgentToolEventsResult => {
    const { api, limit, stream: streamReference, threadKey } = options;

    const client = resolveLunoraClient(options.client);
    // Forwarded verbatim, not resolved: see `agent` in ./agent.
    const { destroyRef } = options;

    const messagesArguments = limit === undefined ? { key: threadKey } : { key: threadKey, limit };
    const { data: history, error } = subscription(api.agents.agentMessages, messagesArguments, { client, destroyRef });

    // The event stream is optional: with no reference we pass the sentinel + "skip"
    // so the stream primitive never opens a stream (and no progress events surface).
    const streamArguments: "skip" | { key: string } = streamReference === undefined ? "skip" : { key: threadKey };
    const { chunks } = stream(streamReference ?? NO_STREAM_REF, streamArguments, { client, destroyRef });

    const events = computed<ReadonlyArray<AgentToolEvent>>(() => deriveToolEvents(history(), chunks(), threadKey));

    return { error, events };
};

export type { AgentToolEventsApi, AgentToolEventsOptions, AgentToolEventsResult };
export { agentToolEvents };

export { type AgentToolEvent } from "@lunora/client";
