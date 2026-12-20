import { LIVE_RETENTION_SIGNATURE_HEADER, signLiveRetention } from "../../../shared/live-retention-signature";
import type { ResolvedLiveRetention } from "../../../shared/live-stream";
import { LIVE_CONTROL_PATH } from "../../../shared/live-stream";
import { siblingSecretOf } from "../../../shared/relay-signature";

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The retention a subscribe body carries, as the control route resolved it from the stream's declaration: `null` for a topic that
 * keeps nothing, or both bounds. `undefined` for anything else, which is left unsigned so the shard refuses it.
 */
const retentionOf = (value: unknown): ResolvedLiveRetention | null | undefined => {
    if (value === null) {
        // eslint-disable-next-line unicorn/no-null -- wire value: "this topic keeps nothing"
        return null;
    }

    return isRecord(value) && typeof value.maxAgeMs === "number" && typeof value.maxMessages === "number"
        ? { maxAgeMs: value.maxAgeMs, maxMessages: value.maxMessages }
        : undefined;
};

/**
 * The header that signs a live subscribe forwarded to the shard, or none for any other request.
 *
 * Only the Worker's own forward is signed, so a shard can tell a retention the Worker resolved from one a client named: a control
 * body that reaches the shard without this header, or with one that does not match, is refused there. A Worker with no
 * `LUNORA_RELAY_SECRET` sends none, and the shard answers every subscribe with a 400 that names the secret.
 */
const liveRetentionSignatureHeaders = async (env: unknown, path: string, init: { body?: string; method?: string }): Promise<Record<string, string>> => {
    const secret = siblingSecretOf(env);

    if (path !== LIVE_CONTROL_PATH || init.method !== "POST" || init.body === undefined || secret === undefined) {
        return {};
    }

    let body: unknown;

    try {
        body = JSON.parse(init.body);
    } catch {
        return {};
    }

    if (!isRecord(body) || body.action !== "subscribe") {
        return {};
    }

    const retention = retentionOf(body.retention);
    const { stream, subscriptionId, topic } = body;
    const connectionId = typeof body.connectionId === "string" ? body.connectionId : "";

    if (retention === undefined || typeof stream !== "string" || typeof subscriptionId !== "string" || typeof topic !== "string") {
        return {};
    }

    return { [LIVE_RETENTION_SIGNATURE_HEADER]: await signLiveRetention(secret, { connectionId, retention, stream, subscriptionId, topic }) };
};

export default liveRetentionSignatureHeaders;
