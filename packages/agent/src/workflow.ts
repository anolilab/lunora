import { v } from "@lunora/values";
import type { WorkflowDefinition } from "@lunora/workflow";
import { defineWorkflow } from "@lunora/workflow";

import { agentDefaultName } from "./naming";
import { DEFAULT_AGENT_FUNCTION_PATHS } from "./paths";
import type { otlpTelemetry as createOtlpTelemetry } from "./telemetry/otlp";
import type { AgentDefinition, AgentFunctionPaths, AgentRunInput, AgentRunResult } from "./types";

/**
 * On the Lunora platform the deploy path injects `LUNORA_OTLP_ENDPOINT` /
 * `LUNORA_OTLP_TOKEN` into every tenant. When they're present, auto-append an
 * `otlpTelemetry` integration so a deployed agent's model turns and tool calls
 * emit `gen_ai.*` generation spans to the cloud with **no app wiring** — the same
 * way `otlpSink` auto-ships RPC telemetry.
 *
 * Privacy-safe: `otlpTelemetry` records only structural metadata (model, token
 * counts) unless the app opts into `recordInputs`/`recordOutputs`. Byte-identical
 * no-op when no endpoint is set (local / self-hosted) or when the app explicitly
 * set `telemetry.isEnabled: false`.
 */
const withAutoOtlpTelemetry = (
    agent: AgentDefinition,
    env: Record<string, unknown>,
    otlpTelemetry: typeof createOtlpTelemetry,
    conversationId?: string,
): AgentDefinition => {
    const endpoint = env.LUNORA_OTLP_ENDPOINT;

    if (typeof endpoint !== "string" || endpoint === "" || agent.telemetry?.isEnabled === false) {
        return agent;
    }

    const token = typeof env.LUNORA_OTLP_TOKEN === "string" ? env.LUNORA_OTLP_TOKEN : undefined;

    // `integrations` may be a single `Telemetry`, an array, or absent — normalize
    // to an array (`[x].flat()` keeps a single value and unwraps an array).
    const existingList = [agent.telemetry?.integrations].flat().filter((integration) => integration !== undefined);

    return {
        ...agent,
        telemetry: {
            ...agent.telemetry,
            // Tag every generation span with the run's thread as its conversation
            // id (one thread = one multi-turn conversation), so the cloud groups a
            // deployed agent's turns with no app wiring. Absent → ungrouped, as before.
            integrations: [...existingList, otlpTelemetry({ conversationId, endpoint, token })],
            isEnabled: true,
        },
    };
};

// A run can start from places that never saw `AgentRunInput` (Studio, the Cloudflare
// dashboard or REST API, a channel or mail mapper, a schedule), so the loop's reads of
// `threadKey` / `input` / `owner` are only safe once the shape is checked here. `v.object`
// drops undeclared keys, which is intended: the loop reads exactly these fields, and the
// `ctx.parallel` branch marker is removed before this runs.
const replyRefSchema = v.union(
    v.object({ channel: v.literal("discord"), channelId: v.string(), messageId: v.optional(v.string()) }),
    v.object({
        channel: v.literal("email"),
        from: v.string(),
        messageId: v.string(),
        references: v.optional(v.string()),
        to: v.array(v.string()),
    }),
    v.object({
        channel: v.literal("github"),
        commentId: v.optional(v.number()),
        issueNumber: v.number(),
        owner: v.string(),
        repo: v.string(),
    }),
    v.object({ channel: v.literal("slack"), channelId: v.string(), threadTs: v.string() }),
);

const agentRunInputSchema = v.object({
    depth: v.optional(v.number()),
    input: v.string(),
    owner: v.optional(v.string()),
    replyRef: v.optional(replyRefSchema),
    shardKey: v.optional(v.string()),
    threadKey: v.string(),
    title: v.optional(v.string()),
});

/**
 * Compile a `defineAgent` definition into the workflow the generated
 * per-agent entrypoint class (`SupportAgentWorkflow` below) runs. Codegen emits, per agent:
 *
 * ```ts
 * import LunoraWorkflow from "@lunora/workflow/do";
 * import { compileAgentWorkflow } from "@lunora/agent";
 * import { support } from "../agents.js";
 *
 * export class SupportAgentWorkflow extends LunoraWorkflow<AgentRunInput, AgentRunResult> {
 *     public constructor(ctx: ConstructorParameters<typeof LunoraWorkflow>[0], env: Record<string, unknown>) {
 *         super(ctx, env, compileAgentWorkflow(support, "support"), "support");
 *     }
 * }
 * ```
 *
 * The workflow ctx supplies durability (`step.do`) and the Lunora dispatcher
 * (`run`); the loop supplies determinism (step naming + idempotent persists).
 * @experimental
 */
const compileAgentWorkflow = (
    agent: AgentDefinition,
    exportName: string,
    options?: { paths?: AgentFunctionPaths },
): WorkflowDefinition<AgentRunInput, AgentRunResult> =>
    defineWorkflow<AgentRunInput, AgentRunResult>({
        handler: async (context) => {
            // The loop, the model adapters and the AI SDK (zod included) load here, on the
            // first run, not when the Worker evaluates the generated class that wraps this.
            const [
                { runAgentLoop },
                { createAgentGenerate, createCompact, createEpisodeExtract, createGraphExtract },
                { default: resolveAgentRun },
                { otlpTelemetry },
            ] = await Promise.all([import("./agent-loop"), import("./generate"), import("./resolve-run"), import("./telemetry/otlp")]);

            // On the platform, auto-append OTLP generation telemetry from the
            // injected endpoint; local/self-hosted agents are unaffected. The run's
            // `threadKey` rides along as the conversation/session id so multi-turn
            // spans group in the cloud.
            const runtimeAgent = withAutoOtlpTelemetry(agent, context.env, otlpTelemetry, context.params.threadKey);

            return runAgentLoop({
                agent: runtimeAgent,
                // The loop gates each optional seam on the agent's config; graph and episodic extraction also need an owner.
                compact: createCompact(),
                env: context.env,
                exports: context.exports,
                exportName,
                extractGraph: createGraphExtract(),
                extractEpisode: createEpisodeExtract(),
                generate: createAgentGenerate(runtimeAgent, context.env),
                instanceId: context.event.instanceId,
                params: context.params,
                paths: options?.paths ?? DEFAULT_AGENT_FUNCTION_PATHS,
                // Not `context.run`: it forwards no identity (owner-gated reads come back empty) and its
                // replay-dedup ids shift when memoized steps skip calls. See `resolve-run.ts`.
                run: resolveAgentRun(context.params.owner, context.env, context.fetchImpl),
                step: context.step,
            });
        },
        name: agent.name ?? agentDefaultName(exportName),
        params: agentRunInputSchema,
    });

export default compileAgentWorkflow;
