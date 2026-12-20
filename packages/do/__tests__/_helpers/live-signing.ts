import { LIVE_RETENTION_SIGNATURE_HEADER, signLiveRetention } from "../../../../shared/live-retention-signature";

/** The secret a test shard holds, and the one the signing helpers below sign with (the Worker's and the shard's are the same value). */
export const LIVE_SECRET = "live-test-relay-secret";

/** A shard's `env` with the secret set. */
export const LIVE_ENV = { LUNORA_RELAY_SECRET: LIVE_SECRET };

/**
 * The request init the Worker would forward for a control `body`: a subscribe carries the signature the runtime stamps on it.
 * `secret` names another value to model a Worker that is not the shard's; `false` leaves the body unsigned.
 */
export const signedControl = async (
    body: Record<string, unknown>,
    headers: Record<string, string> = {},
    secret: false | string = LIVE_SECRET,
): Promise<RequestInit> => {
    const signature =
        secret !== false && body.action === "subscribe" && (body.retention === null || typeof body.retention === "object")
            ? await signLiveRetention(secret, {
                  connectionId: typeof body.connectionId === "string" ? body.connectionId : "",
                  retention: body.retention as never,
                  stream: String(body.stream),
                  subscriptionId: String(body.subscriptionId),
                  topic: String(body.topic),
              })
            : undefined;

    return {
        body: JSON.stringify(body),
        headers: { ...headers, ...(signature === undefined ? {} : { [LIVE_RETENTION_SIGNATURE_HEADER]: signature }) },
        method: "POST",
    };
};
