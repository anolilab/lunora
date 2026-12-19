import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { Clock, OAuthFetch } from "../../src/util/access-oauth";
import { AccessOAuthError, listSignIns, login, logout, resolveAccessToken, storePath } from "../../src/util/access-oauth";

const ORIGIN = "https://app.example.com";
const DEVICE_ENDPOINT = "https://team.cloudflareaccess.com/oauth/device";
const TOKEN_ENDPOINT = "https://team.cloudflareaccess.com/oauth/token";

interface Call {
    fields: Record<string, string>;
    url: string;
}

/** A routed fake: metadata and device endpoints answer fixed bodies, the token endpoint answers from a queue. */
const fakeServer = (tokenAnswers: { body: Record<string, unknown>; ok: boolean; status?: number }[], deviceBody?: Record<string, unknown>) => {
    const calls: Call[] = [];
    const queue = [...tokenAnswers];
    const fetchImpl: OAuthFetch = async (url, init) => {
        const fields = init.body === undefined ? {} : Object.fromEntries(new URLSearchParams(init.body));

        calls.push({ fields, url });

        if (url === `${ORIGIN}/.well-known/oauth-authorization-server`) {
            return {
                json: async () => {
                    return { device_authorization_endpoint: DEVICE_ENDPOINT, token_endpoint: TOKEN_ENDPOINT };
                },
                ok: true,
                status: 200,
            };
        }

        if (url === DEVICE_ENDPOINT) {
            return {
                json: async () =>
                    deviceBody ?? {
                        device_code: "secret-device-code",
                        expires_in: 600,
                        interval: 5,
                        user_code: "ABCD-EFGH",
                        verification_uri: "https://team.cloudflareaccess.com/device",
                    },
                ok: true,
                status: 200,
            };
        }

        const answer = queue.shift() ?? { body: { error: "authorization_pending" }, ok: false, status: 400 };

        return { json: async () => answer.body, ok: answer.ok, status: answer.status ?? (answer.ok ? 200 : 400) };
    };

    return { calls, fetchImpl };
};

/** A clock whose `sleep` advances `now` and records how long each wait was. */
const fakeClock = (): Clock & { sleeps: number[] } => {
    let now = 1_000_000;
    const sleeps: number[] = [];

    return {
        now: () => now,
        sleep: async (ms) => {
            sleeps.push(ms);
            now += ms;
        },
        sleeps,
    };
};

describe("access-oauth", () => {
    let configHome: string;
    let env: Record<string, string>;

    beforeEach(() => {
        configHome = mkdtempSync(join(tmpdir(), "lunora-access-oauth-"));
        env = { XDG_CONFIG_HOME: configHome };
    });

    afterEach(() => {
        rmSync(configHome, { force: true, recursive: true });
    });

    const tokenBody = { access_token: "oauth:access-1", expires_in: 900, refresh_token: "refresh-1" };

    describe("login", () => {
        it("shows the user code, polls after the interval, and stores the sign-in owner-only", async () => {
            expect.hasAssertions();

            const { calls, fetchImpl } = fakeServer([
                { body: { error: "authorization_pending" }, ok: false },
                { body: tokenBody, ok: true },
            ]);
            const clock = fakeClock();
            const shown: string[] = [];

            const origin = await login({ clientId: "cid", onCode: (code) => shown.push(code.userCode), url: `${ORIGIN}/some/path` }, { clock, env, fetchImpl });

            expect(origin).toBe(ORIGIN);
            expect(shown).toStrictEqual(["ABCD-EFGH"]);
            // The first poll waits out the interval, and so does the one after `authorization_pending`.
            expect(clock.sleeps).toStrictEqual([5000, 5000]);

            const deviceCall = calls.find((call) => call.url === DEVICE_ENDPOINT);

            expect(deviceCall?.fields).toStrictEqual({ client_id: "cid", resource: ORIGIN });

            const pollCall = calls.find((call) => call.url === TOKEN_ENDPOINT);

            expect(pollCall?.fields).toStrictEqual({
                client_id: "cid",
                device_code: "secret-device-code",
                grant_type: "urn:ietf:params:oauth:grant-type:device_code",
            });
            expect((statSync(storePath(env)).mode % 0o1000).toString(8)).toBe("600");
            await expect(resolveAccessToken(ORIGIN, { clock, env, fetchImpl })).resolves.toBe("oauth:access-1");
        });

        it("adds five seconds to the interval on slow_down and keeps it", async () => {
            expect.hasAssertions();

            const { fetchImpl } = fakeServer([
                { body: { error: "slow_down" }, ok: false },
                { body: { error: "authorization_pending" }, ok: false },
                { body: tokenBody, ok: true },
            ]);
            const clock = fakeClock();

            await login({ clientId: "cid", onCode: () => {}, url: ORIGIN }, { clock, env, fetchImpl });

            expect(clock.sleeps).toStrictEqual([5000, 10_000, 10_000]);
        });

        it("stops when the code lapses before approval", async () => {
            expect.hasAssertions();

            const { fetchImpl } = fakeServer([], {
                device_code: "d",
                expires_in: 8,
                interval: 5,
                user_code: "U",
                verification_uri: "https://team.cloudflareaccess.com/device",
            });

            await expect(login({ clientId: "cid", onCode: () => {}, url: ORIGIN }, { clock: fakeClock(), env, fetchImpl })).rejects.toThrow("expired");
            expect(listSignIns(env)).toStrictEqual([]);
        });

        it("reports a denial without storing anything", async () => {
            expect.hasAssertions();

            const { fetchImpl } = fakeServer([{ body: { error: "access_denied" }, ok: false }]);

            await expect(login({ clientId: "cid", onCode: () => {}, url: ORIGIN }, { clock: fakeClock(), env, fetchImpl })).rejects.toThrow("denied");
            expect(listSignIns(env)).toStrictEqual([]);
        });

        it("names the dashboard setting when the application has the device flow off", async () => {
            expect.hasAssertions();

            const fetchImpl: OAuthFetch = async (url) =>
                url.endsWith("/.well-known/oauth-authorization-server")
                    ? {
                          json: async () => {
                              return { device_authorization_endpoint: DEVICE_ENDPOINT, token_endpoint: TOKEN_ENDPOINT };
                          },
                          ok: true,
                          status: 200,
                      }
                    : {
                          json: async () => {
                              return { error: "unauthorized_client" };
                          },
                          ok: false,
                          status: 400,
                      };

            await expect(login({ clientId: "cid", onCode: () => {}, url: ORIGIN }, { clock: fakeClock(), env, fetchImpl })).rejects.toThrow(
                "Allow device authorization",
            );
        });

        it("refuses an access token a header cannot carry, so it never reaches an error message", async () => {
            expect.hasAssertions();

            const { fetchImpl } = fakeServer([{ body: { access_token: "oauth:abc def", expires_in: 900 }, ok: true }]);

            await expect(login({ clientId: "cid", onCode: () => {}, url: ORIGIN }, { clock: fakeClock(), env, fetchImpl })).rejects.toThrow(
                "cannot be sent in a header",
            );
            expect(listSignIns(env)).toStrictEqual([]);
        });

        it("refuses an http:// URL before any request", async () => {
            expect.hasAssertions();

            const { calls, fetchImpl } = fakeServer([]);

            await expect(
                login({ clientId: "cid", onCode: () => {}, url: "http://app.example.com" }, { clock: fakeClock(), env, fetchImpl }),
            ).rejects.toBeInstanceOf(AccessOAuthError);
            expect(calls).toStrictEqual([]);
        });

        it("refuses metadata that points the token endpoint at a non-https URL", async () => {
            expect.hasAssertions();

            const fetchImpl: OAuthFetch = async () => {
                return {
                    json: async () => {
                        return { device_authorization_endpoint: DEVICE_ENDPOINT, token_endpoint: "http://evil.example/token" };
                    },
                    ok: true,
                    status: 200,
                };
            };

            await expect(login({ clientId: "cid", onCode: () => {}, url: ORIGIN }, { clock: fakeClock(), env, fetchImpl })).rejects.toThrow("token_endpoint");
        });
    });

    describe("resolveAccessToken", () => {
        const signIn = async (answers: { body: Record<string, unknown>; ok: boolean }[] = [{ body: tokenBody, ok: true }]) => {
            const server = fakeServer(answers);
            const clock = fakeClock();

            await login({ clientId: "cid", onCode: () => {}, url: ORIGIN }, { clock, env, fetchImpl: server.fetchImpl });

            return clock;
        };

        it("returns nothing for an origin it holds no sign-in for, so a token never goes to another host", async () => {
            expect.hasAssertions();

            await signIn();

            await expect(resolveAccessToken("https://other.example.com", { env })).resolves.toBeUndefined();
            await expect(resolveAccessToken("https://app.example.com:8443", { env })).resolves.toBeUndefined();
            await expect(resolveAccessToken("http://app.example.com", { env })).resolves.toBeUndefined();
        });

        it("renews a lapsed token from its refresh token and keeps the rotated one", async () => {
            expect.hasAssertions();

            const clock = await signIn();
            const { calls, fetchImpl } = fakeServer([{ body: { access_token: "oauth:access-2", expires_in: 900, refresh_token: "refresh-2" }, ok: true }]);

            // 900s lifetime, 30s skew: 11 minutes later is still good, 15 is not.
            await clock.sleep(11 * 60_000);

            await expect(resolveAccessToken(ORIGIN, { clock, env, fetchImpl })).resolves.toBe("oauth:access-1");
            expect(calls).toStrictEqual([]);

            await clock.sleep(4 * 60_000);

            await expect(resolveAccessToken(ORIGIN, { clock, env, fetchImpl })).resolves.toBe("oauth:access-2");
            expect(calls[0]?.fields).toStrictEqual({ client_id: "cid", grant_type: "refresh_token", refresh_token: "refresh-1" });
            expect(JSON.parse(readFileSync(storePath(env), "utf8"))[ORIGIN].refreshToken).toBe("refresh-2");
        });

        it("keeps the old refresh token when the renewal omits one", async () => {
            expect.hasAssertions();

            const clock = await signIn();
            const { fetchImpl } = fakeServer([{ body: { access_token: "oauth:access-2", expires_in: 900 }, ok: true }]);

            await clock.sleep(15 * 60_000);
            await resolveAccessToken(ORIGIN, { clock, env, fetchImpl });

            expect(JSON.parse(readFileSync(storePath(env), "utf8"))[ORIGIN].refreshToken).toBe("refresh-1");
        });

        it("returns nothing when the refresh grant is no longer valid", async () => {
            expect.hasAssertions();

            const clock = await signIn();
            const { fetchImpl } = fakeServer([{ body: { error: "invalid_grant" }, ok: false }]);

            await clock.sleep(15 * 60_000);

            await expect(resolveAccessToken(ORIGIN, { clock, env, fetchImpl })).resolves.toBeUndefined();
        });

        it("returns nothing for a lapsed token the server issued no refresh token for", async () => {
            expect.hasAssertions();

            const clock = await signIn([{ body: { access_token: "oauth:access-1", expires_in: 900 }, ok: true }]);
            const { calls, fetchImpl } = fakeServer([]);

            await clock.sleep(15 * 60_000);

            await expect(resolveAccessToken(ORIGIN, { clock, env, fetchImpl })).resolves.toBeUndefined();
            expect(calls).toStrictEqual([]);
        });

        it("does not bring back a sign-in that was logged out while the token was being renewed", async () => {
            expect.hasAssertions();

            const clock = await signIn();
            const { fetchImpl } = fakeServer([{ body: { access_token: "oauth:access-2", expires_in: 900, refresh_token: "refresh-2" }, ok: true }]);
            const loggingOut: OAuthFetch = async (url, init) => {
                logout(ORIGIN, env);

                return fetchImpl(url, init);
            };

            await clock.sleep(15 * 60_000);

            await expect(resolveAccessToken(ORIGIN, { clock, env, fetchImpl: loggingOut })).resolves.toBe("oauth:access-2");
            expect(listSignIns(env)).toStrictEqual([]);
        });

        it("treats a corrupt store as empty", async () => {
            expect.hasAssertions();

            await signIn();
            rmSync(storePath(env));

            writeFileSync(storePath(env), "{not json");

            await expect(resolveAccessToken(ORIGIN, { env })).resolves.toBeUndefined();
        });
    });

    describe("logout and status", () => {
        it("removes one origin or every origin, and status never carries a token", async () => {
            expect.hasAssertions();

            const { fetchImpl } = fakeServer([{ body: tokenBody, ok: true }]);

            await login({ clientId: "cid", onCode: () => {}, url: ORIGIN }, { clock: fakeClock(), env, fetchImpl });

            const [status] = listSignIns(env);

            expect(status).toMatchObject({ origin: ORIGIN, renewable: true });
            expect(JSON.stringify(listSignIns(env))).not.toContain("oauth:access-1");
            expect(logout("https://other.example.com", env)).toStrictEqual([]);
            expect(logout(ORIGIN, env)).toStrictEqual([ORIGIN]);
            expect(listSignIns(env)).toStrictEqual([]);
            expect(logout(undefined, env)).toStrictEqual([]);
        });

        it("removes every origin when none is named", async () => {
            expect.hasAssertions();

            const { fetchImpl } = fakeServer([{ body: tokenBody, ok: true }]);

            await login({ clientId: "cid", onCode: () => {}, url: ORIGIN }, { clock: fakeClock(), env, fetchImpl });

            const stored = JSON.parse(readFileSync(storePath(env), "utf8")) as Record<string, unknown>;

            writeFileSync(storePath(env), JSON.stringify({ ...stored, "https://other.example.com": stored[ORIGIN] }));

            expect(logout(undefined, env).toSorted((a, b) => a.localeCompare(b))).toStrictEqual([ORIGIN, "https://other.example.com"]);
            expect(listSignIns(env)).toStrictEqual([]);
        });

        it("refuses an invalid URL whether or not anything is stored", () => {
            expect.hasAssertions();

            expect(() => logout("not-a-url", env)).toThrow(AccessOAuthError);
        });
    });
});
