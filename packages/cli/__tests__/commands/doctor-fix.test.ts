import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { applyDoctorFixes } from "../../src/commands/doctor/fix";
import type { Logger } from "../../src/util/logger";

const PLACEHOLDER = "<replace-with-d1-create-id>";

const WRANGLER = `{
    // The app's own database. The id is filled in by \`lunora doctor --fix\`.
    "name": "app",
    "d1_databases": [
        {
            "binding": "DB",
            "database_name": "app-db",
            "database_id": "${PLACEHOLDER}",
        },
    ],
}
`;

interface StubDatabase {
    name: string;
    uuid: string;
}

/**
 * A `wrangler` stand-in: `d1 list --json` answers from `databases`, and
 * `d1 create <name>` adds one with a fixed uuid. Every call is recorded so a test
 * can assert that nothing was created when it should not have been.
 */
const stubWrangler = (databases: StubDatabase[]) => {
    const calls: string[][] = [];

    const runner = async (args: ReadonlyArray<string>) => {
        calls.push([...args]);

        if (args[0] === "d1" && args[1] === "list") {
            return {
                code: 0,
                stderr: "",
                stdout: JSON.stringify(
                    databases.map((db) => {
                        return { name: db.name, uuid: db.uuid };
                    }),
                ),
            };
        }

        if (args[0] === "d1" && args[1] === "create") {
            databases.push({ name: args[2] as string, uuid: "11111111-2222-3333-4444-555555555555" });

            return { code: 0, stderr: "", stdout: "" };
        }

        return { code: 1, stderr: `unexpected ${args.join(" ")}`, stdout: "" };
    };

    return { calls, runner };
};

const silentLogger: Logger = {
    debug: () => 0,
    error: () => 0,
    info: () => 0,
    success: () => 0,
    warn: () => 0,
};

describe("lunora doctor --fix", () => {
    let workdir: string;
    const savedAdminToken = process.env.LUNORA_ADMIN_TOKEN;

    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "doctor-fix-"));
        writeFileSync(join(workdir, ".gitignore"), ".dev.vars\n");
        delete process.env.LUNORA_ADMIN_TOKEN;
        // A shell that exports a database id must not change what these tests see.
        vi.stubEnv("LUNORA_D1_ID_DB", "");
        vi.stubEnv("LUNORA_D1_ID_AUDIT_LOG", "");
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        rmSync(workdir, { force: true, recursive: true });

        if (savedAdminToken === undefined) {
            delete process.env.LUNORA_ADMIN_TOKEN;
        } else {
            process.env.LUNORA_ADMIN_TOKEN = savedAdminToken;
        }
    });

    it("writes the id the environment supplies, without listing or creating a database", async () => {
        expect.hasAssertions();

        writeFileSync(
            join(workdir, "wrangler.jsonc"),
            `{
    "name": "app",
    "d1_databases": [{ "binding": "DB", "database_name": "app-db", "database_id": "${PLACEHOLDER}" }],
}
`,
        );
        const { calls, runner } = stubWrangler([]);

        vi.stubEnv("LUNORA_D1_ID_DB", "0b8f1a52-6c1e-4f7d-9c53-1f2a3b4c5d6e");

        try {
            await applyDoctorFixes({ configPath: join(workdir, "wrangler.jsonc"), cwd: workdir, dryRun: false, logger: silentLogger, runner });
        } finally {
            vi.unstubAllEnvs();
        }

        expect(readFileSync(join(workdir, "wrangler.jsonc"), "utf8")).toContain('"database_id": "0b8f1a52-6c1e-4f7d-9c53-1f2a3b4c5d6e"');
        expect(calls.filter((call) => call[0] === "d1")).toStrictEqual([]);
    });

    it("does not write one supplied id into the same binding in two environments, and creates nothing", async () => {
        expect.hasAssertions();

        const config = `{
    "name": "app",
    "d1_databases": [{ "binding": "DB", "database_name": "app-db", "database_id": "${PLACEHOLDER}" }],
    "env": {
        "staging": { "d1_databases": [{ "binding": "DB", "database_name": "staging-db", "database_id": "${PLACEHOLDER}" }] },
    },
}
`;

        writeFileSync(join(workdir, "wrangler.jsonc"), config);

        const { calls, runner } = stubWrangler([]);

        vi.stubEnv("LUNORA_D1_ID_DB", "0b8f1a52-6c1e-4f7d-9c53-1f2a3b4c5d6e");

        let result: Awaited<ReturnType<typeof applyDoctorFixes>>;

        try {
            result = await applyDoctorFixes({ configPath: join(workdir, "wrangler.jsonc"), cwd: workdir, dryRun: false, logger: silentLogger, runner });
        } finally {
            vi.unstubAllEnvs();
        }

        expect(readFileSync(join(workdir, "wrangler.jsonc"), "utf8")).toBe(config);
        expect(result.skipped.join("\n")).toContain("another environment");
        expect(calls.filter((call) => call[0] === "d1")).toStrictEqual([]);
    });

    it("does not write one supplied id into two bindings whose names differ only in punctuation", async () => {
        expect.hasAssertions();

        const config = `{
    "name": "app",
    "d1_databases": [
        { "binding": "AUDIT_LOG", "database_name": "audit-a", "database_id": "${PLACEHOLDER}" },
        { "binding": "audit_log", "database_name": "audit-b", "database_id": "${PLACEHOLDER}" },
    ],
}
`;

        writeFileSync(join(workdir, "wrangler.jsonc"), config);

        const { calls, runner } = stubWrangler([]);

        vi.stubEnv("LUNORA_D1_ID_AUDIT_LOG", "0b8f1a52-6c1e-4f7d-9c53-1f2a3b4c5d6e");

        let result: Awaited<ReturnType<typeof applyDoctorFixes>>;

        try {
            result = await applyDoctorFixes({ configPath: join(workdir, "wrangler.jsonc"), cwd: workdir, dryRun: false, logger: silentLogger, runner });
        } finally {
            vi.unstubAllEnvs();
        }

        expect(readFileSync(join(workdir, "wrangler.jsonc"), "utf8")).toBe(config);
        expect(result.skipped).toHaveLength(2);
        // `deploy --env` fills one array and deploy refuses this collision inside it, so the advice is to rename, not to pass `--env`.
        expect(result.skipped.join("\n")).toContain("Rename one");
        expect(result.skipped.join("\n")).not.toContain("--env");
        expect(calls.filter((call) => call[0] === "d1")).toStrictEqual([]);
    });

    it("does not write a supplied id into a placeholder whose variable another, finished binding in the array also reads", async () => {
        expect.hasAssertions();

        const config = `{
    "name": "app",
    "d1_databases": [
        { "binding": "AUDIT_LOG", "database_name": "audit-a", "database_id": "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee" },
        { "binding": "audit_log", "database_name": "audit-b", "database_id": "${PLACEHOLDER}" },
    ],
}
`;

        writeFileSync(join(workdir, "wrangler.jsonc"), config);

        const { runner } = stubWrangler([]);

        vi.stubEnv("LUNORA_D1_ID_AUDIT_LOG", "0b8f1a52-6c1e-4f7d-9c53-1f2a3b4c5d6e");

        let result: Awaited<ReturnType<typeof applyDoctorFixes>>;

        try {
            result = await applyDoctorFixes({ configPath: join(workdir, "wrangler.jsonc"), cwd: workdir, dryRun: false, logger: silentLogger, runner });
        } finally {
            vi.unstubAllEnvs();
        }

        expect(readFileSync(join(workdir, "wrangler.jsonc"), "utf8")).toBe(config);
        expect(result.skipped).toHaveLength(1);
    });

    it("does not write the all-zero UUID a variable holds, since that is a local stand-in and not a database", async () => {
        expect.hasAssertions();

        const config = `{
    "name": "app",
    "d1_databases": [{ "binding": "DB", "database_name": "app-db", "database_id": "${PLACEHOLDER}" }],
}
`;

        writeFileSync(join(workdir, "wrangler.jsonc"), config);

        const { runner } = stubWrangler([]);

        vi.stubEnv("LUNORA_D1_ID_DB", "00000000-0000-0000-0000-000000000000");

        await applyDoctorFixes({ configPath: join(workdir, "wrangler.jsonc"), cwd: workdir, dryRun: false, logger: silentLogger, runner });

        expect(readFileSync(join(workdir, "wrangler.jsonc"), "utf8")).not.toContain("00000000-0000-0000-0000-000000000000");
    });

    it("neither writes nor creates a database for a variable that holds no UUID", async () => {
        expect.hasAssertions();

        const config = `{
    "name": "app",
    "d1_databases": [{ "binding": "DB", "database_name": "app-db", "database_id": "${PLACEHOLDER}" }],
}
`;

        writeFileSync(join(workdir, "wrangler.jsonc"), config);

        const { calls, runner } = stubWrangler([]);

        vi.stubEnv("LUNORA_D1_ID_DB", "not-a-uuid");

        const result = await applyDoctorFixes({ configPath: join(workdir, "wrangler.jsonc"), cwd: workdir, dryRun: false, logger: silentLogger, runner });

        expect(readFileSync(join(workdir, "wrangler.jsonc"), "utf8")).toBe(config);
        expect(calls.filter((call) => call[0] === "d1")).toStrictEqual([]);
        expect(result.skipped).toHaveLength(1);
        expect(result.skipped[0]).not.toContain("not-a-uuid");
    });

    it("fills a placeholder in an env block too, since deploy --env reads that block", async () => {
        expect.hasAssertions();

        writeFileSync(
            join(workdir, "wrangler.jsonc"),
            `{
    "name": "app",
    "d1_databases": [{ "binding": "DB", "database_name": "app-db", "database_id": "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee" }],
    "env": {
        "staging": {
            "d1_databases": [{ "binding": "DB", "database_name": "staging-db", "database_id": "${PLACEHOLDER}" }],
        },
    },
}
`,
        );
        const { runner } = stubWrangler([{ name: "staging-db", uuid: "11111111-2222-3333-4444-555555555555" }]);

        await applyDoctorFixes({ configPath: join(workdir, "wrangler.jsonc"), cwd: workdir, dryRun: false, logger: silentLogger, runner });

        const written = readFileSync(join(workdir, "wrangler.jsonc"), "utf8");

        expect(written).toContain('"database_id": "11111111-2222-3333-4444-555555555555"');
        expect(written).not.toContain(PLACEHOLDER);
    });

    it("leaves an env-scoped placeholder alone on a celld project, which projects only the top level", async () => {
        expect.hasAssertions();

        writeFileSync(join(workdir, "lunora.config.ts"), 'export default { target: "celld" };\n', "utf8");
        writeFileSync(
            join(workdir, "wrangler.jsonc"),
            `{
    "name": "app",
    "d1_databases": [{ "binding": "DB", "database_name": "app-db", "database_id": "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee" }],
    "env": {
        "staging": {
            "d1_databases": [{ "binding": "DB", "database_name": "staging-db", "database_id": "${PLACEHOLDER}" }],
        },
    },
}
`,
        );
        const { calls, runner } = stubWrangler([]);

        await applyDoctorFixes({ configPath: join(workdir, "wrangler.jsonc"), cwd: workdir, dryRun: false, logger: silentLogger, runner });

        expect(readFileSync(join(workdir, "wrangler.jsonc"), "utf8")).toContain(PLACEHOLDER);
        expect(calls).toStrictEqual([]);
    });

    it("runs wrangler for an env-scoped placeholder with that environment, so its account is the one deploy uses", async () => {
        expect.hasAssertions();

        writeFileSync(
            join(workdir, "wrangler.jsonc"),
            `{
    "name": "app",
    "env": {
        "staging": {
            "d1_databases": [{ "binding": "DB", "database_name": "staging-db", "database_id": "${PLACEHOLDER}" }],
        },
    },
}
`,
        );
        const environments: (string | undefined)[] = [];
        const runner = async (_args: ReadonlyArray<string>, _cwd: string, environment?: string) => {
            environments.push(environment);

            return { code: 0, stderr: "", stdout: "[]" };
        };

        await applyDoctorFixes({ configPath: join(workdir, "wrangler.jsonc"), cwd: workdir, dryRun: false, logger: silentLogger, runner });

        expect(environments).toStrictEqual(["staging", "staging", "staging"]);
    });

    it("leaves a real D1 id that merely contains replace untouched", async () => {
        expect.hasAssertions();

        writeFileSync(join(workdir, "wrangler.jsonc"), WRANGLER.replace(PLACEHOLDER, "replacement-orders"));
        const { calls, runner } = stubWrangler([{ name: "app-db", uuid: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee" }]);

        await applyDoctorFixes({ configPath: join(workdir, "wrangler.jsonc"), cwd: workdir, dryRun: false, logger: silentLogger, runner });

        expect(readFileSync(join(workdir, "wrangler.jsonc"), "utf8")).toContain('"database_id": "replacement-orders"');
        expect(calls).toHaveLength(0);
    });

    it("points a placeholder D1 id at the existing database and keeps the config's comments", async () => {
        expect.hasAssertions();

        writeFileSync(join(workdir, "wrangler.jsonc"), WRANGLER);
        const { calls, runner } = stubWrangler([{ name: "app-db", uuid: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee" }]);

        const result = await applyDoctorFixes({
            configPath: join(workdir, "wrangler.jsonc"),
            cwd: workdir,
            dryRun: false,
            logger: silentLogger,
            runner,
        });

        const written = readFileSync(join(workdir, "wrangler.jsonc"), "utf8");

        expect(written).toContain('"database_id": "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"');
        expect(written).not.toContain(PLACEHOLDER);
        expect(written).toContain("// The app's own database.");
        expect(calls.some((call) => call[1] === "create")).toBe(false);
        expect(result.applied.some((line) => line.includes("app-db"))).toBe(true);
    });

    it("creates the database when the account has none, then writes its id", async () => {
        expect.hasAssertions();

        writeFileSync(join(workdir, "wrangler.jsonc"), WRANGLER);
        const { calls, runner } = stubWrangler([]);

        await applyDoctorFixes({ configPath: join(workdir, "wrangler.jsonc"), cwd: workdir, dryRun: false, logger: silentLogger, runner });

        expect(calls).toContainEqual(["d1", "create", "app-db"]);
        expect(readFileSync(join(workdir, "wrangler.jsonc"), "utf8")).toContain('"database_id": "11111111-2222-3333-4444-555555555555"');
    });

    it("under dryRun creates nothing and writes nothing", async () => {
        expect.hasAssertions();

        writeFileSync(join(workdir, "wrangler.jsonc"), WRANGLER);
        const { calls, runner } = stubWrangler([]);

        const result = await applyDoctorFixes({ configPath: join(workdir, "wrangler.jsonc"), cwd: workdir, dryRun: true, logger: silentLogger, runner });

        expect(calls.some((call) => call[1] === "create")).toBe(false);
        expect(readFileSync(join(workdir, "wrangler.jsonc"), "utf8")).toContain(PLACEHOLDER);
        expect(result.applied.some((line) => line.startsWith("would run `wrangler d1 create app-db`"))).toBe(true);
    });

    it("mints the admin token into a new .dev.vars when it is missing", async () => {
        expect.hasAssertions();

        const result = await applyDoctorFixes({ configPath: undefined, cwd: workdir, dryRun: false, logger: silentLogger });

        const devVars = readFileSync(join(workdir, ".dev.vars"), "utf8");

        expect(devVars).toMatch(/^LUNORA_ADMIN_TOKEN="[0-9a-f]{64}"$/mu);
        expect(result.applied.some((line) => line.includes("LUNORA_ADMIN_TOKEN"))).toBe(true);
    });

    it("never overwrites a value that is already set", async () => {
        expect.hasAssertions();

        writeFileSync(join(workdir, ".dev.vars"), 'LUNORA_ADMIN_TOKEN="keep-me"\n');

        await applyDoctorFixes({ configPath: undefined, cwd: workdir, dryRun: false, logger: silentLogger });

        expect(readFileSync(join(workdir, ".dev.vars"), "utf8")).toBe('LUNORA_ADMIN_TOKEN="keep-me"\n');
    });

    it("leaves an empty optional secret alone, and mints a placeholder one only when the example marks it # lunora:generate", async () => {
        expect.assertions(3);

        writeFileSync(join(workdir, ".dev.vars.example"), ["# lunora:optional", "OLD_SECRET=", "", "# lunora:generate", "ENGINE_SECRET=", ""].join("\n"));
        // eslint-disable-next-line no-secrets/no-secrets -- a throwaway .dev.vars fixture in a temp directory, not a credential
        writeFileSync(join(workdir, ".dev.vars"), ['LUNORA_ADMIN_TOKEN="keep-me"', 'OLD_SECRET=""', 'ENGINE_SECRET=""', 'PROVIDER_SECRET=""', ""].join("\n"));

        await applyDoctorFixes({ configPath: undefined, cwd: workdir, dryRun: false, logger: silentLogger });

        const devVars = readFileSync(join(workdir, ".dev.vars"), "utf8");

        expect(devVars).toMatch(/^ENGINE_SECRET="[a-f0-9]{64}"$/mu);
        expect(devVars).toMatch(/^OLD_SECRET=""$/mu);
        // Not marked: a provider-issued key is still left for the operator.
        expect(devVars).toMatch(/^PROVIDER_SECRET=""$/mu);
    });

    it("never mints an optional key, even one holding a placeholder, and mints a # lunora:generate key whatever its name", async () => {
        expect.assertions(3);

        writeFileSync(join(workdir, ".dev.vars.example"), ["# lunora:optional", "AUTH_SECRET=", "", "# lunora:generate", "ENGINE_MATERIAL=", ""].join("\n"));
        // eslint-disable-next-line no-secrets/no-secrets -- a throwaway .dev.vars fixture in a temp directory, not a credential
        writeFileSync(join(workdir, ".dev.vars"), ['LUNORA_ADMIN_TOKEN="keep-me"', 'AUTH_SECRET="changeme"', 'ENGINE_MATERIAL=""', ""].join("\n"));

        await applyDoctorFixes({ configPath: undefined, cwd: workdir, dryRun: false, logger: silentLogger });

        const devVars = readFileSync(join(workdir, ".dev.vars"), "utf8");

        expect(devVars).toMatch(/^ENGINE_MATERIAL="[a-f0-9]{64}"$/mu);
        expect(devVars).toMatch(/^AUTH_SECRET="changeme"$/mu);
        expect(devVars).toMatch(/^LUNORA_ADMIN_TOKEN="keep-me"$/mu);
    });

    it("refuses to write .dev.vars when git would not ignore it", async () => {
        expect.hasAssertions();

        writeFileSync(join(workdir, ".gitignore"), "node_modules\n");

        const result = await applyDoctorFixes({ configPath: undefined, cwd: workdir, dryRun: false, logger: silentLogger });

        expect(existsSync(join(workdir, ".dev.vars"))).toBe(false);
        expect(result.skipped.some((line) => line.includes("not in .gitignore"))).toBe(true);
    });

    it("does not mint a second admin token when one is already exported", async () => {
        expect.hasAssertions();

        process.env.LUNORA_ADMIN_TOKEN = "from-the-shell";

        await applyDoctorFixes({ configPath: undefined, cwd: workdir, dryRun: false, logger: silentLogger });

        expect(existsSync(join(workdir, ".dev.vars"))).toBe(false);
    });

    it("accepts a /.dev.vars rule inside a git repository, which the exact-line check would refuse", async () => {
        expect.hasAssertions();

        // eslint-disable-next-line sonarjs/no-os-command-from-path -- `git` must resolve from PATH; fixed args, no shell.
        spawnSync("git", ["init", "-q"], { cwd: workdir });
        writeFileSync(join(workdir, ".gitignore"), "/.dev.vars\n");

        await applyDoctorFixes({ configPath: undefined, cwd: workdir, dryRun: false, logger: silentLogger });

        expect(readFileSync(join(workdir, ".dev.vars"), "utf8")).toMatch(/^LUNORA_ADMIN_TOKEN="[0-9a-f]{64}"$/mu);
    });

    it("refuses a .dev.vars that git tracks, even when a pattern ignores it", async () => {
        expect.hasAssertions();

        // eslint-disable-next-line sonarjs/no-os-command-from-path -- `git` must resolve from PATH; fixed args, no shell.
        spawnSync("git", ["init", "-q"], { cwd: workdir });
        writeFileSync(join(workdir, ".dev.vars"), "# committed by mistake\n");
        // eslint-disable-next-line sonarjs/no-os-command-from-path -- `git` must resolve from PATH; fixed args, no shell.
        spawnSync("git", ["add", "--force", ".dev.vars"], { cwd: workdir });

        await applyDoctorFixes({ configPath: undefined, cwd: workdir, dryRun: false, logger: silentLogger });

        expect(readFileSync(join(workdir, ".dev.vars"), "utf8")).toBe("# committed by mistake\n");
    });

    it("names git rm --cached when a tracked .dev.vars blocks the write", async () => {
        expect.hasAssertions();

        // eslint-disable-next-line sonarjs/no-os-command-from-path -- `git` must resolve from PATH; fixed args, no shell.
        spawnSync("git", ["init", "-q"], { cwd: workdir });
        writeFileSync(join(workdir, ".dev.vars"), "# committed by mistake\n");
        // eslint-disable-next-line sonarjs/no-os-command-from-path -- `git` must resolve from PATH; fixed args, no shell.
        spawnSync("git", ["add", "--force", ".dev.vars"], { cwd: workdir });

        const result = await applyDoctorFixes({ configPath: undefined, cwd: workdir, dryRun: false, logger: silentLogger });

        expect(result.skipped.some((line) => line.includes("git rm --cached .dev.vars"))).toBe(true);
    });

    it("mints a # lunora:generate key that the example lists and .dev.vars does not", async () => {
        expect.hasAssertions();

        writeFileSync(join(workdir, ".dev.vars.example"), ["# lunora:generate", "WEBHOOK_SECRET=replace-me", ""].join("\n"));

        await applyDoctorFixes({ configPath: undefined, cwd: workdir, dryRun: false, logger: silentLogger });

        expect(readFileSync(join(workdir, ".dev.vars"), "utf8")).toMatch(/^WEBHOOK_SECRET="[\da-f]{64}"$/mu);
    });

    it("never mints over a real value that a later placeholder duplicate shadows", async () => {
        expect.hasAssertions();

        // eslint-disable-next-line no-secrets/no-secrets -- fixture values in a .dev.vars body, not credentials.
        const original = 'LUNORA_ADMIN_TOKEN="kept"\nAUTH_SECRET="real-value"\nAUTH_SECRET="<replace-with-secret>"\n';
        writeFileSync(join(workdir, ".dev.vars"), original);

        await applyDoctorFixes({ configPath: undefined, cwd: workdir, dryRun: false, logger: silentLogger });

        expect(readFileSync(join(workdir, ".dev.vars"), "utf8")).toBe(original);
    });
});
