/* eslint-disable no-secrets/no-secrets -- fixtures intentionally contain secret-like strings */
import { execFileSync } from "node:child_process";
import { existsSync, linkSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { EnvCommandData } from "../../src/commands/env/handler";
import { execute, runEnvCommand } from "../../src/commands/env/handler";
import type { EnvOptions } from "../../src/commands/env/index";
import { UNCONFIRMED_MINT_MARKER } from "../../src/util/dev-variables-file";
import { EXIT_CODE } from "../../src/util/exit-code";
import type { Logger } from "../../src/util/logger";
import { createRecordingSpawner } from "../../src/util/spawn";
import { runExecute } from "../helpers/execute";
import { HOSTILE_BODY, HOSTILE_BODY_INERT, TERMINAL_CONTROL } from "../helpers/terminal-control";

interface Recorded {
    errors: string[];
    infos: string[];
    successes: string[];
    warnings: string[];
}

/**
 * A `.dev.vars.production` plus, where the filesystem allows one, a distinct `.dev.vars.Production`
 * linked to it, and the outcome `env push --env Production` must have there. On a case-insensitive
 * filesystem the two names are one file, so no link can exist and the file is the environment's own.
 */
const caseOnlySiblingFixture = (dir: string): { calls: string[]; code: number; error: RegExp } => {
    writeFileSync(join(dir, ".dev.vars.production"), 'RESEND_API_KEY="re_prod"\n', "utf8");

    if (existsSync(join(dir, ".DEV.VARS.PRODUCTION"))) {
        return { calls: ["exec wrangler secret put RESEND_API_KEY --env Production"], code: 0, error: /^$/u };
    }

    symlinkSync(join(dir, ".dev.vars.production"), join(dir, ".dev.vars.Production"));

    return { calls: [], code: EXIT_CODE.USAGE, error: /is a link to \.dev\.vars\.production/u };
};

const recordingLogger = (): { logger: Logger; recorded: Recorded } => {
    const recorded: Recorded = { errors: [], infos: [], successes: [], warnings: [] };

    return {
        logger: {
            error: (message) => recorded.errors.push(message),
            info: (message) => recorded.infos.push(message),
            success: (message) => recorded.successes.push(message),
            warn: (message) => recorded.warnings.push(message),
        },
        recorded,
    };
};

let workdir: string;

describe("lunora env", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-cli-env-"));
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    describe("lunora env", () => {
        it("list on a missing .dev.vars reports empty without erroring", async () => {
            expect.assertions(2);

            const { logger, recorded } = recordingLogger();

            const result = await runEnvCommand({ cwd: workdir, logger, subcommand: "list" });

            expect(result.code).toBe(0);
            expect(recorded.infos.join("\n")).toContain("(empty)");
        });

        it("set then list redacts values and persists across calls", async () => {
            expect.assertions(4);

            const { logger, recorded } = recordingLogger();

            await runEnvCommand({ cwd: workdir, key: "API_KEY", logger, subcommand: "set", value: "supersecret-value" });
            await runEnvCommand({ cwd: workdir, key: "DB_URL", logger, subcommand: "set", value: "postgres://x" });

            const file = readFileSync(join(workdir, ".dev.vars"), "utf8");

            expect(file).toContain("API_KEY=");
            expect(file).toContain("DB_URL=");

            await runEnvCommand({ cwd: workdir, logger, subcommand: "list" });

            const listed = recorded.infos.join("\n");

            expect(listed).toMatch(/API_KEY=supe\*+/u);
            // Full value never appears in list output.
            expect(listed).not.toContain("supersecret-value");
        });

        it("set preserves comments, blank lines, and untouched entries verbatim", async () => {
            expect.assertions(5);

            const original = ["# Auth secrets", 'AUTH_SECRET="scaffolded"', "", "# provider key (from dashboard)", "RESEND_API_KEY=re_123", ""].join("\n");

            writeFileSync(join(workdir, ".dev.vars"), original, "utf8");

            const { logger } = recordingLogger();

            await runEnvCommand({ cwd: workdir, key: "AUTH_SECRET", logger, subcommand: "set", value: "updated" });

            const file = readFileSync(join(workdir, ".dev.vars"), "utf8");

            // Comments and blank lines survive.
            expect(file).toContain("# Auth secrets");
            expect(file).toContain("# provider key (from dashboard)");
            // The targeted key is updated in place.
            expect(file).toContain('AUTH_SECRET="updated"');
            // Untouched entries keep their exact original (unquoted) text.
            expect(file).toContain("RESEND_API_KEY=re_123");
            expect(file).not.toContain('AUTH_SECRET="scaffolded"');
        });

        it("set appends a new key without disturbing existing comments", async () => {
            expect.assertions(3);

            writeFileSync(join(workdir, ".dev.vars"), "# heading\nEXISTING=1\n", "utf8");

            const { logger } = recordingLogger();

            await runEnvCommand({ cwd: workdir, key: "NEW_KEY", logger, subcommand: "set", value: "v" });

            const file = readFileSync(join(workdir, ".dev.vars"), "utf8");

            expect(file).toContain("# heading");
            expect(file).toContain("EXISTING=1");
            expect(file).toContain('NEW_KEY="v"');
        });

        it("set collapses duplicate KEY= lines to one, agreeing with the last-wins read", async () => {
            expect.assertions(3);

            // Two lines defining the same key — `parseDevVariableEntries` (the
            // shared read path `env get`/`env list` build on) is last-wins, so
            // before this fix a `set` that only rewrote the FIRST duplicate
            // left the untouched second line still winning at read time: a
            // `set` that silently didn't take effect.
            writeFileSync(join(workdir, ".dev.vars"), 'DUPLICATE_KEY="first"\nOTHER=1\nDUPLICATE_KEY="second"\n', "utf8");

            const { logger } = recordingLogger();

            await runEnvCommand({ cwd: workdir, key: "DUPLICATE_KEY", logger, subcommand: "set", value: "updated" });

            const file = readFileSync(join(workdir, ".dev.vars"), "utf8");
            const matchingLines = file.split("\n").filter((line) => line.startsWith("DUPLICATE_KEY="));

            // Exactly one line now defines the key, at its FIRST original position.
            expect(matchingLines).toStrictEqual(['DUPLICATE_KEY="updated"']);
            expect(file).toContain("OTHER=1");

            // The read path agrees with what was just set.
            const written: string[] = [];
            const spy = vi.spyOn(process.stdout, "write").mockImplementation((chunk: unknown) => {
                written.push(typeof chunk === "string" ? chunk : String(chunk));

                return true;
            });

            try {
                await runEnvCommand({ cwd: workdir, key: "DUPLICATE_KEY", logger, subcommand: "get" });

                expect(written.join("")).toContain("updated");
            } finally {
                spy.mockRestore();
            }
        });

        it("unset removes only the target line, preserving comments and other entries", async () => {
            expect.assertions(3);

            writeFileSync(join(workdir, ".dev.vars"), "# keep me\nA=1\nB=2\n", "utf8");

            const { logger } = recordingLogger();

            await runEnvCommand({ cwd: workdir, key: "A", logger, subcommand: "unset" });

            const file = readFileSync(join(workdir, ".dev.vars"), "utf8");

            expect(file).toContain("# keep me");
            expect(file).not.toMatch(/^A=/mu);
            expect(file).toContain("B=2");
        });

        it("get prints the full value to stdout", async () => {
            expect.assertions(2);

            const { logger } = recordingLogger();

            await runEnvCommand({ cwd: workdir, key: "TOKEN", logger, subcommand: "set", value: "abcd1234" });

            const written: string[] = [];
            const spy = vi.spyOn(process.stdout, "write").mockImplementation((chunk: unknown) => {
                let text: string;

                if (typeof chunk === "string") {
                    text = chunk;
                } else if (Buffer.isBuffer(chunk)) {
                    text = chunk.toString("utf8");
                } else {
                    text = String(chunk);
                }

                written.push(text);

                return true;
            });

            try {
                const result = await runEnvCommand({ cwd: workdir, key: "TOKEN", logger, subcommand: "get" });

                expect(result.code).toBe(0);
                expect(written.join("")).toContain("abcd1234");
            } finally {
                spy.mockRestore();
            }
        });

        it.each([
            ["backslash", String.raw`a\b`],
            ["double-quote", 'a"b'],
            ["newline", "a\nb"],
        ])("set rejects a value containing a %s rather than corrupting the round-trip", async (_label, value) => {
            expect.assertions(2);

            const { logger } = recordingLogger();

            const result = await runEnvCommand({ cwd: workdir, key: "SECRET", logger, subcommand: "set", value });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            // Nothing should have been written for a rejected value.
            expect(existsSync(join(workdir, ".dev.vars"))).toBe(false);
        });

        it("set then get round-trips a value with shell-special (but representable) characters", async () => {
            expect.assertions(2);

            const { logger } = recordingLogger();
            const value = "p@ss w0rd $with=lots&of#chars!";

            await runEnvCommand({ cwd: workdir, key: "DB_PASS", logger, subcommand: "set", value });

            const written: string[] = [];
            const spy = vi.spyOn(process.stdout, "write").mockImplementation((chunk: unknown) => {
                let text: string;

                if (typeof chunk === "string") {
                    text = chunk;
                } else if (Buffer.isBuffer(chunk)) {
                    text = chunk.toString("utf8");
                } else {
                    text = String(chunk);
                }

                written.push(text);

                return true;
            });

            try {
                const result = await runEnvCommand({ cwd: workdir, key: "DB_PASS", logger, subcommand: "get" });

                expect(result.code).toBe(0);
                expect(written.join("")).toBe(`${value}\n`);
            } finally {
                spy.mockRestore();
            }
        });

        it("get on a missing key returns 1", async () => {
            expect.assertions(2);

            const { logger, recorded } = recordingLogger();

            writeFileSync(join(workdir, ".dev.vars"), "EXISTING=ok\n", "utf8");

            const result = await runEnvCommand({ cwd: workdir, key: "MISSING", logger, subcommand: "get" });

            expect(result.code).toBe(EXIT_CODE.NOT_FOUND);
            expect(recorded.errors.join("\n")).toContain("MISSING");
        });

        it("unset removes a key and is idempotent", async () => {
            expect.assertions(4);

            const { logger, recorded } = recordingLogger();

            await runEnvCommand({ cwd: workdir, key: "A", logger, subcommand: "set", value: "1" });
            await runEnvCommand({ cwd: workdir, key: "B", logger, subcommand: "set", value: "2" });

            await runEnvCommand({ cwd: workdir, key: "A", logger, subcommand: "unset" });

            const file = readFileSync(join(workdir, ".dev.vars"), "utf8");

            expect(file).not.toMatch(/^A=/mu);
            expect(file).toMatch(/^B=/mu);

            const second = await runEnvCommand({ cwd: workdir, key: "A", logger, subcommand: "unset" });

            expect(second.code).toBe(0);
            expect(recorded.warnings.join("\n")).toContain("A");
        });

        it("unset actually removes an export-prefixed line it reports as unset", async () => {
            expect.assertions(3);

            // The reader accepts `export KEY=…` (wrangler does), so `unset` must
            // edit that line too. When the writers matched a narrower grammar
            // this reported success while leaving the secret in the file — a
            // developer revoking a leaked credential was told it was gone.
            writeFileSync(join(workdir, ".dev.vars"), "# keep me\nexport AUTH_SECRET=leaked\nB=2\n", "utf8");

            const { logger, recorded } = recordingLogger();

            const result = await runEnvCommand({ cwd: workdir, key: "AUTH_SECRET", logger, subcommand: "unset" });

            const file = readFileSync(join(workdir, ".dev.vars"), "utf8");

            expect(result.code).toBe(0);
            expect(file).not.toContain("leaked");
            expect(recorded.warnings.join("\n")).not.toContain("AUTH_SECRET");
        });

        it("unset still warns for a key that is genuinely absent", async () => {
            expect.assertions(2);

            writeFileSync(join(workdir, ".dev.vars"), "# AUTH_SECRET=commented\nB=2\n", "utf8");

            const { logger, recorded } = recordingLogger();

            const result = await runEnvCommand({ cwd: workdir, key: "AUTH_SECRET", logger, subcommand: "unset" });

            expect(result.code).toBe(0);
            expect(recorded.warnings.join("\n")).toContain("was not set");
        });

        it("unset rejects an invalid key rather than building an unescaped regex from it", async () => {
            expect.assertions(2);

            const { logger, recorded } = recordingLogger();

            const result = await runEnvCommand({ cwd: workdir, key: "A.B", logger, subcommand: "unset" });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(recorded.errors.join("\n")).toContain("invalid key");
        });

        it("unset removes only the exact key, not a lookalike sharing its prefix", async () => {
            expect.assertions(3);

            writeFileSync(join(workdir, ".dev.vars"), "FOO=1\nFOO_BAR=2\n", "utf8");

            const { logger } = recordingLogger();

            await runEnvCommand({ cwd: workdir, key: "FOO", logger, subcommand: "unset" });

            const file = readFileSync(join(workdir, ".dev.vars"), "utf8");

            expect(file).not.toMatch(/^FOO=/mu);
            expect(file).toContain("FOO_BAR=2");
            expect(file.split("\n").filter((line) => line.startsWith("FOO_BAR="))).toHaveLength(1);
        });

        it("push refuses to upload a placeholder value, naming the offending key and nothing gets spawned", async () => {
            expect.assertions(4);

            const { logger, recorded } = recordingLogger();

            writeFileSync(join(workdir, ".dev.vars"), 'REAL_KEY="a-real-value"\nAUTH_SECRET="replace-me"\n', "utf8");

            const { calls, spawner } = createRecordingSpawner();

            const result = await runEnvCommand({ cwd: workdir, logger, spawner, subcommand: "push", yes: true });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(calls).toHaveLength(0);
            expect(recorded.errors.join("\n")).toContain("AUTH_SECRET");
            expect(recorded.errors.join("\n")).toContain("lunora doctor");
        });

        it("push proceeds when every value is real (no placeholder regression)", async () => {
            expect.assertions(2);

            const { logger } = recordingLogger();

            writeFileSync(join(workdir, ".dev.vars"), 'REAL_KEY="a-real-value"\nOTHER_KEY="also-real"\n', "utf8");

            const { calls, spawner } = createRecordingSpawner();

            const result = await runEnvCommand({ cwd: workdir, logger, spawner, subcommand: "push", yes: true });

            expect(result.code).toBe(0);
            expect(calls).toHaveLength(2);
        });

        it("push leaves a development-only key such as the dev payment signing secret on this machine", async () => {
            expect.assertions(3);

            const { logger, recorded } = recordingLogger();

            writeFileSync(join(workdir, ".dev.vars"), 'REAL_KEY="a-real-value"\nLUNORA_DEV_PAYMENT_SECRET="local-only"\n', "utf8");

            const { calls, spawner } = createRecordingSpawner();

            const result = await runEnvCommand({ cwd: workdir, logger, spawner, subcommand: "push", yes: true });

            expect(result.code).toBe(0);
            expect(calls.map((call) => call.descriptor.args.slice(-3).join(" "))).toStrictEqual(["secret put REAL_KEY"]);
            expect(recorded.infos.join("\n")).toContain("LUNORA_DEV_PAYMENT_SECRET");
        });

        it.each([
            ['WORKER_ENV="development"', true],
            ['WORKER_ENV="dev"', true],
            ['WORKER_ENV="test"', true],
            ['WORKER_ENV="production"', false],
            ['WORKER_ENV="staging"', false],
            ['WORKER_ENV=" Development "', false],
            ['NODE_ENV="development"', true],
            ['CF_ENV="local"', true],
            ['ENVIRONMENT="test"', true],
            ['NODE_ENV="production"', false],
            ['ENVIRONMENT="staging"', false],
        ])("push never uploads a development marker, however it is spelled (%s)", async (line, skipped) => {
            expect.assertions(3);

            const { logger, recorded } = recordingLogger();

            writeFileSync(join(workdir, ".dev.vars"), `REAL_KEY="a-real-value"\n${line}\n`, "utf8");

            const { calls, spawner } = createRecordingSpawner();

            const result = await runEnvCommand({ cwd: workdir, logger, spawner, subcommand: "push", yes: true });
            const pushed = calls.map((call) => call.descriptor.args.slice(-3).join(" "));

            expect(result.code).toBe(0);

            const name = line.slice(0, line.indexOf("="));

            expect(pushed.includes(`secret put ${name}`)).toBe(!skipped);
            expect(recorded.infos.join("\n").includes(`skipping ${name}`)).toBe(skipped);
        });

        it("push --env sends a named environment's file without the development marker the tooling wrote into it", async () => {
            expect.assertions(4);

            const { logger } = recordingLogger();

            writeFileSync(join(workdir, ".dev.vars.staging"), 'REAL_KEY="a-real-value"\nWORKER_ENV="development"\n', "utf8");

            const { calls, spawner } = createRecordingSpawner();

            const result = await runEnvCommand({ cwd: workdir, env: "staging", logger, spawner, subcommand: "push", yes: true });

            expect(result.code).toBe(0);

            const uploaded = calls.map((call) => call.descriptor.args.join(" "));

            expect(uploaded).toHaveLength(1);
            expect(uploaded.join("\n")).toContain("secret put REAL_KEY");
            expect(uploaded.join("\n")).not.toContain("WORKER_ENV");
        });

        it("push without --yes is refused", async () => {
            expect.assertions(3);

            const { logger, recorded } = recordingLogger();

            writeFileSync(join(workdir, ".dev.vars"), "SECRET=value\n", "utf8");

            const { calls, spawner } = createRecordingSpawner();

            const result = await runEnvCommand({ cwd: workdir, logger, spawner, subcommand: "push" });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(calls).toHaveLength(0);
            expect(recorded.errors.join("\n")).toContain("--yes");
        });

        it("push with --yes invokes wrangler secret put per key (sequentially, value via env)", async () => {
            expect.assertions(7);

            const { logger } = recordingLogger();

            writeFileSync(join(workdir, ".dev.vars"), "FIRST=one\nSECOND=two\n", "utf8");

            const { calls, spawner } = createRecordingSpawner();

            const result = await runEnvCommand({ cwd: workdir, logger, spawner, subcommand: "push", yes: true });

            expect(result.code).toBe(0);
            expect(calls).toHaveLength(2);
            // The value is piped into stdin, never in argv or env.
            expect(calls[0]?.descriptor.args.join(" ")).toBe("exec wrangler secret put FIRST");
            expect(calls[1]?.descriptor.args.join(" ")).toBe("exec wrangler secret put SECOND");
            expect(calls[0]?.descriptor.input).toBe("one");
            expect(calls[1]?.descriptor.input).toBe("two");
            // Sanity: no env leak.
            expect(calls[0]?.descriptor.env).toBeUndefined();
        });

        it("push leaves out a key wrangler sets in vars, since a secret of that name is rejected", async () => {
            expect.assertions(3);

            const { logger } = recordingLogger();

            writeFileSync(join(workdir, "wrangler.jsonc"), '{ "name": "app", "vars": { "AUTH_URL": "https://app.acme.dev" } }', "utf8");
            writeFileSync(join(workdir, ".dev.vars"), "AUTH_URL=https://app.acme.dev\nFIRST=one\n", "utf8");

            const { calls, spawner } = createRecordingSpawner();

            const result = await runEnvCommand({ cwd: workdir, logger, spawner, subcommand: "push", yes: true });
            const uploaded = calls.map((call) => call.descriptor.args.join(" ")).join("\n");

            expect(result.code).toBe(0);
            expect(uploaded).toContain("secret put FIRST");
            expect(uploaded).not.toContain("AUTH_URL");
        });

        it("launches wrangler through npx when the project declares npm (secret stays on stdin)", async () => {
            expect.assertions(4);

            const { logger } = recordingLogger();

            writeFileSync(join(workdir, ".dev.vars"), "FIRST=one\n", "utf8");
            // `detectPackageManager` reads the nearest package.json's `packageManager`.
            writeFileSync(join(workdir, "package.json"), `{ "packageManager": "npm@10.9.0" }\n`, "utf8");

            const { calls, spawner } = createRecordingSpawner();

            await runEnvCommand({ cwd: workdir, logger, spawner, subcommand: "push", yes: true });

            expect(calls[0]?.descriptor.command).toBe("npx");
            expect(calls[0]?.descriptor.args).toStrictEqual(["--", "wrangler", "secret", "put", "FIRST"]);
            // The value still travels over stdin, never on argv.
            expect(calls[0]?.descriptor.input).toBe("one");
            expect(calls[0]?.descriptor.args).not.toContain("one");
        });

        it("push --prod adds --env production", async () => {
            expect.assertions(2);

            const { logger } = recordingLogger();

            writeFileSync(join(workdir, ".dev.vars.production"), "OK=1\n", "utf8");

            const { calls, spawner } = createRecordingSpawner();

            await runEnvCommand({ cwd: workdir, logger, prod: true, spawner, subcommand: "push", yes: true });

            expect(calls[0]?.descriptor.args).toContain("--env");
            expect(calls[0]?.descriptor.args).toContain("production");
        });

        it("push --env staging adds --env staging", async () => {
            expect.assertions(2);

            const { logger } = recordingLogger();

            writeFileSync(join(workdir, ".dev.vars.staging"), "OK=1\n", "utf8");

            const { calls, spawner } = createRecordingSpawner();

            await runEnvCommand({ cwd: workdir, env: "staging", logger, spawner, subcommand: "push", yes: true });

            expect(calls[0]?.descriptor.args).toContain("--env");
            expect(calls[0]?.descriptor.args).toContain("staging");
        });

        it("push --env wins over --prod when both are set", async () => {
            expect.assertions(3);

            const { logger } = recordingLogger();

            writeFileSync(join(workdir, ".dev.vars.staging"), "STAGING_KEY=1\n", "utf8");
            writeFileSync(join(workdir, ".dev.vars.production"), "PRODUCTION_KEY=1\n", "utf8");

            const { calls, spawner } = createRecordingSpawner();

            await runEnvCommand({ cwd: workdir, env: "staging", logger, prod: true, spawner, subcommand: "push", yes: true });

            expect(calls).toHaveLength(1);
            expect(calls[0]?.descriptor.args).toContain("staging");
            expect(calls[0]?.descriptor.args).toContain("STAGING_KEY");
        });

        it("push --temporary adds --temporary to each secret put", async () => {
            expect.assertions(2);

            const { logger } = recordingLogger();

            writeFileSync(join(workdir, ".dev.vars"), "FIRST=1\nSECOND=2\n", "utf8");

            const { calls, spawner } = createRecordingSpawner();

            await runEnvCommand({ cwd: workdir, logger, spawner, subcommand: "push", temporary: true, yes: true });

            expect(calls[0]?.descriptor.args).toContain("--temporary");
            expect(calls[1]?.descriptor.args).toContain("--temporary");
        });

        it("push aborts immediately on first wrangler failure", async () => {
            expect.assertions(2);

            const { logger } = recordingLogger();

            writeFileSync(join(workdir, ".dev.vars"), "A=1\nB=2\nC=3\n", "utf8");

            const { calls, spawner } = createRecordingSpawner(2);

            const result = await runEnvCommand({ cwd: workdir, logger, spawner, subcommand: "push", yes: true });

            expect(result.code).toBe(2);
            // Sequential: must have stopped after the first failure.
            expect(calls).toHaveLength(1);
        });

        it("set rejects invalid keys (cannot start with digit)", async () => {
            expect.assertions(3);

            const { logger, recorded } = recordingLogger();

            const result = await runEnvCommand({ cwd: workdir, key: "1BAD", logger, subcommand: "set", value: "x" });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(existsSync(join(workdir, ".dev.vars"))).toBe(false);
            expect(recorded.errors.join("\n")).toContain("invalid key");
        });
    });

    describe("a named environment uses its own .dev.vars.<name>", () => {
        it("push --env production refuses the bare .dev.vars, names the file and spawns nothing", async () => {
            expect.assertions(5);

            writeFileSync(join(workdir, ".dev.vars"), 'LUNORA_ADMIN_TOKEN="local-dev-token"\n', "utf8");

            const { logger, recorded } = recordingLogger();
            const { calls, spawner } = createRecordingSpawner();
            const result = await runEnvCommand({ cwd: workdir, env: "production", logger, spawner, subcommand: "push", yes: true });

            expect(result.code).toBe(EXIT_CODE.NOT_FOUND);
            expect(calls).toHaveLength(0);
            expect(recorded.errors.join("\n")).toContain(".dev.vars.production");
            expect(recorded.errors.join("\n")).toContain("--from-dev-vars");
            expect(recorded.errors.join("\n")).toContain("env set --env production");
        });

        it("push --prod pushes the keys of .dev.vars.production and none from the bare file", async () => {
            expect.assertions(4);

            writeFileSync(join(workdir, ".dev.vars"), 'DEV_ONLY="dev-value"\n', "utf8");
            writeFileSync(join(workdir, ".dev.vars.production"), 'PROD_ONLY="prod-value"\n', "utf8");

            const { logger } = recordingLogger();
            const { calls, spawner } = createRecordingSpawner();
            const result = await runEnvCommand({ cwd: workdir, logger, prod: true, spawner, subcommand: "push", yes: true });

            expect(result.code).toBe(0);
            expect(calls.map((call) => call.descriptor.args.join(" "))).toStrictEqual(["exec wrangler secret put PROD_ONLY --env production"]);
            expect(calls[0]?.descriptor.input).toBe("prod-value");
            expect(result.data).toStrictEqual({ pushed: ["PROD_ONLY"], subcommand: "push", target: "production" });
        });

        it.each([
            ["symlink", symlinkSync],
            ["hard link", linkSync],
        ])("push --prod refuses a .dev.vars.production that is a %s to the bare .dev.vars, and pushes nothing", async (_kind, link) => {
            expect.assertions(3);

            writeFileSync(join(workdir, ".dev.vars"), 'RESEND_API_KEY="re_dev"\nLUNORA_ADMIN_TOKEN="devtoken"\n', "utf8");
            link(join(workdir, ".dev.vars"), join(workdir, ".dev.vars.production"));

            const { logger, recorded } = recordingLogger();
            const { calls, spawner } = createRecordingSpawner();
            const result = await runEnvCommand({ cwd: workdir, logger, prod: true, spawner, subcommand: "push", yes: true });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(calls).toHaveLength(0);
            expect(recorded.errors.join("\n")).toContain("is a link to .dev.vars");
        });

        it("push --prod refuses a .dev.vars.production linked to another environment's file, and pushes nothing", async () => {
            expect.assertions(3);

            writeFileSync(join(workdir, ".dev.vars.development"), 'RESEND_API_KEY="re_dev"\n', "utf8");
            symlinkSync(join(workdir, ".dev.vars.development"), join(workdir, ".dev.vars.production"));

            const { logger, recorded } = recordingLogger();
            const { calls, spawner } = createRecordingSpawner();
            const result = await runEnvCommand({ cwd: workdir, logger, prod: true, spawner, subcommand: "push", yes: true });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(calls).toHaveLength(0);
            expect(recorded.errors.join("\n")).toContain("is a link to .dev.vars.development");
        });

        it("set --env staging refuses a .dev.vars.staging linked to .dev.vars, and leaves both untouched", async () => {
            expect.assertions(3);

            writeFileSync(join(workdir, ".dev.vars"), "LOCAL=1\n", "utf8");
            symlinkSync(join(workdir, ".dev.vars"), join(workdir, ".dev.vars.staging"));

            const { logger, recorded } = recordingLogger();
            const result = await runEnvCommand({ cwd: workdir, env: "staging", key: "FOO", logger, subcommand: "set", value: "bar" });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(readFileSync(join(workdir, ".dev.vars"), "utf8")).toBe("LOCAL=1\n");
            expect(recorded.errors.join("\n")).toContain("is a link to .dev.vars");
        });

        it("push --env Production never reads a case-only sibling's values through a link", async () => {
            expect.assertions(3);

            const expected = caseOnlySiblingFixture(workdir);
            const { logger, recorded } = recordingLogger();
            const { calls, spawner } = createRecordingSpawner();
            const result = await runEnvCommand({ cwd: workdir, env: "Production", logger, spawner, subcommand: "push", yes: true });

            expect(result.code).toBe(expected.code);
            expect(calls.map((call) => call.descriptor.args.join(" "))).toStrictEqual(expected.calls);
            expect(recorded.errors.join("\n")).toMatch(expected.error);
        });

        it("push --env staging refuses a key whose minted value a failed deploy push left unconfirmed", async () => {
            expect.assertions(3);

            writeFileSync(join(workdir, ".dev.vars.staging"), `AUTH_SECRET="old"\n${UNCONFIRMED_MINT_MARKER}AUTH_SECRET="minted"\n`, "utf8");

            const { logger, recorded } = recordingLogger();
            const { calls, spawner } = createRecordingSpawner();
            const result = await runEnvCommand({ cwd: workdir, env: "staging", logger, spawner, subcommand: "push", yes: true });

            // Pushing "old" could overwrite "minted" if the failed push did apply it.
            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(calls).toHaveLength(0);
            expect(recorded.errors.join("\n")).toMatch(/AUTH_SECRET.*Keep exactly one of the two values/su);
        });

        it("unset --env staging refuses a .dev.vars.staging linked to .dev.vars, and keeps the link", async () => {
            expect.assertions(3);

            writeFileSync(join(workdir, ".dev.vars"), "FOO=1\nLOCAL=2\n", "utf8");
            symlinkSync(join(workdir, ".dev.vars"), join(workdir, ".dev.vars.staging"));

            const { logger } = recordingLogger();
            const result = await runEnvCommand({ cwd: workdir, env: "staging", key: "FOO", logger, subcommand: "unset" });

            // Rewriting would replace the link with a regular file of dev values that a staging push uploads.
            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(lstatSync(join(workdir, ".dev.vars.staging")).isSymbolicLink()).toBe(true);
            expect(readFileSync(join(workdir, ".dev.vars"), "utf8")).toBe("FOO=1\nLOCAL=2\n");
        });

        it("push --prod refuses a .dev.vars.production linked to a bare file stored as .DEV.VARS", async () => {
            expect.assertions(3);

            // How a case-preserving, case-insensitive filesystem may list the bare file.
            writeFileSync(join(workdir, ".DEV.VARS"), 'LUNORA_ADMIN_TOKEN="devtoken"\n', "utf8");
            symlinkSync(join(workdir, ".DEV.VARS"), join(workdir, ".dev.vars.production"));

            const { logger, recorded } = recordingLogger();
            const { calls, spawner } = createRecordingSpawner();
            const result = await runEnvCommand({ cwd: workdir, logger, prod: true, spawner, subcommand: "push", yes: true });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(calls).toHaveLength(0);
            expect(recorded.errors.join("\n")).toContain("is a link to .DEV.VARS");
        });

        it("push --prod refuses a .dev.vars.production that is a symlink to a file outside the project", async () => {
            expect.assertions(3);

            const outside = mkdtempSync(join(tmpdir(), "lunora-cli-env-outside-"));

            writeFileSync(join(outside, ".env"), 'HOST_TOKEN="host"\n', "utf8");
            symlinkSync(join(outside, ".env"), join(workdir, ".dev.vars.production"));

            const { logger, recorded } = recordingLogger();
            const { calls, spawner } = createRecordingSpawner();
            const result = await runEnvCommand({ cwd: workdir, logger, prod: true, spawner, subcommand: "push", yes: true });

            rmSync(outside, { force: true, recursive: true });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(calls).toHaveLength(0);
            expect(recorded.errors.join("\n")).toMatch(/is a link to .*\.env/u);
        });

        it("push --from-dev-vars pushes the bare file to a named environment", async () => {
            expect.assertions(3);

            writeFileSync(join(workdir, ".dev.vars"), 'RESEND_API_KEY="re_live"\n', "utf8");

            const { logger } = recordingLogger();
            const { calls, spawner } = createRecordingSpawner();
            const result = await runEnvCommand({ cwd: workdir, env: "staging", fromDevVars: true, logger, spawner, subcommand: "push", yes: true });

            expect(result.code).toBe(0);
            expect(calls.map((call) => call.descriptor.args.join(" "))).toStrictEqual(["exec wrangler secret put RESEND_API_KEY --env staging"]);
            expect(calls[0]?.descriptor.input).toBe("re_live");
        });

        it("push --from-dev-vars still refuses a key deploy always mints fresh, and pushes nothing", async () => {
            expect.assertions(3);

            writeFileSync(join(workdir, ".dev.vars"), 'RESEND_API_KEY="re_live"\nLUNORA_ADMIN_TOKEN="devtoken"\n', "utf8");

            const { logger, recorded } = recordingLogger();
            const { calls, spawner } = createRecordingSpawner();
            const result = await runEnvCommand({ cwd: workdir, fromDevVars: true, logger, prod: true, spawner, subcommand: "push", yes: true });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(calls).toHaveLength(0);
            expect(recorded.errors.join("\n")).toContain("LUNORA_ADMIN_TOKEN");
        });

        it("push --from-dev-vars fails, and pushes nothing, when .dev.vars does not exist", async () => {
            expect.assertions(3);

            const { logger, recorded } = recordingLogger();
            const { calls, spawner } = createRecordingSpawner();
            const result = await runEnvCommand({ cwd: workdir, env: "staging", fromDevVars: true, logger, spawner, subcommand: "push", yes: true });

            // The source was named explicitly, so its absence is not an empty push to report as done.
            expect(result.code).toBe(EXIT_CODE.NOT_FOUND);
            expect(calls).toHaveLength(0);
            expect(recorded.errors.join("\n")).toContain(".dev.vars does not exist");
        });

        it("--from-dev-vars without a named environment is a usage error", async () => {
            expect.assertions(2);

            writeFileSync(join(workdir, ".dev.vars"), 'RESEND_API_KEY="re_live"\n', "utf8");

            const { logger } = recordingLogger();
            const { calls, spawner } = createRecordingSpawner();
            const result = await runEnvCommand({ cwd: workdir, fromDevVars: true, logger, spawner, subcommand: "push", yes: true });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(calls).toHaveLength(0);
        });

        it("refuses an environment name that is not a plain filename fragment", async () => {
            expect.assertions(2);

            const { logger } = recordingLogger();
            const result = await runEnvCommand({ cwd: workdir, env: "../escape", key: "FOO", logger, subcommand: "set", value: "bar" });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(existsSync(join(workdir, "..", "escape"))).toBe(false);
        });

        it("refuses --env Example, which names the committed .dev.vars.example on a case-insensitive filesystem", async () => {
            expect.assertions(2);

            const { logger } = recordingLogger();
            const result = await runEnvCommand({ cwd: workdir, env: "Example", key: "AUTH_SECRET", logger, subcommand: "set", value: "s3cret" });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(existsSync(join(workdir, ".dev.vars.Example"))).toBe(false);
        });

        it("push --env staging names --env staging in the commands that fix a placeholder", async () => {
            expect.assertions(4);

            writeFileSync(join(workdir, ".dev.vars.staging"), 'AUTH_SECRET="replace-me"\n', "utf8");

            const { logger, recorded } = recordingLogger();
            const { spawner } = createRecordingSpawner();
            const result = await runEnvCommand({ cwd: workdir, env: "staging", logger, spawner, subcommand: "push", yes: true });
            const message = recorded.errors.join("\n");

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(message).toContain("lunora doctor --env staging");
            expect(message).toContain("lunora env generate --set --env staging");
            expect(message).toContain("lunora env set --env staging");
        });

        it("push --env staging --from-dev-vars points the placeholder fix-ups at .dev.vars, not .dev.vars.staging", async () => {
            expect.assertions(5);

            writeFileSync(join(workdir, ".dev.vars"), 'AUTH_SECRET="replace-me"\n', "utf8");
            writeFileSync(join(workdir, ".dev.vars.staging"), 'AUTH_SECRET="s3cret"\n', "utf8");
            // The fix-ups name the bare file only while no CLOUDFLARE_ENV is set, so the test controls the shell's.
            vi.stubEnv("CLOUDFLARE_ENV", "");

            try {
                const { logger, recorded } = recordingLogger();
                const { spawner } = createRecordingSpawner();
                const result = await runEnvCommand({ cwd: workdir, env: "staging", fromDevVars: true, logger, spawner, subcommand: "push", yes: true });
                const message = recorded.errors.join("\n");

                expect(result.code).toBe(EXIT_CODE.USAGE);
                expect(message).toContain("lunora env generate --set`");
                expect(message).toContain("lunora env set <KEY> <VALUE>");
                expect(message).not.toMatch(/lunora (?:env generate --set|env set|doctor) --env/u);
                expect(message).toContain("lunora env push --yes --env staging --from-dev-vars");
            } finally {
                vi.unstubAllEnvs();
            }
        });

        it("push --from-dev-vars does not point the fix-ups at a file they would not edit while CLOUDFLARE_ENV is set", async () => {
            expect.assertions(3);

            writeFileSync(join(workdir, ".dev.vars"), 'AUTH_SECRET="replace-me"\n', "utf8");
            vi.stubEnv("CLOUDFLARE_ENV", "staging");

            try {
                const { logger, recorded } = recordingLogger();
                const { spawner } = createRecordingSpawner();
                const result = await runEnvCommand({ cwd: workdir, env: "staging", fromDevVars: true, logger, spawner, subcommand: "push", yes: true });
                const message = recorded.errors.join("\n");

                // `env set`, `env generate --set` and `doctor` act on CLOUDFLARE_ENV's file here, not on the bare .dev.vars the retry reads.
                expect(result.code).toBe(EXIT_CODE.USAGE);
                expect(message).not.toMatch(/lunora (?:doctor|env generate --set|env set <KEY>)/u);
                expect(message).toContain("by hand");
            } finally {
                vi.unstubAllEnvs();
            }
        });

        it("set --env staging writes .dev.vars.staging, leaves .dev.vars alone and git-ignores the sibling", async () => {
            expect.assertions(4);

            const { logger } = recordingLogger();
            const result = await runEnvCommand({ cwd: workdir, env: "staging", key: "FOO", logger, subcommand: "set", value: "bar" });

            expect(result.code).toBe(0);
            expect(readFileSync(join(workdir, ".dev.vars.staging"), "utf8")).toContain("FOO=");
            expect(existsSync(join(workdir, ".dev.vars"))).toBe(false);
            expect(readFileSync(join(workdir, ".gitignore"), "utf8")).toContain(".dev.vars.*");
        });

        it.each([
            ["set", { key: "FOO", subcommand: "set", value: "bar" }],
            ["generate --set", { key: "AUTH_SECRET", set: true, subcommand: "generate" }],
        ] as const)("%s --env staging refuses a .dev.vars.staging that git already tracks", async (_name, command) => {
            expect.assertions(3);

            writeFileSync(join(workdir, ".dev.vars.staging"), "OK=1\n", "utf8");
            // eslint-disable-next-line sonarjs/no-os-command-from-path -- `git` must resolve from PATH; fixed args, no shell.
            execFileSync("git", ["init", "-q"], { cwd: workdir });
            // eslint-disable-next-line sonarjs/no-os-command-from-path -- `git` must resolve from PATH; fixed args, no shell.
            execFileSync("git", ["add", ".dev.vars.staging"], { cwd: workdir });

            const { logger, recorded } = recordingLogger();
            const result = await runEnvCommand({ cwd: workdir, env: "staging", logger, ...command });

            // An ignore pattern does not apply to a tracked file, so the secret would be committable.
            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(readFileSync(join(workdir, ".dev.vars.staging"), "utf8")).toBe("OK=1\n");
            expect(recorded.errors.join("\n")).toContain("git rm --cached .dev.vars.staging");
        });

        it("set --env Production refuses when git tracks .dev.vars.production", async () => {
            expect.assertions(2);

            writeFileSync(join(workdir, ".dev.vars.production"), "OK=1\n", "utf8");
            // eslint-disable-next-line sonarjs/no-os-command-from-path -- `git` must resolve from PATH; fixed args, no shell.
            execFileSync("git", ["init", "-q"], { cwd: workdir });
            // eslint-disable-next-line sonarjs/no-os-command-from-path -- `git` must resolve from PATH; fixed args, no shell.
            execFileSync("git", ["add", ".dev.vars.production"], { cwd: workdir });

            const { logger, recorded } = recordingLogger();
            const result = await runEnvCommand({ cwd: workdir, env: "Production", key: "FOO", logger, subcommand: "set", value: "bar" });

            // On a case-insensitive filesystem the write would land in the tracked file.
            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(recorded.errors.join("\n")).toContain("git rm --cached .dev.vars.Production");
        });

        it("set --env staging refuses when .gitignore cannot be updated, and writes no secret", async () => {
            expect.assertions(3);

            // A directory where `.gitignore` should be: the ignore patterns cannot be written.
            mkdirSync(join(workdir, ".gitignore"));

            const { logger, recorded } = recordingLogger();
            const result = await runEnvCommand({ cwd: workdir, env: "staging", key: "FOO", logger, subcommand: "set", value: "bar" });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(existsSync(join(workdir, ".dev.vars.staging"))).toBe(false);
            expect(recorded.errors.join("\n")).toContain(".gitignore could not be updated");
        });

        it("set --env staging refuses when .gitignore is a symlink, which git does not read", async () => {
            expect.assertions(3);

            writeFileSync(join(workdir, "shared-ignore"), ".dev.vars\n.dev.vars.*\n!.dev.vars.example\n", "utf8");
            symlinkSync(join(workdir, "shared-ignore"), join(workdir, ".gitignore"));

            const { logger, recorded } = recordingLogger();
            const result = await runEnvCommand({ cwd: workdir, env: "staging", key: "FOO", logger, subcommand: "set", value: "bar" });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(existsSync(join(workdir, ".dev.vars.staging"))).toBe(false);
            expect(recorded.errors.join("\n")).toContain(".gitignore is a symlink");
        });

        it("generate --set --env staging refuses a symlinked .gitignore before it judges or mints any value", async () => {
            expect.assertions(2);

            // Every key already live: without the early check this stops at "rotating is irreversible" instead.
            writeFileSync(join(workdir, ".dev.vars.staging"), `AUTH_SECRET="${"a".repeat(64)}"\n`, "utf8");
            writeFileSync(join(workdir, "shared-ignore"), ".dev.vars\n.dev.vars.*\n!.dev.vars.example\n", "utf8");
            symlinkSync(join(workdir, "shared-ignore"), join(workdir, ".gitignore"));

            const { logger, recorded } = recordingLogger();
            const result = await runEnvCommand({ cwd: workdir, env: "staging", key: "AUTH_SECRET", logger, set: true, subcommand: "generate" });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(recorded.errors.join("\n")).toContain(".gitignore is a symlink");
        });

        it("generate --set --env staging mints a mintable key declared only in the bare .dev.vars", async () => {
            expect.assertions(2);

            // Deploy --env staging requires the bare file's secret keys on staging too.
            writeFileSync(join(workdir, ".dev.vars"), 'STORAGE_SIGNING_SECRET="local-dev"\n', "utf8");

            const { logger } = recordingLogger();
            const result = await runEnvCommand({ cwd: workdir, env: "staging", logger, set: true, subcommand: "generate" });

            expect(result.code).toBe(0);
            expect(readFileSync(join(workdir, ".dev.vars.staging"), "utf8")).toMatch(/STORAGE_SIGNING_SECRET="?[a-f0-9]{64}/u);
        });

        it("generate --set --prod writes .dev.vars.production, the file push --prod reads", async () => {
            expect.assertions(3);

            const { logger } = recordingLogger();
            const result = await runEnvCommand({ cwd: workdir, key: "AUTH_SECRET", logger, prod: true, set: true, subcommand: "generate" });

            expect(result.code).toBe(0);
            expect(readFileSync(join(workdir, ".dev.vars.production"), "utf8")).toMatch(/AUTH_SECRET="?[a-f0-9]{64}/u);
            expect(existsSync(join(workdir, ".dev.vars"))).toBe(false);
        });

        it.each([
            ["a plain remote secret name", "REMOTE_KEY", "REMOTE_KEY"],
            ["a remote secret name carrying terminal controls", HOSTILE_BODY, HOSTILE_BODY_INERT],
        ])("diff prints %s without terminal controls", async (_label, remoteName, printed) => {
            expect.assertions(2);

            writeFileSync(join(workdir, ".dev.vars"), 'REAL_KEY="x"\n', "utf8");

            const { logger, recorded } = recordingLogger();

            await runEnvCommand({
                cwd: workdir,
                logger,
                secretLister: async () => {
                    return { names: ["REAL_KEY", remoteName], ok: true };
                },
                subcommand: "diff",
            });

            expect(recorded.infos.join(" ")).not.toMatch(TERMINAL_CONTROL);
            expect(recorded.infos).toContain(`remote only (in Cloudflare, not .dev.vars): ${printed}`);
        });

        it("diff does not list a development-only key as local drift to push", async () => {
            expect.assertions(1);

            writeFileSync(join(workdir, ".dev.vars"), 'LUNORA_DEV_PAYMENT_SECRET="local-only"\n', "utf8");

            const { logger, recorded } = recordingLogger();

            await runEnvCommand({
                cwd: workdir,
                logger,
                secretLister: async () => {
                    return { names: [], ok: true };
                },
                subcommand: "diff",
            });

            expect(recorded.infos.join("\n")).not.toContain("LUNORA_DEV_PAYMENT_SECRET");
        });

        it("diff does not list the development marker as local drift to push", async () => {
            expect.assertions(1);

            writeFileSync(join(workdir, ".dev.vars"), 'WORKER_ENV="development"\n', "utf8");

            const { logger, recorded } = recordingLogger();

            await runEnvCommand({
                cwd: workdir,
                logger,
                secretLister: async () => {
                    return { names: [], ok: true };
                },
                subcommand: "diff",
            });

            expect(recorded.infos.join("\n")).not.toContain("WORKER_ENV");
        });

        describe("diff and a WORKER_ENV secret already on the deployment", () => {
            const diffAgainst = async (
                file: string,
                remoteNames: string[],
                environment?: string,
                extra: { fromDevVars?: boolean; temporary?: boolean } = {},
            ) => {
                writeFileSync(join(workdir, ".dev.vars"), file, "utf8");

                const { logger, recorded } = recordingLogger();

                await runEnvCommand({
                    cwd: workdir,
                    env: environment,
                    ...extra,
                    logger,
                    secretLister: async () => {
                        return { names: remoteNames, ok: true };
                    },
                    subcommand: "diff",
                });

                return recorded;
            };

            it("warns, without claiming to know the value, when the deployment has WORKER_ENV and the file holds only a development marker", async () => {
                expect.assertions(4);

                const recorded = await diffAgainst('WORKER_ENV="development"\nREAL_KEY="x"\n', ["WORKER_ENV", "REAL_KEY"]);

                expect(recorded.warnings.join("\n")).toContain("cannot be read back");
                expect(recorded.warnings.join("\n")).toContain("secret put WORKER_ENV");
                expect(recorded.warnings.join("\n")).not.toContain("env unset");
                expect(recorded.warnings.join("\n")).toContain("cannot check whether it is a development marker");
            });

            it("names every environment variable the deployment has and the file has no deliberate value for", async () => {
                expect.assertions(4);

                const recorded = await diffAgainst('NODE_ENV="development"\nREAL_KEY="x"\n', ["NODE_ENV", "CF_ENV", "WORKER_ENV", "REAL_KEY"]);
                const warning = recorded.warnings.join("\n");

                expect(warning).toContain("CF_ENV, NODE_ENV, WORKER_ENV are secrets");
                expect(warning).toContain("secret put CF_ENV");
                expect(warning).toContain("secret put NODE_ENV");
                expect(warning).toContain("secret put WORKER_ENV");
            });

            it("replaces only the marker, never the whole file: the suggested command is per key and warns off `env push`", async () => {
                expect.assertions(4);

                // The file holds a locally generated admin token that `env push` would upload over the live one.
                const recorded = await diffAgainst('LUNORA_ADMIN_TOKEN="local-generated"\nREAL_KEY="x"\n', ["WORKER_ENV", "REAL_KEY", "LUNORA_ADMIN_TOKEN"]);
                const warning = recorded.warnings.join("\n");

                expect(warning).toContain("secret put WORKER_ENV");
                expect(warning).not.toContain("secret put LUNORA_ADMIN_TOKEN");
                expect(warning).toContain("Do not use `lunora env push` for this: it uploads every entry in .dev.vars");
                expect(warning).not.toMatch(/run `lunora env push/u);
            });

            it("names the environment in the suggested command", async () => {
                expect.assertions(1);

                writeFileSync(join(workdir, ".dev.vars.production"), 'REAL_KEY="x"\n', "utf8");

                const recorded = await diffAgainst('REAL_KEY="x"\n', ["WORKER_ENV", "REAL_KEY"], "production");

                expect(recorded.warnings.join("\n")).toContain("secret put WORKER_ENV --env production");
            });

            it("scopes the suggested command like the run: environment and temporary deployments", async () => {
                expect.assertions(3);

                const named = await diffAgainst('REAL_KEY="x"\n', ["WORKER_ENV", "REAL_KEY"], "production", { fromDevVars: true });
                const temporary = await diffAgainst('REAL_KEY="x"\n', ["WORKER_ENV", "REAL_KEY"], undefined, { temporary: true });
                const both = await diffAgainst('REAL_KEY="x"\n', ["WORKER_ENV", "REAL_KEY"], "staging", { fromDevVars: true, temporary: true });

                expect(named.warnings.join("\n")).toContain("secret put WORKER_ENV --env production");
                expect(temporary.warnings.join("\n")).toContain("secret put WORKER_ENV --temporary");
                expect(both.warnings.join("\n")).toContain("secret put WORKER_ENV --env staging --temporary");
            });

            it("stays quiet when the file holds a deliberate WORKER_ENV, or the deployment has none", async () => {
                expect.assertions(2);

                const deliberate = await diffAgainst('WORKER_ENV="production"\nREAL_KEY="x"\n', ["WORKER_ENV", "REAL_KEY"]);
                const absent = await diffAgainst('WORKER_ENV="development"\nREAL_KEY="x"\n', ["REAL_KEY"]);

                // Other required names (the admin token here) may still be missing on the target; only WORKER_ENV is under test.
                expect(deliberate.warnings.filter((warning) => warning.includes("WORKER_ENV"))).toStrictEqual([]);
                expect(absent.warnings.filter((warning) => warning.includes("WORKER_ENV"))).toStrictEqual([]);
            });
        });

        it("diff --from-dev-vars suggests a push of the same bare file", async () => {
            expect.assertions(1);

            writeFileSync(join(workdir, ".dev.vars"), 'DEV_ONLY="x"\n', "utf8");

            const { logger, recorded } = recordingLogger();

            await runEnvCommand({
                cwd: workdir,
                env: "staging",
                fromDevVars: true,
                logger,
                secretLister: async () => {
                    return { names: [], ok: true };
                },
                subcommand: "diff",
            });

            expect(recorded.infos.join("\n")).toContain("lunora env push --yes --env staging --from-dev-vars");
        });

        it("diff --from-dev-vars never suggests pushing a key deploy generates", async () => {
            expect.assertions(2);

            writeFileSync(join(workdir, ".dev.vars"), 'DEV_ONLY="x"\nLUNORA_ADMIN_TOKEN="devtoken"\n', "utf8");

            const { logger, recorded } = recordingLogger();

            await runEnvCommand({
                cwd: workdir,
                env: "staging",
                fromDevVars: true,
                logger,
                secretLister: async () => {
                    return { names: [], ok: true };
                },
                subcommand: "diff",
            });

            const adminLine = recorded.infos.find((line) => line.includes("LUNORA_ADMIN_TOKEN")) ?? "";

            // `env push --from-dev-vars` refuses it, so the hint would only lead to a usage error.
            expect(adminLine).not.toContain("--from-dev-vars");
            expect(adminLine).toContain("lunora deploy --env staging");
        });

        it("refuses --env example, whose .dev.vars.example file is kept visible to git", async () => {
            expect.assertions(2);

            const { logger } = recordingLogger();
            const result = await runEnvCommand({ cwd: workdir, env: "example", key: "AUTH_SECRET", logger, subcommand: "set", value: "s3cret" });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(existsSync(join(workdir, ".dev.vars.example"))).toBe(false);
        });

        it("list and diff --env staging read .dev.vars.staging", async () => {
            expect.assertions(2);

            writeFileSync(join(workdir, ".dev.vars"), 'DEV_ONLY="x"\n', "utf8");
            writeFileSync(join(workdir, ".dev.vars.staging"), 'STAGING_ONLY="y"\n', "utf8");

            const { logger } = recordingLogger();
            const list = await runEnvCommand({ cwd: workdir, env: "staging", logger, subcommand: "list" });
            const diff = await runEnvCommand({
                cwd: workdir,
                env: "staging",
                logger,
                secretLister: async () => {
                    return { names: [], ok: true };
                },
                subcommand: "diff",
            });

            expect(list.data).toStrictEqual({ file: ".dev.vars.staging", keys: ["STAGING_ONLY"], subcommand: "list" });
            expect(diff.data).toStrictEqual({
                both: [],
                localOnly: ["STAGING_ONLY"],
                missingRequired: ["LUNORA_ADMIN_TOKEN"],
                remoteOnly: [],
                subcommand: "diff",
            });
        });
    });

    describe("diff", () => {
        const stubLister =
            (names: string[], ok = true) =>
            async () => {
                return { names, ok, error: ok ? undefined : "boom" };
            };

        it("diff surfaces a wrangler failure as exit 1", async () => {
            expect.assertions(1);

            const { logger } = recordingLogger();
            const result = await runEnvCommand({ cwd: workdir, logger, secretLister: stubLister([], false), subcommand: "diff" });

            expect(result.code).toBe(1);
        });

        it("diff --env staging targets staging rather than production", async () => {
            expect.assertions(1);

            let seenEnv: string | undefined;
            const lister = async (inputs: { env?: string }): Promise<{ names: string[]; ok: boolean }> => {
                seenEnv = inputs.env;

                return { names: [], ok: true };
            };

            const { logger } = recordingLogger();

            await runEnvCommand({ cwd: workdir, env: "staging", logger, secretLister: lister, subcommand: "diff" });

            expect(seenEnv).toBe("staging");
        });

        it("diff reports local-only and remote-only keys", async () => {
            expect.assertions(3);

            writeFileSync(join(workdir, ".dev.vars"), 'SHARED="x"\nLOCAL_ONLY="y"\n', "utf8");

            const { logger, recorded } = recordingLogger();
            const result = await runEnvCommand({ cwd: workdir, logger, secretLister: stubLister(["SHARED", "REMOTE_ONLY"]), subcommand: "diff" });

            expect(result.code).toBe(0);

            const infos = recorded.infos.join("\n");

            expect(infos).toContain("LOCAL_ONLY");
            expect(infos).toContain("REMOTE_ONLY");
        });

        // The gate and `env diff` read one list: a name the wrangler config requires is missing on the target
        // whether or not a local file carries it.
        it("diff reports a secrets.required name the target lacks, and not one it has", async () => {
            expect.assertions(3);

            writeFileSync(join(workdir, "wrangler.jsonc"), '{ "name": "app", "secrets": { "required": ["WEBHOOK_SECRET", "DEPLOYED_KEY"] } }', "utf8");

            const { logger, recorded } = recordingLogger();
            const result = await runEnvCommand({
                cwd: workdir,
                logger,
                secretLister: stubLister(["DEPLOYED_KEY", "LUNORA_ADMIN_TOKEN"]),
                subcommand: "diff",
            });

            expect(result.data).toMatchObject({ missingRequired: ["WEBHOOK_SECRET"], subcommand: "diff" });
            expect(recorded.warnings.join("\n")).toContain("wrangler secret put WEBHOOK_SECRET");
            expect(recorded.successes).toStrictEqual([]);
        });

        // The gate asks for a secret-named key from the bare `.dev.vars` too, so diff does not report a match while the gate would refuse.
        it("diff reports a key the bare .dev.vars requires and a named target lacks", async () => {
            expect.assertions(2);

            writeFileSync(join(workdir, ".dev.vars"), 'CUSTOM_API_KEY="local"\n', "utf8");
            writeFileSync(join(workdir, ".dev.vars.staging"), 'STAGING_ONLY="x"\n', "utf8");

            const { logger } = recordingLogger();
            const result = await runEnvCommand({
                cwd: workdir,
                env: "staging",
                logger,
                secretLister: stubLister(["STAGING_ONLY", "LUNORA_ADMIN_TOKEN"]),
                subcommand: "diff",
            });

            expect(result.data).toMatchObject({ missingRequired: ["CUSTOM_API_KEY"] });
            expect(result.code).toBe(0);
        });

        it("diff quotes a required name with shell syntax, so the hint pastes back as one argument", async () => {
            expect.assertions(1);

            writeFileSync(join(workdir, "wrangler.jsonc"), '{ "name": "app", "secrets": { "required": ["WEBHOOK SECRET"] } }', "utf8");

            const { logger, recorded } = recordingLogger();

            await runEnvCommand({ cwd: workdir, logger, secretLister: stubLister([]), subcommand: "diff" });

            expect(recorded.warnings.join("\n")).toContain("secret put 'WEBHOOK SECRET'");
        });

        it("diff keeps --temporary in the hint for a required name a temporary deployment lacks", async () => {
            expect.assertions(1);

            writeFileSync(join(workdir, "wrangler.jsonc"), '{ "name": "app", "secrets": { "required": ["WEBHOOK_SECRET"] } }', "utf8");

            const { logger, recorded } = recordingLogger();

            await runEnvCommand({ cwd: workdir, logger, secretLister: stubLister([]), subcommand: "diff", temporary: true });

            expect(recorded.warnings.join("\n")).toContain("secret put WEBHOOK_SECRET --temporary");
        });

        it("diff does not list a wrangler var as local only, or advise a secret upload for it", async () => {
            expect.assertions(2);

            writeFileSync(join(workdir, "wrangler.jsonc"), '{ "name": "app", "vars": { "AUTH_URL": "https://app.acme.dev" } }', "utf8");
            writeFileSync(join(workdir, ".dev.vars"), 'AUTH_URL="http://localhost:5173"\n', "utf8");

            const { logger, recorded } = recordingLogger();

            await runEnvCommand({ cwd: workdir, logger, secretLister: stubLister([]), subcommand: "diff" });

            expect(recorded.infos.filter((line) => line.startsWith("local only"))).toStrictEqual([]);
            expect(recorded.infos.join("\n")).toContain("AUTH_URL is a plain var in wrangler.jsonc");
        });

        it("diff does not offer to push an optional key that is empty", async () => {
            expect.assertions(2);

            writeFileSync(join(workdir, ".dev.vars.example"), "# lunora:optional\nSOMETHING_PREVIOUS=\n", "utf8");
            writeFileSync(join(workdir, ".dev.vars"), 'SOMETHING_PREVIOUS=""\nREAL_KEY="x"\n', "utf8");

            const { logger } = recordingLogger();
            const result = await runEnvCommand({ cwd: workdir, logger, secretLister: stubLister([]), subcommand: "diff" });

            expect(result.data).toMatchObject({ localOnly: ["REAL_KEY"] });
            expect(result.data).not.toMatchObject({ localOnly: expect.arrayContaining(["SOMETHING_PREVIOUS"]) });
        });
    });

    describe("optional and declared secrets", () => {
        it("push uploads the filled keys, skips an empty optional one, and warns about a required name the file lacks", async () => {
            expect.assertions(3);

            writeFileSync(join(workdir, "wrangler.jsonc"), '{ "name": "app", "secrets": { "required": ["WEBHOOK_SECRET"] } }', "utf8");
            writeFileSync(join(workdir, ".dev.vars.example"), "# lunora:optional\nSOMETHING_PREVIOUS=\n", "utf8");
            writeFileSync(join(workdir, ".dev.vars"), 'SOMETHING_PREVIOUS=""\nREAL_KEY="real-value"\n', "utf8");

            const { logger, recorded } = recordingLogger();
            const { calls, spawner } = createRecordingSpawner();
            const result = await runEnvCommand({ cwd: workdir, logger, spawner, subcommand: "push", yes: true });

            expect(result.data).toMatchObject({ pushed: ["REAL_KEY"] });
            expect(calls).toHaveLength(1);
            expect(recorded.warnings.join("\n")).toContain("WEBHOOK_SECRET");
        });

        it("push names the environment in the hints for a required name the file lacks", async () => {
            expect.assertions(2);

            writeFileSync(
                join(workdir, "wrangler.jsonc"),
                '{ "name": "app", "env": { "staging": { "secrets": { "required": ["WEBHOOK_SECRET"] } } } }',
                "utf8",
            );
            writeFileSync(join(workdir, ".dev.vars.staging"), 'REAL_KEY="real-value"\n', "utf8");

            const { logger, recorded } = recordingLogger();
            const { spawner } = createRecordingSpawner();

            await runEnvCommand({ cwd: workdir, env: "staging", logger, spawner, subcommand: "push", yes: true });

            expect(recorded.warnings.join("\n")).toContain("lunora env set --env staging <KEY> <VALUE>");
            expect(recorded.warnings.join("\n")).toContain("wrangler secret put <KEY> --env staging");
        });

        it("push --from-dev-vars points the file hint at the bare .dev.vars, and the wrangler hint at the environment", async () => {
            expect.assertions(2);

            writeFileSync(
                join(workdir, "wrangler.jsonc"),
                '{ "name": "app", "env": { "staging": { "secrets": { "required": ["WEBHOOK_SECRET"] } } } }',
                "utf8",
            );
            writeFileSync(join(workdir, ".dev.vars"), 'REAL_KEY="real-value"\n', "utf8");

            const { logger, recorded } = recordingLogger();
            const { spawner } = createRecordingSpawner();

            await runEnvCommand({ cwd: workdir, env: "staging", fromDevVars: true, logger, spawner, subcommand: "push", yes: true });

            expect(recorded.warnings.join("\n")).toContain("lunora env set <KEY> <VALUE>");
            expect(recorded.warnings.join("\n")).toContain("wrangler secret put <KEY> --env staging");
        });

        // The deploy gate enforces a development-only name that wrangler lists, so the push has to be able to upload it.
        // Wrangler follows CLOUDFLARE_ENV, so the command acts on that environment's file without being told.
        it("acts on the environment CLOUDFLARE_ENV names when no --env is given", async () => {
            expect.assertions(1);

            writeFileSync(join(workdir, ".dev.vars"), 'DEV_ONLY="x"\n', "utf8");
            writeFileSync(join(workdir, ".dev.vars.staging"), 'STAGING_ONLY="y"\n', "utf8");
            vi.stubEnv("CLOUDFLARE_ENV", "staging");

            try {
                const { document } = await runExecute<EnvOptions, EnvCommandData>(execute, {
                    argument: ["list"],
                    commandName: "env",
                    cwd: workdir,
                    options: { format: "json" },
                });

                expect(document?.data).toStrictEqual({ file: ".dev.vars.staging", keys: ["STAGING_ONLY"], subcommand: "list" });
            } finally {
                vi.unstubAllEnvs();
            }
        });

        it("--prod wins over CLOUDFLARE_ENV, so list reads the production file", async () => {
            expect.assertions(1);

            writeFileSync(join(workdir, ".dev.vars.production"), 'PROD_ONLY="p"\n', "utf8");
            writeFileSync(join(workdir, ".dev.vars.staging"), 'STAGING_ONLY="s"\n', "utf8");
            vi.stubEnv("CLOUDFLARE_ENV", "staging");

            try {
                const { document } = await runExecute<EnvOptions, EnvCommandData>(execute, {
                    argument: ["list"],
                    commandName: "env",
                    cwd: workdir,
                    options: { format: "json", prod: true },
                });

                expect(document?.data).toStrictEqual({ file: ".dev.vars.production", keys: ["PROD_ONLY"], subcommand: "list" });
            } finally {
                vi.unstubAllEnvs();
            }
        });

        it("push uploads a development-only name that wrangler lists in secrets.required", async () => {
            expect.assertions(2);

            writeFileSync(join(workdir, "wrangler.jsonc"), '{ "name": "app", "secrets": { "required": ["LUNORA_DEV_PAYMENT_SECRET"] } }', "utf8");
            writeFileSync(join(workdir, ".dev.vars"), 'LUNORA_DEV_PAYMENT_SECRET="signing-value"\nREAL_KEY="real-value"\n', "utf8");

            const { logger } = recordingLogger();
            const { spawner } = createRecordingSpawner();
            const result = await runEnvCommand({ cwd: workdir, logger, spawner, subcommand: "push", yes: true });

            expect(result.data).toMatchObject({ pushed: ["LUNORA_DEV_PAYMENT_SECRET", "REAL_KEY"] });
            expect(result.code).toBe(0);
        });

        it("push warns about a required name even when the file has nothing to upload", async () => {
            expect.assertions(2);

            writeFileSync(join(workdir, "wrangler.jsonc"), '{ "name": "app", "secrets": { "required": ["WEBHOOK_SECRET"] } }', "utf8");
            writeFileSync(join(workdir, ".dev.vars"), "", "utf8");

            const { logger, recorded } = recordingLogger();
            const result = await runEnvCommand({ cwd: workdir, logger, subcommand: "push", yes: true });

            expect(result.code).toBe(0);
            expect(recorded.warnings.join("\n")).toContain("WEBHOOK_SECRET");
        });

        it("generate mints a # lunora:generate key that no local file or wrangler list names", async () => {
            expect.assertions(1);

            writeFileSync(join(workdir, ".dev.vars.example"), "# lunora:generate\nAPP_TOKEN=\n", "utf8");

            const { logger } = recordingLogger();
            const result = await runEnvCommand({ cwd: workdir, logger, subcommand: "generate" });

            expect(result.data !== undefined && "secrets" in result.data ? result.data.secrets.map((entry) => entry.key) : []).toContain("APP_TOKEN");
        });

        it("generate does not mint a package's key the example marks # lunora:optional", async () => {
            expect.assertions(2);

            mkdirSync(join(workdir, "lunora"), { recursive: true });
            writeFileSync(join(workdir, "lunora", "auth.ts"), 'import "@lunora/auth";\n', "utf8");

            const keysOf = async (): Promise<string[]> => {
                const { logger } = recordingLogger();
                const result = await runEnvCommand({ cwd: workdir, logger, subcommand: "generate" });

                return result.data !== undefined && "secrets" in result.data ? result.data.secrets.map((entry) => entry.key) : [];
            };

            await expect(keysOf()).resolves.toContain("AUTH_SECRET");

            writeFileSync(join(workdir, ".dev.vars.example"), "# lunora:optional\nAUTH_SECRET=\n", "utf8");

            await expect(keysOf()).resolves.not.toContain("AUTH_SECRET");
        });

        it("generate mints a required name the example marks # lunora:generate, and no unmarked one", async () => {
            expect.assertions(2);

            writeFileSync(join(workdir, "wrangler.jsonc"), '{ "name": "app", "secrets": { "required": ["ENGINE_SECRET", "PAYMENT_KEY"] } }', "utf8");
            writeFileSync(join(workdir, ".dev.vars.example"), "# lunora:generate\nENGINE_SECRET=replace-me\nPAYMENT_KEY=replace-me\n", "utf8");

            const { logger } = recordingLogger();
            const result = await runEnvCommand({ cwd: workdir, logger, subcommand: "generate" });
            const minted = result.data !== undefined && "secrets" in result.data ? result.data.secrets.map((entry) => entry.key) : [];

            expect(minted).toContain("ENGINE_SECRET");
            expect(minted).not.toContain("PAYMENT_KEY");
        });
    });

    describe("lunora env generate", () => {
        const HEX64 = /^[a-f0-9]{64}$/u;

        it.skipIf(process.platform === "win32")("writes .dev.vars owner-only (mode 0o600) when --set creates it fresh — regression for plan 317", async () => {
            expect.assertions(2);

            const { logger } = recordingLogger();
            const result = await runEnvCommand({ cwd: workdir, key: "AUTH_SECRET", logger, set: true, subcommand: "generate" });

            expect(result.code).toBe(0);
            // eslint-disable-next-line no-bitwise -- checking the permission bits is the point of this test
            expect(statSync(join(workdir, ".dev.vars")).mode & 0o777).toBe(0o600);
        });

        it("writes generated values for the project's mintable secrets with --set (skipping provider keys)", async () => {
            expect.assertions(5);

            // A feature-scaffolded .dev.vars: two mintable secrets + a provider key, all blank.
            writeFileSync(join(workdir, ".dev.vars"), "BETTER_AUTH_SECRET=\nSTORAGE_SIGNING_SECRET=\nRESEND_API_KEY=\n", "utf8");

            const { logger } = recordingLogger();
            const result = await runEnvCommand({ cwd: workdir, logger, set: true, subcommand: "generate" });

            expect(result.code).toBe(0);

            const map = new Map(
                readFileSync(join(workdir, ".dev.vars"), "utf8")
                    .split("\n")
                    .filter((line) => line.includes("="))
                    .map((line) => {
                        const eq = line.indexOf("=");

                        return [line.slice(0, eq), line.slice(eq + 1).replaceAll(/^"|"$/gu, "")] as const;
                    }),
            );

            // Mintable secrets filled with strong hex; the core admin token is added.
            expect(map.get("BETTER_AUTH_SECRET")).toMatch(HEX64);
            expect(map.get("STORAGE_SIGNING_SECRET")).toMatch(HEX64);
            expect(map.get("LUNORA_ADMIN_TOKEN")).toMatch(HEX64);
            // The provider key (Resend) is NOT minted — you obtain it from a dashboard.
            expect(map.get("RESEND_API_KEY")).toBe("");
        });

        it("--set leaves live secrets alone and mints only the blank/placeholder ones", async () => {
            expect.assertions(4);

            const live = "a".repeat(64);

            // STORAGE_SIGNING_SECRET already holds a real value: rotating it
            // invalidates every signed URL outstanding, unrecoverably.
            writeFileSync(join(workdir, ".dev.vars"), `BETTER_AUTH_SECRET=\nSTORAGE_SIGNING_SECRET=${live}\n`, "utf8");

            const { logger, recorded } = recordingLogger();
            const result = await runEnvCommand({ cwd: workdir, logger, set: true, subcommand: "generate" });
            const written = readFileSync(join(workdir, ".dev.vars"), "utf8");

            expect(result.code).toBe(0);
            expect(written).toContain(`STORAGE_SIGNING_SECRET=${live}`);
            expect(written).toMatch(/BETTER_AUTH_SECRET="?[a-f0-9]{64}/u);
            expect(recorded.warnings.join("\n")).toContain("STORAGE_SIGNING_SECRET");
        });

        it("--set keeps a real value that a later placeholder duplicate shadows, and refuses without --yes", async () => {
            expect.assertions(2);

            const live = "c".repeat(64);
            const original = `STORAGE_SIGNING_SECRET=${live}\nSTORAGE_SIGNING_SECRET=\n`;

            writeFileSync(join(workdir, ".dev.vars"), original, "utf8");

            const { logger } = recordingLogger();
            const result = await runEnvCommand({ cwd: workdir, key: "STORAGE_SIGNING_SECRET", logger, set: true, subcommand: "generate" });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(readFileSync(join(workdir, ".dev.vars"), "utf8")).toBe(original);
        });

        it("--set on an explicit key that already holds a live secret refuses without --yes", async () => {
            expect.assertions(4);

            const live = "b".repeat(64);

            writeFileSync(join(workdir, ".dev.vars"), `LUNORA_ADMIN_TOKEN=${live}\n`, "utf8");

            const { logger, recorded } = recordingLogger();
            const refused = await runEnvCommand({ cwd: workdir, key: "LUNORA_ADMIN_TOKEN", logger, set: true, subcommand: "generate" });

            expect(refused.code).toBe(EXIT_CODE.USAGE);
            expect(readFileSync(join(workdir, ".dev.vars"), "utf8")).toContain(live);

            // …and --yes is the deliberate rotation.
            await runEnvCommand({ cwd: workdir, key: "LUNORA_ADMIN_TOKEN", logger, set: true, subcommand: "generate", yes: true });

            expect(readFileSync(join(workdir, ".dev.vars"), "utf8")).not.toContain(live);
            expect(recorded.errors.join("\n")).toContain("--yes");
        });

        it("prints KEY=value to stdout for an explicit key (default, no --set)", async () => {
            expect.assertions(3);

            const writes: string[] = [];
            const spy = vi.spyOn(process.stdout, "write").mockImplementation((chunk: string | Uint8Array) => {
                writes.push(String(chunk));

                return true;
            });

            const { logger } = recordingLogger();

            try {
                const result = await runEnvCommand({ cwd: workdir, key: "AUTH_SECRET", logger, subcommand: "generate" });

                expect(result.code).toBe(0);
            } finally {
                spy.mockRestore();
            }

            const printed = writes.join("");

            expect(printed).toMatch(/^AUTH_SECRET=[a-f0-9]{64}\n$/u);
            // Default mode never touches .dev.vars.
            expect(existsSync(join(workdir, ".dev.vars"))).toBe(false);
        });

        it("rejects an invalid explicit key", async () => {
            expect.assertions(2);

            const { logger, recorded } = recordingLogger();
            const result = await runEnvCommand({ cwd: workdir, key: "bad-key!", logger, subcommand: "generate" });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(recorded.errors.join("\n")).toContain("invalid key");
        });

        /**
         * `--set`'s product is a written `.dev.vars`, not a printed value: the
         * pretty path names the keys and prints nothing else. The json document
         * used to carry `secrets: [{ key, value }]`, which made `--format json`
         * strictly more disclosing than the default for the same flags and put a
         * freshly-minted admin bearer into every CI log and pipe consumer.
         */
        it("--set reports only the written key names, never the minted values", async () => {
            expect.assertions(4);

            const { logger } = recordingLogger();
            const result = await runEnvCommand({ cwd: workdir, format: "json", key: "AUTH_SECRET", logger, set: true, subcommand: "generate" });
            const written = readFileSync(join(workdir, ".dev.vars"), "utf8");
            const minted = /AUTH_SECRET="?([a-f0-9]{64})/u.exec(written)?.[1];

            expect(result.code).toBe(0);
            expect(minted).toMatch(HEX64);
            expect(result.data).toStrictEqual({ subcommand: "generate", written: ["AUTH_SECRET"] });
            // The value really is absent from the whole document, not just from a
            // field somebody remembered to drop.
            expect(JSON.stringify(result.data)).not.toContain(minted);
        });

        it("still returns the minted values WITHOUT --set, which is the point of that mode", async () => {
            expect.assertions(2);

            const { logger } = recordingLogger();
            const result = await runEnvCommand({ cwd: workdir, format: "json", key: "AUTH_SECRET", logger, subcommand: "generate" });

            expect(result.code).toBe(0);
            expect(result.data).toStrictEqual({ secrets: [{ key: "AUTH_SECRET", value: expect.stringMatching(HEX64) }], subcommand: "generate" });
        });
    });
});
