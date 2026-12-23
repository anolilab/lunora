/**
 * `@lunora/agent/inbound` — start a durable agent run from an inbound email.
 *
 * Codegen wires this onto the worker's top-level `email(message, env, ctx)`
 * handler for every agent declared with `defineAgent({ onEmail })`. Cloudflare
 * Email Routing delivers received mail here; the handler parses it (reusing
 * `@lunora/mail/inbound`), offers it to each agent's `onEmail` mapper in turn,
 * and starts a durable run for the FIRST agent whose mapper returns a run (an
 * agent that returns `null`/`undefined` declines the message). A message no
 * agent claims is dropped without error.
 *
 * SECURITY — inbound mail is untrusted and a run dispatches privileged:
 * - Cloudflare Email Routing authenticates only the _recipient_ domain, not the
 * _sender_. The envelope `from`, subject, and body are trivially spoofable, so
 * an `onEmail` mapper MUST NOT make trust/authorization decisions on
 * `email.from`. The handler below drops a message whose `From` domain is not
 * vouched for by an aligned verdict before any mapper runs; a mapper that
 * needs a stricter policy (an allow-list of sender domains, say) checks
 * `email.authentication` itself and returns `null` to decline.
 * - The started run has no request identity: its thread owner is whatever the
 * mapper puts in `AgentEmailRun.owner`, and its tools run RLS-bypassed. Derive
 * `owner` from a verified signal (a DKIM-checked address mapped to an account),
 * never blindly from the spoofable sender, and treat every mapped field as
 * attacker-controlled input.
 * - Every failure — parse, verify, or dispatch — rejects the message with a
 * fixed generic reason, so the sender's bounce never reflects internal error
 * detail. Cloudflare gives an inbound worker no way to signal "try later": an
 * uncaught throw is also permanent, just opaque, so there is nothing to gain
 * by rethrowing. This handler wires no `retain` sink, so a transient dispatch
 * failure bounces too; the two permanent failures below reject themselves so
 * their real reason reaches the server log.
 */
import type { ForwardableEmailMessageLike } from "@lunora/mail/inbound";
import { authenticatesFrom, createInboundEmailHandler, parseInboundEmail } from "@lunora/mail/inbound";

import { BRANCH_MARKER_REJECTION, hasBranchMarker } from "../../../shared/branch-marker";
import { withRunShard } from "../../../shared/run-shard";
import { resolveWorkflowHandle } from "../../../shared/workflow-binding";
import resolveInboundShard from "./inbound-shard";
import type { AgentDefinition, AgentWorkflowBindingLike } from "./types";

/**
 * One agent wired into the inbound `email()` handler.
 * @experimental
 */
interface AgentEmailTarget {
    /**
     * The agent definition — its `onEmail` mapper decides whether this agent claims
     * the message and the run to start; `resolveEmailShard` picks the run's shard.
     */
    agent: Pick<AgentDefinition, "onEmail" | "resolveEmailShard">;
    /** The agent's export key (its generated class name), resolved off `ctx.exports` or `env`. */
    className: string;
}

/**
 * Options for {@link dispatchAgentEmail}.
 * @experimental
 */
interface DispatchAgentEmailOptions {
    /**
     * Largest message, in bytes, that is parsed and offered to the agents; a bigger
     * one bounces before it is read. Default 10 MiB (see `@lunora/mail/inbound`'s
     * `createInboundEmailHandler`), since parsing holds the raw message, its decoded
     * parts and every attachment in the isolate's memory at once.
     */
    maxRawBytes?: number;

    /**
     * The `authserv-id`s whose `Authentication-Results` verdicts the sender gate
     * believes (see `@lunora/mail/inbound`'s `parseInboundEmail`). Default
     * `["mx.cloudflare.net"]`, the id Cloudflare Email Routing stamps; name your
     * own MX when mail reaches the worker any other way. A message whose topmost
     * header carries any other id reads as unauthenticated and bounces.
     */
    trustedAuthservIds?: ReadonlyArray<string>;
}

/**
 * The worker `email(message, env, ctx)` callback. Typed with `unknown`
 * parameters so it drops straight onto the generated `composed.email` slot
 * without a cast.
 * @experimental
 */
type InboundAgentEmailHandler = (message: unknown, env: unknown, context: unknown) => Promise<void>;

/**
 * Fixed reject reason handed to the sender's MTA. SECURITY: never embed internal
 * error detail here — the reason is reflected to the (untrusted) sender in the
 * bounce, so the detail is logged server-side instead.
 */
const GENERIC_REJECT_REASON = "message could not be processed";

/**
 * Bounce the message permanently, logging the real reason server-side.
 *
 * A `dispatch` that THROWS is treated as possibly-transient by
 * `@lunora/mail`'s handler: a transport error there (a shard 502, a
 * briefly-absent admin token) clears on its own, so the handler hands the
 * message to a durable `retain` sink when one is configured rather than losing a
 * legitimate email. The two failures below are not that: a missing Workflow
 * binding is a misconfigured deployment and a reserved branch-marker key is
 * malformed untrusted input, and both fail identically however often they are
 * retried. Only the dispatch implementation knows which of its own errors are
 * permanent, so it rejects those itself and returns — never throwing — so they
 * bounce instead of being queued for a retry that can never succeed.
 */
const rejectPermanently = (context: { message: { setReject: (reason: string) => void } }, detail: string): void => {
    // eslint-disable-next-line no-console -- server-side log of the real reason before bouncing with a generic, non-reflecting one
    console.error("@lunora/agent/inbound: bouncing message —", detail);

    context.message.setReject(GENERIC_REJECT_REASON);
};

/**
 * Build the inbound `email()` handler for one or more `onEmail` agents. The
 * returned callback parses the message, then walks `targets` in order and starts
 * a durable run for the first agent whose `onEmail` mapper returns a run.
 *
 * Two dispatch failures bounce the message permanently rather than retrying: a
 * missing Workflow binding (run codegen/dev so `wrangler.jsonc` declares it) and
 * a run carrying the reserved workflow branch-marker key. See
 * {@link rejectPermanently}.
 * @experimental
 */
const dispatchAgentEmail = (targets: ReadonlyArray<AgentEmailTarget>, options: DispatchAgentEmailOptions = {}): InboundAgentEmailHandler => {
    const handler = createInboundEmailHandler({
        dispatch: async (email, context) => {
            for (const target of targets) {
                const mapper = target.agent.onEmail;

                if (!mapper) {
                    continue;
                }

                // Mappers are evaluated in order and the first non-null one wins, so
                // the awaits are intentionally sequential (not a parallelizable fan-out
                // — a later mapper must not run once one has claimed the message).
                // eslint-disable-next-line no-await-in-loop -- ordered first-match-wins routing; see comment above
                const run = await mapper(email);

                // A mapper returns null/undefined to decline the message — let a
                // later agent claim it (or drop it if none does).
                if (run === null || run === undefined) {
                    continue;
                }

                const binding = resolveWorkflowHandle<AgentWorkflowBindingLike>(
                    context.env,
                    (context.ctx as { exports?: unknown } | undefined)?.exports,
                    target.className,
                    ["create"],
                );

                if (binding === undefined) {
                    rejectPermanently(
                        context,
                        `@lunora/agent: no "${target.className}" on ctx.exports or env for an inbound agent — run codegen/dev so wrangler.jsonc declares it`,
                    );

                    return;
                }

                // `run` is built by an app-authored `onEmail` mapper from a fully
                // untrusted inbound email — reject the reserved workflow
                // branch-marker key at this trust boundary before it ever reaches
                // `create()`.
                if (hasBranchMarker(run)) {
                    rejectPermanently(context, `@lunora/agent: inbound run params ${BRANCH_MARKER_REJECTION}`);

                    return;
                }

                // The run's shard comes from the app's hook alone; a `shardKey` the mapper
                // copied out of the email is dropped. The hook keys on the envelope
                // recipient Email Routing delivered to, not the sender-written `To:`
                // header. A throwing hook fails the delivery, which the mail handler may
                // retain and retry.
                // eslint-disable-next-line no-await-in-loop -- single dispatch then `return`; never iterates past the first claim
                const shardKey = await resolveInboundShard(target.agent.resolveEmailShard, { email, envelopeTo: context.message.to }, "resolveEmailShard");

                // eslint-disable-next-line no-await-in-loop -- single dispatch then `return`; never iterates past the first claim
                await binding.create({ params: withRunShard(run, shardKey) });

                return;
            }
        },
        maxRawBytes: options.maxRawBytes,
        parse: async (raw) => parseInboundEmail(raw, { trustedAuthservIds: options.trustedAuthservIds }),
        // SECURITY: fails closed BEFORE any mapper sees the message, because a
        // claimed message starts a durable run whose tools execute RLS-bypassed.
        // Cloudflare Email Routing authenticates the recipient domain, never the
        // sender, so `from`/subject/body are attacker-chosen.
        //
        // `authenticatesFrom` is `@lunora/mail`'s single implementation of the
        // rule (it owns `InboundAuthResult`, so it owns what counts as an aligned
        // pass) — deliberately NOT re-derived here. This predicate was hand-rolled
        // in three places and one copy dropped the alignment half, accepting any
        // passing clause whatever domain it vouched for; there is now one to get
        // wrong. See its docblock for why alignment and "every clause" are both
        // load-bearing.
        //
        // The verdicts it reads come only from a topmost `Authentication-Results`
        // header whose authserv-id is trusted (`parse` above), so a header the
        // sender wrote under its own id vouches for nothing. One written under the
        // trusted id is stopped only by the receiving host stamping its own header
        // on top, as Cloudflare Email Routing does.
        //
        // The header above tells mappers not to trust `email.from`. That is
        // advice each mapper has to remember; this is the guard every agent
        // routes through, so a mapper that forgets is not the only thing
        // standing between a forged sender and a privileged run.
        verify: authenticatesFrom,
    });

    // `createInboundEmailHandler` types `message` as `ForwardableEmailMessageLike`;
    // the generated `composed.email` slot passes it as `unknown`. Re-widen the
    // parameters here so the handler is assignable without a cast at the call site.
    return async (message, env, context) => handler(message as ForwardableEmailMessageLike, env as Record<string, unknown>, context);
};

export { dispatchAgentEmail };
export type { AgentEmailTarget, DispatchAgentEmailOptions, InboundAgentEmailHandler };
