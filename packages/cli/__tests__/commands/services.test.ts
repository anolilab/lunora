import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { parseDevVariableEntries } from "@lunora/config";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { fromBase64Url } from "../../../../shared/base64";
import { signCallToken, verifyCallToken } from "../../../../shared/service-call-token";
import type { ServicesCommandResult } from "../../src/commands/services/handler";
import { runServicesCommand } from "../../src/commands/services/handler";
import { EXIT_CODE } from "../../src/util/exit-code";
import type { Logger } from "../../src/util/logger";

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

let directory: string;

describe("lunora services keygen", () => {
    beforeEach(() => {
        directory = mkdtempSync(join(tmpdir(), "lunora-services-"));
    });

    afterEach(() => {
        rmSync(directory, { force: true, recursive: true });
    });

    it("makes a pair a callee can verify a caller's token with, and prints the callee's line", async () => {
        expect.assertions(5);

        const { lines, logger } = capturingLogger();
        const result = await runServicesCommand({ app: "dashboard", kid: "k1", logger, subcommand: "keygen" });
        const pair = result.result;
        const claims = { aud: "billing", dep: 1, exp: 1_800_000_030, iat: 1_800_000_000, iss: "dashboard", jti: "aaaaaaaaaaaaaaaa", mth: "POST", pth: "/x" };
        const token = await signCallToken(pair?.privateKey ?? "", "k1", claims);
        const verdict = await verifyCallToken(token, {
            audience: "billing",
            keysFor: () => JSON.parse(pair?.callerKeys ?? "{}").dashboard,
            method: "POST",
            now: () => 1_800_000_001_000,
            pathname: "/x",
        });

        expect(result.code).toBe(EXIT_CODE.SUCCESS);
        expect(verdict.ok).toBe(true);
        expect(fromBase64Url(pair?.publicKey ?? "")).toHaveLength(32);
        expect(lines.join("\n")).toContain(`LUNORA_SERVICE_CALLER_KEYS='${pair?.callerKeys ?? ""}'`);
        expect(lines.join("\n")).toContain(`LUNORA_SERVICE_SIGNING_KEY=${pair?.privateKey ?? ""}`);
    });

    it("defaults the key id to the day it was made plus a random suffix, so two keys made on one day differ", async () => {
        expect.assertions(3);

        const run = (): Promise<ServicesCommandResult> =>
            runServicesCommand({ app: "dashboard", logger: capturingLogger().logger, now: () => new Date(Date.UTC(2026, 11, 21)), subcommand: "keygen" });
        const firstRun = await run();
        const secondRun = await run();
        const first = firstRun.result?.kid ?? "";
        const second = secondRun.result?.kid ?? "";

        expect(first).toMatch(/^2026-12-21-[\da-f]{4}$/u);
        expect(second).toMatch(/^2026-12-21-[\da-f]{4}$/u);
        expect(first).not.toBe(second);
    });

    it("prints the private key once with --format json: in the result, not in the prose that goes to stderr", async () => {
        expect.assertions(2);

        const { lines, logger } = capturingLogger();
        const result = await runServicesCommand({ app: "dashboard", format: "json", logger, subcommand: "keygen" });

        expect(result.result?.privateKey).toBeDefined();
        expect(lines.join("\n")).not.toContain(result.result?.privateKey ?? "");
    });

    it("refuses an app id the verifier would reject, before it reserves a file or makes a key", async () => {
        expect.assertions(4);

        const output = join(directory, "long.key");
        const result = await runServicesCommand({ app: "a".repeat(129), logger: capturingLogger().logger, output, subcommand: "keygen" });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(result.error).toContain("at most 128");
        expect(existsSync(output)).toBe(false);
        await expect(runServicesCommand({ app: "a".repeat(128), logger: capturingLogger().logger, subcommand: "keygen" })).resolves.toMatchObject({
            code: EXIT_CODE.SUCCESS,
        });
    });

    it("removes the file it reserved when making the key fails, so the next run is not refused as already existing", async () => {
        expect.assertions(3);

        const output = join(directory, "dashboard.key");
        const failing = (): Promise<{ privateKey: string; publicKey: string }> => Promise.reject(new Error("no entropy"));
        const result = await runServicesCommand({ app: "dashboard", generateKeyPair: failing, logger: capturingLogger().logger, output, subcommand: "keygen" });

        expect(result.code).toBe(EXIT_CODE.FAILURE);
        expect(existsSync(output)).toBe(false);
        await expect(runServicesCommand({ app: "dashboard", logger: capturingLogger().logger, output, subcommand: "keygen" })).resolves.toMatchObject({
            code: EXIT_CODE.SUCCESS,
        });
    });

    it.each(["front#end", "a'`#b"])("prints the callers line so a .dev.vars reader gets the JSON back whole for the app id %s", async (app) => {
        expect.assertions(1);

        const { lines, logger } = capturingLogger();
        const result = await runServicesCommand({ app, logger, subcommand: "keygen" });
        const printed = lines.find((line) => line.includes("LUNORA_SERVICE_CALLER_KEYS="));
        const [entry] = parseDevVariableEntries((printed ?? "").replace(/^info\s+/u, "").trim());

        // An apostrophe is written as its JSON escape, so the text can differ while the document is the same.
        expect(JSON.parse(entry?.value ?? "null")).toStrictEqual(JSON.parse(result.result?.callerKeys ?? "undefined"));
    });

    describe("--output inside a git repository", () => {
        const git = (...arguments_: string[]): void => {
            // eslint-disable-next-line sonarjs/no-os-command-from-path -- test setup: `git` from PATH, fixed arguments, no shell
            execFileSync("git", arguments_, { cwd: directory, stdio: "ignore" });
        };

        it("refuses a path git would not ignore, and makes no file", async () => {
            expect.assertions(3);

            git("init", "-q");

            const output = join(directory, "dashboard.key");
            const result = await runServicesCommand({ app: "dashboard", logger: capturingLogger().logger, output, subcommand: "keygen" });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(result.error).toContain("does not ignore");
            expect(existsSync(output)).toBe(false);
        });

        it("writes a path git ignores", async () => {
            expect.assertions(2);

            git("init", "-q");
            writeFileSync(join(directory, ".gitignore"), "*.key\n");

            const output = join(directory, "dashboard.key");
            const result = await runServicesCommand({ app: "dashboard", logger: capturingLogger().logger, output, subcommand: "keygen" });

            expect(result.code).toBe(EXIT_CODE.SUCCESS);
            expect(existsSync(output)).toBe(true);
        });
    });

    it("writes the private key to a new file only the owner can read, and never prints or returns it", async () => {
        expect.assertions(5);

        const output = join(directory, "dashboard.key");
        const { lines, logger } = capturingLogger();
        const result = await runServicesCommand({ app: "dashboard", logger, output, subcommand: "keygen" });
        const written = readFileSync(output, "utf8").trim();

        expect(statSync(output).mode % 0o1000).toBe(0o600);
        expect(written.length).toBeGreaterThan(40);
        expect(lines.join("\n")).not.toContain(written);
        expect(result.result?.privateKey).toBeUndefined();
        await expect(runServicesCommand({ app: "dashboard", logger, output, subcommand: "keygen" })).resolves.toMatchObject({ code: EXIT_CODE.USAGE });
    });

    it("refuses without an app, with a bad key id, and for an unknown subcommand", async () => {
        expect.assertions(3);

        const { logger } = capturingLogger();

        await expect(runServicesCommand({ logger, subcommand: "keygen" })).resolves.toMatchObject({ code: EXIT_CODE.USAGE });
        await expect(runServicesCommand({ app: "dashboard", kid: "no spaces", logger, subcommand: "keygen" })).resolves.toMatchObject({
            code: EXIT_CODE.USAGE,
        });
        await expect(runServicesCommand({ app: "dashboard", logger, subcommand: "rotate" })).resolves.toMatchObject({ code: EXIT_CODE.USAGE });
    });
});
