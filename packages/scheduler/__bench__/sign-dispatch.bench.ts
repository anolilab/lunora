import { describe, test } from "vitest";

import { toBase64Url } from "../../../shared/base64";
import { signCanonical } from "../../../shared/hmac-url";
import { schedulerDispatchCanonical } from "../../../shared/scheduler-dispatch";
import { batchedAsync } from "../../../tools/bench-batch";

/*
 * Every alarm-fired dispatch HMAC-signs `schedulerDispatchCanonical` (the timestamp, the
 * forwarded `x-lunora-userid` and `x-lunora-identity` headers, and the JSON body) with
 * LUNORA_SCHEDULER_SECRET.
 *
 * old — `crypto.subtle.importKey` on every dispatch, then `sign` and the base64url encode.
 * new — `shared/hmac-url`'s `signCanonical`, which memoizes the imported key per secret.
 *
 * Every bench runs its call {@link CALLS} times per sample (`tools/bench-batch.ts` says why).
 */

const CALLS = 100;

const secret = "s".repeat(32);
const body = JSON.stringify({ args: { orderId: "o_123", total: 42 }, functionPath: "orders:charge", id: "job_abc", scheduledFor: Date.now() });
const encoder = new TextEncoder();

describe("SchedulerDO.signDispatch", () => {
    test(`import key per dispatch (old) ×${String(CALLS)}`, async ({ bench }) => {
        await bench(
            `import key per dispatch (old) ×${String(CALLS)}`,
            batchedAsync(CALLS, async () => {
                const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { hash: "SHA-256", name: "HMAC" }, false, ["sign"]);

                toBase64Url(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(body))));
            }),
        ).run();
    });

    test(`memoized key via signCanonical (new) ×${String(CALLS)}`, async ({ bench }) => {
        await bench(
            `memoized key via signCanonical (new) ×${String(CALLS)}`,
            batchedAsync(CALLS, async () => {
                await signCanonical(secret, schedulerDispatchCanonical({ body, timestamp: 1_700_000_000_000 }));
            }),
        ).run();
    });
});
