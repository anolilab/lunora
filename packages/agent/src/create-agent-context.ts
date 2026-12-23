// eslint-disable-next-line import/no-extraneous-dependencies -- @lunora/dispatch is a devDependency on purpose: packem inlines it into this bundle, so it is not a published runtime dep
import { createDispatchRunner } from "@lunora/dispatch";
import { LunoraError } from "@lunora/errors";

import { BRANCH_MARKER_REJECTION, hasBranchMarker } from "../../../shared/branch-marker";
import { withRunOwner, withRunShard } from "../../../shared/run-shard";
import { resolveWorkflowHandle } from "../../../shared/workflow-binding";
import { DEFAULT_AGENT_FUNCTION_PATHS, toFunctionReference } from "./paths";
import { releaseAndWake } from "./run-release";
import type { AgentBindingSpec, AgentHandle, AgentRunFunction, AgentRunInput, AgentWorkflowBindingLike } from "./types";

/**
 * Build the `ctx.agents` producer surface from the codegen-emitted spec list
 * (`LUNORA_AGENTS`), mirroring the `ctx.queues` property-access pattern: each
 * declared agent resolves by its export key (the generated class name) off the
 * invoking context's `exports` — or `env`, on a host without workflow exports —
 * lazily, so a missing agent only errors when it is actually started.
 *
 * `cancel` also needs to release the run's thread, so it dispatches the agent
 * runtime's `agentReleaseRun` mutation. Production leaves `dispatch` undefined
 * and the env-backed `createDispatchRunner` (the same runner the workflow body
 * uses — it POSTs to `/_lunora/scheduler/dispatch`) is built on demand; tests
 * inject a `dispatch` double.
 *
 * `shardKey` is the shard of the ctx this producer rides (the generated shard passes
 * its own). Every run started here carries it, so the run's tools reach the same
 * tenant's `.shardBy(...)` data the starting mutation could; absent for the default shard.
 *
 * `userId` reads the verified caller of that same ctx. It is called only when a run starts,
 * so building `ctx.agents` does not count as reading the caller (that would stop a live
 * query of the app sharing one run across subscribers). The run is owned by that caller
 * unless the server code names an owner in `run`'s options.
 * @experimental
 */
const createAgentContext = (
    env: Record<string, unknown>,
    specs: ReadonlyArray<AgentBindingSpec>,
    context: { dispatch?: AgentRunFunction; exports?: unknown; shardKey?: string; userId?: () => string | undefined } = {},
): Record<string, AgentHandle> => {
    const { dispatch, exports, shardKey, userId } = context;
    const agents: Record<string, AgentHandle> = {};
    const releaseRun = toFunctionReference(DEFAULT_AGENT_FUNCTION_PATHS.releaseRun);
    const resolveDispatch = (): AgentRunFunction => dispatch ?? createDispatchRunner({ env, label: "@lunora/agent" });

    for (const spec of specs) {
        const resolve = (): AgentWorkflowBindingLike => {
            const binding = resolveWorkflowHandle<AgentWorkflowBindingLike>(env, exports, spec.className, ["create", "get"]);

            if (binding === undefined) {
                throw new LunoraError(
                    "INTERNAL",
                    `@lunora/agent: no "${spec.className}" on ctx.exports or env for agent "${spec.exportName}" — run codegen/dev so wrangler.jsonc declares it`,
                );
            }

            return binding;
        };

        agents[spec.exportName] = {
            cancel: async (id: string) => {
                // `terminate` kills the workflow abruptly (the loop's error handler
                // never runs), so what the run held is released from here.
                const binding = resolve();
                const instance = await binding.get(id);

                await instance.terminate();

                try {
                    await releaseAndWake(binding, async () => resolveDispatch()(releaseRun, { instanceId: id }));
                } catch {
                    // `terminate` is irreversible and already done, so cancel() must not
                    // throw: a retry of it would re-terminate a dead instance. The thread
                    // stays held until the staleness reclaim in `agentEnsureThread`.
                }
            },
            // Carried from the codegen spec (`defineAgent({ publicRun: true })`).
            // Gates the public `agents:agentRun` mutation fail-closed; the
            // server-side `run(...)` below is unaffected.
            publicRun: spec.publicRun === true,
            run: async (input: Omit<AgentRunInput, "owner">, options?: { id?: string; owner?: string }) => {
                // `input` is reachable from the public `agents:agentRun` mutation
                // when `publicRun: true` — reject the reserved workflow
                // branch-marker key at this trust boundary before it ever reaches
                // `create()`.
                if (hasBranchMarker(input)) {
                    throw new LunoraError("BAD_REQUEST", `@lunora/agent: run input ${BRANCH_MARKER_REJECTION}`);
                }

                // The starting shard and caller replace caller-supplied ones: an app mutation
                // forwarding its args may hand a client's input through, and that client was
                // authorized for this shard as itself, not as the shard or owner it names.
                const named = options?.owner;
                const params = withRunShard(withRunOwner(input, named === undefined || named.length === 0 ? userId?.() : named), shardKey);
                const instance = await resolve().create({ ...(options?.id === undefined ? {} : { id: options.id }), params });

                return { id: instance.id };
            },
            sendEvent: async (id: string, event: { payload: unknown; type: string }) => {
                // Resume a run paused on a human-in-the-loop approval:
                // `agents:agentResolveApproval` reaches this handle off the
                // function-run ctx and delivers the `agent-approval` event to the
                // hibernated `waitForEvent`.
                const instance = await resolve().get(id);

                await instance.sendEvent(event);
            },
            status: async (id: string) => {
                const instance = await resolve().get(id);

                return instance.status();
            },
        };
    }

    return agents;
};

export default createAgentContext;
