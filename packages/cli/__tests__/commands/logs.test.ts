import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it, onTestFinished } from "vitest";

import { runLogsCommand } from "../../src/commands/logs/handler";
import { EXIT_CODE } from "../../src/util/exit-code";
import type { Logger } from "../../src/util/logger";
import { createRecordingSpawner } from "../../src/util/spawn";

const silentLogger = (): { errors: string[]; logger: Logger } => {
    const errors: string[] = [];

    return {
        errors,
        logger: {
            error: (message) => errors.push(message),
            info: () => {},
            success: () => {},
            warn: () => {},
        },
    };
};

/** A cwd whose nearest package.json declares npm, so `detectPackageManager` resolves npm. */
const npmProjectCwd = (): string => {
    const dir = mkdtempSync(join(tmpdir(), "lunora-cli-logs-npm-"));
    onTestFinished(() => {
        rmSync(dir, { force: true, recursive: true });
    });
    writeFileSync(join(dir, "package.json"), `{ "packageManager": "npm@10.9.0" }\n`, "utf8");

    return dir;
};

describe("lunora logs", () => {
    it("spawns `pnpm exec wrangler tail`", async () => {
        expect.assertions(3);

        const { calls, spawner } = createRecordingSpawner();
        const { logger } = silentLogger();

        const result = await runLogsCommand({ cwd: "/tmp", logger, spawner });

        expect(result.code).toBe(0);
        expect(calls).toHaveLength(1);

        const args = calls[0]?.descriptor.args.join(" ") ?? "";

        expect(args).toContain("wrangler tail");
    });

    it("launches wrangler through npx when the project declares npm", async () => {
        expect.assertions(2);

        const { calls, spawner } = createRecordingSpawner();
        const { logger } = silentLogger();

        await runLogsCommand({ cwd: npmProjectCwd(), logger, spawner });

        expect(calls[0]?.descriptor.command).toBe("npx");
        expect(calls[0]?.descriptor.args).toStrictEqual(["--", "wrangler", "tail"]);
    });

    it("forwards worker name, --env, --format, --status, and --search", async () => {
        expect.assertions(6);

        const { calls, spawner } = createRecordingSpawner();
        const { logger } = silentLogger();

        await runLogsCommand({
            cwd: "/tmp",
            env: "production",
            format: "json",
            logger,
            search: "boom",
            spawner,
            status: "error",
            worker: "my-worker",
        });

        const args = calls[0]?.descriptor.args ?? [];

        // The Worker name is positional and must precede the flags.
        expect(args.indexOf("my-worker")).toBeLessThan(args.indexOf("--env"));
        expect(args).toContain("production");
        expect(args).toContain("--format");
        expect(args).toContain("json");
        expect(args).toContain("--status");
        expect(args).toContain("boom");
    });

    it("forwards --temporary to wrangler tail", async () => {
        expect.assertions(1);

        const { calls, spawner } = createRecordingSpawner();
        const { logger } = silentLogger();

        await runLogsCommand({ cwd: "/tmp", logger, spawner, temporary: true });

        const args = calls[0]?.descriptor.args ?? [];

        expect(args).toContain("--temporary");
    });

    it.each([
        ["celld", "celld"],
        ["node", "node"],
    ])("never runs wrangler for a project whose lunora.config targets %s", async (target, id) => {
        expect.assertions(3);

        const cwd = npmProjectCwd();

        writeFileSync(join(cwd, "lunora.config.ts"), `export default { target: "${target}" };\n`, "utf8");

        const { calls, spawner } = createRecordingSpawner();
        const { logger } = silentLogger();

        const result = await runLogsCommand({ cwd, logger, spawner });

        expect(calls).toHaveLength(0);
        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(result.error).toBe(`logs: deploy target "${id}" has no log tail`);
    });

    it("lets --target override the project's lunora.config target", async () => {
        expect.assertions(2);

        const cwd = npmProjectCwd();

        writeFileSync(join(cwd, "lunora.config.ts"), `export default { target: "celld" };\n`, "utf8");

        const { calls, spawner } = createRecordingSpawner();
        const { logger } = silentLogger();

        await runLogsCommand({ cwd, logger, spawner, target: "cloudflare" });

        expect(calls).toHaveLength(1);
        expect(calls[0]?.descriptor.args).toStrictEqual(["--", "wrangler", "tail"]);
    });

    it("refuses an unknown --target", async () => {
        expect.assertions(2);

        const { calls, spawner } = createRecordingSpawner();
        const { logger } = silentLogger();

        const result = await runLogsCommand({ cwd: npmProjectCwd(), logger, spawner, target: "aws" });

        expect(calls).toHaveLength(0);
        expect(result.code).toBe(EXIT_CODE.USAGE);
    });
});
