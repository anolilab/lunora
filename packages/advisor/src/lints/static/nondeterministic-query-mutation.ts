import emit from "../../finding";
import type { Lint } from "../../types";

/**
 * The fix depends on the call. `Date.now()` and `new Date()` read `ctx.now`, which
 * is captured when a run begins. A replay of the run captures it again, so a value
 * that must survive a replay still belongs in an argument. In a mutation,
 * `crypto.randomUUID()` can use `ctx.newId()`, which reproduces its ids on a replay
 * of the same call. Those ids are derived, not random, so a token or secret keeps
 * `crypto.randomUUID()`. Anything else needs an action.
 */
const remedyFor = (callee: string, exportName: string, kind: "query" | "mutation"): string => {
    if (callee === "Date.now" || callee === "new Date") {
        return "Read the time through `ctx.now` instead: it is captured once when this run begins. A replay of the run captures it again, so a value that must survive a replay should come in as an argument.";
    }

    if (callee === "crypto.randomUUID" && kind === "mutation") {
        return "Use `ctx.newId()` instead: a replay of the same call reproduces its ids. The ids are derived, not random, so a token or secret keeps `crypto.randomUUID()`.";
    }

    if (callee === "Math.random" && kind === "mutation") {
        return "Use `ctx.random()` instead: a replay of a keyed mutation reproduces its values; an unkeyed call draws `Math.random()`. The values are derived, not random, so a token or secret keeps `crypto.getRandomValues`.";
    }

    return kind === "query"
        ? "Compute it in an `action` and pass the value in as an argument. The query then reads a fixed input, so a re-run with the same arguments returns the same result."
        : `No action needed unless \`${exportName}\` is invoked from a workflow step or queue consumer that can itself replay.`;
};

/**
 * Flags a non-deterministic API call inside a `query(...)` or `mutation(...)`
 * handler body.
 *
 * A `query` can run more than once for one logical read (a live subscription
 * re-runs it on a table change), so its value can flicker: WARN. A `mutation`
 * runs at most once per logical write here (a replayed idempotency key returns
 * the cached result, an OCC conflict throws to the caller): INFO, kept because a
 * replaying workflow step or queue consumer can dispatch it again. See
 * "Determinism: what actually replays" in the `@lunora/server` docs.
 *
 * This lint runs when the codegen feeder has supplied call evidence
 * (`context.nondeterministicCalls` present); a runtime caller with no evidence
 * flags nothing rather than raising false alarms. The feeder records calls only
 * inside `query`/`mutation` handlers, so `action(...)` bodies never reach here.
 */
const nondeterministicQueryMutation: Lint = {
    categories: ["SCHEMA"],
    description:
        "A `query`/`mutation` handler calls a non-deterministic API (`Date.now`, `Math.random`, `crypto.randomUUID`, `crypto.getRandomValues`, or `fetch`). A `query` may be re-run by a live subscription, so non-determinism there can flicker between evaluations (WARN). An ordinary `mutation` handler does not replay on this runtime — it runs at most once per logical write — so this is informational there (INFO) unless the mutation is itself invoked from a workflow step or queue consumer that can replay. For `Date.now()`, read the time through `ctx.now` instead: it is the instant the handler began, captured once, so it is stable across re-evaluations and replays.",
    facing: "EXTERNAL",
    level: "WARN",
    name: "nondeterministic_query_mutation",
    remediation:
        "For `Date.now()`: use `ctx.now` in the query or mutation handler. It is the wall-clock instant (epoch ms) the handler began. A re-evaluation or a replay captures it again, so a value that must stay fixed belongs in an argument. For other non-deterministic calls in a `query`: move them into an `action(...)` (which runs once and may use ambient APIs), then pass the computed value into the mutation as an argument, or accept that the value may differ across re-evaluations. For an ordinary `mutation`: no action needed — the handler runs at most once per logical write on this runtime. If the mutation is dispatched from inside a workflow step or queue consumer, treat it like an action value instead, since the surrounding step/consumer can replay.",
    run: (context) => {
        // No call evidence supplied → nothing to assert (mirrors auth_api_call_without_headers).
        if (context.nondeterministicCalls === undefined) {
            return [];
        }

        const findings = [];

        for (const call of context.nondeterministicCalls) {
            const baseKey = `${call.file}:${call.line.toString()}:${call.callee}`;
            const metadata = { callee: call.callee, exportName: call.exportName, file: call.file, kind: call.kind, line: call.line };

            if (call.kind === "mutation") {
                findings.push(
                    emit(nondeterministicQueryMutation, {
                        cacheKey: `nondeterministic_query_mutation:${baseKey}`,
                        detail: `\`${call.callee}(…)\` in ${call.exportName} (${call.file}:${call.line.toString()}) runs inside a mutation handler. Ordinary mutations don't replay on this runtime (idempotency dedup returns a cached result rather than re-running the handler, and an OCC conflict throws to the caller instead of retrying internally), so this is informational. ${remedyFor(call.callee, call.exportName, "mutation")}`,
                        facing: "INTERNAL",
                        level: "INFO",
                        metadata,
                    }),
                );

                continue;
            }

            findings.push(
                emit(nondeterministicQueryMutation, {
                    cacheKey: `nondeterministic_query_mutation:${baseKey}`,
                    detail: `\`${call.callee}(…)\` in ${call.exportName} (${call.file}:${call.line.toString()}) runs inside a query handler — a live subscription may re-run this query, so the result can differ between evaluations. ${remedyFor(call.callee, call.exportName, "query")}`,
                    metadata,
                }),
            );
        }

        return findings;
    },
    source: "static",
    title: "Non-deterministic call in query/mutation handler",
};

export default nondeterministicQueryMutation;
