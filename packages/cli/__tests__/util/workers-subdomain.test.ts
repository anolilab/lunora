import { describe, expect, it, vi } from "vitest";

import { checkWorkersSubdomain } from "../../src/util/workers-subdomain";
import { HOSTILE_BODY, HOSTILE_BODY_INERT, TERMINAL_CONTROL } from "../helpers/terminal-control";

const TOKEN = "secret-token-value";
const environment = { CLOUDFLARE_ACCOUNT_ID: "acc", CLOUDFLARE_API_TOKEN: TOKEN };

const answering = (body: unknown, status = 200) => vi.fn<typeof globalThis.fetch>(async () => Response.json(body, { status }));

describe("checkWorkersSubdomain", () => {
    it("passes an account that has one", async () => {
        expect.assertions(2);

        const fetchImpl = answering({ result: { subdomain: "acme" }, success: true });

        await expect(checkWorkersSubdomain({ environment, fetch: fetchImpl })).resolves.toMatchObject({ verdict: "ok" });
        expect(fetchImpl.mock.calls[0]?.[0]).toBe("https://api.cloudflare.com/client/v4/accounts/acc/workers/subdomain");
    });

    it("strips terminal controls from the subdomain the API reports", async () => {
        expect.assertions(3);

        const check = await checkWorkersSubdomain({ environment, fetch: answering({ result: { subdomain: HOSTILE_BODY }, success: true }) });

        expect(check.verdict).toBe("ok");
        expect(check.message).not.toMatch(TERMINAL_CONTROL);
        // The plain-value control is "passes an account that has one", which keeps a clean subdomain.
        expect(check.message).toBe(`the Cloudflare account has a workers.dev subdomain (${HOSTILE_BODY_INERT}).`);
    });

    it("asks the config's account before CLOUDFLARE_ACCOUNT_ID, as wrangler does", async () => {
        expect.assertions(1);

        const fetchImpl = answering({ result: { subdomain: "acme" }, success: true });

        await checkWorkersSubdomain({ accountId: "config-acc", environment, fetch: fetchImpl });

        expect(fetchImpl.mock.calls[0]?.[0]).toBe("https://api.cloudflare.com/client/v4/accounts/config-acc/workers/subdomain");
    });

    it("reports code 10007 as missing, with the PUT that fixes it and what becomes public", async () => {
        expect.assertions(5);

        const check = await checkWorkersSubdomain({
            environment,
            fetch: answering({ errors: [{ code: 10_007, message: "no subdomain" }], result: null, success: false }, 404),
        });

        expect(check.verdict).toBe("missing");
        expect(check.fix).toContain('curl -X PUT "https://api.cloudflare.com/client/v4/accounts/acc/workers/subdomain"');
        expect(check.fix).toContain(`--data '{"subdomain":"<name>"}'`);
        expect(check.fix).toContain("becomes public");
        expect(JSON.stringify(check)).not.toContain(TOKEN);
    });

    it.each([
        ["a 401", { errors: [{ code: 10_000, message: "Authentication error" }], success: false }, 401, "HTTP 401"],
        ["a 403", { errors: [{ code: 10_000, message: "Authentication error" }], success: false }, 403, "HTTP 403"],
        // A wrong account id answers 404 too, which says nothing about a subdomain.
        ["a 404 with another code", { errors: [{ code: 7003, message: "No route for the URI" }], success: false }, 404, "HTTP 404"],
        ["malformed errors", { errors: [null], success: false }, 500, "HTTP 500"],
        ["a success without a name", { result: {}, success: true }, 200, "carried none"],
    ])("leaves %s unchecked", async (_label, body, status, reason) => {
        expect.assertions(2);

        const check = await checkWorkersSubdomain({ environment, fetch: answering(body, status) });

        expect(check.verdict).toBe("unchecked");
        expect(check.message).toContain(reason);
    });

    it("leaves a network failure unchecked and keeps the token out of the reason", async () => {
        expect.assertions(3);

        const check = await checkWorkersSubdomain({
            environment,
            // What undici says about a header value it refuses to send.
            fetch: vi.fn<typeof globalThis.fetch>(async () => {
                throw new TypeError(`Headers.append: "Bearer ${TOKEN}" is an invalid header value.`);
            }),
        });

        expect(check.verdict).toBe("unchecked");
        expect(check.message).toContain("is an invalid header value");
        expect(JSON.stringify(check)).not.toContain(TOKEN);
    });

    it.each([
        ["no token", { CLOUDFLARE_ACCOUNT_ID: "acc" }, "CLOUDFLARE_API_TOKEN is not set"],
        ["no account id", { CLOUDFLARE_API_TOKEN: TOKEN }, "no account id is set"],
    ])("makes no request with %s and says why", async (_label, credentials, reason) => {
        expect.assertions(3);

        const fetchImpl = answering({});
        const check = await checkWorkersSubdomain({ environment: credentials, fetch: fetchImpl });

        expect(check.verdict).toBe("unchecked");
        expect(check.message).toContain(`not checked: ${reason}`);
        expect(fetchImpl).not.toHaveBeenCalled();
    });
});
