/**
 * The message-row to tool-event mapping behind every framework adapter's
 * tool-events primitive. The adapters own only the subscription and stream wiring.
 */
import type { AgentChatMessage, AgentLiveEvent } from "./agent-chat-types";

/**
 * A single tool-lifecycle event for a thread. The durable arms
 * (`call`/`result`/`awaiting-approval`/`awaiting-secret`) are derived from `agents:agentMessages`
 * and carry the persisted `seq`; the ephemeral `progress` arm comes live off the
 * stream and has no `seq`. Discriminate on `type`.
 */
type AgentToolEvent =
    | { data: unknown; toolCallId: string; type: "progress" }
    | { input: unknown; seq: number; toolCallId: string; toolName: string; type: "call" }
    | { output: string; seq: number; status?: "approved" | "rejected"; toolCallId?: string; toolName?: string; type: "result" }
    | { approvalSlot?: string; seq: number; toolCallId?: string; toolName?: string; type: "awaiting-approval" }
    | { seq: number; toolCallId?: string; toolName?: string; type: "awaiting-secret" };

/** Pause markers a tool row carries while a person decides: an approval, or a secret request. */
const PAUSE_EVENT_TYPES: Partial<Record<string, "awaiting-approval" | "awaiting-secret">> = {
    awaiting_approval: "awaiting-approval",
    // The server retires this marker on supply, decline or timeout, so it drops out of the list then.
    awaiting_secret: "awaiting-secret",
};

/** The pause event for a human-in-the-loop marker row, or `undefined` for any other row. */
const toPauseEvent = (message: AgentChatMessage): AgentToolEvent | undefined => {
    const type = message.status === undefined ? undefined : PAUSE_EVENT_TYPES[message.status];

    if (type === undefined) {
        return undefined;
    }

    return {
        seq: message.seq,
        type,
        ...(message.approvalSlot === undefined ? {} : { approvalSlot: message.approvalSlot }),
        ...(message.toolCallId === undefined ? {} : { toolCallId: message.toolCallId }),
        ...(message.toolName === undefined ? {} : { toolName: message.toolName }),
    };
};

/** Map one durable thread message to its tool event(s), or `undefined` if it carries none. */
const toDurableEvent = (message: AgentChatMessage): AgentToolEvent[] | undefined => {
    // An assistant turn carries the model's tool-call requests.
    if (message.role === "assistant" && message.toolCalls) {
        return message.toolCalls.map((call) => {
            return { input: call.input, seq: message.seq, toolCallId: call.id, toolName: call.name, type: "call" };
        });
    }

    // Everything else of interest is a `tool` row: a result or an approval pause.
    if (message.role !== "tool") {
        return undefined;
    }

    const pause = toPauseEvent(message);

    if (pause !== undefined) {
        return [pause];
    }

    return [
        {
            output: message.content,
            seq: message.seq,
            type: "result",
            ...(message.status === "approved" || message.status === "rejected" ? { status: message.status } : {}),
            ...(message.toolCallId === undefined ? {} : { toolCallId: message.toolCallId }),
            ...(message.toolName === undefined ? {} : { toolName: message.toolName }),
        },
    ];
};

/**
 * A thread's tool events: the durable lifecycle from the `agents:agentMessages`
 * rows, then the live progress events of `threadKey`. Progress events are
 * transient (cleared when the stream resets), so they trail the persisted history.
 */
const deriveToolEvents = (
    history: ReadonlyArray<Record<string, unknown>> | undefined,
    chunks: ReadonlyArray<AgentLiveEvent>,
    threadKey: string,
): AgentToolEvent[] => {
    const durable = (history ?? []) as unknown as ReadonlyArray<AgentChatMessage>;
    const events: AgentToolEvent[] = durable.flatMap((message) => toDurableEvent(message) ?? []);

    for (const event of chunks) {
        if (event.kind === "progress" && event.threadKey === threadKey) {
            events.push({ data: event.data, toolCallId: event.toolCallId, type: "progress" });
        }
    }

    return events;
};

export type { AgentToolEvent };
export { deriveToolEvents };
