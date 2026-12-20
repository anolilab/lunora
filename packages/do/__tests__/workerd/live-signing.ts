import { env } from "cloudflare:test";

import { LIVE_RETENTION_SIGNATURE_HEADER, signLiveRetention } from "../../../../shared/live-retention-signature";

/**
 * The headers the Worker would stamp on a live control `body` before it reaches a shard. The pool hands every Durable Object the
 * same `LUNORA_RELAY_SECRET` it hands the test, so the shard's check and this signature use one value. A body that is not a
 * subscribe is signed with nothing.
 */
const signLiveControl = async (body: Record<string, unknown>): Promise<Record<string, string>> => {
    if (body.action !== "subscribe") {
        return {};
    }

    const signature = await signLiveRetention(env.LUNORA_RELAY_SECRET, {
        connectionId: typeof body.connectionId === "string" ? body.connectionId : "",
        retention: body.retention as never,
        stream: String(body.stream),
        subscriptionId: String(body.subscriptionId),
        topic: String(body.topic),
    });

    return { [LIVE_RETENTION_SIGNATURE_HEADER]: signature };
};

export default signLiveControl;
