// eslint-disable-next-line import/no-extraneous-dependencies -- @lunora/dispatch is a devDependency on purpose: packem inlines it into this bundle, so it is not a published runtime dep
import { createDispatchRunner } from "@lunora/dispatch";

import type { AgentRunFunction } from "./types";

/**
 * Build the dispatcher the durable agent loop runs its `agents:*` function calls through. The package's own runner, not the
 * workflow's `context.run`:
 *
 * - **Identity.** `context.run` forwards none, so on an owned thread the owner-gated `agents:agentMessages` / `agentState`
 * reads come back empty. An owner-scoped run dispatches under that identity; thread writes are `asInternal` / ungated.
 * - **No dedup id (at-least-once).** `context.run` numbers calls per instance, which is replay-stable only if every
 * activation issues the same calls in the same order. Memoized `step.do` callbacks skip calls on replay, shifting the
 * counter, and the shard (keyed `(identity, mutationId)`, no function path) would answer with another call's cached
 * result. Safe because every function the loop calls is idempotent on its own key (unique `messageKey`, get-or-create,
 * instance-ownership guard, absolute writes, unique-key upserts with `Math.max`). A new dispatch must hold that too.
 * - **`fetchImpl`** is not inherited: without it `createDispatchRunner` falls back to the global, which is the wrong or a
 * missing transport on a host that injected one. The caller threads through `ctx.fetchImpl`.
 */
const resolveAgentRun = (owner: string | undefined, env: Record<string, unknown>, fetchImpl?: typeof fetch): AgentRunFunction =>
    createDispatchRunner({
        env,
        label: "@lunora/agent",
        ...(fetchImpl === undefined ? {} : { fetchImpl }),
        ...(owner === undefined ? {} : { identity: { userId: owner } }),
    });

export default resolveAgentRun;
