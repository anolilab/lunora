import { describe, expect, it } from "vitest";

import { signWebhookBody, signWebhookDelivery, verifyWebhookDelivery } from "../../../shared/webhook-signature";
import { verifyWebhookSignature } from "../src/webhook";

/**
 * `ctx.notify.webhook` signs the body alone (`v1`); the change-export webhook sink signs the body and the identity
 * headers it deduplicates on (`v2`). A receiver of one must never accept the other's signature, or a body-only
 * signature could vouch for a cursor the sender never wrote.
 */
const secret = "format-fixture";
const nowMs = 1_800_000_000_000;
const timestamp = nowMs / 1000;
const body = '{"op":"insert"}\n';
const identity = { cursor: "9", deliveryId: "hook:s1:9", filter: undefined, shard: "s1", sink: "hook" };
const headersOf = (signature: string): Record<string, string> => {
    return {
        "x-lunora-cursor": identity.cursor,
        "x-lunora-delivery-id": identity.deliveryId,
        "x-lunora-shard": identity.shard,
        "x-lunora-signature": signature,
        "x-lunora-sink": identity.sink,
    };
};

describe("webhook signature formats", () => {
    it("verifies a notify (v1) signature only with notify's verifier", async () => {
        expect.assertions(2);

        const header = await signWebhookBody(secret, body, timestamp);

        await expect(verifyWebhookSignature(secret, body, header, { now: nowMs })).resolves.toBe(true);
        await expect(verifyWebhookDelivery(secret, body, headersOf(header), { now: nowMs })).resolves.toBe(false);
    });

    it("verifies an export delivery (v2) signature only with the delivery verifier", async () => {
        expect.assertions(2);

        const header = await signWebhookDelivery(secret, body, identity, timestamp);

        await expect(verifyWebhookDelivery(secret, body, headersOf(header), { now: nowMs })).resolves.toBe(true);
        await expect(verifyWebhookSignature(secret, body, header, { now: nowMs })).resolves.toBe(false);
    });

    it("does not let the same MAC pass under the other scheme tag", async () => {
        expect.assertions(2);

        const v1 = await signWebhookBody(secret, body, timestamp);
        const v2 = await signWebhookDelivery(secret, body, identity, timestamp);

        await expect(verifyWebhookDelivery(secret, body, headersOf(v1.replace("v1=", "v2=")), { now: nowMs })).resolves.toBe(false);
        await expect(verifyWebhookSignature(secret, body, v2.replace("v2=", "v1="), { now: nowMs })).resolves.toBe(false);
    });
});
