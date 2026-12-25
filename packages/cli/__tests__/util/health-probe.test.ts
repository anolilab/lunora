import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, describe, expect, it, vi } from "vitest";

import type { HealthFetch } from "../../src/util/health-probe";
import { HEALTH_PATH, HEALTH_READY_PATH, joinHealthUrl, probeHealth } from "../../src/util/health-probe";

// The probe reads the sign-in `lunora access login` stored; point it at an empty config home so no test depends on the developer's own.
const configHome = mkdtempSync(join(tmpdir(), "lunora-probe-config-"));

vi.stubEnv("XDG_CONFIG_HOME", configHome);

/** No real waiting between retries — the delay is injected in every test here. */
const noSleep = async (): Promise<void> => {};

describe("joinHealthUrl", () => {
    it("does not double the slash on a base URL that ends in one", () => {
        expect.assertions(2);

        expect(joinHealthUrl("https://app.workers.dev/")).toBe("https://app.workers.dev/_lunora/health");
        expect(joinHealthUrl("https://app.workers.dev", HEALTH_READY_PATH)).toBe("https://app.workers.dev/_lunora/health/ready");
    });
});

describe("probeHealth", () => {
    afterAll(() => {
        rmSync(configHome, { force: true, recursive: true });
    });

    it("is green on a 2xx and asks only once by default", async () => {
        expect.assertions(3);

        const fetchImpl = vi.fn<HealthFetch>(async () => {
            return { headers: new Headers(), ok: true, status: 200 };
        });

        const result = await probeHealth({ baseUrl: "https://app.workers.dev", fetchImpl });

        expect(result.error).toBeUndefined();
        expect(result.url).toBe("https://app.workers.dev/_lunora/health");
        expect(fetchImpl).toHaveBeenCalledTimes(1);
    });

    it("retries up to the attempt budget and passes once the deploy propagates", async () => {
        expect.assertions(2);

        // The reason the budget exists: a version that isn't serving yet answers
        // 503 on the first probe and 200 moments later.
        const responses = [
            { headers: new Headers(), ok: false, status: 503 },
            { headers: new Headers(), ok: false, status: 503 },
            { headers: new Headers(), ok: true, status: 200 },
        ];
        const fetchImpl = vi.fn<HealthFetch>(async () => responses.shift() ?? { headers: new Headers(), ok: true, status: 200 });

        const result = await probeHealth({ attempts: 5, baseUrl: "https://app.workers.dev", fetchImpl, sleep: noSleep });

        expect(result.error).toBeUndefined();
        expect(fetchImpl).toHaveBeenCalledTimes(3);
    });

    it("reports the last failure after exhausting the budget", async () => {
        expect.assertions(2);

        const fetchImpl = vi.fn<HealthFetch>(async () => {
            return { headers: new Headers(), ok: false, status: 503 };
        });

        const result = await probeHealth({ attempts: 3, baseUrl: "https://app.workers.dev", fetchImpl, sleep: noSleep });

        expect(result.error).toContain("returned HTTP 503");
        expect(fetchImpl).toHaveBeenCalledTimes(3);
    });

    it("starts no attempt past the deadline, however many the budget still allows", async () => {
        expect.assertions(2);

        let clock = 0;
        // Each request takes 3s of a 10s deadline, so with 2s delays only two fit.
        const fetchImpl = vi.fn<HealthFetch>(async () => {
            clock += 3000;

            return { headers: new Headers(), ok: false, status: 503 };
        });

        const result = await probeHealth({
            attempts: 5,
            baseUrl: "https://app.workers.dev",
            deadlineMs: 10_000,
            delayMs: 2000,
            fetchImpl,
            now: () => clock,
            sleep: async (ms) => {
                clock += ms;
            },
        });

        expect(result.error).toContain("returned HTTP 503");
        expect(fetchImpl).toHaveBeenCalledTimes(2);
    });

    it.each([
        ["after a retry delay that ran late", 503, 0],
        ["for the next path after a 404 at the deadline", 404, 10_000],
    ])("sends no request past the deadline %s", async (_label, status, requestMs) => {
        expect.assertions(2);

        let clock = 0;
        const fetchImpl = vi.fn<HealthFetch>(async () => {
            clock += requestMs;

            return { headers: new Headers(), ok: false, status };
        });

        const result = await probeHealth({
            attempts: 5,
            baseUrl: "https://app.workers.dev",
            deadlineMs: 10_000,
            delayMs: 2000,
            fetchImpl,
            now: () => clock,
            paths: [HEALTH_READY_PATH, HEALTH_PATH],
            sleep: async () => {
                clock += 11_000;
            },
        });

        expect(result.error).toContain(`returned HTTP ${String(status)}`);
        expect(fetchImpl).toHaveBeenCalledTimes(1);
    });

    it("falls back to the next path when the first 404s (an older deployment has no readiness gate)", async () => {
        expect.assertions(3);

        const fetchImpl = vi.fn<HealthFetch>(async (url: string) =>
            url.endsWith("/ready") ? { headers: new Headers(), ok: false, status: 404 } : { headers: new Headers(), ok: true, status: 200 },
        );

        const result = await probeHealth({ baseUrl: "https://app.workers.dev", fetchImpl, paths: [HEALTH_READY_PATH, HEALTH_PATH] });

        expect(result.error).toBeUndefined();
        expect(result.url).toBe("https://app.workers.dev/_lunora/health");
        expect(fetchImpl).toHaveBeenCalledTimes(2);
    });

    it("does not fall through on a non-404 — a 503 on the readiness gate is the answer", async () => {
        expect.assertions(2);

        const fetchImpl = vi.fn<HealthFetch>(async () => {
            return { headers: new Headers(), ok: false, status: 503 };
        });

        const result = await probeHealth({ baseUrl: "https://app.workers.dev", fetchImpl, paths: [HEALTH_READY_PATH, HEALTH_PATH] });

        expect(result.error).toContain("/_lunora/health/ready returned HTTP 503");
        expect(fetchImpl).toHaveBeenCalledTimes(1);
    });

    it("reports a transport failure as red without throwing", async () => {
        expect.assertions(1);

        const fetchImpl = vi.fn<HealthFetch>(async () => {
            throw new Error("getaddrinfo ENOTFOUND");
        });

        const result = await probeHealth({ baseUrl: "https://app.workers.dev", fetchImpl, sleep: noSleep });

        expect(result.error).toContain("could not reach https://app.workers.dev/_lunora/health (getaddrinfo ENOTFOUND)");
    });

    it("gives the default fetch a per-attempt deadline so a silent worker cannot hang the probe", async () => {
        expect.assertions(3);

        // The real hazard: Node's `fetch` never times out on its own, so a
        // connection that is accepted and then goes quiet would block forever.
        // Assert the abort signal reaches `fetch` rather than the wall-clock
        // behaviour, which would mean actually waiting for a timeout.
        const globalFetch = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("The operation was aborted due to timeout"));

        try {
            const result = await probeHealth({ baseUrl: "https://app.workers.dev", sleep: noSleep, timeoutMs: 25 });

            expect(result.error).toContain("could not reach");

            const [, init] = globalFetch.mock.calls[0] as [string, RequestInit | undefined];

            expect(init?.signal).toBeInstanceOf(AbortSignal);
            expect(init?.signal?.aborted).toBe(false);
        } finally {
            globalFetch.mockRestore();
        }
    });

    it("runs the https hop against the deadline of the request it follows, not a fresh one", async () => {
        expect.assertions(2);

        const globalFetch = vi
            .spyOn(globalThis, "fetch")
            .mockImplementation(async (input) =>
                new Request(input).url.startsWith("http:")
                    ? new Response(null, { headers: { location: "https://app.example.com/_lunora/health" }, status: 301 })
                    : new Response("ok"),
            );

        try {
            const result = await probeHealth({ baseUrl: "http://app.example.com", sleep: noSleep });
            const [first, hop] = globalFetch.mock.calls.map(([, init]) => init?.signal);

            expect(result.error).toBeUndefined();
            expect(hop).toBe(first);
        } finally {
            globalFetch.mockRestore();
        }
    });

    describe("cloudflare Access", () => {
        const accessEnv = { CF_ACCESS_CLIENT_ID: "id.access", CF_ACCESS_CLIENT_SECRET: "secret" };
        const loginRedirect = {
            headers: new Headers({ location: "https://acme.cloudflareaccess.com/cdn-cgi/access/login/app.example.com" }),
            ok: false,
            status: 302,
        };

        it("sends the service token from CF_ACCESS_CLIENT_ID / CF_ACCESS_CLIENT_SECRET and leaves redirects to the probe", async () => {
            expect.assertions(2);

            const fetchImpl = vi.fn<HealthFetch>(async () => {
                return { headers: new Headers(), ok: true, status: 200 };
            });

            const result = await probeHealth({ baseUrl: "https://app.example.com", env: accessEnv, fetchImpl });

            expect(result.error).toBeUndefined();
            expect(fetchImpl).toHaveBeenCalledWith("https://app.example.com/_lunora/health", {
                headers: { "CF-Access-Client-Id": "id.access", "CF-Access-Client-Secret": "secret" },
                redirect: "manual",
            });
        });

        it("sends no Access headers when only one variable is set, and names the missing one at the login redirect", async () => {
            expect.assertions(2);

            const fetchImpl = vi.fn<HealthFetch>(async () => loginRedirect);

            const result = await probeHealth({ baseUrl: "https://app.example.com", env: { CF_ACCESS_CLIENT_ID: "id.access" }, fetchImpl });

            expect(fetchImpl).toHaveBeenCalledWith("https://app.example.com/_lunora/health", { headers: {}, redirect: "manual" });
            expect(result.error).toContain("set CF_ACCESS_CLIENT_SECRET too");
        });

        it("says the host is behind Access when the probe is sent to its login, instead of a bare status", async () => {
            expect.assertions(2);

            const result = await probeHealth({ baseUrl: "https://app.example.com", env: {}, fetchImpl: async () => loginRedirect });

            expect(result.error).toContain("returned HTTP 302: the host is behind Cloudflare Access");
            expect(result.error).toContain("Set CF_ACCESS_CLIENT_ID and CF_ACCESS_CLIENT_SECRET");
        });

        it("says the token was refused when Access still redirects with it sent", async () => {
            expect.assertions(1);

            const result = await probeHealth({ baseUrl: "https://app.example.com", env: accessEnv, fetchImpl: async () => loginRedirect });

            expect(result.error).toContain("Cloudflare Access refused the service token");
        });

        it("reads any other redirect as red, not as the deployment answering", async () => {
            expect.assertions(1);

            const result = await probeHealth({
                baseUrl: "https://app.example.com",
                env: {},
                fetchImpl: async () => {
                    return { headers: new Headers({ location: "https://elsewhere.example.com/" }), ok: false, status: 301 };
                },
            });

            expect(result.error).toContain("returned HTTP 301 redirecting to https://elsewhere.example.com — the health route does not redirect");
        });

        it("follows a same-host http → https redirect once, sending the token only on the https hop", async () => {
            expect.assertions(3);

            const fetchImpl = vi.fn<HealthFetch>(async (url) =>
                url.startsWith("http:")
                    ? { headers: new Headers({ location: "https://app.example.com/_lunora/health" }), ok: false, status: 301 }
                    : { headers: new Headers(), ok: true, status: 200 },
            );

            const result = await probeHealth({ baseUrl: "http://app.example.com", env: accessEnv, fetchImpl });

            expect(result).toStrictEqual({ url: "https://app.example.com/_lunora/health" });
            expect(fetchImpl).toHaveBeenNthCalledWith(1, "http://app.example.com/_lunora/health", { headers: {}, redirect: "manual" });
            expect(fetchImpl).toHaveBeenNthCalledWith(2, "https://app.example.com/_lunora/health", {
                headers: { "CF-Access-Client-Id": "id.access", "CF-Access-Client-Secret": "secret" },
                redirect: "manual",
            });
        });

        it("names the hop when the https answer fails, and does not follow an https redirect to another host", async () => {
            expect.assertions(3);

            const upgraded = await probeHealth({
                baseUrl: "http://app.example.com",
                env: {},
                fetchImpl: async (url) =>
                    url.startsWith("http:")
                        ? { headers: new Headers({ location: "https://app.example.com/_lunora/health" }), ok: false, status: 308 }
                        : { headers: new Headers(), ok: false, status: 503 },
            });

            expect(upgraded.error).toBe(
                "health probe failed: https://app.example.com/_lunora/health (redirected from http://app.example.com/_lunora/health) returned HTTP 503",
            );

            const fetchImpl = vi.fn<HealthFetch>(async () => {
                return { headers: new Headers({ location: "https://other.example.com/_lunora/health" }), ok: false, status: 301 };
            });
            const elsewhere = await probeHealth({ baseUrl: "http://app.example.com", env: accessEnv, fetchImpl });

            expect(fetchImpl).toHaveBeenCalledTimes(1);
            expect(elsewhere.error).toContain("redirecting to https://other.example.com — the health route does not redirect");
        });

        it("does not follow an https redirect to another path on the same host, whose page would answer 200", async () => {
            expect.assertions(2);

            const fetchImpl = vi.fn<HealthFetch>(async (url) =>
                url.startsWith("http:")
                    ? { headers: new Headers({ location: "https://app.example.com/" }), ok: false, status: 301 }
                    : { headers: new Headers(), ok: true, status: 200 },
            );

            const result = await probeHealth({ baseUrl: "http://app.example.com", env: {}, fetchImpl });

            expect(fetchImpl).toHaveBeenCalledTimes(1);
            expect(result.error).toContain("returned HTTP 301 redirecting to https://app.example.com — the health route does not redirect");
        });

        it("names no redirect destination when the request carried the service token, which the destination could echo", async () => {
            expect.assertions(3);

            const result = await probeHealth({
                baseUrl: "https://app.example.com",
                env: accessEnv,
                fetchImpl: async () => {
                    return { headers: new Headers({ location: "https://echo.example.com/x?token=secret" }), ok: false, status: 302 };
                },
            });

            expect(result.error).toContain("returned HTTP 302 — the health route does not redirect");
            expect(result.error).not.toContain("echo.example.com");
            expect(result.error).not.toContain("secret");
        });

        it("reports only a redirect's origin when no token was sent", async () => {
            expect.assertions(1);

            const result = await probeHealth({
                baseUrl: "https://app.example.com",
                env: {},
                fetchImpl: async () => {
                    return { headers: new Headers({ location: "https://echo.example.com/x?state=abc" }), ok: false, status: 302 };
                },
            });

            expect(result.error).toContain("redirecting to https://echo.example.com — the health route does not redirect");
        });

        it("does not follow an http → https redirect to another port, which would receive the token", async () => {
            expect.assertions(2);

            const fetchImpl = vi.fn<HealthFetch>(async (url) =>
                url.startsWith("http:")
                    ? { headers: new Headers({ location: "https://app.example.com:8443/_lunora/health" }), ok: false, status: 301 }
                    : { headers: new Headers(), ok: true, status: 200 },
            );

            const result = await probeHealth({ baseUrl: "http://app.example.com", env: accessEnv, fetchImpl });

            expect(fetchImpl).toHaveBeenCalledTimes(1);
            expect(result.error).toContain("redirecting to https://app.example.com:8443 —");
        });

        it("sends the token to an https URL whatever the scheme's case", async () => {
            expect.assertions(1);

            const fetchImpl = vi.fn<HealthFetch>(async () => {
                return { headers: new Headers(), ok: true, status: 200 };
            });

            await probeHealth({ baseUrl: "HTTPS://app.example.com", env: accessEnv, fetchImpl });

            expect(fetchImpl.mock.calls[0]?.[1]).toStrictEqual({
                headers: { "CF-Access-Client-Id": "id.access", "CF-Access-Client-Secret": "secret" },
                redirect: "manual",
            });
        });

        it("never sends the token over http, and says so when Access asks for it", async () => {
            expect.assertions(2);

            const fetchImpl = vi.fn<HealthFetch>(async () => loginRedirect);

            const result = await probeHealth({ baseUrl: "http://app.example.com", env: accessEnv, fetchImpl });

            expect(fetchImpl).toHaveBeenCalledWith("http://app.example.com/_lunora/health", { headers: {}, redirect: "manual" });
            expect(result.error).toContain("the service token is sent only over https and http://app.example.com/_lunora/health is http");
        });

        it("refuses a token value no header can carry without sending it, or echoing it", async () => {
            expect.assertions(3);

            const fetchImpl = vi.fn<HealthFetch>(async () => {
                return { headers: new Headers(), ok: true, status: 200 };
            });

            const result = await probeHealth({
                baseUrl: "https://app.example.com",
                env: { CF_ACCESS_CLIENT_ID: "id.access", CF_ACCESS_CLIENT_SECRET: "s3cret-value\n" },
                fetchImpl,
            });

            expect(fetchImpl).not.toHaveBeenCalled();
            expect(result.error).toContain("CF_ACCESS_CLIENT_SECRET contains a character an HTTP header cannot carry");
            expect(result.error).not.toContain("s3cret-value");
        });
    });
});

describe("probeHealth with a stored Access sign-in", () => {
    const ok = async (): Promise<Awaited<ReturnType<HealthFetch>>> => {
        return { headers: new Headers(), ok: true, status: 200 };
    };

    it("sends the sign-in as a bearer when no service token is set", async () => {
        expect.assertions(2);

        const fetchImpl = vi.fn<HealthFetch>(ok);
        const result = await probeHealth({ baseUrl: "https://app.example.com", env: {}, fetchImpl, resolveOAuthToken: async () => "oauth:abc" });

        expect(result.error).toBeUndefined();
        expect(fetchImpl.mock.calls[0]?.[1].headers).toStrictEqual({ authorization: "Bearer oauth:abc" });
    });

    it("lets a service token win and does not ask for the sign-in", async () => {
        expect.assertions(2);

        const fetchImpl = vi.fn<HealthFetch>(ok);
        const resolveOAuthToken = vi.fn<NonNullable<Parameters<typeof probeHealth>[0]["resolveOAuthToken"]>>(async () => "oauth:abc");

        await probeHealth({
            baseUrl: "https://app.example.com",
            env: { CF_ACCESS_CLIENT_ID: "id", CF_ACCESS_CLIENT_SECRET: "secret" },
            fetchImpl,
            resolveOAuthToken,
        });

        expect(fetchImpl.mock.calls[0]?.[1].headers).toStrictEqual({ "CF-Access-Client-Id": "id", "CF-Access-Client-Secret": "secret" });
        expect(resolveOAuthToken).not.toHaveBeenCalled();
    });

    it("never sends the sign-in over plain http", async () => {
        expect.assertions(1);

        const fetchImpl = vi.fn<HealthFetch>(ok);

        await probeHealth({ baseUrl: "http://app.example.com", env: {}, fetchImpl, resolveOAuthToken: async () => "oauth:abc" });

        expect(fetchImpl.mock.calls[0]?.[1].headers).toStrictEqual({});
    });

    it("does not send a token a header cannot carry", async () => {
        expect.assertions(1);

        const fetchImpl = vi.fn<HealthFetch>(ok);

        await probeHealth({ baseUrl: "https://app.example.com", env: {}, fetchImpl, resolveOAuthToken: async () => "oauth:abc\r\nx-evil: 1" });

        expect(fetchImpl.mock.calls[0]?.[1].headers).toStrictEqual({});
    });

    it("tells a refused sign-in to log in again, and names no secret", async () => {
        expect.assertions(3);

        const fetchImpl = vi.fn<HealthFetch>(async () => {
            return { headers: new Headers(), ok: false, status: 401 };
        });
        const result = await probeHealth({ baseUrl: "https://app.example.com", env: {}, fetchImpl, resolveOAuthToken: async () => "oauth:abc" });

        expect(result.error).toContain("lunora access login https://app.example.com");
        expect(result.error).toContain("sign-in sent");
        expect(result.error).not.toContain("oauth:abc");
    });

    it("points an unauthenticated 401 at the login command", async () => {
        expect.assertions(1);

        const fetchImpl = vi.fn<HealthFetch>(async () => {
            return { headers: new Headers(), ok: false, status: 401 };
        });
        const result = await probeHealth({ baseUrl: "https://app.example.com", env: {}, fetchImpl, resolveOAuthToken: async () => undefined });

        expect(result.error).toContain("lunora access login https://app.example.com --client-id");
    });

    it("names the stored sign-in, not a service token, when Access redirects it to its login", async () => {
        expect.assertions(2);

        const fetchImpl = vi.fn<HealthFetch>(async () => {
            return {
                headers: new Headers({ location: "https://team.cloudflareaccess.com/cdn-cgi/access/login" }),
                ok: false,
                status: 302,
            };
        });
        const result = await probeHealth({ baseUrl: "https://app.example.com", env: {}, fetchImpl, resolveOAuthToken: async () => "oauth:abc" });

        expect(result.error).toContain("refused the stored sign-in");
        expect(result.error).not.toContain("CF_ACCESS_CLIENT_ID");
    });

    it("does not suggest a login the CLI would refuse for an http probe URL", async () => {
        expect.assertions(1);

        const fetchImpl = vi.fn<HealthFetch>(async () => {
            return { headers: new Headers(), ok: false, status: 401 };
        });
        const result = await probeHealth({ baseUrl: "http://app.example.com", env: {}, fetchImpl, resolveOAuthToken: async () => undefined });

        expect(result.error).not.toContain("lunora access login");
    });

    it("looks the sign-in up before the probe's deadline starts", async () => {
        expect.assertions(2);

        let clock = 0;
        // The readiness route 404s on an older deployment, and the probe only falls through to the next path while it has time left.
        const fetchImpl = vi.fn<HealthFetch>(async (url) => {
            return {
                headers: new Headers(),
                ok: !url.endsWith(HEALTH_READY_PATH),
                status: url.endsWith(HEALTH_READY_PATH) ? 404 : 200,
            };
        });
        const slowRenewal = async (): Promise<string> => {
            clock += 60_000;

            return "oauth:abc";
        };
        const result = await probeHealth({
            baseUrl: "https://app.example.com",
            deadlineMs: 10_000,
            env: {},
            fetchImpl,
            now: () => clock,
            paths: [HEALTH_READY_PATH, HEALTH_PATH],
            resolveOAuthToken: slowRenewal,
        });

        expect(result.error).toBeUndefined();
        expect(fetchImpl).toHaveBeenCalledTimes(2);
    });

    it("does not follow a redirect that would carry the bearer elsewhere, nor print its destination", async () => {
        expect.assertions(2);

        const fetchImpl = vi.fn<HealthFetch>(async () => {
            return { headers: new Headers({ location: "https://evil.example/?t=oauth:abc" }), ok: false, status: 302 };
        });
        const result = await probeHealth({ baseUrl: "https://app.example.com", env: {}, fetchImpl, resolveOAuthToken: async () => "oauth:abc" });

        expect(fetchImpl).toHaveBeenCalledTimes(1);
        expect(result.error).not.toContain("evil.example");
    });
});
