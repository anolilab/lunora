import { describe, expect, it, vi } from "vitest";

import { createDeployRouter } from "../src/deploy/router";

/**
 * `POST /v1/tenants/preview-auth` is an admin-token route, and for a while it
 * only said so.
 *
 * Its docblock claimed "Admin-token gated like the rest of `/v1/tenants/*`" and
 * the handler performed no check, while every sibling route did the comparison
 * inline. That made it an unauthenticated password oracle over
 * `internal.projects.verifyPreviewPassword`: anyone able to reach the control
 * plane could post a script name and a guess and read back yes or no, for any
 * protected preview on the platform, with only a rate limit in the way — and that
 * rate limit was keyed on a header the caller sets.
 *
 * These pin both halves, because a route-metadata declaration (`spec.auth`) is
 * validated for presence and enforces nothing at runtime.
 */

type ActionPort = (reference: unknown, args?: Record<string, unknown>) => Promise<unknown>;

const makeCtx = () => {
    return {
        runAction: vi.fn<ActionPort>().mockResolvedValue({}),
        runMutation: vi.fn<ActionPort>().mockResolvedValue({ ok: true }),
        runQuery: vi.fn<ActionPort>(),
    };
};

const ADMIN_TOKEN = "platform-admin-token";

const attempt = (headers: Record<string, string> = {}): Request =>
    new Request("https://control.lunora.app/v1/tenants/preview-auth", {
        body: JSON.stringify({ password: "hunter2hunter2", scriptName: "acme-app-pr-7" }),
        headers: { "cf-connecting-ip": "attacker", "content-type": "application/json", ...headers },
        method: "POST",
    });

describe("preview-auth route", () => {
    it("refuses an unauthenticated attempt without consulting the password at all", async () => {
        const ctx = makeCtx();
        const response = await createDeployRouter().fetch(attempt(), { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN, __lunoraCtx: ctx });

        expect(response.status).toBe(401);
        // The point: the oracle is never reached, so a rejected caller learns
        // nothing about the password or whether the script exists.
        expect(ctx.runMutation).not.toHaveBeenCalled();
    });

    it("refuses a wrong bearer", async () => {
        const ctx = makeCtx();
        const response = await createDeployRouter().fetch(attempt({ authorization: "Bearer not-the-token" }), {
            LUNORA_ADMIN_TOKEN: ADMIN_TOKEN,
            __lunoraCtx: ctx,
        });

        expect(response.status).toBe(401);
        expect(ctx.runMutation).not.toHaveBeenCalled();
    });

    it("fails closed when the platform has no admin token configured", async () => {
        const ctx = makeCtx();
        const response = await createDeployRouter().fetch(attempt({ authorization: "Bearer anything" }), { __lunoraCtx: ctx });

        expect(response.status).toBe(401);
        expect(ctx.runMutation).not.toHaveBeenCalled();
    });

    it("verifies the password for the platform dispatcher", async () => {
        const ctx = makeCtx();
        const response = await createDeployRouter().fetch(attempt({ authorization: `Bearer ${ADMIN_TOKEN}` }), {
            LUNORA_ADMIN_TOKEN: ADMIN_TOKEN,
            __lunoraCtx: ctx,
        });

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toStrictEqual({ ok: true });
        expect(ctx.runMutation).toHaveBeenCalledTimes(1);
    });

    it("answers a wrong password with ok false", async () => {
        const ctx = makeCtx();

        ctx.runMutation.mockResolvedValue({ ok: false });

        const response = await createDeployRouter().fetch(attempt({ authorization: `Bearer ${ADMIN_TOKEN}` }), {
            LUNORA_ADMIN_TOKEN: ADMIN_TOKEN,
            __lunoraCtx: ctx,
        });

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toStrictEqual({ ok: false });
    });

    it("answers 429 with retry-after once the project's wrong-password budget is spent", async () => {
        const ctx = makeCtx();

        ctx.runMutation.mockResolvedValue({ ok: false, retryAfter: 90_500 });

        const response = await createDeployRouter().fetch(attempt({ authorization: `Bearer ${ADMIN_TOKEN}` }), {
            LUNORA_ADMIN_TOKEN: ADMIN_TOKEN,
            __lunoraCtx: ctx,
        });

        expect(response.status).toBe(429);
        expect(response.headers.get("retry-after")).toBe("91");
    });
});

describe("preview-auth per-address throttle", () => {
    const fromClient = (clientIp: string): Request =>
        attempt({ authorization: `Bearer ${ADMIN_TOKEN}`, "cf-connecting-ip": "dispatcher", "x-lunora-client-ip": clientIp });

    const statuses = async (clientIps: string[]): Promise<number[]> => {
        const router = createDeployRouter();
        const result: number[] = [];

        for (const clientIp of clientIps) {
            // eslint-disable-next-line no-await-in-loop -- one attempt after another, so each sees the last one's spend
            const response = await router.fetch(fromClient(clientIp), { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN, __lunoraCtx: makeCtx() });

            result.push(response.status);
        }

        return result;
    };

    /** One subscriber is routinely handed a whole /64, so each address in it is not a separate client. */
    it("shares one bucket across every address in an IPv6 /64", async () => {
        const sameSlash64 = Array.from({ length: 11 }, (_, index) => `2001:db8:1:2::${(index + 1).toString(16)}`);

        await expect(statuses(sameSlash64)).resolves.toStrictEqual([...Array.from({ length: 10 }).fill(200), 429]);
    });

    it("gives addresses in different /64s their own buckets", async () => {
        const distinctSlash64s = Array.from({ length: 11 }, (_, index) => `2001:db8:1:${(index + 1).toString(16)}::1`);

        await expect(statuses(distinctSlash64s)).resolves.toStrictEqual(Array.from({ length: 11 }).fill(200));
    });
});
