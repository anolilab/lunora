import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { runLogin, runLogout, runStatus } from "../../src/commands/access/handler";
import type { Clock, OAuthFetch } from "../../src/util/access-oauth";
import { EXIT_CODE } from "../../src/util/exit-code";
import type { Logger } from "../../src/util/logger";

const ORIGIN = "https://app.example.com";

const capturingLogger = (): { lines: string[]; logger: Logger } => {
    const lines: string[] = [];

    return {
        lines,
        logger: {
            error: (message: string) => lines.push(`error ${message}`),
            info: (message: string) => lines.push(`info ${message}`),
            success: (message: string) => lines.push(`success ${message}`),
            warn: (message: string) => lines.push(`warn ${message}`),
        },
    };
};

const approvingFetch: OAuthFetch = async (url) => {
    if (url.endsWith("/.well-known/oauth-authorization-server")) {
        return {
            json: async () => {
                return {
                    device_authorization_endpoint: "https://team.cloudflareaccess.com/device",
                    token_endpoint: "https://team.cloudflareaccess.com/token",
                };
            },
            ok: true,
            status: 200,
        };
    }

    if (url.endsWith("/device")) {
        return {
            json: async () => {
                return {
                    device_code: "device-secret",
                    expires_in: 600,
                    user_code: "ABCD-EFGH",
                    verification_uri: "https://team.cloudflareaccess.com/activate",
                    verification_uri_complete: `https://team.cloudflareaccess.com/activate?c=1`,
                };
            },
            ok: true,
            status: 200,
        };
    }

    return {
        json: async () => {
            return { access_token: "oauth:secret-access", expires_in: 900, refresh_token: "refresh-secret" };
        },
        ok: true,
        status: 200,
    };
};

const instantClock: Clock = {
    now: () => 0,
    sleep: async () => {},
};

describe("lunora access", () => {
    let home: string;
    let env: Record<string, string>;

    beforeEach(() => {
        home = mkdtempSync(join(tmpdir(), "lunora-access-command-"));
        env = { XDG_CONFIG_HOME: home };
    });

    afterEach(() => {
        rmSync(home, { force: true, recursive: true });
    });

    it("shows the user code, signs in, and prints neither the device code nor any token", async () => {
        expect.hasAssertions();

        const { lines, logger } = capturingLogger();
        const result = await runLogin({ argument: ["login", ORIGIN], clientId: "cid", deps: { clock: instantClock, fetchImpl: approvingFetch }, env, logger });

        expect(result).toStrictEqual({ code: 0, data: { origins: [ORIGIN] } });

        const output = lines.join("\n");

        expect(output).toContain("ABCD-EFGH");
        expect(output).toContain("https://team.cloudflareaccess.com/activate");
        expect(output).not.toContain("device-secret");
        expect(output).not.toContain("secret-access");
        expect(output).not.toContain("refresh-secret");
    });

    it("needs a URL and a client id, and refuses http", async () => {
        expect.hasAssertions();

        const { logger } = capturingLogger();

        await expect(runLogin({ argument: ["login"], clientId: "cid", env, logger })).resolves.toMatchObject({ code: EXIT_CODE.USAGE });
        await expect(runLogin({ argument: ["login", ORIGIN], env, logger })).resolves.toMatchObject({ code: EXIT_CODE.USAGE });
        await expect(runLogin({ argument: ["login", "http://app.example.com"], clientId: "cid", env, logger })).resolves.toMatchObject({
            code: EXIT_CODE.AUTH,
        });
    });

    it("reads the client id from CF_ACCESS_OAUTH_CLIENT_ID", async () => {
        expect.hasAssertions();

        const { logger } = capturingLogger();
        const result = await runLogin({
            argument: ["login", ORIGIN],
            deps: { clock: instantClock, fetchImpl: approvingFetch },
            env: { ...env, CF_ACCESS_OAUTH_CLIENT_ID: "from-env" },
            logger,
        });

        expect(result.code).toBe(0);
    });

    it("lists the stored sign-in, then forgets it", async () => {
        expect.hasAssertions();

        const { lines, logger } = capturingLogger();

        await runLogin({ argument: ["login", ORIGIN], clientId: "cid", deps: { clock: instantClock, fetchImpl: approvingFetch }, env, logger });

        const status = runStatus({ argument: ["status"], env, logger });

        expect(status.data?.signIns?.map((signIn) => signIn.origin)).toStrictEqual([ORIGIN]);
        expect(lines.join("\n")).toContain(`${ORIGIN}: `);

        expect(runLogout({ argument: ["logout", ORIGIN], env, logger }).data?.origins).toStrictEqual([ORIGIN]);
        expect(runStatus({ argument: ["status"], env, logger }).data?.signIns).toStrictEqual([]);
    });
});
