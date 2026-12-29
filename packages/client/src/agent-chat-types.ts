/**
 * The agent-chat wire types every framework adapter re-exports. They mirror
 * `@lunora/agent` rather than import it, so no client entry pulls in the
 * server-only module graph.
 */
import type { FunctionReference } from "./types";

/**
 * One persisted (or optimistic) thread message, as `agents:agentMessages`
 * surfaces it. Mirror of `@lunora/agent`'s `AgentMessageRow`; keep in sync with
 * the `agent_messages` table in `packages/agent/src/component.ts`.
 */
export interface AgentChatMessage {
    /** On an `awaiting_approval` message: the slot its run waits under, which a decision must name. */
    approvalSlot?: string;
    content: string;
    createdAt?: number;

    /**
     * `true` for a client-side optimistic user message not yet acknowledged by
     * the server. Cleared once the durable history carries the matching user turn.
     */
    optimistic?: boolean;
    role: "assistant" | "system" | "tool" | "user";
    seq: number;
    /** Approval or secret-request lifecycle marker on a human-in-the-loop tool message. */
    status?: "approved" | "awaiting_approval" | "awaiting_secret" | "rejected";
    toolCallId?: string;
    toolCalls?: ReadonlyArray<{ id: string; input: unknown; name: string }>;
    toolName?: string;
}

/**
 * A live token delta streamed while a turn is generating. Mirror of
 * `@lunora/agent`'s `AgentTokenDelta`. Ephemeral: deltas feed the streaming text
 * and are never replayed; the persisted assistant message stays the single
 * source of truth.
 */
export interface AgentTokenDelta {
    /** Discriminates the token arm of {@link AgentLiveEvent}; unset on the wire (token is the default). */
    kind?: "token";
    /** The incremental text chunk the model just produced. */
    text: string;
    /** The thread this delta belongs to. */
    threadKey: string;
    /** The zero-based index of the turn producing the delta. */
    turn: number;
}

/**
 * A live tool-progress event streamed via `ctx.reportProgress(...)`. Mirror of
 * `@lunora/agent`'s `AgentProgressEvent`. Ephemeral and `toolCallId`-keyed;
 * surfaced by the tool-events adapters, ignored by the chat streaming text.
 */
export interface AgentProgressEvent {
    /** The arbitrary, JSON-serializable payload the tool reported. */
    data: unknown;
    /** Discriminates the progress arm of {@link AgentLiveEvent}. */
    kind: "progress";
    /** The thread this event belongs to. */
    threadKey: string;
    /** The tool call this progress belongs to. */
    toolCallId: string;
}

/**
 * A single event on the agent's live-only channel: a streamed token delta or a
 * tool progress event. Mirror of `@lunora/agent`'s `AgentLiveEvent`.
 * Discriminate on `kind` (`"progress"` for the progress arm; token deltas leave
 * it unset).
 */
export type AgentLiveEvent = AgentProgressEvent | AgentTokenDelta;

/** The `agents:agentMessages` reference — live durable thread history. */
export type AgentMessagesReference = FunctionReference<"query", { key: string; limit?: number }, ReadonlyArray<Record<string, unknown>>>;

/** The `agents:agentResolveApproval` reference — resolves a human-in-the-loop tool approval. */
export type AgentApprovalReference = FunctionReference<
    "mutation",
    { approvalSlot: string; decision: "approve" | "approve_for_thread" | "reject"; instanceId: string; note?: string; threadKey: string; toolCallId: string },
    { resolved: boolean }
>;

/**
 * The pending approval a decision answers: its `awaiting_approval` message, its `awaiting-approval` tool event or its
 * inbox item. A provider can reuse a tool-call id in a later turn, so a decision names the approval's slot as well.
 */
export type AgentApprovalTarget = Pick<AgentChatMessage, "approvalSlot" | "toolCallId">;

/** The `agents:agentSupplySecret` reference — stores a person's value for a paused `requestSecretTool` call. */
export type AgentSupplySecretReference = FunctionReference<"mutation", { secret: string; threadKey: string; toolCallId: string }, { resolved: boolean }>;

/** The `agents:agentDeclineSecret` reference — refuses a paused `requestSecretTool` call. */
export type AgentDeclineSecretReference = FunctionReference<"mutation", { threadKey: string; toolCallId: string }, { resolved: boolean }>;

/**
 * The lifecycle status stored on an agent thread. Mirror of `@lunora/agent`'s
 * `AgentThreadStatus`; keep in sync with `packages/agent/src/types.ts`.
 */
export type AgentThreadStatus = "awaiting_input" | "cancelled" | "error" | "idle" | "running";

/**
 * The live thread record surfaced by the `agents:agentThread` query. A structural
 * subset of the persisted thread row — every field beyond `status` is optional so
 * the shape stays forgiving as the server schema grows. Keep in sync with the
 * `agent_threads` table in `packages/agent/src/component.ts`.
 */
export interface AgentThreadRecord {
    createdAt?: number;

    /**
     * The failure message when `status === "error"`, `null` once a later run
     * cleared it, absent on a thread that has never failed. Read it for
     * truthiness — `null` and absent both mean "no error".
     */
    error?: null | string;
    /** The workflow instance id of the in-flight run — the handle `cancel` targets. */
    instanceId?: string;
    messageCount?: number;
    /** The verified thread owner, when the run was started with one. */
    owner?: string;
    status: AgentThreadStatus;
    title?: string;
    updatedAt?: number;
}

/** The `agents:agentThread` reference — live thread status + in-flight `instanceId`. */
export type AgentThreadReference = FunctionReference<"query", { key: string }, Record<string, unknown> | undefined>;

/** A tool approved for the rest of a thread, as `agents:agentApprovalGrants` lists it. */
export interface AgentApprovalGrant {
    createdAt: number;
    toolName: string;
}

/** The `agents:agentApprovalGrants` reference — live thread-scoped approval grants. */
export type AgentApprovalGrantsReference = FunctionReference<"query", { key: string }, ReadonlyArray<AgentApprovalGrant>>;

/** The `agents:agentRevokeApprovalGrant` reference — removes a thread-scoped approval grant. */
export type AgentRevokeApprovalGrantReference = FunctionReference<"mutation", { threadKey: string; toolName: string }, { revoked: boolean }>;

/**
 * An app stream reference that tees the agent's in-flight live events, keyed by
 * thread. Carries token deltas and, since `ctx.reportProgress` rides the same
 * sink, tool progress events; the chat adapters consume only the token arm.
 */
export type AgentTokenStreamReference = FunctionReference<"stream", { key: string }, AgentLiveEvent>;
