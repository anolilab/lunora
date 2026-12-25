/**
 * `@lunora/agent/channels` — start a durable agent run from a verified inbound
 * webhook (Slack / GitHub / Discord), the HTTP cousin of `@lunora/agent/inbound`
 * (email). Mount `dispatchAgentChannel(...)` on an HTTP route; it verifies the
 * channel's signature over the RAW body, offers the parsed event to each agent's
 * `onInbound.map` mapper, and starts a durable run for the first agent that
 * claims it.
 *
 * SECURITY — a webhook payload is untrusted and a run dispatches privileged.
 * Trust is established ONLY by the per-channel signature check (Slack HMAC over
 * `v0:timestamp:body`, GitHub HMAC over the body, Discord Ed25519 over
 * `timestamp+body`). Slack and Discord also reject a signed timestamp more than
 * 5 minutes from now in either direction; GitHub signs no timestamp, so its
 * replays are bounded only by delivery-id dedupe. A request that fails verification is rejected `401` and
 * never reaches a mapper. Payload fields are spoofable relative to each other and
 * MUST NOT be used for trust; derive the run `owner` from the verified channel
 * identity (the workspace/installation the secret belongs to), never from an
 * arbitrary payload field. The started run has no request identity — its tools
 * run RLS-bypassed under the `owner` the mapper sets.
 */
import { LunoraError } from "@lunora/errors";
import { isDuplicateInstanceError } from "@lunora/workflow";

import { BRANCH_MARKER_REJECTION, hasBranchMarker } from "../../../shared/branch-marker";
import { fnv1a64Hex } from "../../../shared/fnv1a";
import { importHmacKey } from "../../../shared/hmac-key";
import { readBodyTextCapped } from "../../../shared/read-body-text-capped";
import { withRunShard } from "../../../shared/run-shard";
import { resolveWorkflowHandle } from "../../../shared/workflow-binding";
import resolveInboundShard from "./inbound-shard";
import type { AgentChannelRun, AgentDefinition, AgentInboundChannelKind, AgentWorkflowBindingLike, InboundChannelEvent } from "./types";

/** Max age (seconds) of a signed request before it is rejected as a replay. */
const DEFAULT_TIMESTAMP_TOLERANCE = 300;

/** Matches any non-hex character (hoisted so it isn't recompiled per call). */
const NON_HEX = /[^0-9a-f]/iu;

const encoder = new TextEncoder();

/** UTF-8 encode into a fresh `ArrayBuffer`-backed view (satisfies Web Crypto's `BufferSource`). */
const utf8 = (value: string): Uint8Array<ArrayBuffer> => new Uint8Array(encoder.encode(value));

/** Decode a hex string to bytes; throws on odd length or a non-hex digit. */
const hexToBytes = (hex: string): Uint8Array<ArrayBuffer> => {
    if (hex.length % 2 !== 0 || NON_HEX.test(hex)) {
        throw new LunoraError("BAD_REQUEST", "@lunora/agent: malformed hex signature");
    }

    const bytes = new Uint8Array(hex.length / 2);

    for (let index = 0; index < bytes.length; index += 1) {
        bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
    }

    return bytes;
};

/** Constant-time HMAC-SHA256 verify (`crypto.subtle.verify` compares internally). */
const verifyHmacSha256 = async (secret: string, message: string, signatureHex: string): Promise<boolean> => {
    try {
        // The channel secret is static and verified on every inbound request, so the key comes from the per-secret cache.
        return await crypto.subtle.verify("HMAC", await importHmacKey(secret), hexToBytes(signatureHex), utf8(message));
    } catch {
        return false;
    }
};

/** Whether `timestampSeconds` is within `tolerance` of `nowSeconds` (replay guard). */
const isFreshTimestamp = (timestampSeconds: number, nowSeconds: number, tolerance: number): boolean =>
    Number.isFinite(timestampSeconds) && Math.abs(nowSeconds - timestampSeconds) <= tolerance;

/**
 * Verify a Slack request signature (`x-slack-signature` = `v0=` + HMAC over
 * `v0:timestamp:body`), rejecting a stale timestamp to bound replay. `now` is
 * injectable for deterministic tests (defaults to the wall clock).
 * @experimental
 */
const verifySlack = async (options: {
    body: string;
    now?: number;
    signature: string | undefined;
    signingSecret: string;
    timestamp: string | undefined;
    tolerance?: number;
}): Promise<boolean> => {
    const { body, now = Date.now() / 1000, signature, signingSecret, timestamp, tolerance = DEFAULT_TIMESTAMP_TOLERANCE } = options;

    if (!signature || !timestamp || !signature.startsWith("v0=")) {
        return false;
    }

    if (!isFreshTimestamp(Number(timestamp), now, tolerance)) {
        return false;
    }

    return verifyHmacSha256(signingSecret, `v0:${timestamp}:${body}`, signature.slice("v0=".length));
};

/**
 * Verify a GitHub webhook signature (`x-hub-signature-256` = `sha256=` + HMAC over the body).
 *
 * There is no replay window: GitHub signs the body alone, with no timestamp, so
 * a captured delivery verifies indefinitely. `dispatchAgentChannel` bounds that
 * by keying the run on the SHA-256 of the signed body (see `deliveryId`), so a
 * replay dedupes to the original run — for as long as the Workflow keeps that
 * instance id.
 * @experimental
 */
const verifyGithub = async (options: { body: string; secret: string; signature: string | undefined }): Promise<boolean> => {
    const { body, secret, signature } = options;

    if (!signature?.startsWith("sha256=")) {
        return false;
    }

    return verifyHmacSha256(secret, body, signature.slice("sha256=".length));
};

/**
 * Verify a Discord interaction signature: Ed25519 over `timestamp + body`,
 * `x-signature-ed25519` (hex) against the application's `publicKey` (hex).
 * The signed `x-signature-timestamp` must be within `tolerance` seconds of
 * `now` in either direction, or a captured interaction would verify forever.
 * `now` is injectable for deterministic tests (defaults to the wall clock).
 * @experimental
 */
const verifyDiscord = async (options: {
    body: string;
    now?: number;
    publicKey: string;
    signature: string | undefined;
    timestamp: string | undefined;
    tolerance?: number;
}): Promise<boolean> => {
    const { body, now = Date.now() / 1000, publicKey, signature, timestamp, tolerance = DEFAULT_TIMESTAMP_TOLERANCE } = options;

    if (!signature || !timestamp) {
        return false;
    }

    if (!isFreshTimestamp(Number(timestamp), now, tolerance)) {
        return false;
    }

    try {
        const key = await crypto.subtle.importKey("raw", hexToBytes(publicKey), { name: "Ed25519" }, false, ["verify"]);

        return await crypto.subtle.verify({ name: "Ed25519" }, key, hexToBytes(signature), utf8(timestamp + body));
    } catch {
        return false;
    }
};

/**
 * One agent wired into the inbound channel HTTP handler.
 * @experimental
 */
interface AgentChannelTarget {
    /** The agent definition — only its `onInbound` config is read. */
    agent: Pick<AgentDefinition, "onInbound">;
    /** The agent's export key (its generated class name), resolved off `ctx.exports` or `env`. */
    className: string;
}

/**
 * The HTTP handler `dispatchAgentChannel` returns — mount it on a webhook route.
 * @experimental
 */

/**
 * A Worker `fetch`-shaped handler. The Worker `ctx` is required: on Cloudflare
 * the agent is reached as `ctx.exports.<Class>`, so a handler mounted without it
 * could never start a run (from an `httpRouter` route: `handler(c.req.raw,
 * c.env, c.executionCtx)`).
 */
type InboundChannelHandler = (request: Request, env: Record<string, unknown>, context: { exports?: unknown }) => Promise<Response>;

/** Detect the channel from the request's signature headers (route-agnostic). */
const detectChannel = (headers: Headers): AgentInboundChannelKind | undefined => {
    if (headers.has("x-slack-signature")) {
        return "slack";
    }

    if (headers.has("x-hub-signature-256")) {
        return "github";
    }

    if (headers.has("x-signature-ed25519")) {
        return "discord";
    }

    return undefined;
};

/** Resolve a channel target's verification secret from `env` (an env-var name or a resolver). */
const resolveSecret = (secret: string | ((env: Record<string, unknown>) => string | undefined), env: Record<string, unknown>): string | undefined => {
    if (typeof secret === "function") {
        return secret(env);
    }

    const value = env[secret];

    return typeof value === "string" ? value : undefined;
};

/** Verify a request's signature for the detected channel against the target's secret. */
const verifyChannel = async (channel: AgentInboundChannelKind, secret: string, headers: Headers, body: string): Promise<boolean> => {
    switch (channel) {
        case "discord": {
            return verifyDiscord({
                body,
                publicKey: secret,
                signature: headers.get("x-signature-ed25519") ?? undefined,
                timestamp: headers.get("x-signature-timestamp") ?? undefined,
            });
        }
        case "github": {
            return verifyGithub({ body, secret, signature: headers.get("x-hub-signature-256") ?? undefined });
        }
        case "slack": {
            return verifySlack({
                body,
                signature: headers.get("x-slack-signature") ?? undefined,
                signingSecret: secret,
                timestamp: headers.get("x-slack-request-timestamp") ?? undefined,
            });
        }
        default: {
            return false;
        }
    }
};

/** A Discord PING (interaction type 1) must be answered with a PONG; `undefined` when not a PING. */
const discordPongResponse = (channel: AgentInboundChannelKind, body: string): Response | undefined => {
    if (channel !== "discord") {
        return undefined;
    }

    try {
        if ((JSON.parse(body) as { type?: number }).type === 1) {
            return Response.json({ type: 1 });
        }
    } catch {
        // Not JSON — fall through; the mapper will decide.
    }

    return undefined;
};

/** The eligible targets for a channel, paired with their resolved `onInbound` config. */
type EligibleTarget = { config: NonNullable<AgentDefinition["onInbound"]>; target: AgentChannelTarget };

/** A bare `200 OK` — the provider's "delivered, do not redeliver" acknowledgement. */
const ack = (): Response => new Response(undefined, { status: 200 });

/** SHA-256 of `value` as lowercase hex. */
const sha256Hex = async (value: string): Promise<string> =>
    [...new Uint8Array(await crypto.subtle.digest("SHA-256", utf8(value)))].map((byte) => byte.toString(16).padStart(2, "0")).join("");

const parseJsonObject = (json: string): Record<string, unknown> | undefined => {
    try {
        const parsed: unknown = JSON.parse(json);

        return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : undefined;
    } catch {
        return undefined;
    }
};

/**
 * The fields of a signature-verified body: a JSON document, the JSON in a form-encoded Slack interactive `payload=`, or the
 * fields of a form-encoded Slack slash command (`team_id=T1&command=…&text=…`), which is neither JSON nor a `payload=` wrapper.
 */
const parseSignedBody = (body: string): Record<string, unknown> | undefined => {
    if (body.startsWith("payload=")) {
        // `payload=` is always present here; a value that is not JSON (`null` included) yields no object.
        return parseJsonObject(String(new URLSearchParams(body).get("payload")));
    }

    return parseJsonObject(body) ?? Object.fromEntries(new URLSearchParams(body));
};

/**
 * Whether a signed body is refused before the mapper: it must carry a JSON object. A `payload=` form wrapper is judged by its
 * payload (GitHub's form delivery, Slack's interactive payloads). Slack's other form bodies, its slash commands, are legitimate.
 */
const isMalformedBody = (channel: string, body: string): boolean => {
    if (body.startsWith("payload=")) {
        return parseSignedBody(body) === undefined;
    }

    return channel !== "slack" && parseJsonObject(body) === undefined;
};

const idString = (value: unknown): string | undefined => {
    if (typeof value === "string" && value !== "") {
        return value;
    }

    return typeof value === "number" ? String(value) : undefined;
};

/**
 * The tenant id the provider stamped on a signature-verified body: Slack `team_id`
 * (`team.id` on interactive payloads), GitHub `installation.id`, Discord `guild_id`. Only
 * this, not the event, reaches `resolveShard`: the rest of the body carries text a user
 * of that workspace wrote, and a shard derived from it would be theirs to choose.
 */
const verifiedWorkspaceId = (channel: AgentInboundChannelKind, body: string): string | undefined => {
    const parsed = parseSignedBody(body);

    if (parsed === undefined) {
        return undefined;
    }

    if (channel === "slack") {
        return idString(parsed["team_id"]) ?? idString((parsed["team"] as { id?: unknown } | undefined)?.id);
    }

    if (channel === "github") {
        return idString((parsed["installation"] as { id?: unknown } | undefined)?.id);
    }

    return idString(parsed["guild_id"]);
};

/**
 * A stable per-delivery id for idempotent dispatch, taken ONLY from signed
 * material: Slack's `event_id` / Discord's interaction `id` from the (already
 * verified) body, else the SHA-256 of the verified body itself.
 *
 * GitHub is always keyed on the body hash. Its `X-GitHub-Delivery` header is not
 * covered by the HMAC (which signs the body alone), so keying on it would let a
 * captured signed body be replayed under a fresh — or absent — header into a new
 * run each time. An honest redelivery resends the identical body, so it still
 * dedupes. The same body-hash fallback covers Slack payloads that carry no
 * `event_id` (interactive payloads, slash commands), which would otherwise start
 * a run per replay within the timestamp window.
 */
const deliveryId = async (channel: AgentInboundChannelKind, body: string): Promise<string> => {
    if (channel !== "github") {
        try {
            const parsed = JSON.parse(body) as { event_id?: unknown; id?: unknown };
            const raw = channel === "slack" ? parsed.event_id : parsed.id;

            if (typeof raw === "string" && raw !== "") {
                return raw;
            }
        } catch {
            // Not JSON (e.g. a form-encoded Slack payload) — key on the body.
        }
    }

    return sha256Hex(body);
};

/**
 * Start the run for a claimed event, idempotently. A provider redelivery maps to
 * the SAME delivery id, and Cloudflare Workflows rejects a duplicate instance id
 * — so a redelivery acks `200` (already handled) instead of starting a second
 * run. Only a *duplicate-instance* rejection is acked; any other `create()`
 * failure (service error, quota, bad binding) is rethrown so the handler returns
 * non-2xx and the provider redelivers rather than the event being lost.
 */
const startChannelRun = async (
    workflow: AgentWorkflowBindingLike,
    run: AgentChannelRun,
    delivery: { channel: AgentInboundChannelKind; id: string; shardKey: string | undefined },
): Promise<Response> => {
    const { channel, id, shardKey } = delivery;

    // `run` derives from an inbound channel webhook mapper — reject the reserved
    // workflow branch-marker key at this trust boundary before it ever reaches
    // `create()`. Thrown (not acked): a forged marker must not be reported as
    // handled, or the provider would never redeliver it once the bug is fixed.
    if (hasBranchMarker(run)) {
        throw new LunoraError("BAD_REQUEST", `@lunora/agent: inbound channel run params ${BRANCH_MARKER_REJECTION}`);
    }

    // Hash the RAW id: the hex digest is always instance-id-safe and fixed-length
    // (`<channel>-` + 16 chars, well under Cloudflare's 100-character cap) while
    // keeping the whole id significant. FNV-1a is a checksum, not a cryptographic
    // hash — the integrity of this key rests on `deliveryId` drawing only from
    // signed material, not on the digest; against ACCIDENTAL collision between
    // honest ids, 64 bits is ample.
    try {
        // The shard is the app's `resolveShard` verdict; a mapped `shardKey` is dropped.
        await workflow.create({ id: `${channel}-${fnv1a64Hex(id)}`, params: withRunShard(run, shardKey) });
    } catch (error) {
        if (isDuplicateInstanceError(error)) {
            return ack();
        }

        // A transient/config failure — NOT a redelivery. Surface it so the
        // handler answers non-2xx and the provider retries the delivery.
        throw error;
    }

    return ack();
};

/** The largest inbound webhook body read: 1 MiB, the cap the runtime puts on its own planes. Chat and git events are a few KiB. */
const MAX_CHANNEL_BODY_BYTES = 1_048_576;

/**
 * Build an HTTP handler that starts a durable agent run from a verified inbound
 * webhook. The channel is detected from the signature headers; EACH eligible
 * target is verified against ITS OWN secret before its mapper is offered the
 * event (so one app's valid signature can't trigger another app's agent), and
 * the first target that both verifies and claims starts a run on its Workflow
 * binding. Returns `401` when NO target's signature verifies, `200` on a claim
 * (or a Discord PONG), `204` when a verified event is declined by every mapper,
 * and `400` for an unrecognized webhook.
 * @experimental
 */
const dispatchAgentChannel =
    (targets: ReadonlyArray<AgentChannelTarget>): InboundChannelHandler =>
    async (request, env, context) => {
        // The signature can only be checked once the body is in hand, so the caller is still anonymous here: read it under a byte cap.
        const body = await readBodyTextCapped(request, MAX_CHANNEL_BODY_BYTES);

        if (body === null) {
            return new Response("Webhook body too large", { status: 413 });
        }

        const channel = detectChannel(request.headers);

        if (channel === undefined) {
            return new Response("Unrecognized webhook", { status: 400 });
        }

        // Only agents configured for THIS channel are eligible.
        const eligible = targets
            .map((target) => {
                return { config: target.agent.onInbound, target };
            })
            .filter((entry): entry is EligibleTarget => entry.config?.channel === channel);

        const event: InboundChannelEvent = { channel, headers: request.headers, json: (): unknown => JSON.parse(body), rawBody: body };
        let verifiedAny = false;

        for (const { config, target } of eligible) {
            const secret = resolveSecret(config.secret, env);

            // eslint-disable-next-line no-await-in-loop -- per-target signature check, ordered first-match-wins
            if (secret === undefined || !(await verifyChannel(channel, secret, request.headers, body))) {
                continue;
            }

            verifiedAny = true;

            // Discord PING → PONG, but only once the request's signature verified.
            const pong = discordPongResponse(channel, body);

            if (pong) {
                return pong;
            }

            // A signed body must carry a JSON object before the mapper sees it, or it is refused rather than routed to the default shard.
            // A `payload=` form wrapper (GitHub's form delivery, Slack's interactive payloads) is judged by its payload. Slack's other form
            // bodies, its slash commands, are legitimate fields.
            if (isMalformedBody(channel, body)) {
                return new Response("Malformed webhook body", { status: 400 });
            }

            // eslint-disable-next-line no-await-in-loop -- see above
            const run = await config.map(event);

            // A mapper returns null/undefined to decline; a run is always an object.
            if (!run) {
                continue;
            }

            const workflow = resolveWorkflowHandle<AgentWorkflowBindingLike>(env, context.exports, target.className, ["create"]);

            if (workflow === undefined) {
                throw new LunoraError(
                    "INTERNAL",
                    `@lunora/agent: no "${target.className}" on ctx.exports or env for an inbound-channel agent — run codegen/dev so wrangler.jsonc declares it`,
                );
            }

            // A throwing hook answers non-2xx, so the provider redelivers instead of the
            // event running on the default shard.
            // eslint-disable-next-line no-await-in-loop -- single dispatch then return; never iterates past the first claim
            const shardKey = await resolveInboundShard(
                config.resolveShard,
                { channel, workspaceId: verifiedWorkspaceId(channel, body) },
                "onInbound.resolveShard",
            );

            // eslint-disable-next-line no-await-in-loop -- single dispatch then return; never iterates past the first claim
            return await startChannelRun(workflow, run satisfies AgentChannelRun, { channel, id: await deliveryId(channel, body), shardKey });
        }

        // No target's secret verified ⇒ unauthenticated; a verified-but-declined event is a 204.
        return verifiedAny ? new Response(undefined, { status: 204 }) : new Response("Invalid signature", { status: 401 });
    };

export type { AgentChannelTarget, InboundChannelHandler };
export type { InboundChannelEvent } from "./types";
export { dispatchAgentChannel, verifyDiscord, verifyGithub, verifySlack };
