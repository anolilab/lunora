/**
 * Replay-dedup ids for the function dispatches a workflow body makes.
 *
 * A `ctx.run` is an ordinary POST to the worker's dispatch endpoint; the shard
 * applies it exactly once only when it carries a `dedupId`, which rides through
 * as the replay-dedup `mutationId`. Without one the dispatch is at-least-once —
 * and a workflow is a replay machine, so "at-least-once" means a retried step
 * body charges the card twice and a body that re-runs after a `step.sleep`
 * charges it once per activation.
 *
 * An id must satisfy two properties at once:
 *
 * - **Same logical call on a replay ⇒ same id.** This is what makes the second
 * application a no-op.
 * - **Two genuinely different calls ⇒ different ids.** The shard's dedup table
 * is keyed `(identity, mutationId)` with no function path in it, and every
 * server-initiated dispatch shares the one `"system:"` identity — so a reused
 * id makes the second call return the FIRST one's cached result and never
 * execute. A collision is strictly worse than no id at all.
 *
 * The scheme is `<scope>.<n>`, `n` counting the calls made through one pinned
 * runner in order. The scope starts with the instance's {@link dedupNamespace}
 * — ids are global to the shard, so two instances must not share a namespace,
 * not even two that held the same instance id at different times — followed by
 * what part of the body is calling. Three scopes exist, and they are mutually
 * disjoint:
 *
 * - `<namespace>#body` — top-level `ctx.run` in the handler body.
 * - `<namespace>#step<i>` — `ctx.run` inside the i-th `ctx.runStep` call.
 * - that same scope suffixed `rollback` — `ctx.run` inside the step's rollback
 * handler, which must never share the forward call's ids or a refund would
 * dedup against the charge and silently never run.
 *
 * `<i>` is the ordinal of the `ctx.runStep` CALL within one execution of the
 * body, allocated synchronously before the call awaits anything — NOT the
 * native `step.count`. Two things make the ordinal the right key: it stays
 * distinct when a workflow reuses one step name (a documented loop pattern,
 * where `step.count` is the only thing separating the occurrences), and it does
 * not depend on a runtime field a host may not model.
 *
 * Stability across an in-place retry is structural, not assumed: the scope is
 * fixed before `step.do` runs and the counter is created INSIDE the callback,
 * so attempt 2 restarts at `.1` and reproduces attempt 1's ids exactly. Across
 * a body REPLAY it rests on the same determinism contract every replay already
 * assumes — the body issuing its calls in the same order. A body that branches
 * on `Date.now()` / `Math.random()` must pass its own `dedupId`, which always
 * wins over the pin.
 *
 * The quiet way to break that contract is a bare `ctx.run` inside a raw
 * `ctx.step.do(...)` callback: a replay serves the completed step from the
 * journal WITHOUT re-invoking the callback, so those calls vanish from the
 * sequence and every later call shifts DOWN a number — onto an id the previous
 * activation already committed to a different call. That is the collision case
 * above, and it is silent: the shard answers with the earlier call's cached
 * result (a history read comes back as an append's `{ seq }`) and never runs
 * the handler. Such a body must pass its own `dedupId` per call — or, when it
 * has no key that survives a replay, dispatch through its own runner and rely
 * on the called functions being idempotent (what `@lunora/agent` does).
 */
import type { ArgsOf, FunctionReference } from "../../../shared/function-reference";
import type { RunFunctionOptions, WorkflowRunFunction } from "./types";

/**
 * The per-instance prefix of every dedup id: `<workflow export name>/<instance id>@<created ms>`.
 *
 * The instance id alone is not unique. The engine scopes it to ONE workflow,
 * and callers commonly pass a business key, so `chargeOrder` and
 * `notifyCustomer` both running as `order-42` is ordinary — and with the id
 * alone their first body calls were both `order-42#body.1`, so the second
 * workflow's call was answered from the first one's cached result and its
 * handler never ran. The export name is unique per project (it derives the
 * workflow's class name) and, being an identifier, never contains `/`, so the
 * prefix splits unambiguously.
 *
 * Nor is the pair unique over time: once an instance is deleted, or its
 * retention frees the id, a new instance may be created under the same id, and
 * the shard keeps replay rows for 24 hours. Without the creation time the new
 * instance would send the old one's ids and be answered with its results. The
 * event's `timestamp` is the instance's creation time, the same on every
 * activation, so a replay still reproduces its ids. `@` is outside the
 * engine's instance-id alphabet.
 */
const dedupNamespace = (exportName: string, instanceId: string, createdAt: Date): string => `${exportName}/${instanceId}@${String(createdAt.getTime())}`;

/**
 * Wrap a runner so every call it makes carries `<scope>.<n>` as its dedup id.
 *
 * Build one per scope INSTANCE, not per scope name: the counter restarting is
 * what makes a retry reproduce the previous attempt's ids.
 *
 * A caller-supplied `dedupId` wins — the escape hatch for a non-deterministic
 * body. The counter still advances for such a call, so the surrounding calls
 * keep the positions they would have had either way.
 */
const pinDedupId = (run: WorkflowRunFunction, scope: string): WorkflowRunFunction => {
    let calls = 0;

    return <F extends FunctionReference>(function_: F, arguments_?: ArgsOf<F>, options?: RunFunctionOptions): Promise<unknown> => {
        calls += 1;

        return run(function_, arguments_, { ...options, dedupId: options?.dedupId ?? `${scope}.${String(calls)}` });
    };
};

export { dedupNamespace, pinDedupId };
