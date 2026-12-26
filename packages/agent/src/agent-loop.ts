import { usageStatus } from "@lunora/ai/create";
// eslint-disable-next-line import/no-extraneous-dependencies -- @lunora/dispatch is a devDependency on purpose: packem inlines it into this bundle, so it is not a published runtime dep
import { isDeterministicDispatchFailure } from "@lunora/dispatch";
import { SECRET_VALUE_MAX_TTL_MS } from "@lunora/platform";
import type { LanguageModel, ModelMessage, StopCondition, ToolSet } from "ai";

import { resolveWorkflowHandle } from "../../../shared/workflow-binding";
import appCallOptions from "./app-call-options";
import { CODE_STEP_KEY_PREFIX } from "./code-tool";
import { approvalTimeoutMs, definedColumns, SECRET_WAIT_GRACE_MS } from "./component-shared";
import { resolveAgentModel, usageOfFailedTurn } from "./generate";
import { readHistoryWindow } from "./history-window";
import { firstEpisodicSource, firstGraphSource, memoryStepName, resolveInjectedSources } from "./memory";
import { buildModelMessages } from "./model-messages";
import { agentClassName } from "./naming";
import { toFunctionReference } from "./paths";
import isPositiveInteger from "./positive-integer";
import { dequeueEventType, sendDequeueWake } from "./run-release";
import { secretLabelOf, SecretUnavailableError } from "./secret-request-tool";
import { flushTelemetry, traceToolExecution } from "./telemetry/tool-execution";
import { capToolOutputText } from "./tool-output";
import type {
    AgentApprovalContext,
    AgentCompact,
    AgentConfig,
    AgentDefinition,
    AgentEpisodeExtract,
    AgentFunctionPaths,
    AgentGenerate,
    AgentGenerateOptions,
    AgentGenerateResult,
    AgentGraphExtract,
    AgentMemoryOptions,
    AgentMemorySource,
    AgentMessageRow,
    AgentRunFunction,
    AgentRunInput,
    AgentRunResult,
    AgentStepFinishInfo,
    AgentStepInfo,
    AgentStepLike,
    AgentStreamGenerate,
    AgentTokenSink,
    AgentToolCall,
    AgentUsage,
    AgentWorkflowBindingLike,
    AnyAgentTool,
    EnsureThreadOutcome,
} from "./types";
import { needsJsonSchemaCheck, toolInputProblem } from "./validate-tool-input";

/**
 * `AgentLoopOptions` is part of the experimental `@lunora/agent` API and may change without a major version bump.
 * @experimental
 */
interface AgentLoopOptions {
    agent: AgentDefinition;

    /**
     * The history-compaction seam — production wires AI SDK `generateText`.
     * Absent (the default) disables compaction, so an agent with no `compaction`
     * config, and every unit test that doesn't opt in, is byte-identical.
     */
    compact?: AgentCompact;
    env: Record<string, unknown>;
    /** The agent's `lunora/agents.ts` export name (thread attribution). */
    exportName: string;
    /** The invoking context's `ctx.exports`, where Cloudflare exposes this and sibling agents. */
    exports?: unknown;

    /**
     * The run-end episode-summary seam — production wires AI SDK `generateText`.
     * Absent (the default) disables episode recording, so an agent with no
     * episodic memory, and every unit test that doesn't opt in, is byte-identical.
     */
    extractEpisode?: AgentEpisodeExtract;

    /**
     * The run-end graph-extraction seam — production wires AI SDK `generateText`
     * with a structured `Output.object`. Absent (the default) disables
     * extraction, so an agent with no graph memory, and every unit test that
     * doesn't opt in, is byte-identical.
     */
    extractGraph?: AgentGraphExtract;
    /** The LLM-turn seam — production wires AI SDK `generateText`. */
    generate: AgentGenerate;
    /** The workflow instance id — the deterministic per-run message-key prefix. */
    instanceId: string;

    /**
     * Live-only sink for streamed token deltas. Supplied by the runtime (tees to
     * the existing stream transport); when present together with
     * {@link AgentLoopOptions.streamGenerate} each turn streams its deltas here
     * instead of a single non-streaming `generate` call. Absent (the default)
     * keeps the byte-identical non-streaming path. Never fired on a replay — the
     * memoized turn skips the step body that would emit deltas.
     */
    onTokenDelta?: AgentTokenSink;
    params: AgentRunInput;
    paths: AgentFunctionPaths;
    run: AgentRunFunction;
    step: AgentStepLike;

    /**
     * The streaming LLM-turn seam — production wires AI SDK `streamText`. Used
     * only when {@link AgentLoopOptions.onTokenDelta} is also present; otherwise
     * the loop falls back to {@link AgentLoopOptions.generate} unchanged.
     */
    streamGenerate?: AgentStreamGenerate;
}

const DEFAULT_MAX_TURNS = 8;

/**
 * The run's sub-agent delegation depth, floored at 0. A caller-supplied depth
 * only ever RESTRICTS how far this run may delegate (see `as-tool.ts`), so a
 * bogus one — absent, negative, fractional — is treated as a top-level run.
 */
const normalizeDepth = (depth: number | undefined): number => (isPositiveInteger(depth) ? depth : 0);

/** Everything one turn (and its tool calls) needs, prepared once per run. */
interface TurnContext {
    agent: AgentDefinition;
    /** The agent's export name; keys its approval grants so a same-named tool of another agent on the thread is not covered. */
    agentName: string;
    /** Dispatch ref of `agents:agentApprovalGranted` — whether a tool is granted for the thread (read inside the gate's step). */
    approvalGrantedRef: ReturnType<typeof toFunctionReference>;
    /** History-compaction seam, when the runtime provided one (else `undefined`). */
    compact: AgentCompact | undefined;
    /** Retire a persisted message by key (dispatches `agents:agentDeleteMessage`). */
    deleteMessage: (messageKey: string) => Promise<void>;
    /** Sub-agent delegation depth of THIS run (`params.depth`), handed to every tool context. */
    depth: number;
    env: Record<string, unknown>;
    exports?: unknown;
    generate: AgentGenerate;
    /** Read the thread's synced state (dispatches `agents:agentState`) — the tool ctx's `getState`. */
    getState: () => Promise<Record<string, unknown> | undefined>;
    /** Dispatch ref of `agents:agentHistory` — the stored summary plus the not-yet-summarised messages. */
    historyRef: ReturnType<typeof toFunctionReference>;
    instanceId: string;
    /** The resolved system prompt (static string, or a dynamic thunk's result). */
    instructions: string | undefined;
    listMessages: ReturnType<typeof toFunctionReference>;
    memoryContext: string | undefined;
    /** Live-only token-delta sink, when the runtime provided one (else `undefined`). */
    onTokenDelta: AgentTokenSink | undefined;
    /** Dispatch ref of `agents:agentOpenSecretRequest` — writes the pending request row when a run pauses on a secret. */
    openSecretRef: ReturnType<typeof toFunctionReference>;
    /** Verified owner of THIS run's thread (`params.owner`), handed to every tool context. */
    owner: string | undefined;
    /** Patch this run's thread by key (status/error/usage/…). */
    patchThread: (patch: Record<string, unknown>) => Promise<void>;
    persist: (message: Record<string, unknown>) => Promise<void>;
    run: AgentRunFunction;
    /** Replace the thread's synced state (dispatches `agents:agentSetState`) — the tool ctx's `setState`. */
    setState: (state: Record<string, unknown>) => Promise<void>;
    /** Dispatch ref of `agents:agentSettleSecretRequest` — reads a paused secret request's status once its wait ends. */
    settleSecretRef: ReturnType<typeof toFunctionReference>;
    /** The shard the run was started on (`params.shardKey`), handed to every tool context. */
    shardKey: string | undefined;
    step: AgentStepLike;
    /** The streaming LLM-turn seam, when available (else `undefined`). */
    streamGenerate: AgentStreamGenerate | undefined;
    threadKey: string;
    tools: Record<string, AnyAgentTool>;
}

/**
 * The decision a client sends to resolve a human-in-the-loop tool approval.
 * `scope: "thread"` rides an `approve` that also granted the tool for the rest of
 * the thread; the grant itself is written by `agentResolveApproval`, not here.
 */
interface ApprovalDecision {
    decision: "approve" | "reject";
    note?: string;
    scope?: "thread";
}

/** JSON-encode a tool's non-string output; `undefined` encodes as "null". */
const stringifyOutput = (output: unknown): string => (output === undefined ? "null" : JSON.stringify(output));

/**
 * Record a FAILED run's terminal state without letting the recording replace the
 * failure.
 *
 * The completion patch is a dispatch, so it can reject on its own. When it did,
 * its error escaped the run-level catch and became what the workflow instance
 * recorded — the operator saw a persist error where the actual cause should have
 * been. The original error is what propagates; the dispatch failure rides along
 * as its `cause`.
 */
const finishFailedRun = async (
    finishRun: (patch: { error?: string; status: "error" | "idle"; usage?: AgentUsage }) => Promise<void>,
    error: unknown,
    usage: AgentUsage | undefined,
): Promise<void> => {
    try {
        await finishRun({ error: error instanceof Error ? error.message : String(error), status: "error", ...(usage === undefined ? {} : { usage }) });
    } catch (finishError: unknown) {
        if (error instanceof Error && error.cause === undefined) {
            // eslint-disable-next-line no-param-reassign -- annotating the run's own failure IS the fix: the caller rethrows this exact error, and the dispatch failure has nowhere else to go
            error.cause = finishError;
        }
    }
};

/** Normalize the config's `stopWhen` (a condition or array) to an array. */
const normalizeStopWhen = (stopWhen: AgentConfig["stopWhen"]): ReadonlyArray<StopCondition<ToolSet>> => (stopWhen === undefined ? [] : [stopWhen].flat());

/** Evaluate the user stop conditions against the completed turns (AI SDK semantics). */
const isStopConditionMet = async (conditions: ReadonlyArray<StopCondition<ToolSet>>, steps: ReadonlyArray<AgentStepInfo>): Promise<boolean> => {
    // The AI SDK conditions read `steps.at(-1).toolCalls[].toolName` / `steps.length`;
    // `AgentStepInfo` carries exactly those fields (cast bridges the erased `StepResult`).
    const results = await Promise.all(conditions.map(async (condition) => condition({ steps: steps as never })));

    return results.some(Boolean);
};

/** Every field of {@link AgentUsage}, each summed across turns. The breakdowns sum like the totals; each stays a subset of its total. */
const USAGE_KEYS = ["inputTokens", "outputTokens", "totalTokens", "cacheReadTokens", "cacheWriteTokens", "reasoningTokens"] as const;

/**
 * A turn's status. A step written before the field existed (a memoized replay, a scripted
 * fixture) has none, so it is graded from its counts rather than assumed complete.
 */
const statusOf = (usage: AgentUsage): NonNullable<AgentUsage["status"]> => usage.status ?? usageStatus(usage);

/**
 * Two steps' statuses, combined. The total is `complete` only when both are complete and
 * `unavailable` only when both are unavailable: any other pairing has a turn whose bucket is
 * missing from the total, so it is `partial`.
 */
const mergeStatus = (base: NonNullable<AgentUsage["status"]>, next: NonNullable<AgentUsage["status"]>): NonNullable<AgentUsage["status"]> => {
    if (base === next) {
        return base;
    }

    return "partial";
};

/**
 * Accumulate a turn's usage into the running total. A field absent on both sides stays
 * absent, so a provider that never reports a cache or reasoning bucket never shows one.
 * A row or a memoized step written before a field existed is absent there, not zero.
 * `next` absent means the turn carried no usage record at all, and leaves the total as it was.
 */
const addUsage = (base: AgentUsage | undefined, next: AgentUsage | undefined): AgentUsage | undefined => {
    if (next === undefined) {
        return base;
    }

    if (base === undefined) {
        return { ...next, status: statusOf(next) };
    }

    const result: AgentUsage = { status: mergeStatus(statusOf(base), statusOf(next)) };

    for (const key of USAGE_KEYS) {
        if (base[key] !== undefined || next[key] !== undefined) {
            result[key] = (base[key] ?? 0) + (next[key] ?? 0);
        }
    }

    return result;
};

/**
 * Resolve a tool's `needsApproval` gate against the (replay-stable) model input.
 * Only the absent/`false` forms are compile-time constants; a gated tool — the
 * `true` form or the FUNCTION form — resolves inside its own durable step
 * (`gateStepName`, distinct from the tool's own step — see `runToolCall`), so the
 * decision is memoized and never re-derived on a replay.
 *
 * The thread's approval grant is read INSIDE that step, before the gate itself:
 * a granted tool resolves to `false` (no pause), and that `false` is memoized
 * with the step. A grant made after this call's gate resolved therefore never
 * changes it, and a revoke never reaches back into a run already in flight.
 * The memo stays a plain boolean, so a run parked across a deploy reads it back
 * unchanged.
 */
const resolveNeedsApproval = async (
    tool: AnyAgentTool,
    input: unknown,
    step: AgentStepLike,
    gateStepName: string,
    context: AgentApprovalContext,
    isGranted: () => Promise<boolean>,
): Promise<boolean> => {
    const { needsApproval } = tool;

    if (needsApproval === undefined || needsApproval === false) {
        return false;
    }

    return step.do(gateStepName, async () => {
        if (await isGranted()) {
            return false;
        }

        return needsApproval === true || needsApproval(input, context);
    });
};

/**
 * Cloudflare Workflows raises an elapsed `waitForEvent` as an `Error` named
 * `WorkflowTimeoutError` (message `"Execution timed out after <n>ms"`). Matched
 * by NAME rather than `instanceof`: the constructor lives in the host's own
 * `workflows-shared` module, which we neither import nor can identity-compare
 * across the RPC boundary. Same shape as `channels.ts`'s duplicate-instance
 * check, and deliberately narrow — every OTHER rejection (a binding failure, a
 * payload that will not deserialize, a host bug) must NOT be silently recorded
 * as a human decision.
 */
const WORKFLOW_TIMEOUT_ERROR_NAME = "WorkflowTimeoutError";

/** True only for the host's elapsed-`waitForEvent` rejection — see {@link WORKFLOW_TIMEOUT_ERROR_NAME}. */
const isWaitTimeoutError = (error: unknown): boolean => error instanceof Error && error.name === WORKFLOW_TIMEOUT_ERROR_NAME;

/**
 * Pause the run on a human-in-the-loop tool approval: persist an
 * `"awaiting_approval"` marker (filtered out of the model prompt, but observable
 * by a client), move the thread to `"awaiting_input"`, then hibernate on the
 * deterministically named durable event `approval:<toolCallId>`. A workflow
 * replay memoizes the resolved wait, so the run resumes with the recorded
 * decision without pausing (or re-persisting) again. Named ONLY from the
 * replay-stable `call.id`. The wait carries a timeout (default 3 days,
 * configurable via the agent's `approvalTimeout` and bounded by
 * {@link approvalTimeoutMs}) so a never-answered approval ends as a rejection
 * instead of hibernating the run forever.
 *
 * The wait's match `type` is scoped to THIS call (`agent-approval:<slot>`,
 * the same format `component.ts`'s `agentResolveApproval` sends) — native CF
 * Workflows matches an incoming event against a waiter by `type`, not by the
 * durable step name, so without this an approval meant for a different
 * pending tool call on the same instance could resolve this one instead.
 *
 * `slot` is the call's key (see {@link callKeyOf}), stored on the marker: a decision must name it, so it resolves the
 * call it was issued for and not a later call that reused the provider's id.
 */
const awaitApproval = async (turnContext: TurnContext, call: AgentToolCall, slot: string): Promise<ApprovalDecision> => {
    const { agent, deleteMessage, instanceId, patchThread, persist, step } = turnContext;
    const timeoutMs = approvalTimeoutMs(agent.approvalTimeout);

    // Memoized by name: a replay after the decision must not re-insert the marker that
    // the decision retired, nor move its deadline forward from the replay's clock.
    await step.do(`approval:request:${slot}`, async (): Promise<void> => {
        await persist({
            content: `Awaiting approval to run tool "${call.name}".`,
            expiresAt: Date.now() + timeoutMs,
            messageKey: `${instanceId}:approval:${slot}`,
            role: "tool",
            approvalAgent: turnContext.agentName,
            approvalSlot: slot,
            status: "awaiting_approval",
            toolCallId: call.id,
            toolName: call.name,
        });
        await patchThread({ status: "awaiting_input" });
    });

    const decision = await step
        .waitForEvent<ApprovalDecision>(`approval:${slot}`, {
            timeout: timeoutMs,
            type: `agent-approval:${slot}`,
        })
        .then((event): ApprovalDecision => {
            return {
                decision: event.payload.decision,
                ...(event.payload.note === undefined ? {} : { note: event.payload.note }),
                ...(event.payload.scope === undefined ? {} : { scope: event.payload.scope }),
            };
        })
        .catch((error: unknown): ApprovalDecision => {
            // ONLY an elapsed timeout becomes a decision. Without it the run
            // hibernates forever and, once the thread's staleness horizon
            // passes, the pending approval is permanently unresolvable — so a
            // timeout is recorded as a rejection and the loop continues down
            // the existing rejection path. Any OTHER rejection (binding
            // failure, undeserializable payload, host bug) is rethrown: writing
            // a rejection into the durable record when nobody was asked would
            // be a worse lie than a failed run, and the sibling `awaitDequeue`
            // propagates host errors for the same reason.
            if (!isWaitTimeoutError(error)) {
                throw error;
            }

            return { decision: "reject", note: "approval timed out" };
        });

    // Retire the marker the moment a decision is reached — by a human OR by the
    // timeout. Every client reads this row alone to decide whether to OFFER an
    // Approve/Reject, so leaving it behind keeps advertising an action that can
    // no longer be delivered (the instance that would receive it is finished).
    // It is deleted rather than restatused because any non-"awaiting_approval"
    // status turns it into a second, bogus tool RESULT — see the mutation's
    // docstring. The real outcome lands on the tool-result row next.
    // All three outcomes strand the same marker, so this is not on the timeout
    // branch alone.
    await deleteMessage(`${instanceId}:approval:${slot}`);

    // Resume: back to running before we act on the decision.
    await patchThread({ status: "running" });

    return decision;
};

/**
 * How a paused `requestSecretTool` call ended. The value itself is never part of
 * the outcome: a supplied call hands the model its request id, and the consuming
 * tool reads the value from the store.
 */
type SecretOutcome = "declined" | "expired" | "supplied";

/** Why a non-supplied secret request did not run, as the model reads it. */
const SECRET_OUTCOME_REASON: Record<Exclude<SecretOutcome, "supplied">, string> = {
    declined: "the user declined to supply it",
    expired: "the secret was not supplied before the timeout",
};

/**
 * The key one secret request is stored, waited on and settled under. A provider can reuse a tool-call id in a later
 * turn of the same run, and every step, wait and row keyed on the bare id would then replay the earlier request. The
 * turn makes the slot unique within the run; the call id still correlates the tool result.
 */
const secretSlotOf = (turn: number, callId: string): string => `${String(turn)}:${callId}`;

/**
 * The key an ordinary tool call's steps, wait, event and rows are stored under. A provider can reuse a tool-call id in a
 * later turn of the same run, and keys built from the bare id would hand the later call the earlier one's memoized gate,
 * approval and output. Only a taken id carries the turn: a first occurrence keeps the bare id, so a run parked across
 * a deploy still finds every step it already recorded under that name. The turn prefix repeats until the key is free,
 * because a provider id can itself look like a slot (`2:x`). An id that reads as a code step's key takes the prefix
 * too, so it cannot reach that step's memoized output.
 */
const callKeyOf = (turn: number, callId: string, earlierCallKeys: ReadonlySet<string>): string => {
    let key = callId;

    while (earlierCallKeys.has(key) || key.startsWith(CODE_STEP_KEY_PREFIX)) {
        key = secretSlotOf(turn, key);
    }

    return key;
};

/** Key one turn's calls in order, each taken into `taken` before the next is keyed, so two calls of a turn never share one. */
const assignCallKeys = (turn: number, callIds: ReadonlyArray<string>, taken: Set<string>): string[] =>
    callIds.map((callId) => {
        const key = callKeyOf(turn, callId, taken);

        taken.add(key);

        return key;
    });

/** The keys earlier turns' calls were stored under. `steps[turn]` is that turn's memoized decision, so a replay rebuilds the same set. */
const earlierCallKeysOf = (steps: ReadonlyArray<AgentStepInfo>): Set<string> => {
    const keys = new Set<string>();

    for (const [turn, earlier] of steps.entries()) {
        assignCallKeys(
            turn,
            earlier.toolCalls.map((earlierCall) => earlierCall.toolCallId),
            keys,
        );
    }

    return keys;
};

/**
 * Pause the run on a `requestSecretTool` call until a human supplies or declines a
 * value. Same shape as {@link awaitApproval}, with the request row as the authority:
 *
 * 1. The pending request row is written inside a durable step. The step computes its deadline, and a replay keeps the stored one.
 * 2. The `"awaiting_secret"` marker (filtered out of the model prompt) and the `"awaiting_input"` thread status are written in a durable step, so a replay after settlement cannot reopen them.
 * 3. A wait on `secret:<slot>` is armed for `approvalTimeout` plus a grace (see `SECRET_WAIT_GRACE_MS`). Supply and decline wake it with no payload.
 * 4. When the wait ends, woken or timed out, a settle step reads the row's outcome. A pending row becomes `expired` there, so a late supply is refused. A supply that already landed is honoured even if the wait timed out.
 *
 * Only the status is journaled. The host ref stays in the row, and the model is handed
 * the request id as its `secretRef`.
 */
const awaitSecret = async (turnContext: TurnContext, call: AgentToolCall, consumerTool: string, label: string, slot: string): Promise<SecretOutcome> => {
    const { agent, deleteMessage, instanceId, openSecretRef, patchThread, persist, run, settleSecretRef, step, threadKey } = turnContext;
    const markerKey = `${instanceId}:secret:${slot}`;
    // The supplied value outlives the request by the grace, and the host keeps a value at most
    // SECRET_VALUE_MAX_TTL_MS. A longer deadline would let a lost wake-up find the value gone.
    const timeoutMs = Math.min(approvalTimeoutMs(agent.approvalTimeout), SECRET_VALUE_MAX_TTL_MS - SECRET_WAIT_GRACE_MS);

    await step.do(`secret:request:${slot}`, async (): Promise<void> => {
        await run(openSecretRef, {
            agent: turnContext.agentName,
            consumerTool,
            expiresAt: Date.now() + timeoutMs,
            instanceId,
            callId: call.id,
            label,
            threadKey,
            toolCallId: slot,
            toolName: call.name,
        });
    });

    // Memoized by name, as the approval marker is: a replay after the settlement must not re-insert the
    // marker that the settlement retired, nor reopen the thread's status.
    await step.do(`secret:await:${slot}`, async (): Promise<void> => {
        await persist({
            content: `Awaiting a secret for tool "${call.name}": ${label}`,
            messageKey: markerKey,
            role: "tool",
            status: "awaiting_secret",
            toolCallId: call.id,
            toolName: call.name,
        });
        await patchThread({ ifInstanceId: instanceId, status: "awaiting_input" });
    });

    await step
        .waitForEvent(`secret:${slot}`, {
            timeout: timeoutMs + SECRET_WAIT_GRACE_MS,
            type: `agent-secret:${slot}`,
        })
        .catch((error: unknown): void => {
            // A timeout is not an error here: the settle step below reads the row and decides.
            if (!isWaitTimeoutError(error)) {
                throw error;
            }
        });

    const { status } = await step.do(
        `secret:settle:${slot}`,
        async (): Promise<{ status: SecretOutcome }> => (await run(settleSecretRef, { instanceId, threadKey, toolCallId: slot })) as { status: SecretOutcome },
    );

    // Retired on every outcome, as the approval marker is: a client offers its
    // supply/decline controls from this row alone.
    await deleteMessage(markerKey);
    // Owned by this run: a replacement that took the thread over while it waited keeps its own status.
    await patchThread({ ifInstanceId: instanceId, status: "running" });

    return status;
};

/**
 * Wrapper key under which a tool step memoizes its outcome.
 *
 * `step.do` memoizes BY NAME, and the tool step's name (`tool:<name>:<id>`) is
 * stable across deploys — so a run PARKED across a deploy (approval
 * hibernation, a long multi-turn) resumes and is handed back whatever shape the
 * previous build wrote. The outcome envelope arrived after the raw tool output
 * did, which is why old memos have to stay readable: without this key the
 * replayed raw output was read as an envelope, persisting the tool row as
 * `"undefined"` (poisoning every later turn on the thread) or, for a
 * string/number/null memo, throwing `Cannot use 'in' operator`.
 *
 * A distinct wrapper rather than probing for `ok`/`failed` on the value itself:
 * `{ ok: true }` is an ordinary tool result, and a bare probe would unwrap it to
 * `true`. A tool result cannot be mistaken for an envelope it does not carry.
 */
const TOOL_OUTCOME_KEY = "lunoraToolOutcome";

/** The tool step's outcome: the raw output, or a deterministic failure not worth retrying. */
type ToolOutcome = { failed: string } | { ok: unknown };

/** What the tool step memoizes — {@link ToolOutcome} behind {@link TOOL_OUTCOME_KEY}. */
type ToolOutcomeMemo = { [TOOL_OUTCOME_KEY]: ToolOutcome };

/** Read a tool step's memoized value, treating anything without the wrapper as a pre-envelope raw output. */
const readToolOutcome = (memo: unknown): ToolOutcome => {
    if (typeof memo === "object" && memo !== null && TOOL_OUTCOME_KEY in memo) {
        return (memo as ToolOutcomeMemo)[TOOL_OUTCOME_KEY];
    }

    return { ok: memo };
};

/**
 * A `requestSecretTool` call, run as its own step rather than inside `runToolCall`: pause
 * for the owner, then record the request id or why none came. Outside `step.do` for the
 * same reason an approval wait is: the pause must not be memoized as a tool output.
 */
const runSecretRequestCall = async (turnContext: TurnContext, call: AgentToolCall, consumerTool: string, turn: number): Promise<void> => {
    const { instanceId, persist } = turnContext;
    // Keyed on the slot, not the provider's call id: a reused id would otherwise dedupe this result onto the earlier turn's row.
    // Its own namespace too, so an ordinary call whose id reads as a slot cannot share the key.
    const slot = secretSlotOf(turn, call.id);
    const messageKey = `${instanceId}:secret-result:${slot}`;
    const stepName = `tool:${call.name}:${slot}`;
    const label = secretLabelOf(call.input);

    // The owner decides from this label, so a request without one is refused, as a bad argument is.
    if (label === undefined) {
        await persist({
            content: `Error: invalid input for tool "${call.name}" — it was not run. \`label\` must be a non-empty string saying what the secret is for.`,
            messageKey,
            role: "tool",
            stepName,
            toolCallId: call.id,
            toolName: call.name,
        });

        return;
    }

    // Supply and decline are owner-only, so on an ownerless run nobody could ever answer: it is
    // refused here, as a bad argument is, rather than left to wait out the deadline.
    if (turnContext.owner === undefined) {
        await persist({
            content: `Error: tool "${call.name}" was not run: this run has no owner, so no one can supply a secret for it.`,
            messageKey,
            role: "tool",
            stepName,
            toolCallId: call.id,
            toolName: call.name,
        });

        return;
    }

    const outcome = await awaitSecret(turnContext, call, consumerTool, label, slot);

    await persist({
        // The request id is the handle: the consuming tool resolves it inside the thread.
        content: outcome === "supplied" ? JSON.stringify({ secretRef: slot }) : `Error: tool "${call.name}" was not run: ${SECRET_OUTCOME_REASON[outcome]}.`,
        messageKey,
        role: "tool",
        stepName,
        toolCallId: call.id,
        toolName: call.name,
    });
};

// Own-property only: a provider-executed dynamic call skips the AI SDK's own
// name check, and `tools["constructor"]` is `Object`, which would reach
// `execute` and throw a TypeError the durable step retries until the run fails.
const declaredTool = (tools: Record<string, AnyAgentTool>, name: string): AnyAgentTool | undefined => (Object.hasOwn(tools, name) ? tools[name] : undefined);

const runToolCall = async (turnContext: TurnContext, call: AgentToolCall, turn: number, callKey: string): Promise<void> => {
    const {
        agent,
        agentName,
        approvalGrantedRef,
        depth,
        env,
        exports,
        getState,
        instanceId,
        onTokenDelta,
        owner,
        persist,
        run,
        setState,
        shardKey,
        step,
        threadKey,
        tools,
    } = turnContext;
    const stepName = `tool:${call.name}:${callKey}`;
    const tool = declaredTool(tools, call.name);
    const messageKey = `${instanceId}:tool:${callKey}`;

    // The model can only call declared tools (the schema constrains it), but a
    // hallucinated name must not crash the run — record it as a failed result
    // so the next turn lets the model recover.
    if (!tool) {
        await persist({ content: `Error: unknown tool "${call.name}"`, messageKey, role: "tool", stepName, toolCallId: call.id, toolName: call.name });

        return;
    }

    // The provider's arguments failed the tool's input schema (or did not parse
    // as JSON), so the AI SDK refused to execute the call and only reported it —
    // `call.input` is the raw value, not a validated one. Running it anyway
    // handed `execute` garbage, and the throw that followed retried the durable
    // step until the whole run failed. Recorded the same way a hallucinated tool
    // NAME is, so the next turn lets the model correct its arguments.
    if (call.invalid !== undefined) {
        await persist({
            content: `Error: invalid input for tool "${call.name}" — it was not run. ${call.invalid}`,
            messageKey,
            role: "tool",
            stepName,
            toolCallId: call.id,
            toolName: call.name,
        });

        return;
    }

    // A `requestSecretTool` call never runs `execute`: it pauses for a human-supplied
    // value and records only the opaque ref (or why none came). Outside `step.do`
    // for the same reason an approval wait is: the pause must not be memoized as a
    // tool output.
    if (tool.secretRequest !== undefined) {
        await runSecretRequestCall(turnContext, call, tool.secretRequest.consumer, turn);

        return;
    }

    // The AI SDK cannot check a bare `jsonSchema()` (no `validate`), so its arguments reach
    // here unchecked — a non-string `query` would go straight into `execute`. Answered the
    // way an `invalid` call is: a tool result the model reads next turn, `execute` never run.
    // Before the approval prompt, so nobody is asked to approve a call that cannot run.
    // A step of its own: the run replays from the top after every sleep or eviction, and a
    // schema tightened or relaxed by a deploy in between must not overturn what was decided
    // (and possibly already executed) before. Named outside the `tool:<name>:<callKey>` space
    // so no tool name can make it collide with `stepName`, which memoizes the tool's outcome.
    // Only for a schema the SDK left unchecked; any other has no verdict to record.
    let inputProblem: string | undefined;

    if (needsJsonSchemaCheck(tool.inputSchema)) {
        const verdict = await step.do(`tool-input-check:${callKey}`, async (): Promise<{ problem?: string }> => {
            const found = await toolInputProblem(tool.inputSchema, call.input);

            return found === undefined ? {} : { problem: found };
        });

        inputProblem = verdict.problem;
    }

    if (inputProblem !== undefined) {
        await persist({
            content: capToolOutputText(`Error: invalid input for tool "${call.name}" — it was not run. ${inputProblem}`),
            messageKey,
            role: "tool",
            stepName,
            toolCallId: call.id,
            toolName: call.name,
        });

        return;
    }

    // Ephemeral progress: tees onto the SAME live-only sink the token deltas
    // ride. A no-op when the runtime wired no sink (the durable default), and —
    // because it fires from inside the tool's memoized `step.do` below — never
    // re-emitted on replay of a completed step.
    const reportProgress = (data: unknown): void => {
        onTokenDelta?.({ data, kind: "progress", threadKey, toolCallId: call.id });
    };

    const toolContext = {
        callKey,
        depth,
        env,
        exports,
        getState,
        idempotencyKey: stepName,
        instanceId,
        owner,
        reportProgress,
        run,
        setState,
        shardKey,
        step,
        threadKey,
        toolCallId: call.id,
    };
    // The gate's view: everything `toolContext` has EXCEPT `setState` — a gate
    // that mutates state is a side effect inside a decision predicate, which is
    // exactly the misuse durability here is fixing, not relocating.
    const gateContext: AgentApprovalContext = {
        callKey,
        depth,
        env,
        getState,
        idempotencyKey: stepName,
        instanceId,
        run,
        shardKey,
        threadKey,
        toolCallId: call.id,
    };
    // Distinct from `stepName` (`tool:${call.name}:${callKey}`) so
    // `@lunora/workflow`'s BY-NAME step memoization can never confuse the gate's
    // durable result with the tool's own (see the advisor's duplicate-step-name
    // lint for this collision class). Keyed on `callKey` alone (the
    // replay-stable identity `stepName` and `approval:${callKey}` already
    // trust), so it stays collision-free per call.
    const gateStepName = `tool:approval-gate:${callKey}`;

    // Human-in-the-loop: a gated tool pauses the run until a client approves or
    // rejects it. A rejection skips the tool and records why, so the next LLM
    // turn can recover instead of stalling.
    let status: "approved" | undefined;
    let approvalScope: "thread" | undefined;
    const isGranted = async (): Promise<boolean> => (await run(approvalGrantedRef, { agent: agentName, key: threadKey, toolName: call.name })) === true;

    if (await resolveNeedsApproval(tool, call.input, step, gateStepName, gateContext, isGranted)) {
        const { decision, note, scope } = await awaitApproval(turnContext, call, callKey);

        if (decision === "reject") {
            const reason = note === undefined ? "" : ` Reason: ${note}`;

            await persist({
                content: `Tool "${call.name}" was rejected by the user and not run.${reason}`,
                messageKey,
                role: "tool",
                status: "rejected",
                stepName,
                toolCallId: call.id,
                toolName: call.name,
            });

            return;
        }

        status = "approved";
        approvalScope = scope;
    }

    // The approval outcome as the tool-result row carries it: `status` for the
    // approve/reject lifecycle, `approvalScope` when the approval was for the thread.
    const approvalFields = {
        ...(status === undefined ? {} : { status }),
        ...(approvalScope === undefined ? {} : { approvalScope }),
    };

    // `toolInputProblem` above catches a type-wrong model argument for a bare `jsonSchema()`,
    // but not what only the dispatched function knows (a path that must exist, a value out of
    // range), which arrives as that function's own 400 thrown out of `execute`, and the SAME
    // 400 comes back on every retry. Recorded as a tool result the next turn can
    // read, exactly as an `invalid` call is, rather than burning the durable
    // step's retry budget re-dispatching it until the run fails. Only the
    // branded deterministic statuses are converted — a transient failure keeps
    // the host's retry, which is the whole point of running in a step. Mirrors
    // `@lunora/workflow`'s `createRunStep`, which the loop does not route
    // through.
    //
    // Caught INSIDE `step.do` so the outcome is what the host memoizes: caught
    // outside, the step would have already exhausted its retries before the
    // throw reached us.
    const outcome = readToolOutcome(
        await step.do(stepName, async (): Promise<ToolOutcomeMemo> => {
            try {
                // Reported to the agent's telemetry integrations from HERE, the
                // only place a tool actually runs: the SDK is handed schema-only
                // tools and so never fires its own tool-execution events. Inside
                // the step body, so a replayed (memoized) call emits nothing.
                const runTool = (): Promise<unknown> => Promise.resolve(tool.execute(call.input, toolContext) as unknown);
                const output = await traceToolExecution(agent.telemetry, { id: call.id, input: call.input, name: call.name }, runTool);

                return { [TOOL_OUTCOME_KEY]: { ok: output } };
            } catch (error: unknown) {
                // A consumed secret that is gone is deterministic like a 404 from the
                // app: a retry reads the same absence.
                if (isDeterministicDispatchFailure(error) || error instanceof SecretUnavailableError) {
                    return { [TOOL_OUTCOME_KEY]: { failed: error.message } };
                }

                throw error;
            }
        }),
    );

    if ("failed" in outcome) {
        await persist({
            // Capped for the same reason the success path is (see below): the
            // message is server-supplied and unbounded, and this row is
            // re-rendered into every later turn on the thread.
            content: capToolOutputText(`Error: tool "${call.name}" failed and will not be retried. ${outcome.failed}`),
            messageKey,
            role: "tool",
            stepName,
            ...approvalFields,
            toolCallId: call.id,
            toolName: call.name,
        });

        return;
    }

    const output: unknown = outcome.ok;

    await persist({
        // Capped, like `codeTool`'s per-step results: this row is re-rendered
        // into the prompt of every later turn AND every later run on the thread,
        // so one `fsTool` read of a big file (or an unbounded MCP result) is a
        // permanent per-turn tax that ends in a context-window overflow.
        content: capToolOutputText(typeof output === "string" ? output : stringifyOutput(output)),
        messageKey,
        role: "tool",
        stepName,
        ...approvalFields,
        toolCallId: call.id,
        toolName: call.name,
    });
};

/** The per-turn generation request after applying config defaults + `prepareStep`. */
interface PreparedTurn {
    activeTools: ReadonlyArray<string> | undefined;
    messages: ReadonlyArray<ModelMessage>;
    model: LanguageModel | undefined;
    toolChoice: AgentGenerateOptions["toolChoice"];
}

/**
 * Fold a `prepareStep` result onto the base turn request. A returned `messages`
 * array replaces the assembled history (the seam where history compaction
 * lives); a `system` string prepends a system message; the rest override the
 * per-turn model / tool controls.
 */
const applyPrepareStepResult = (
    base: PreparedTurn,
    overrides: Awaited<ReturnType<NonNullable<AgentConfig["prepareStep"]>>>,
    env: Record<string, unknown>,
): PreparedTurn => {
    if (!overrides) {
        return base;
    }

    let { messages } = base;

    if (overrides.messages !== undefined) {
        messages = overrides.messages;
    }

    if (overrides.system !== undefined) {
        messages = [{ content: overrides.system, role: "system" }, ...messages];
    }

    return {
        activeTools: overrides.activeTools ?? base.activeTools,
        messages,
        model: overrides.model === undefined ? base.model : resolveAgentModel(overrides.model, env),
        toolChoice: overrides.toolChoice ?? base.toolChoice,
    };
};

/**
 * Decide the compaction split for a turn: when `compaction` is configured and the
 * history exceeds `maxMessages`, return the `older` messages to summarize and the
 * `recent` tail to keep verbatim (the most recent `keepRecent`, default
 * `ceil(maxMessages / 2)`). Returns `undefined` when compaction is unset, the
 * history is short enough, or the tail would be the whole history — a PURE
 * decision (no I/O), unit-testable in isolation.
 * @experimental
 */
const splitForCompaction = (
    history: ReadonlyArray<AgentMessageRow>,
    compaction: AgentConfig["compaction"],
): { older: AgentMessageRow[]; recent: AgentMessageRow[] } | undefined => {
    if (compaction === undefined || history.length <= compaction.maxMessages) {
        return undefined;
    }

    const keepRecent = Math.max(1, compaction.keepRecent ?? Math.ceil(compaction.maxMessages / 2));

    if (history.length <= keepRecent) {
        return undefined;
    }

    // Snap the boundary OFF a `tool` row: a kept `recent` tail that starts on a
    // tool-result whose assistant tool-call was summarized into `older` produces
    // an orphaned tool-result the model provider rejects (400). Moving the cut
    // earlier (past leading tool rows onto the assistant/user/system row) keeps
    // every tool-call/result pair on one side — which also stops `older` ending
    // mid-pair. If that consumes the whole older set, skip compaction this turn.
    let cut = history.length - keepRecent;

    while (cut > 0 && history[cut]?.role === "tool") {
        cut -= 1;
    }

    if (cut <= 0) {
        return undefined;
    }

    return { older: history.slice(0, cut), recent: history.slice(cut) };
};

/**
 * Apply automatic history compaction for a turn. Shared with the in-DO voice
 * pipeline (`voice-turn.ts`), which runs on the SAME thread — an agent that
 * configures compaction must get it on a voice turn too, or a long conversation
 * silently sends the whole history on every spoken turn.
 *
 * When {@link splitForCompaction} decides to compact and a `compact` seam is
 * present, summarize the older messages and return the recent tail plus the
 * summary; otherwise return the history unchanged. Called INSIDE the durable
 * loop's memoized turn step (and inline on a voice turn), so the LLM
 * summarization is replay-safe. Best-effort: a summarization throw falls back to
 * the full, uncompacted history rather than failing the turn.
 *
 * COST: this whole-history form re-summarizes everything older than the tail on
 * every call. The durable loop uses {@link compactIncrementally} instead, which
 * persists a running brief; this one remains for the voice pipeline.
 */
const compactHistory = async (
    context: { agent: AgentConfig; compact: AgentCompact | undefined; env: Record<string, unknown> },
    history: AgentMessageRow[],
): Promise<{ history: AgentMessageRow[]; summary: string | undefined }> => {
    const { agent, compact, env } = context;
    const split = splitForCompaction(history, agent.compaction);

    if (split === undefined || compact === undefined) {
        return { history, summary: undefined };
    }

    try {
        const summary = await compact({ env, messages: buildModelMessages({ history: split.older }), model: agent.compaction?.model ?? agent.model });

        return summary.length > 0 ? { history: split.recent, summary } : { history, summary: undefined };
    } catch {
        // A failed summary is non-fatal — fall back to the full history.
        return { history, summary: undefined };
    }
};

/** Shape returned by the `agents:agentHistory` query (see `component.ts`). */
interface AgentHistoryResult {
    fallback?: { summary: string; throughSeq: number };
    messages: AgentMessageRow[];
    summary?: string;
}

/**
 * Identity of the compaction settings that shaped a stored summary. A run whose
 * settings differ must not apply that summary's cursor — a higher `maxMessages`
 * keeps messages the old cursor would hide — so `agentHistory` returns the full
 * history and the loop rebuilds instead. The summariser model is excluded: it
 * changes the wording of the brief, not which messages the cursor covers.
 */
const compactionConfigKey = (compaction: AgentDefinition["compaction"]): string | undefined => {
    if (compaction === undefined) {
        return undefined;
    }

    return `${String(compaction.maxMessages)}:${String(compaction.keepRecent ?? "")}`;
};

/**
 * Incremental twin of {@link compactHistory} for the durable loop. Reads the
 * thread's stored running summary plus ONLY the messages it does not cover, and
 * when those exceed `maxMessages` folds the aged-out part into the previous
 * summary and persists the result — so a turn's read and summarisation input are
 * bounded by the uncovered tail instead of the whole thread. The persist runs
 * inside the memoized `llm:turn:N` step, so a replay re-summarises and re-writes
 * nothing. Best-effort like {@link compactHistory}: a failed summary keeps the
 * stored brief and the uncovered history.
 */
const compactIncrementally = async (context: TurnContext): Promise<{ history: AgentMessageRow[]; summary: string | undefined }> => {
    const { agent, compact, env, historyRef, instanceId, patchThread, run, threadKey } = context;
    const configKey = compactionConfigKey(agent.compaction);
    const stored = (await run(historyRef, { configKey, key: threadKey })) as AgentHistoryResult;
    const { messages, summary: previous } = stored;
    const split = splitForCompaction(messages, agent.compaction);

    if (split === undefined || compact === undefined) {
        return { history: messages, summary: previous };
    }

    // A failed from-scratch rebuild: keep the stored brief plus the messages after
    // its cursor, and re-anchor the rebuild interval to that cursor so the next
    // rebuild is a full span-doubling away instead of every turn re-reading and
    // re-summarising the whole thread.
    const degrade = async (): Promise<{ history: AgentMessageRow[]; summary: string | undefined }> => {
        const { fallback } = stored;

        if (fallback === undefined) {
            return { history: messages, summary: previous };
        }

        await patchThread({ ifInstanceId: instanceId, summaryRebuiltSeq: fallback.throughSeq }).catch((error: unknown) => {
            // eslint-disable-next-line no-console -- best-effort checkpoint; the failure must be visible, not swallowed
            console.warn(`@lunora/agent: could not reset the summary rebuild anchor for thread "${threadKey}"`, error);
        });

        return { history: messages.filter((message) => message.seq > fallback.throughSeq), summary: fallback.summary };
    };

    let summary: string;

    try {
        summary = await compact({
            env,
            messages: buildModelMessages({ history: split.older, summary: previous }),
            model: agent.compaction?.model ?? agent.model,
            previousSummary: previous,
        });
    } catch (error) {
        // eslint-disable-next-line no-console -- best-effort summarisation; the failure must be visible, not swallowed
        console.warn(`@lunora/agent: summarising thread "${threadKey}" failed`, error);

        return degrade();
    }

    if (summary.length === 0) {
        return degrade();
    }

    const through = split.older.at(-1)?.seq;

    // Guarded on the run still owning the thread: a replaced run's late write
    // must not roll back a newer run's checkpoint. A failed WRITE does not throw
    // the summary away: this turn still uses it, and the untouched cursor means a
    // later turn retries the checkpoint. Only a from-scratch summary (no previous
    // brief) re-anchors the rebuild interval; an incremental update leaves it alone.
    await patchThread({
        ifInstanceId: instanceId,
        summary,
        summaryConfig: configKey,
        ...(previous === undefined ? { summaryRebuiltSeq: through } : {}),
        summaryThroughSeq: through,
    }).catch((error: unknown) => {
        // eslint-disable-next-line no-console -- best-effort checkpoint; the failure must be visible, not swallowed
        console.warn(`@lunora/agent: could not persist the summary checkpoint for thread "${threadKey}"`, error);
    });

    return { history: split.recent, summary };
};

/**
 * One LLM turn's decision, produced inside the `llm:turn:N` durable step so the
 * whole turn — history read, compaction, `prepareStep` overrides, and the model
 * call — memoizes as a unit and a replay returns the recorded decision without
 * re-running any of it. Compaction and `prepareStep` living inside the step is
 * what keeps a non-deterministic summarization replay-safe.
 */
const generateTurn = async (turnContext: TurnContext, turn: number, steps: ReadonlyArray<AgentStepInfo>): Promise<AgentGenerateResult> => {
    const { agent, env, generate, instructions, listMessages, memoryContext, onTokenDelta, run, step, streamGenerate, threadKey } = turnContext;

    return step.do(`llm:turn:${String(turn)}`, async () => {
        const { history, summary } =
            agent.compaction !== undefined && turnContext.compact !== undefined
                ? await compactIncrementally(turnContext)
                : await compactHistory(
                      turnContext,
                      await readHistoryWindow(async (limit) => (await run(listMessages, { key: threadKey, limit })) as AgentMessageRow[]),
                  );

        let prepared: PreparedTurn = {
            activeTools: agent.activeTools,
            messages: buildModelMessages({ history, instructions, memoryContext, summary }),
            model: undefined,
            toolChoice: agent.toolChoice,
        };

        if (agent.prepareStep) {
            prepared = applyPrepareStepResult(prepared, await agent.prepareStep({ messages: prepared.messages, stepNumber: turn, steps }), env);
        }

        const request: AgentGenerateOptions = {
            messages: prepared.messages,
            ...(prepared.activeTools === undefined ? {} : { activeTools: prepared.activeTools }),
            ...(prepared.model === undefined ? {} : { model: prepared.model }),
            ...(prepared.toolChoice === undefined ? {} : { toolChoice: prepared.toolChoice }),
        };

        // Streaming path: only when the runtime wired BOTH a streaming seam and a
        // live sink. The tee runs here, inside the turn's durable step, so a
        // replay serves the memoized result WITHOUT re-invoking the seam — no
        // delta is re-emitted. The resolved final value is identical to the
        // non-streaming seam's, so the persisted message is unchanged either way.
        if (streamGenerate && onTokenDelta) {
            return streamGenerate(request, (text) => {
                onTokenDelta({ text, threadKey, turn });
            });
        }

        return generate(request);
    });
};

/**
 * Fire the `onStepFinish` observability callback for a turn. It runs inside a
 * named durable step so a user side effect (logging, metrics) fires exactly
 * once per turn even across a replay — the memoized step is skipped on resume.
 */
const notifyStepFinish = async (turnContext: TurnContext, info: AgentStepFinishInfo): Promise<void> => {
    const { agent, step } = turnContext;

    if (!agent.onStepFinish) {
        return;
    }

    await step.do(`agent:step-finish:${String(info.turn)}`, async () => {
        await agent.onStepFinish?.(info);

        return true;
    });
};

/** The `AgentStepInfo` view of a completed turn (feeds `stopWhen` + `prepareStep`). */
const toStepInfo = (decision: AgentGenerateResult): AgentStepInfo => {
    return {
        text: decision.text,
        toolCalls: decision.toolCalls.map((call) => {
            return { input: call.input, toolCallId: call.id, toolName: call.name };
        }),
        ...(decision.usage === undefined ? {} : { usage: decision.usage }),
    };
};

/** Read a dispatched retrieval's `{ context }` field, treating empty/missing as no hit. */
const readRetrievedContext = (retrieved: unknown): string | undefined => {
    const context = (retrieved as { context?: unknown } | undefined)?.context;

    return typeof context === "string" && context.length > 0 ? context : undefined;
};

/** The traversal bounds forwarded to `agentGraphTraverse` — the `graph` config minus `extractionModel` (a write-path concern). */
const graphTraverseBounds = (graph: AgentMemoryOptions["graph"]): Record<string, number> =>
    definedColumns({ depth: graph?.depth, fanOut: graph?.fanOut, maxNodes: graph?.maxNodes, maxSeeds: graph?.maxSeeds }) as Record<string, number>;

/** Dispatch a `"semantic"` source's RAG action as a `memory:retrieve[:<key>]` step and read its context. */
const dispatchSemanticMemory = async (
    source: AgentMemorySource,
    input: string,
    shardKey: string | undefined,
    step: AgentStepLike,
    run: AgentRunFunction,
): Promise<string | undefined> => {
    // A semantic source without a `source` is rejected at `defineAgent`; guard
    // defensively for a hand-built definition that bypassed it.
    if (source.source === undefined) {
        return undefined;
    }

    const memorySource = toFunctionReference(source.source);
    const { topK } = source;
    const stepName = memoryStepName("memory:retrieve", source.key);
    const args = { query: input, ...(topK === undefined ? {} : { topK }) };
    const retrieved = await step.do(stepName, async () => run(memorySource, args, appCallOptions(shardKey)));

    return readRetrievedContext(retrieved);
};

/**
 * Dispatch a `"graph"` source's owner-scoped traversal as a `memory:traverse[:<key>]`
 * step and read its context. Owner-scoped by design: an anonymous run (no `owner`)
 * has no graph to read, so the source no-ops for that run.
 */
const dispatchGraphMemory = async (
    source: AgentMemorySource,
    input: string,
    owner: string | undefined,
    graphTraverse: ReturnType<typeof toFunctionReference>,
    step: AgentStepLike,
    run: AgentRunFunction,
): Promise<string | undefined> => {
    if (owner === undefined) {
        return undefined;
    }

    const stepName = memoryStepName("memory:traverse", source.key);
    const retrieved = await step.do(stepName, async () => run(graphTraverse, { owner, query: input, ...graphTraverseBounds(source.graph) }));

    return readRetrievedContext(retrieved);
};

/**
 * Dispatch an `"episodic"` source's recency recall as a `memory:recall[:<key>]`
 * step and read its context. Owner-scoped by design: an anonymous run (no
 * `owner`) has no episode timeline, so the source no-ops for that run.
 */
const dispatchEpisodicMemory = async (
    source: AgentMemorySource,
    owner: string | undefined,
    episodeRecall: ReturnType<typeof toFunctionReference>,
    step: AgentStepLike,
    run: AgentRunFunction,
): Promise<string | undefined> => {
    if (owner === undefined) {
        return undefined;
    }

    const stepName = memoryStepName("memory:recall", source.key);
    const recallArgs = { owner, ...(source.episodic?.recall === undefined ? {} : { limit: source.episodic.recall }) };
    const retrieved = await step.do(stepName, async () => run(episodeRecall, recallArgs));

    return readRetrievedContext(retrieved);
};

/** Route one injected source to its dispatcher by kind (episodic / graph / semantic). */
const dispatchInjectedSource = async (
    source: AgentMemorySource,
    deps: {
        episodeRecall: ReturnType<typeof toFunctionReference>;
        graphTraverse: ReturnType<typeof toFunctionReference>;
        input: string;
        owner: string | undefined;
        run: AgentRunFunction;
        shardKey: string | undefined;
        step: AgentStepLike;
    },
): Promise<string | undefined> => {
    // Only a semantic source follows the run's shard: its `source` is an app function over
    // the app's (possibly `.shardBy`) tables. Episodic and graph memory read the agent's own
    // unsharded tables, which their run-end upserts write on the default shard, so a recall
    // anywhere else would find nothing.
    if (source.kind === "episodic") {
        return dispatchEpisodicMemory(source, deps.owner, deps.episodeRecall, deps.step, deps.run);
    }

    if (source.kind === "graph") {
        return dispatchGraphMemory(source, deps.input, deps.owner, deps.graphTraverse, deps.step, deps.run);
    }

    return dispatchSemanticMemory(source, deps.input, deps.shardKey, deps.step, deps.run);
};

/**
 * Drop all but the FIRST episodic source. Episodic recall is owner-global
 * (identical for every episodic source) and only the first is the write target,
 * so injecting more than one would duplicate the same timeline. Collapsing it
 * here keeps the injection loop uniform (no per-source special case).
 */
const dedupeEpisodicSources = (sources: ReadonlyArray<AgentMemorySource>): AgentMemorySource[] => {
    const first = sources.findIndex((source) => source.kind === "episodic");

    return sources.filter((source, index) => source.kind !== "episodic" || index === first);
};

/**
 * Dispatch every configured memory source once per run and return the joined
 * context. Sources run in a STABLE order — the default source (from `memory`)
 * first, then skill `knowledge` in declaration order — each inside its own
 * deterministic durable step. A `"semantic"` source keeps the historic
 * `"memory:retrieve[:<key>]"` name so in-flight runs replay identically; a
 * `"graph"` source uses the `"memory:traverse[:<key>]"` namespace (which can't
 * collide). Sourced from `agent.memorySources` (folded by `defineAgent`), falling
 * back to `agent.memory` alone for a directly-authored definition.
 */
const retrieveMemoryContext = async (
    agent: AgentDefinition,
    input: string,
    owner: string | undefined,
    shardKey: string | undefined,
    paths: AgentFunctionPaths,
    step: AgentStepLike,
    run: AgentRunFunction,
): Promise<string | undefined> => {
    // The injected source set: the list `defineAgent` folded, else the
    // directly-authored `memory` as the `"default"` source (an `"agentic"`-mode
    // semantic memory is excluded — it mints a `searchMemory` tool instead).
    // Collapse duplicate episodic sources up front so the loop body is uniform.
    const sources = dedupeEpisodicSources(resolveInjectedSources(agent));

    if (sources.length === 0) {
        return undefined;
    }

    const graphTraverse = toFunctionReference(paths.graphTraverse);
    const episodeRecall = toFunctionReference(paths.episodeRecall);
    const contexts: string[] = [];

    for (const source of sources) {
        // eslint-disable-next-line no-await-in-loop -- sequential durable steps in a stable order ARE the replay-safe execution model
        const context = await dispatchInjectedSource(source, { episodeRecall, graphTraverse, input, owner, run, shardKey, step });

        if (context !== undefined) {
            contexts.push(context);
        }
    }

    return contexts.length > 0 ? contexts.join("\n\n") : undefined;
};

/**
 * Run-end owner-scoped graph extraction. When a graph memory source is configured
 * and the run has an `owner` + a final answer, extract entities/relations from the
 * exchange in a MEMOIZED `memory:extract[:<key>]` step (the model never re-runs on
 * replay), then upsert them via an IDEMPOTENT dispatch keyed by the instance (the
 * `byTriple` dedup + absolute-max weight converge on replay). No-ops otherwise —
 * an anonymous run has no graph scope, and a run with no graph source or no
 * `extractGraph` seam skips extraction entirely (byte-identical to before).
 *
 * Best-effort: a knowledge-extraction failure must not fail a run whose answer is
 * already persisted, so a throw here is swallowed (the memoized step still
 * guarantees a SUCCESSFUL extraction never re-runs).
 */
const extractGraphMemoryAtRunEnd = async (options: {
    agent: AgentDefinition;
    env: Record<string, unknown>;
    extractGraph: AgentGraphExtract | undefined;
    finalText: string | undefined;
    input: string;
    instanceId: string;
    owner: string | undefined;
    paths: AgentFunctionPaths;
    run: AgentRunFunction;
    step: AgentStepLike;
}): Promise<void> => {
    const { agent, env, extractGraph, finalText, input, instanceId, owner, paths, run, step } = options;

    if (extractGraph === undefined || owner === undefined || finalText === undefined || finalText.length === 0) {
        return;
    }

    const source = firstGraphSource(agent);

    if (source === undefined) {
        return;
    }

    try {
        const graphInput = { assistantText: finalText, env, model: source.graph?.extractionModel ?? agent.model, userInput: input };
        const extracted = await step.do(memoryStepName("memory:extract", source.key), async () => extractGraph(graphInput));

        await run(toFunctionReference(paths.graphUpsert), { ...extracted, messageKey: `${instanceId}:${memoryStepName("extract", source.key)}`, owner });
    } catch {
        // A failed extraction is non-fatal — the answer is already persisted.
    }
};

/**
 * Run-end owner-scoped episode recording. When an episodic memory source is
 * configured and the run has an `owner` + a final answer, summarize the exchange
 * in a MEMOIZED `memory:episode[:<key>]` step (the model never re-runs on
 * replay), then record it via an IDEMPOTENT dispatch keyed by the instance (the
 * `byOwnerMessageKey` unique index no-ops a replay). No-ops otherwise — an
 * anonymous run has no episode scope, and a run with no episodic source or no
 * `extractEpisode` seam skips it entirely (byte-identical to before).
 *
 * Best-effort: a summarization failure must not fail a run whose answer is
 * already persisted, so a throw here is swallowed.
 */
const extractEpisodeAtRunEnd = async (options: {
    agent: AgentDefinition;
    env: Record<string, unknown>;
    extractEpisode: AgentEpisodeExtract | undefined;
    finalText: string | undefined;
    input: string;
    instanceId: string;
    owner: string | undefined;
    paths: AgentFunctionPaths;
    run: AgentRunFunction;
    step: AgentStepLike;
    threadKey: string;
}): Promise<void> => {
    const { agent, env, extractEpisode, finalText, input, instanceId, owner, paths, run, step, threadKey } = options;

    if (extractEpisode === undefined || owner === undefined || finalText === undefined || finalText.length === 0) {
        return;
    }

    const source = firstEpisodicSource(agent);

    if (source === undefined) {
        return;
    }

    try {
        const episodeInput = { assistantText: finalText, env, model: source.episodic?.extractionModel ?? agent.model, userInput: input };
        const { summary } = await step.do(memoryStepName("memory:episode", source.key), async () => extractEpisode(episodeInput));

        await run(toFunctionReference(paths.episodeUpsert), {
            messageKey: `${instanceId}:${memoryStepName("episode", source.key)}`,
            owner,
            summary,
            threadKey,
        });
    } catch {
        // A failed summary is non-fatal — the answer is already persisted.
    }
};

/**
 * Terminate a superseded run's workflow instance after an `onConcurrentRun:
 * "replace"` takeover. Best-effort: an already-gone instance is fine, and taking
 * the thread over (done in `ensureThread`) is what actually prevents the two
 * runs from interleaving. Fired once — a replay re-enters `ensureThread` under
 * the SAME instance id, which no longer reports a takeover.
 */
const terminatePriorInstance = async (
    source: { env: Record<string, unknown>; exports?: unknown },
    exportName: string,
    priorInstanceId: string,
): Promise<void> => {
    const binding = resolveWorkflowHandle<AgentWorkflowBindingLike>(source.env, source.exports, agentClassName(exportName), ["get"]);

    if (binding === undefined) {
        return;
    }

    try {
        const instance = await binding.get(priorInstanceId);

        await instance.terminate();
    } catch {
        // The prior instance may already be complete/terminated — the takeover stands regardless.
    }
};

/**
 * How long a parked run waits to be handed the thread before giving up.
 *
 * The wake event is sent from a durable step, so it survives ordinary failures;
 * the timeout covers the case it can never land — the finishing run's instance
 * was terminated after the handoff committed, or its binding was gone. Without
 * it a parked run hibernates forever holding a queue slot. Twelve hours is far
 * longer than any agent run and far shorter than "never".
 */
const DEQUEUE_TIMEOUT = "12 hours";

/**
 * Hibernate until this run is handed the thread it queued for. A workflow replay
 * memoizes the resolved wait, so a resumed run does not park twice.
 */
const awaitDequeue = async (step: AgentStepLike, threadKey: string, instanceId: string): Promise<void> => {
    await step.waitForEvent<{ threadKey: string }>(`dequeue:${instanceId}`, {
        timeout: DEQUEUE_TIMEOUT,
        type: dequeueEventType(threadKey, instanceId),
    });
};

/**
 * Wake the run the completion mutation just handed the thread to.
 *
 * Wrapped in a durable step so a transient failure is retried rather than
 * stranding a run that already owns the thread; if it can never land, the
 * parked run's own {@link DEQUEUE_TIMEOUT} ends it instead of hibernating
 * forever. Best-effort by design — the ownership transfer already committed,
 * and re-running this mutation is not an option.
 */
const wakeDequeuedRun = async (
    deps: { env: Record<string, unknown>; exportName: string; exports?: unknown; step: AgentStepLike },
    threadKey: string,
    dequeuedInstanceId: string,
): Promise<void> => {
    const binding = resolveWorkflowHandle<AgentWorkflowBindingLike>(deps.env, deps.exports, agentClassName(deps.exportName), ["get"]);

    if (binding === undefined) {
        return;
    }

    try {
        await deps.step.do(`dequeue-wake:${dequeuedInstanceId}`, async (): Promise<string> => {
            await sendDequeueWake(binding, threadKey, dequeuedInstanceId);

            return dequeuedInstanceId;
        });
    } catch {
        // The dequeued instance is gone (terminated while parked), or the send
        // kept failing. It owns the thread until its wait times out; a run that
        // starts after that finds an ownerless thread and proceeds normally.
    }
};

/**
 * Hand a triggered run's final answer to the agent's `onReply`.
 *
 * No-op unless the run carries a `replyRef` (an ordinary in-app run does not)
 * AND the agent declared `onReply`. Wrapped in a named durable step so the
 * delivery is retried on a transient provider failure and, under a workflow
 * replay, is served from the memo instead of sending the answer twice — the
 * same guarantee `onStepFinish` gets.
 *
 * A reply that keeps failing must not turn a completed run into a failed one:
 * the answer is already persisted on the thread, and re-running the loop to
 * retry a Slack post would re-run the model. The failure is swallowed after the
 * step's own retries, exactly as run-end memory extraction is.
 */
const deliverReply = async (
    agent: AgentDefinition,
    context: { env: Record<string, unknown>; params: AgentRunInput; step: AgentStepLike },
    result: AgentRunResult,
): Promise<void> => {
    const { onReply } = agent;
    const { replyRef } = context.params;

    if (onReply === undefined || replyRef === undefined) {
        return;
    }

    try {
        await context.step.do("agent:reply", async (): Promise<string> => {
            await onReply({ env: context.env, replyRef, result, threadKey: context.params.threadKey });

            return replyRef.channel;
        });
    } catch {
        // Delivery failed past its retries — the answer is on the thread either way.
    }
};

/** How the loop proceeds after a turn: finish, stop on a condition, or continue. */
type TurnOutcome = "stopCondition" | undefined | { final: AgentRunResult };

/** A mutable usage accumulator so a thrown turn still surfaces the partial total. */
interface UsageBox {
    value: AgentUsage | undefined;
}

/** The terminal state of the turn loop (before the thread is patched). */
interface LoopResult {
    final: AgentRunResult | undefined;
    stoppedByCondition: boolean;
    turnsRun: number;
}

/**
 * Execute one generated turn's side effects and report the loop's next move.
 *
 * A turn with no tool calls is the final answer: persist it (JSON-encoding a
 * structured `output` when there's no text) and return it. Otherwise persist
 * the tool-call intent, run each call as its own durable step, fire
 * `onStepFinish`, record the step, and — if a `stopWhen` condition now holds —
 * end the loop.
 */
const handleTurn = async (
    turnContext: TurnContext,
    turn: number,
    decision: AgentGenerateResult,
    steps: AgentStepInfo[],
    stopConditions: ReadonlyArray<StopCondition<ToolSet>>,
): Promise<TurnOutcome> => {
    const { instanceId, persist } = turnContext;
    const stepUsage = decision.usage === undefined ? {} : { usage: decision.usage };

    if (decision.toolCalls.length === 0) {
        // A structured answer with no text renders as its JSON so the persisted
        // message still carries the model's decision.
        const content = decision.output !== undefined && decision.text.length === 0 ? stringifyOutput(decision.output) : decision.text;

        await persist({ content, messageKey: `${instanceId}:assistant:${String(turn)}`, role: "assistant" });
        await notifyStepFinish(turnContext, { text: decision.text, toolCalls: [], turn, ...stepUsage });

        return {
            final: {
                stopped: "final",
                text: decision.text,
                turns: turn + 1,
                ...(decision.output === undefined ? {} : { output: decision.output }),
            },
        };
    }

    // Persist the assistant's tool-call intent before executing — observers see
    // the pending call, and the rows correlate results.
    await persist({ content: decision.text, messageKey: `${instanceId}:assistant:${String(turn)}`, role: "assistant", toolCalls: decision.toolCalls });

    const callKeys = assignCallKeys(
        turn,
        decision.toolCalls.map((call) => call.id),
        earlierCallKeysOf(steps),
    );

    // Tool calls run sequentially: their step names memoize each one
    // independently, so a crash between two calls resumes after the completed one.
    for (const [index, call] of decision.toolCalls.entries()) {
        // eslint-disable-next-line no-await-in-loop -- sequential durable steps ARE the execution model
        await runToolCall(turnContext, call, turn, callKeys[index] ?? call.id);
    }

    await notifyStepFinish(turnContext, { text: decision.text, toolCalls: decision.toolCalls, turn, ...stepUsage });

    steps.push(toStepInfo(decision));

    // `stopWhen` composes with `maxTurns`: after a tool-call turn, a met
    // condition ends the loop even though the model asked to continue.
    if (stopConditions.length > 0 && (await isStopConditionMet(stopConditions, steps))) {
        return "stopCondition";
    }

    return undefined;
};

/**
 * Drive turns until a final answer, a `stopWhen` condition, or `maxTurns`.
 * Usage accrues into `usageBox` (not the return) so a mid-loop throw still
 * leaves the partial total visible to the caller's error handler.
 */
const runTurns = async (
    turnContext: TurnContext,
    maxTurns: number,
    stopConditions: ReadonlyArray<StopCondition<ToolSet>>,
    usageBox: UsageBox,
): Promise<LoopResult> => {
    const steps: AgentStepInfo[] = [];
    let final: AgentRunResult | undefined;
    let stoppedByCondition = false;
    let turnsRun = 0;

    for (let turn = 0; turn < maxTurns; turn += 1) {
        // eslint-disable-next-line no-await-in-loop -- turns are inherently sequential (each feeds the next)
        const decision = await generateTurn(turnContext, turn, steps);

        // eslint-disable-next-line no-param-reassign -- `usageBox` is a deliberate out-param so a thrown turn keeps the partial total
        usageBox.value = addUsage(usageBox.value, decision.usage);
        turnsRun = turn + 1;

        // eslint-disable-next-line no-await-in-loop -- one durable turn at a time (persist → tools → callbacks)
        const outcome = await handleTurn(turnContext, turn, decision, steps, stopConditions);

        if (outcome === "stopCondition") {
            stoppedByCondition = true;

            break;
        }

        if (outcome !== undefined) {
            final = outcome.final;

            break;
        }
    }

    return { final, stoppedByCondition, turnsRun };
};

/**
 * The durable tool-loop. Correctness rests on two invariants:
 *
 * 1. **Deterministic step names.** Each LLM turn is `llm:turn:N` (`N` = the
 * loop index, replay-stable) and each tool call is `tool:NAME:CALL_ID`
 * (`CALL_ID` = the provider's stable id, itself replayed from the memoized LLM
 * step). Native `step.do` memoization then guarantees a COMPLETED step is
 * never re-run on replay — a resumed run cannot double-charge a card. A step
 * that FAILS mid-body is retried at-least-once; the tool receives its step
 * name as `idempotencyKey` to dedupe on.
 *
 * 2. **Idempotent persistence.** Every message write is keyed
 * `INSTANCE:ROLE:POSITION` and the append mutation dedupes on it, so a
 * replayed persist is a no-op — the thread never duplicates.
 *
 * Loop control derives ONLY from persisted step outputs (never fresh
 * `Date.now()`/`Math.random()` at the top level), so replays walk the same
 * step-name sequence.
 * @experimental
 */
const runAgentLoop = async (options: AgentLoopOptions): Promise<AgentRunResult> => {
    const {
        agent,
        compact,
        env,
        exportName,
        exports,
        extractEpisode,
        extractGraph,
        generate,
        instanceId,
        onTokenDelta,
        params,
        paths,
        run,
        step,
        streamGenerate,
    } = options;
    const maxTurns = agent.maxTurns ?? DEFAULT_MAX_TURNS;
    const stopConditions = normalizeStopWhen(agent.stopWhen);

    const appendMessage = toFunctionReference(paths.appendMessage);
    const approvalGrantedRef = toFunctionReference(paths.approvalGranted);
    const openSecretRef = toFunctionReference(paths.openSecretRequest);
    const settleSecretRef = toFunctionReference(paths.settleSecretRequest);
    const completeRun = toFunctionReference(paths.completeRun);
    const ensureThread = toFunctionReference(paths.ensureThread);
    const listMessages = toFunctionReference(paths.listMessages);
    const historyRef = toFunctionReference(paths.history);
    const deleteMessageRef = toFunctionReference(paths.deleteMessage);
    const patchThread = toFunctionReference(paths.patchThread);
    const setStateRef = toFunctionReference(paths.setState);
    const stateRef = toFunctionReference(paths.state);

    const persist = async (message: Record<string, unknown>): Promise<void> => {
        await run(appendMessage, { threadKey: params.threadKey, ...message });
    };

    const patchThreadByKey = async (patch: Record<string, unknown>): Promise<void> => {
        await run(patchThread, { key: params.threadKey, ...patch });
    };

    const deleteMessageByKey = async (messageKey: string): Promise<void> => {
        await run(deleteMessageRef, { messageKey, threadKey: params.threadKey });
    };

    /** The user turn that opens the run. Runs after any queue wait, so a parked run appends only once it owns the thread. */
    const persistUserTurn = async (): Promise<void> => {
        await persist({ content: params.input, messageKey: `${instanceId}:user`, role: "user" });
    };

    /**
     * Whether this run already told the thread how it ended.
     *
     * `agentCompleteRun` is an at-least-once dispatch whose caller stays the
     * thread's owner, so a completion that reaches the shard and loses its reply
     * (a dispatch timeout is a retryable 503 even when the mutation committed) is
     * re-appliable — but only with the SAME outcome. The run-level catch below
     * reads this to tell a run that failed from one that already reported its
     * outcome and then tripped on delivering it.
     */
    const completion = { dispatched: false };

    /**
     * End the run: write the terminal status and, in the same mutation, hand the
     * thread to the next queued run. Only then is the dequeued run woken — it
     * already owns the thread by that point, so there is no window in which two
     * runs believe they may append.
     */
    const finishRun = async (patch: { error?: string; status: "error" | "idle"; usage?: AgentUsage }): Promise<void> => {
        completion.dispatched = true;

        const outcome = (await run(completeRun, { instanceId, key: params.threadKey, ...patch })) as { dequeued?: string } | undefined;

        if (outcome?.dequeued !== undefined) {
            await wakeDequeuedRun({ env, exportName, exports, step }, params.threadKey, outcome.dequeued);
        }
    };

    // Synced-state closures handed to every tool ctx. They dispatch through the
    // same `run` seam the loop uses for history/persistence, so a call made from
    // inside a tool's memoized `step.do` is replay-safe (the memoized step is
    // served without re-dispatching). `getState` reads the owner-gated
    // `agentState` query (same identity/gate as `agentMessages`); `setState` is
    // an absolute REPLACE, idempotent under an at-least-once step retry.
    const getState = async (): Promise<Record<string, unknown> | undefined> =>
        (await run(stateRef, { key: params.threadKey })) as Record<string, unknown> | undefined;

    const setState = async (state: Record<string, unknown>): Promise<void> => {
        await run(setStateRef, { key: params.threadKey, state });
    };

    // Thread bootstrap + user turn. Both are idempotent by themselves (get-or-
    // create; keyed append), so they run outside step.do — a replay converges.
    // Passing `instanceId` lets the guard tell this run apart from a concurrent
    // one (a replay re-runs with the SAME id, so it is never rejected). A reject
    // throws HERE, before the try below, so a second run fails fast WITHOUT
    // touching the in-flight run's thread.
    const bootstrap = (await run(ensureThread, {
        agent: exportName,
        instanceId,
        key: params.threadKey,
        ...(agent.initialState === undefined ? {} : { initialState: agent.initialState }),
        ...(agent.onConcurrentRun === undefined ? {} : { onConcurrentRun: agent.onConcurrentRun }),
        ...(params.owner === undefined ? {} : { owner: params.owner }),
        ...(params.title === undefined ? {} : { title: params.title }),
    })) as EnsureThreadOutcome | undefined;

    // Replace policy: the thread has been taken over — terminate the run it was
    // taken from so it cannot resume and race on the shared seq counter.
    if (bootstrap?.outcome === "replaced") {
        await terminatePriorInstance({ env, exports }, exportName, bootstrap.priorInstanceId);
    }

    // Memory step: dispatch the configured retrieval action once per run and
    // inject the assembled context into every turn's prompt.
    const memoryContext = await retrieveMemoryContext(agent, params.input, params.owner, params.shardKey, paths, step, run);

    // Resolve the system prompt once per run. A dynamic `instructions` thunk is
    // pure (env + run params in, string out), so calling it at the top level is
    // replay-stable — the same context yields the same prompt on a resume.
    const instructions =
        typeof agent.instructions === "function" ? agent.instructions({ env, input: params.input, threadKey: params.threadKey }) : agent.instructions;

    const turnContext: TurnContext = {
        agent,
        agentName: exportName,
        approvalGrantedRef,
        openSecretRef,
        settleSecretRef,
        compact,
        depth: normalizeDepth(params.depth),
        env,
        exports,
        generate,
        getState,
        historyRef,
        instanceId,
        instructions,
        listMessages,
        memoryContext,
        onTokenDelta,
        owner: params.owner,
        deleteMessage: deleteMessageByKey,
        patchThread: patchThreadByKey,
        persist,
        run,
        setState,
        shardKey: params.shardKey,
        step,
        streamGenerate,
        threadKey: params.threadKey,
        tools: agent.tools ?? {},
    };

    // The running usage total derives only from memoized step outputs, so a
    // replay rebuilds it identically; a box keeps the partial visible on throw.
    const usageBox: UsageBox = { value: undefined };

    try {
        // Queue policy: when this run was parked behind the one in flight,
        // hibernate until the finishing run's completion hands us the thread — by
        // which point we already own it, so the first append lands on the shared
        // seq counter with nobody else writing to it.
        //
        // INSIDE the try on purpose: `waitForEvent` throws when its timeout
        // elapses (a wake that could never land), and outside the try that throw
        // escaped without running `finishRun` — leaving this run's queue row
        // behind forever. Five of those exhaust the depth cap and every later
        // start on the thread is refused.
        if (bootstrap?.outcome === "queued") {
            await awaitDequeue(step, params.threadKey, instanceId);
        }

        await persistUserTurn();

        const { final, stoppedByCondition, turnsRun } = await runTurns(turnContext, maxTurns, stopConditions, usageBox);
        const usagePatch = usageBox.value === undefined ? {} : { usage: usageBox.value };

        // Run-end graph extraction (owner-scoped, best-effort). No-ops unless a
        // graph memory source, an `owner`, a final answer, and the seam are all
        // present — so a semantic-only or anonymous run is byte-identical.
        await extractGraphMemoryAtRunEnd({
            agent,
            env,
            extractGraph,
            finalText: final?.text,
            input: params.input,
            instanceId,
            owner: params.owner,
            paths,
            run,
            step,
        });

        // Run-end episode recording (owner-scoped, best-effort). No-ops unless an
        // episodic memory source, an `owner`, a final answer, and the seam are all
        // present — so a non-episodic or anonymous run is byte-identical.
        await extractEpisodeAtRunEnd({
            agent,
            env,
            extractEpisode,
            finalText: final?.text,
            input: params.input,
            instanceId,
            owner: params.owner,
            paths,
            run,
            step,
            threadKey: params.threadKey,
        });

        if (final) {
            // Answer where the question was asked, before the thread goes idle:
            // a triggered run that never replies looks, from the channel it came
            // from, exactly like one that never ran.
            await deliverReply(agent, { env, params, step }, { ...final, ...usagePatch });
            await finishRun({ status: "idle", ...usagePatch });

            return { ...final, ...usagePatch };
        }

        if (stoppedByCondition) {
            // A stop condition is a deliberate end, not a failure — leave the
            // thread idle so it can continue on the next run.
            await finishRun({ status: "idle", ...usagePatch });

            return { stopped: "stopCondition", turns: turnsRun, ...usagePatch };
        }

        await finishRun({ error: `agent stopped: maxTurns (${String(maxTurns)}) reached`, status: "error", ...usagePatch });

        return { stopped: "maxTurns", turns: maxTurns, ...usagePatch };
    } catch (error) {
        // Surface the failure on the thread (observers see status:"error"),
        // then rethrow so the workflow records/retries per its policy. A failed
        // run still hands the thread on: the next queued run is waiting for THIS
        // one to end, not for it to succeed.
        //
        // Unless the run already dispatched its outcome. `agentCompleteRun` is an
        // absolute write the completing run stays the owner of, so re-completing
        // from here would overwrite the outcome the run REACHED with the failure
        // of reporting it: a run that answered, delivered its reply and committed
        // `idle` — and then lost the dispatch's reply — would land on the thread
        // as `error`, blaming the run for its transport. The replay re-dispatches
        // the same terminal write, which converges on the right one.
        if (!completion.dispatched) {
            // The failed turn was billed even though it produced no answer, so its tokens belong to this run's total.
            usageBox.value = addUsage(usageBox.value, usageOfFailedTurn(error));
            await finishFailedRun(finishRun, error, usageBox.value);
        }

        throw error;
    } finally {
        // Buffered OTLP spans leave in one export per run; this is the single
        // run-end point (every return and the rethrow above pass through it).
        await flushTelemetry(agent.telemetry);
    }
};

export type { AgentLoopOptions };
export { addUsage, compactHistory, runAgentLoop, splitForCompaction };
