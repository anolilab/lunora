import { chmodSync, existsSync, linkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { argumentProblem, runAlchemyInit } from "../../src/commands/alchemy/handler";
import { EXIT_CODE } from "../../src/util/exit-code";
import type { Logger } from "../../src/util/logger";

const WRANGLER = JSON.stringify({
    d1_databases: [{ binding: "DB", database_name: "app-db" }],
    main: "lunora/server.ts",
    name: "app",
    r2_buckets: [{ binding: "FILES", bucket_name: "files" }],
    send_email: [{ name: "SEND_EMAIL" }],
});

describe("lunora alchemy init", () => {
    let root: string;
    const lines: { errors: string[]; infos: string[]; warns: string[] } = { errors: [], infos: [], warns: [] };
    const logger: Logger = {
        error: (message) => lines.errors.push(message),
        info: (message) => lines.infos.push(message),
        success: (message) => lines.infos.push(message),
        warn: (message) => lines.warns.push(message),
    };

    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), "lunora-alchemy-init-"));
        lines.errors.length = 0;
        lines.infos.length = 0;
        lines.warns.length = 0;
    });

    afterEach(() => {
        rmSync(root, { force: true, recursive: true });
    });

    it("writes the full program from the project's wrangler.jsonc and says what it left out", () => {
        expect.assertions(6);

        writeFileSync(join(root, "wrangler.jsonc"), WRANGLER, "utf8");

        const result = runAlchemyInit({ cwd: root, logger });
        const program = readFileSync(join(root, "alchemy.run.ts"), "utf8");

        expect(result.code).toBe(0);
        expect(program).toContain("Cloudflare.Workers.Worker");
        expect(program).toContain('Cloudflare.D1.Database("DB"');
        expect(result.data?.unsupported).toContain("send_email");
        expect(lines.warns.join("\n")).toContain("not carried over, or carried with a caveat: d1_databases");
        expect(lines.warns.join("\n")).toContain("send_email");
    });

    it("warns about a credential-named var and an unnamed R2 bucket instead of passing them off as chosen", () => {
        expect.assertions(3);

        writeFileSync(
            join(root, "wrangler.jsonc"),
            JSON.stringify({ main: "lunora/server.ts", name: "app", r2_buckets: [{ binding: "FILES" }], vars: { SESSION_SECRET: "hunter2" } }),
            "utf8",
        );

        const result = runAlchemyInit({ cwd: root, logger });
        const output = lines.warns.join("\n");

        expect(result.data?.unsupported).toHaveLength(2);
        expect(output).toContain(`vars "SESSION_SECRET"`);
        expect([...lines.infos, ...lines.warns, ...lines.errors].join("\n")).not.toContain("hunter2");
    });

    it("does not say nothing was left out when a resources-only program omits the account and a consumer-only queue", () => {
        expect.assertions(3);

        writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ account_id: "acct-1", name: "app", queues: { consumers: [{ queue: "inbox" }] } }), "utf8");

        const result = runAlchemyInit({ cwd: root, logger, resourcesOnly: true });
        const output = lines.warns.join("\n");

        expect(result.data?.unsupported).toHaveLength(2);
        expect(lines.infos.join("\n")).not.toContain("nothing from wrangler.jsonc was left out");
        expect(output).toContain("CLOUDFLARE_ACCOUNT_ID");
    });

    it("writes the resources only, with the ids to paste back and no Worker", () => {
        expect.assertions(4);

        writeFileSync(join(root, "wrangler.jsonc"), WRANGLER, "utf8");

        const result = runAlchemyInit({ cwd: root, logger, resourcesOnly: true });
        const program = readFileSync(join(root, "alchemy.run.ts"), "utf8");

        expect(result.data).toStrictEqual({
            file: "alchemy.run.ts",
            resourcesOnly: true,
            unsupported: [`d1_databases "DB" (the program applies no SQL migrations: run lunora migrate apply once the Worker is deployed)`],
        });
        expect(program).toContain("return { DB: DB.databaseId };");
        expect(program).not.toContain("Workers.Worker");
        expect(lines.warns.join("\n")).toContain("d1_databases");
    });

    it("names only the D1 bindings whose id the program returns in the next-step hint", () => {
        expect.assertions(2);

        writeFileSync(
            join(root, "wrangler.jsonc"),
            JSON.stringify({
                d1_databases: [
                    { binding: "DB", database_id: "3f2c9a1e-8b47-4d65-9a1b-6c0e5d7f2a10" },
                    { binding: "APP", database_name: "app-db" },
                ],
                name: "app",
            }),
            "utf8",
        );

        runAlchemyInit({ cwd: root, logger, resourcesOnly: true });

        expect(lines.infos.join("\n")).toContain("LUNORA_D1_ID_APP set to the D1 ids it returns");
        expect(lines.infos.join("\n")).not.toContain("LUNORA_D1_ID_DB");
    });

    it.each([false, true])("writes the program and says what it left out when a list entry is null (resourcesOnly: %s)", (resourcesOnly) => {
        expect.assertions(2);

        writeFileSync(
            join(root, "wrangler.jsonc"),
            JSON.stringify({ d1_databases: [null, { binding: "DB", database_name: "db" }], main: "lunora/server.ts", name: "app" }),
            "utf8",
        );

        expect(runAlchemyInit({ cwd: root, logger, resourcesOnly }).code).toBe(0);
        expect(lines.warns.join("\n")).toContain("d1_databases[0] (not an object, so it was left out");
    });

    it("tells a resources-only run which variable carries each D1 id", () => {
        expect.assertions(2);

        writeFileSync(join(root, "wrangler.jsonc"), WRANGLER, "utf8");

        runAlchemyInit({ cwd: root, logger, resourcesOnly: true });

        expect(lines.infos.join("\n")).toContain("LUNORA_D1_ID_DB set to the D1 ids it returns");
        expect(lines.infos.join("\n")).not.toContain("pasted into wrangler.jsonc");
    });

    it("does not fail after writing the program when d1_databases is not an array", () => {
        expect.assertions(2);

        writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ d1_databases: "oops", name: "app" }), "utf8");

        expect(runAlchemyInit({ cwd: root, logger, resourcesOnly: true }).code).toBe(0);
        expect(existsSync(join(root, "alchemy.run.ts"))).toBe(true);
    });

    it("refuses to replace an existing program without --force", () => {
        expect.assertions(4);

        writeFileSync(join(root, "wrangler.jsonc"), WRANGLER, "utf8");
        writeFileSync(join(root, "alchemy.run.ts"), "// mine\n", "utf8");

        expect(runAlchemyInit({ cwd: root, logger }).code).toBe(EXIT_CODE.USAGE);
        expect(readFileSync(join(root, "alchemy.run.ts"), "utf8")).toBe("// mine\n");
        expect(runAlchemyInit({ cwd: root, force: true, logger }).code).toBe(0);
        expect(readFileSync(join(root, "alchemy.run.ts"), "utf8")).toContain("Stack(");
    });

    it.each([
        ["there is no wrangler config", {}],
        ["the config does not parse", { "wrangler.jsonc": "{ not json" }],
        ["the Worker has no main entry", { "wrangler.jsonc": JSON.stringify({ name: "app" }) }],
        ["the Worker's main is null", { "wrangler.jsonc": JSON.stringify({ main: null, name: "app" }) }],
        ["the Worker's main is empty", { "wrangler.jsonc": JSON.stringify({ main: "", name: "app" }) }],
        ["the Worker's main is not a string", { "wrangler.jsonc": JSON.stringify({ main: 7, name: "app" }) }],
    ])("refuses when %s, and writes nothing", (_name, files) => {
        expect.assertions(2);

        for (const [file, content] of Object.entries(files)) {
            writeFileSync(join(root, file), content, "utf8");
        }

        expect(runAlchemyInit({ cwd: root, logger }).code).toBe(EXIT_CODE.USAGE);
        expect(existsSync(join(root, "alchemy.run.ts"))).toBe(false);
    });

    // The Worker program needs an entry; a resources-only one never names it.
    it("does not need a main entry for a resources-only program", () => {
        expect.assertions(1);

        writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ d1_databases: [{ binding: "DB", database_name: "db" }], name: "app" }), "utf8");

        expect(runAlchemyInit({ cwd: root, logger, resourcesOnly: true }).code).toBe(0);
    });

    it("writes to --out inside the project, creating the folder, and refuses a path outside it", () => {
        expect.assertions(3);

        writeFileSync(join(root, "wrangler.jsonc"), WRANGLER, "utf8");
        mkdirSync(join(root, "infra"), { recursive: true });

        expect(runAlchemyInit({ cwd: root, logger, out: "infra/stack/alchemy.run.ts" }).code).toBe(0);
        expect(existsSync(join(root, "infra", "stack", "alchemy.run.ts"))).toBe(true);
        expect(runAlchemyInit({ cwd: root, logger, out: "../elsewhere.ts" }).code).toBe(EXIT_CODE.USAGE);
    });

    // The path check is lexical, so a link in a parent folder or at the file would carry the write into another project.
    it("refuses an output folder that is a link to a directory outside the project", () => {
        expect.assertions(3);

        const sibling = mkdtempSync(join(tmpdir(), "lunora-alchemy-sibling-"));

        try {
            writeFileSync(join(root, "wrangler.jsonc"), WRANGLER, "utf8");
            symlinkSync(sibling, join(root, "infra"));

            expect(runAlchemyInit({ cwd: root, force: true, logger, out: "infra/alchemy.run.ts" }).code).toBe(EXIT_CODE.USAGE);
            expect(existsSync(join(sibling, "alchemy.run.ts"))).toBe(false);
            expect(lines.errors.join("\n")).toContain("outside the project through a link");
        } finally {
            rmSync(sibling, { force: true, recursive: true });
        }
    });

    it("does not replace a link at the output path, even with --force", () => {
        expect.assertions(2);

        const sibling = mkdtempSync(join(tmpdir(), "lunora-alchemy-target-"));

        try {
            writeFileSync(join(root, "wrangler.jsonc"), WRANGLER, "utf8");
            writeFileSync(join(sibling, "other.ts"), "// theirs\n", "utf8");
            symlinkSync(join(sibling, "other.ts"), join(root, "alchemy.run.ts"));

            expect(runAlchemyInit({ cwd: root, force: true, logger }).code).toBe(EXIT_CODE.USAGE);
            expect(readFileSync(join(sibling, "other.ts"), "utf8")).toBe("// theirs\n");
        } finally {
            rmSync(sibling, { force: true, recursive: true });
        }
    });

    it("does not replace a file that has a second name, even with --force", () => {
        expect.assertions(2);

        writeFileSync(join(root, "wrangler.jsonc"), WRANGLER, "utf8");
        writeFileSync(join(root, "keep.ts"), "// keep\n", "utf8");
        linkSync(join(root, "keep.ts"), join(root, "alchemy.run.ts"));

        expect(runAlchemyInit({ cwd: root, force: true, logger }).code).toBe(EXIT_CODE.USAGE);
        expect(readFileSync(join(root, "keep.ts"), "utf8")).toBe("// keep\n");
    });

    it("does not replace the wrangler config through a link to it, even with --force", () => {
        expect.assertions(2);

        mkdirSync(join(root, "config"));
        writeFileSync(join(root, "config", "app.jsonc"), WRANGLER, "utf8");
        symlinkSync(join(root, "config", "app.jsonc"), join(root, "wrangler.jsonc"));

        expect(runAlchemyInit({ cwd: root, force: true, logger, out: "config/app.jsonc" }).code).toBe(EXIT_CODE.USAGE);
        expect(readFileSync(join(root, "config", "app.jsonc"), "utf8")).toBe(WRANGLER);
    });

    it("does not replace the wrangler config through a folder link back to the project, even with --force", () => {
        expect.assertions(2);

        writeFileSync(join(root, "wrangler.jsonc"), WRANGLER, "utf8");
        symlinkSync(root, join(root, "again"));

        expect(runAlchemyInit({ cwd: root, force: true, logger, out: "again/wrangler.jsonc" }).code).toBe(EXIT_CODE.USAGE);
        expect(readFileSync(join(root, "wrangler.jsonc"), "utf8")).toBe(WRANGLER);
    });

    it("replaces the program in one step, leaving no temporary file beside it", () => {
        expect.assertions(2);

        writeFileSync(join(root, "wrangler.jsonc"), WRANGLER, "utf8");
        writeFileSync(join(root, "alchemy.run.ts"), "// old\n", "utf8");

        expect(runAlchemyInit({ cwd: root, force: true, logger }).code).toBe(0);
        expect(readdirSync(root).toSorted((a, b) => a.localeCompare(b))).toStrictEqual(["alchemy.run.ts", "wrangler.jsonc"]);
    });

    it("keeps the previous program when a forced replacement cannot be written", () => {
        expect.assertions(2);

        writeFileSync(join(root, "wrangler.jsonc"), WRANGLER, "utf8");
        writeFileSync(join(root, "alchemy.run.ts"), "// mine\n", "utf8");

        chmodSync(root, 0o555);

        try {
            expect(() => runAlchemyInit({ cwd: root, force: true, logger })).toThrow("EACCES");
        } finally {
            chmodSync(root, 0o755);
        }

        expect(readFileSync(join(root, "alchemy.run.ts"), "utf8")).toBe("// mine\n");
    });

    it("does not replace the wrangler config it reads, even with --force", () => {
        expect.assertions(2);

        writeFileSync(join(root, "wrangler.jsonc"), WRANGLER, "utf8");

        expect(runAlchemyInit({ cwd: root, force: true, logger, out: "wrangler.jsonc" }).code).toBe(EXIT_CODE.USAGE);
        expect(readFileSync(join(root, "wrangler.jsonc"), "utf8")).toBe(WRANGLER);
    });

    it("allows a file name that merely starts with two dots", () => {
        expect.assertions(2);

        writeFileSync(join(root, "wrangler.jsonc"), WRANGLER, "utf8");

        expect(runAlchemyInit({ cwd: root, logger, out: "..alchemy.run.ts" }).code).toBe(0);
        expect(existsSync(join(root, "..alchemy.run.ts"))).toBe(true);
    });

    it("stops on a malformed jurisdiction instead of writing a program for the wrong one", () => {
        expect.assertions(2);

        writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ main: "a.ts", name: "app", r2_buckets: [{ binding: "FILES", jurisdiction: 3 }] }), "utf8");

        expect(() => runAlchemyInit({ cwd: root, logger })).toThrow(/jurisdiction must be a string/u);
        expect(existsSync(join(root, "alchemy.run.ts"))).toBe(false);
    });
});

describe("argumentProblem", () => {
    it("accepts init with no other argument", () => {
        expect.assertions(1);

        expect(argumentProblem(["init"])).toBeUndefined();
    });

    // A word after `init` is a positional the parser keeps, so it must be refused rather than read as "the full program".
    it("refuses a stray word after init rather than running the full program", () => {
        expect.assertions(1);

        expect(argumentProblem(["init", "resources-only"])).toContain(`unexpected argument "resources-only"`);
    });

    it("refuses a missing subcommand or one other than init", () => {
        expect.assertions(2);

        expect(argumentProblem([])).toContain(`unknown subcommand ""`);
        expect(argumentProblem(["plan"])).toContain(`unknown subcommand "plan"`);
    });
});
