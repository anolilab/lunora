import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { InfoCommandResult } from "../../src/commands/info/handler";
import { runInfoCommand } from "../../src/commands/info/handler";
import { EXIT_CODE } from "../../src/util/exit-code";
import type { Logger } from "../../src/util/logger";

const recordingLogger = (): { errors: string[]; lines: string[]; logger: Logger; warns: string[] } => {
    const errors: string[] = [];
    const lines: string[] = [];
    const warns: string[] = [];

    return {
        errors,
        lines,
        logger: {
            error: (message) => errors.push(message),
            info: (message) => lines.push(message),
            success: (message) => lines.push(message),
            warn: (message) => warns.push(message),
        },
        warns,
    };
};

let workdir: string;

const hostile = (label: string): string => `${label}\u001B]0;title\u0007\u001B[2J\u009B\u202E`;

const writeWrangler = (config: Record<string, unknown>): void => {
    writeFileSync(join(workdir, "wrangler.jsonc"), JSON.stringify({ compatibility_date: "2026-01-01", main: "src/index.ts", name: "app", ...config }), "utf8");
};

describe("lunora info --bindings", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-bindings-"));
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    it("lists what the Worker needs without running anything", async () => {
        expect.assertions(3);

        // The point of the command: the manifest is a pure function of the
        // project, so a supervisor planning its graph should not have to start a
        // dev server or produce a bundle to read it.
        writeWrangler({
            d1_databases: [{ binding: "DB", database_name: "app" }],
            r2_buckets: [{ binding: "FILES", bucket_name: "uploads" }],
            triggers: { crons: ["0 9 * * *"] },
        });

        const { lines, logger } = recordingLogger();
        const { code } = await runInfoCommand({ bindings: true, cwd: workdir, logger });
        const output = lines.join("\n");

        expect(code).toBe(0);
        expect(output).toContain("DB");
        expect(output).toContain("0 9 * * *");
    });

    it("names vars without ever printing their values", async () => {
        expect.assertions(2);

        // This is what lets the same document be written into a working tree
        // unasked — it must stay names-only.
        writeWrangler({ vars: { PUBLIC_URL: "https://example.test", SECRET_ISH: "hunter2" } });

        const { lines, logger } = recordingLogger();

        await runInfoCommand({ bindings: true, cwd: workdir, logger });

        const output = lines.join("\n");

        expect(output).toContain("SECRET_ISH");
        expect(output).not.toContain("hunter2");
    });

    it("hands the machine-readable manifest back as the --format json payload", async () => {
        expect.assertions(3);

        writeWrangler({ kv_namespaces: [{ binding: "CACHE", id: "abc123" }] });

        const { logger } = recordingLogger();
        let captured = "";
        const spy = vi.spyOn(process.stdout, "write").mockImplementation((chunk: string | Uint8Array): boolean => {
            captured += typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8");

            return true;
        });

        let result: InfoCommandResult | undefined;

        try {
            result = await runInfoCommand({ bindings: true, cwd: workdir, format: "json", logger });
        } finally {
            spy.mockRestore();
        }

        // The document is `defineHandler`'s; the command writes nothing itself.
        expect(captured).toBe("");

        const manifest = result?.data as { bindings: { binding: string; type: string }[] } | undefined;

        expect(manifest?.bindings).toHaveLength(1);
        expect(manifest?.bindings[0]?.binding).toBe("CACHE");
    });

    it("pins the whole document an infrastructure program reads, secrets included", async () => {
        expect.assertions(3);

        // The shape is a contract: this is the document `build --emit-bindings` and `lunora dev` write too. A key added or
        // renamed here must be a decision, which is what a strict comparison of the whole file makes it.
        writeWrangler({
            compatibility_flags: ["nodejs_compat"],
            d1_databases: [{ binding: "DB", database_id: "0b8f1a52-6c1e-4f7d-9c53-1f2a3b4c5d6e", database_name: "app-db" }],
            r2_buckets: [{ binding: "FILES", bucket_name: "uploads" }],
            // `STRIPE_KEY` is supplied as a var, so the deploy gate does not ask for it as a secret and neither does the manifest.
            secrets: { required: ["WEBHOOK_SIGNING_KEY", "STRIPE_KEY", "ANOTHER_KEY"] },
            triggers: { crons: ["0 9 * * *"] },
            vars: { PUBLIC_URL: "https://example.test", STRIPE_KEY: "set-in-config" },
        });
        // A secret only the local file mentions is not in the manifest: CI has no such file, so the document would differ by machine.
        writeFileSync(join(workdir, ".dev.vars"), "ONLY_LOCAL_SECRET=abc\n", "utf8");

        const destination = join(workdir, "reqs.json");
        const { logger } = recordingLogger();

        const { code } = await runInfoCommand({ bindings: true, cwd: workdir, logger, out: destination });

        expect(code).toBe(0);

        const written = JSON.parse(readFileSync(destination, "utf8")) as unknown;
        const { data: viaJson } = await runInfoCommand({ bindings: true, cwd: workdir, format: "json", logger });

        expect(written).toStrictEqual({
            bindings: [
                { binding: "DB", resource: "app-db", resourceId: "0b8f1a52-6c1e-4f7d-9c53-1f2a3b4c5d6e", type: "d1" },
                { binding: "FILES", resource: "uploads", type: "r2" },
            ],
            compatibilityDate: "2026-01-01",
            compatibilityFlags: ["nodejs_compat"],
            crons: ["0 9 * * *"],
            malformed: [],
            name: "app",
            // The core's own secret and the config's: the set the deploy gate asks for, minus what `vars` supplies, sorted.
            secrets: ["ANOTHER_KEY", "LUNORA_ADMIN_TOKEN", "WEBHOOK_SIGNING_KEY"],
            unknown: [],
            vars: ["PUBLIC_URL", "STRIPE_KEY"],
            version: 1,
        });
        // One derivation: the stdout document and the file cannot disagree.
        expect(viaJson).toStrictEqual(written);
    });

    it("writes the manifest to a file with --out", async () => {
        expect.assertions(2);

        writeWrangler({ d1_databases: [{ binding: "DB", database_name: "app" }] });

        const destination = join(workdir, "nested", "reqs.json");
        const { logger } = recordingLogger();
        const { code } = await runInfoCommand({ bindings: true, cwd: workdir, logger, out: destination });
        const manifest = JSON.parse(readFileSync(destination, "utf8")) as { bindings: { binding: string }[] };

        expect(code).toBe(0);
        expect(manifest.bindings.map((binding) => binding.binding)).toStrictEqual(["DB"]);
    });

    it("rejects --out without --bindings instead of silently ignoring it", async () => {
        expect.assertions(2);

        // `--out` only means anything for the manifest; accepting it on the full
        // snapshot would write nothing and report success.
        writeWrangler({});

        const { errors, logger } = recordingLogger();
        const { code } = await runInfoCommand({ cwd: workdir, logger, out: join(workdir, "x.json") });

        // A flag that does not apply to this invocation is a usage error.
        expect(code).toBe(EXIT_CODE.USAGE);
        expect(errors.join(" ")).toContain("--bindings");
    });

    it("fails rather than reporting a project with no wrangler config needs nothing", async () => {
        expect.assertions(2);

        // "No bindings" and "I could not tell" must not look the same: a
        // deployer acts on the first by provisioning nothing.
        const { errors, logger } = recordingLogger();
        const { code } = await runInfoCommand({ bindings: true, cwd: workdir, logger });

        expect(code).toBe(EXIT_CODE.USAGE);
        expect(errors.join(" ")).toContain("no readable wrangler config");
    });

    it("strips terminal control characters from binding and trigger names in text output", async () => {
        expect.hasAssertions();

        writeWrangler({
            d1_databases: [{ binding: hostile("DB"), database_name: hostile("app") }],
            triggers: { crons: [hostile("0 9 * * *")] },
            vars: { [hostile("MODE")]: "dev" },
            [hostile("mystery")]: [],
        });

        const { lines, logger, warns } = recordingLogger();
        const result = await runInfoCommand({ bindings: true, cwd: workdir, logger });
        const output = [...lines, ...warns].join("\n");

        expect(result.code).toBe(0);
        expect(output).toContain("DB]0;title[2J  app]0;title[2J");
        expect(output).toContain("cron trigger(s): 0 9 * * *]0;title[2J");
        expect(output).toContain("var(s): MODE]0;title[2J");
        expect(output).toContain("not modelled by the manifest: mystery]0;title[2J");

        for (const char of ["\u001B", "\u0007", "\u009B", "\u202E"]) {
            expect(output).not.toContain(char);
        }

        // The `--format json` document is the manifest itself, which keeps the names as written.
        expect(JSON.stringify(result.data)).toContain(JSON.stringify(hostile("DB")));
    });

    it("strips terminal control characters from the --out warning, but not from the written file", async () => {
        expect.hasAssertions();

        writeWrangler({ [hostile("mystery")]: [] });

        const destination = join(workdir, "reqs.json");
        const { logger, warns } = recordingLogger();
        const { code } = await runInfoCommand({ bindings: true, cwd: workdir, logger, out: destination });
        const output = warns.join("\n");

        expect(code).toBe(0);
        expect(output).toContain("does not model these wrangler sections: mystery]0;title[2J");

        for (const char of ["\u001B", "\u0007", "\u009B", "\u202E"]) {
            expect(output).not.toContain(char);
        }

        expect((JSON.parse(readFileSync(destination, "utf8")) as { unknown: string[] }).unknown).toStrictEqual([hostile("mystery")]);
    });
});
