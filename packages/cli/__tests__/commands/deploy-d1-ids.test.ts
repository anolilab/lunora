import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { parse as parseJsonc } from "jsonc-parser";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { checkD1Placeholder } from "../../src/commands/deploy/checks";
import applySuppliedD1Ids from "../../src/commands/deploy/d1-ids";
import { d1IdVariable, suppliedD1Id } from "../../src/commands/doctor/fix";
import type { Logger } from "../../src/util/logger";

// A write to a file named `failingWrite.name` (or its temp sibling) dies part way, as a full disk does: the file it reaches is cut short and
// the call throws. Matched on the name, as the temp file lives under the real path of the directory, which is not the path the test has.
const failingWrite = vi.hoisted(() => {
    return { name: undefined as string | undefined };
});

vi.mock(import("node:fs"), async (importOriginal) => {
    const actual = await importOriginal();

    return {
        ...actual,
        writeFileSync: (...args: Parameters<typeof actual.writeFileSync>) => {
            const [path, data, options] = args;

            if (failingWrite.name === undefined || !String(path).split("/").at(-1)?.startsWith(failingWrite.name)) {
                actual.writeFileSync(...args);

                return;
            }

            actual.writeFileSync(path, typeof data === "string" ? data.slice(0, 12) : data, options);

            throw Object.assign(new Error("ENOSPC: no space left on device"), { code: "ENOSPC" });
        },
    };
});

const PLACEHOLDER = "<replace-with-d1-create-id>";
const FIRST = "11111111-1111-4111-8111-111111111111";
const SECOND = "22222222-2222-4222-8222-222222222222";

const recorder = (): { errors: string[]; infos: string[]; logger: Logger; warns: string[] } => {
    const warns: string[] = [];
    const errors: string[] = [];
    const infos: string[] = [];

    return {
        errors,
        infos,
        logger: { error: (message) => errors.push(message), info: (message) => infos.push(message), success: () => {}, warn: (message) => warns.push(message) },
        warns,
    };
};

const idsOf = (path: string, key = "d1_databases"): string[] =>
    ((parseJsonc(readFileSync(path, "utf8")) as Record<string, { database_id: string }[]>)[key] ?? []).map((entry) => entry.database_id);

describe("d1 database_id supplied through the environment", () => {
    let root: string;
    let config: string;

    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), "lunora-d1-ids-"));
        config = join(root, "wrangler.jsonc");
    });

    afterEach(() => {
        rmSync(root, { force: true, recursive: true });
    });

    const write = (value: unknown): void => {
        writeFileSync(config, JSON.stringify(value, undefined, 4), "utf8");
    };

    it("names the variable after the binding, upper-cased, with punctuation as an underscore", () => {
        expect.assertions(2);

        expect(d1IdVariable("DB")).toBe("LUNORA_D1_ID_DB");
        expect(d1IdVariable("audit-log.db")).toBe("LUNORA_D1_ID_AUDIT_LOG_DB");
    });

    it.each([
        ["unset", {}],
        ["blank", { LUNORA_D1_ID_DB: "  " }],
        ["a template", { LUNORA_D1_ID_DB: "<paste-me>" }],
        ["a replace-me stand-in", { LUNORA_D1_ID_DB: "REPLACE_WITH_ID" }],
    ])("does not count a variable that is %s as supplying an id", (_name, environment) => {
        expect.assertions(1);

        expect(suppliedD1Id(environment, "DB")).toBeUndefined();
    });

    it("writes the id of each binding into its own entry, and leaves a binding without a variable alone", () => {
        expect.assertions(3);

        write({
            d1_databases: [
                { binding: "DB", database_id: PLACEHOLDER, database_name: "app" },
                { binding: "ANALYTICS", database_id: PLACEHOLDER, database_name: "analytics" },
            ],
        });

        const { errors, infos, logger } = recorder();
        const error = applySuppliedD1Ids({ command: "deploy", cwd: root, environment: { LUNORA_D1_ID_DB: FIRST }, logger });

        expect(error).toBeUndefined();
        expect(idsOf(config)).toStrictEqual([FIRST, PLACEHOLDER]);
        expect([errors, infos]).toStrictEqual([[], [`D1 binding "DB": database_id set from LUNORA_D1_ID_DB`]]);
    });

    it("lets the supplied id win over a different real id already in the file, and says so", () => {
        expect.assertions(3);

        // A stage that deployed earlier left its own id behind; keeping it would bind this stage's Worker to that database.
        write({ d1_databases: [{ binding: "DB", database_id: FIRST, database_name: "app" }] });

        const { logger, warns } = recorder();

        applySuppliedD1Ids({ command: "deploy", cwd: root, environment: { LUNORA_D1_ID_DB: SECOND }, logger });

        expect(idsOf(config)).toStrictEqual([SECOND]);
        expect(warns).toHaveLength(1);
        expect(warns[0]).toContain("LUNORA_D1_ID_DB replaced the database_id");
    });

    it("writes nothing and says nothing when the file already holds the supplied id", () => {
        expect.assertions(3);

        write({ d1_databases: [{ binding: "DB", database_id: FIRST, database_name: "app" }] });

        const before = readFileSync(config, "utf8");
        const { infos, logger, warns } = recorder();

        applySuppliedD1Ids({ command: "deploy", cwd: root, environment: { LUNORA_D1_ID_DB: FIRST }, logger });

        expect(readFileSync(config, "utf8")).toBe(before);
        expect(infos).toStrictEqual([]);
        expect(warns).toStrictEqual([]);
    });

    it("writes into the --env block that is deployed, and not the top level", () => {
        expect.assertions(2);

        write({
            d1_databases: [{ binding: "DB", database_id: PLACEHOLDER, database_name: "app" }],
            env: { staging: { d1_databases: [{ binding: "DB", database_id: PLACEHOLDER, database_name: "app-staging" }] } },
        });

        const { logger } = recorder();

        applySuppliedD1Ids({ command: "deploy", cwd: root, environment: { LUNORA_D1_ID_DB: FIRST }, logger, wranglerEnvironment: "staging" });

        const parsed = parseJsonc(readFileSync(config, "utf8")) as {
            d1_databases: { database_id: string }[];
            env: { staging: { d1_databases: { database_id: string }[] } };
        };

        expect(parsed.env.staging.d1_databases[0]?.database_id).toBe(FIRST);
        expect(parsed.d1_databases[0]?.database_id).toBe(PLACEHOLDER);
    });

    it("refuses two bindings that would read the same variable, and writes nothing", () => {
        expect.assertions(3);

        write({
            d1_databases: [
                { binding: "MY_DB", database_id: PLACEHOLDER, database_name: "a" },
                { binding: "my-db", database_id: PLACEHOLDER, database_name: "b" },
            ],
        });

        const { errors, logger } = recorder();
        const error = applySuppliedD1Ids({ command: "prepare", cwd: root, environment: { LUNORA_D1_ID_MY_DB: FIRST }, logger });

        expect(error).toMatch(/^prepare blocked: .*LUNORA_D1_ID_MY_DB/u);
        expect(errors).toStrictEqual([error]);
        expect(idsOf(config)).toStrictEqual([PLACEHOLDER, PLACEHOLDER]);
    });

    it("warns about a variable that names no binding, so a typo is not mistaken for a missing id", () => {
        expect.assertions(2);

        write({ d1_databases: [{ binding: "DB", database_id: PLACEHOLDER, database_name: "app" }] });

        const { logger, warns } = recorder();

        applySuppliedD1Ids({ command: "deploy", cwd: root, environment: { LUNORA_D1_ID_DBB: FIRST }, logger });

        expect(warns).toHaveLength(1);
        expect(warns[0]).toContain("LUNORA_D1_ID_DBB");
    });

    const leaveGeneratedCopy = (record: Record<string, unknown> = {}): string => {
        const copy = join(root, "dist", "wrangler.json");

        mkdirSync(join(root, ".wrangler", "deploy"), { recursive: true });
        mkdirSync(join(root, "dist"), { recursive: true });
        writeFileSync(join(root, ".wrangler", "deploy", "config.json"), JSON.stringify({ configPath: "../../dist/wrangler.json" }), "utf8");
        writeFileSync(copy, JSON.stringify({ d1_databases: [{ binding: "DB", database_id: PLACEHOLDER }], ...record }), "utf8");

        return copy;
    };

    it("also writes the generated copy this run's client build made", () => {
        expect.assertions(2);

        write({
            d1_databases: [{ binding: "DB", database_id: PLACEHOLDER, database_name: "app" }],
            env: { staging: { d1_databases: [{ binding: "DB", database_id: PLACEHOLDER, database_name: "app-staging" }] } },
        });

        const copy = leaveGeneratedCopy();
        const { logger } = recorder();

        applySuppliedD1Ids({ clientBuilt: true, command: "deploy", cwd: root, environment: { LUNORA_D1_ID_DB: FIRST }, logger });

        expect(idsOf(config)).toStrictEqual([FIRST]);
        expect(idsOf(copy)).toStrictEqual([FIRST]);
    });

    it("writes into the copy only the variables the source config's bindings read, not one that matches a binding only the copy has", () => {
        expect.assertions(3);

        write({ d1_databases: [{ binding: "DB", database_id: PLACEHOLDER, database_name: "app" }] });

        const copy = leaveGeneratedCopy();

        writeFileSync(
            copy,
            JSON.stringify({
                d1_databases: [
                    { binding: "DB", database_id: PLACEHOLDER },
                    { binding: "OLD", database_id: PLACEHOLDER },
                ],
            }),
            "utf8",
        );

        const { logger, warns } = recorder();

        applySuppliedD1Ids({ clientBuilt: true, command: "deploy", cwd: root, environment: { LUNORA_D1_ID_DB: FIRST, LUNORA_D1_ID_OLD: SECOND }, logger });

        // OLD was warned about as matching nothing in the config being deployed, so it must not then be written anywhere.
        expect(warns.join("\n")).toContain("LUNORA_D1_ID_OLD is set but no D1 binding");
        expect(idsOf(copy)).toStrictEqual([FIRST, PLACEHOLDER]);
        expect(idsOf(config)).toStrictEqual([FIRST]);
    });

    // Wrangler deploys this copy whatever this run does, so skipping it with a warning would ship the database it holds.
    it("blocks a generated copy an earlier build made that does not say which environment it was built for, and leaves it alone", () => {
        expect.assertions(4);

        write({
            d1_databases: [{ binding: "DB", database_id: PLACEHOLDER, database_name: "app" }],
            env: { staging: { d1_databases: [{ binding: "DB", database_id: PLACEHOLDER, database_name: "app-staging" }] } },
        });

        const copy = leaveGeneratedCopy();
        const { errors, logger, warns } = recorder();
        const error = applySuppliedD1Ids({ command: "deploy", cwd: root, environment: { LUNORA_D1_ID_DB: FIRST }, logger, wranglerEnvironment: "staging" });

        expect(idsOf(copy)).toStrictEqual([PLACEHOLDER]);
        expect(error).toMatch(/^deploy blocked: the build output .* was not made by this run/u);
        expect(errors).toStrictEqual([error]);
        expect(warns).toStrictEqual([]);
    });

    it("leaves a copy an earlier build made alone when it already holds the supplied ids, and does not block on it", () => {
        expect.assertions(3);

        write({ d1_databases: [{ binding: "DB", database_id: PLACEHOLDER, database_name: "app" }] });

        const copy = leaveGeneratedCopy();

        writeFileSync(copy, JSON.stringify({ d1_databases: [{ binding: "DB", database_id: FIRST }] }), "utf8");

        const { logger } = recorder();
        const error = applySuppliedD1Ids({ command: "deploy", cwd: root, environment: { LUNORA_D1_ID_DB: FIRST }, logger });

        expect(error).toBeUndefined();
        expect(idsOf(copy)).toStrictEqual([FIRST]);
        expect(idsOf(config)).toStrictEqual([FIRST]);
    });

    // `prepare` deploys nothing, so a copy a staging build left in the checkout must not stop it filling the source config.
    it("fills the source config and leaves an earlier build's copy alone when the command is prepare", () => {
        expect.assertions(3);

        write({ d1_databases: [{ binding: "DB", database_id: PLACEHOLDER, database_name: "app" }] });

        const copy = leaveGeneratedCopy({ definedEnvironments: ["staging"], targetEnvironment: "staging" });
        const { errors, logger } = recorder();
        const error = applySuppliedD1Ids({ command: "prepare", cwd: root, environment: { LUNORA_D1_ID_DB: FIRST }, logger });

        expect(error).toBeUndefined();
        expect(errors).toStrictEqual([]);
        expect([idsOf(config), idsOf(copy)]).toStrictEqual([[FIRST], [PLACEHOLDER]]);
    });

    // A redirect that leads out of the project names another project's config, which this project's build did not write.
    it("refuses to write a copy the redirect places outside the project, even one that records this environment", () => {
        expect.assertions(3);

        write({ d1_databases: [{ binding: "DB", database_id: PLACEHOLDER, database_name: "app" }] });

        const sibling = mkdtempSync(join(tmpdir(), "lunora-d1-sibling-"));

        try {
            const copy = join(sibling, "wrangler.json");

            writeFileSync(copy, JSON.stringify({ d1_databases: [{ binding: "DB", database_id: PLACEHOLDER }], definedEnvironments: [] }), "utf8");
            mkdirSync(join(root, ".wrangler", "deploy"), { recursive: true });
            writeFileSync(join(root, ".wrangler", "deploy", "config.json"), JSON.stringify({ configPath: copy }), "utf8");

            const { logger } = recorder();
            const error = applySuppliedD1Ids({ clientBuilt: true, command: "deploy", cwd: root, environment: { LUNORA_D1_ID_DB: FIRST }, logger });

            expect(error).toMatch(/^deploy blocked: the build output .* is outside /u);
            expect(idsOf(copy)).toStrictEqual([PLACEHOLDER]);
            expect(idsOf(config)).toStrictEqual([PLACEHOLDER]);
        } finally {
            rmSync(sibling, { force: true, recursive: true });
        }
    });

    it("writes a copy an earlier build made when it records the environment being deployed", () => {
        expect.assertions(2);

        write({
            d1_databases: [{ binding: "DB", database_id: PLACEHOLDER, database_name: "app" }],
            env: { staging: { d1_databases: [{ binding: "DB", database_id: PLACEHOLDER, database_name: "app-staging" }] } },
        });

        const copy = leaveGeneratedCopy({ definedEnvironments: ["staging"], targetEnvironment: "staging" });
        const { logger, warns } = recorder();

        applySuppliedD1Ids({ command: "deploy", cwd: root, environment: { LUNORA_D1_ID_DB: FIRST }, logger, wranglerEnvironment: "staging" });

        expect(idsOf(copy)).toStrictEqual([FIRST]);
        expect(warns).toStrictEqual([]);
    });

    it.each([
        ["another environment", { definedEnvironments: ["staging"], targetEnvironment: "production" }, 'was built for "production", not "staging"'],
        ["the default environment", { definedEnvironments: ["staging"] }, 'was built for the default environment, not "staging"'],
    ])("refuses, and leaves alone, a copy an earlier build made for %s", (_name, record, wording) => {
        expect.assertions(4);

        write({
            d1_databases: [{ binding: "DB", database_id: PLACEHOLDER, database_name: "app" }],
            env: { staging: { d1_databases: [{ binding: "DB", database_id: PLACEHOLDER, database_name: "app-staging" }] } },
        });

        // Wrangler takes the default-environment copy under `--env staging`, so only a refusal keeps the default database off staging.
        const copy = leaveGeneratedCopy(record);
        const { errors, logger } = recorder();
        const error = applySuppliedD1Ids({ command: "deploy", cwd: root, environment: { LUNORA_D1_ID_DB: FIRST }, logger, wranglerEnvironment: "staging" });

        expect(idsOf(copy)).toStrictEqual([PLACEHOLDER]);
        expect(error).toMatch(/^deploy blocked: the build output /u);
        expect(error).toContain(wording);
        expect(errors).toStrictEqual([error]);
    });

    it("follows a redirect written with comments or a trailing comma, the way wrangler reads it", () => {
        expect.assertions(2);

        write({ d1_databases: [{ binding: "DB", database_id: PLACEHOLDER, database_name: "app" }] });

        const copy = leaveGeneratedCopy();

        writeFileSync(
            join(root, ".wrangler", "deploy", "config.json"),
            '{\n    // where the build wrote it\n    "configPath": "../../dist/wrangler.json",\n}\n',
            "utf8",
        );

        const { logger } = recorder();

        applySuppliedD1Ids({ clientBuilt: true, command: "deploy", cwd: root, environment: { LUNORA_D1_ID_DB: FIRST }, logger });

        expect(idsOf(config)).toStrictEqual([FIRST]);
        expect(idsOf(copy)).toStrictEqual([FIRST]);
    });

    it("writes the copy a dry-run build made, which is what a later prebuilt deploy ships", () => {
        expect.assertions(1);

        write({
            d1_databases: [{ binding: "DB", database_id: PLACEHOLDER, database_name: "app" }],
            env: { staging: { d1_databases: [{ binding: "DB", database_id: PLACEHOLDER, database_name: "app-staging" }] } },
        });

        const copy = leaveGeneratedCopy();
        const { logger } = recorder();

        // `lunora build` is a dry-run deploy: its copy is the artifact, and `deploy --prebuilt` reads it without building again.
        applySuppliedD1Ids({ clientBuilt: true, command: "deploy", cwd: root, environment: { LUNORA_D1_ID_DB: FIRST }, logger });

        expect(idsOf(copy)).toStrictEqual([FIRST]);
    });

    it("refuses a copy this run built that lacks a binding an id is supplied for, rather than ship a Worker without it", () => {
        expect.assertions(4);

        write({
            d1_databases: [
                { binding: "DB", database_id: PLACEHOLDER, database_name: "app" },
                { binding: "ANALYTICS", database_id: PLACEHOLDER, database_name: "analytics" },
            ],
        });

        const copy = leaveGeneratedCopy();
        const { errors, logger } = recorder();
        const error = applySuppliedD1Ids({
            clientBuilt: true,
            command: "deploy",
            cwd: root,
            environment: { LUNORA_D1_ID_ANALYTICS: SECOND, LUNORA_D1_ID_DB: FIRST },
            logger,
        });

        expect(error).toMatch(/^deploy blocked: the build output .*has no D1 binding "ANALYTICS"/u);
        expect(errors).toStrictEqual([error]);
        expect(idsOf(copy)).toStrictEqual([PLACEHOLDER]);
        expect(error).not.toContain('"DB"');
    });

    it("refuses a copy whose own bindings would read one variable, though the source has only one of them", () => {
        expect.assertions(3);

        write({ d1_databases: [{ binding: "MY_DB", database_id: PLACEHOLDER, database_name: "app" }] });

        const copy = leaveGeneratedCopy({
            d1_databases: [
                { binding: "MY_DB", database_id: PLACEHOLDER },
                { binding: "my-db", database_id: PLACEHOLDER },
            ],
        });
        const { errors, logger } = recorder();
        const error = applySuppliedD1Ids({ clientBuilt: true, command: "deploy", cwd: root, environment: { LUNORA_D1_ID_MY_DB: FIRST }, logger });

        expect(error).toMatch(/^deploy blocked: the build output .*would both read LUNORA_D1_ID_MY_DB/u);
        expect(errors).toStrictEqual([error]);
        expect(idsOf(copy)).toStrictEqual([PLACEHOLDER, PLACEHOLDER]);
    });

    it("does not throw when the redirect names a build output that is gone", () => {
        expect.assertions(3);

        write({ d1_databases: [{ binding: "DB", database_id: PLACEHOLDER, database_name: "app" }] });
        mkdirSync(join(root, ".wrangler", "deploy"), { recursive: true });
        writeFileSync(join(root, ".wrangler", "deploy", "config.json"), JSON.stringify({ configPath: "../../dist/wrangler.json" }), "utf8");

        const { logger, warns } = recorder();
        const error = applySuppliedD1Ids({ clientBuilt: true, command: "deploy", cwd: root, environment: { LUNORA_D1_ID_DB: FIRST }, logger });

        expect(error).toBeUndefined();
        expect(idsOf(config)).toStrictEqual([FIRST]);
        expect(warns.some((message) => message.includes("could not be updated"))).toBe(true);
    });

    // A superuser writes through a read-only mode, so there is no unwritable file to make.
    it.skipIf(process.getuid?.() === 0)("refuses when the copy wrangler deploys exists but cannot take the ids, rather than ship the ones it holds", () => {
        expect.assertions(3);

        write({ d1_databases: [{ binding: "DB", database_id: PLACEHOLDER, database_name: "app" }] });

        const copy = leaveGeneratedCopy();

        chmodSync(copy, 0o444);

        const { errors, logger } = recorder();
        const error = applySuppliedD1Ids({ clientBuilt: true, command: "deploy", cwd: root, environment: { LUNORA_D1_ID_DB: FIRST }, logger });

        expect(error).toMatch(/^deploy blocked: the build output .*could not be updated with the D1 ids/u);
        expect(errors).toStrictEqual([error]);
        expect(idsOf(copy)).toStrictEqual([PLACEHOLDER]);
    });

    it("does not write a copy that records another environment, even when this run's build ran", () => {
        expect.assertions(3);

        write({ d1_databases: [{ binding: "DB", database_id: PLACEHOLDER, database_name: "app" }] });

        // A build step that only updates assets leaves the redirect of the stage built before it.
        const copy = leaveGeneratedCopy({ definedEnvironments: ["staging"], targetEnvironment: "staging" });
        const { logger } = recorder();
        const error = applySuppliedD1Ids({ clientBuilt: true, command: "deploy", cwd: root, environment: { LUNORA_D1_ID_DB: FIRST }, logger });

        expect(idsOf(copy)).toStrictEqual([PLACEHOLDER]);
        expect(error).toMatch(/^deploy blocked: /u);
        expect(error).toContain('was built for "staging", not the default environment');
    });

    it("leaves the source config untouched when the build copy blocks the run", () => {
        expect.assertions(2);

        write({ d1_databases: [{ binding: "DB", database_id: PLACEHOLDER, database_name: "app" }] });
        leaveGeneratedCopy({ definedEnvironments: ["staging"], targetEnvironment: "staging" });

        const { logger } = recorder();
        const error = applySuppliedD1Ids({ clientBuilt: true, command: "deploy", cwd: root, environment: { LUNORA_D1_ID_DB: FIRST }, logger });

        expect(error).toMatch(/^deploy blocked: /u);
        expect(idsOf(config)).toStrictEqual([PLACEHOLDER]);
    });

    it.skipIf(process.getuid?.() === 0)("puts the build copy back when the source config cannot take the ids", () => {
        expect.assertions(4);

        write({ d1_databases: [{ binding: "DB", database_id: PLACEHOLDER, database_name: "app" }] });

        const copy = leaveGeneratedCopy();

        chmodSync(config, 0o444);

        const { errors, logger } = recorder();
        const error = applySuppliedD1Ids({ clientBuilt: true, command: "deploy", cwd: root, environment: { LUNORA_D1_ID_DB: FIRST }, logger });

        expect(error).toMatch(/^deploy blocked: .*wrangler\.jsonc could not be updated with the D1 ids/u);
        expect(errors).toStrictEqual([error]);
        expect(idsOf(copy)).toStrictEqual([PLACEHOLDER]);
        expect(idsOf(config)).toStrictEqual([PLACEHOLDER]);
    });

    it.skipIf(process.getuid?.() === 0)("does not claim to restore a build copy this run left alone when the source config cannot take the ids", () => {
        expect.assertions(3);

        write({ d1_databases: [{ binding: "DB", database_id: PLACEHOLDER, database_name: "app" }] });

        const copy = leaveGeneratedCopy();

        // Already holds the supplied id: wrangler deploys it as it is, and this run changes nothing in it.
        writeFileSync(copy, JSON.stringify({ d1_databases: [{ binding: "DB", database_id: FIRST }] }), "utf8");
        chmodSync(config, 0o444);

        const { logger } = recorder();
        const error = applySuppliedD1Ids({ command: "deploy", cwd: root, environment: { LUNORA_D1_ID_DB: FIRST }, logger });

        expect(error).toMatch(/^deploy blocked: .*wrangler\.jsonc could not be updated with the D1 ids/u);
        expect(error).not.toContain("restored");
        expect(idsOf(copy)).toStrictEqual([FIRST]);
    });

    it("keeps the source config whole when a write dies part way, and says so", () => {
        expect.assertions(3);

        write({ d1_databases: [{ binding: "DB", database_id: PLACEHOLDER, database_name: "app" }] });

        const before = readFileSync(config, "utf8");
        const { errors, logger } = recorder();

        failingWrite.name = "wrangler.jsonc";

        try {
            const error = applySuppliedD1Ids({ command: "deploy", cwd: root, environment: { LUNORA_D1_ID_DB: FIRST }, logger });

            expect(error).toMatch(/^deploy blocked: .*wrangler\.jsonc could not be updated with the D1 ids \(ENOSPC/u);
        } finally {
            failingWrite.name = undefined;
        }

        expect(readFileSync(config, "utf8")).toBe(before);
        expect(errors).toHaveLength(1);
    });

    it("refuses a value that is not a UUID instead of writing it over the id the config has, without echoing it", () => {
        expect.assertions(4);

        write({ d1_databases: [{ binding: "DB", database_id: FIRST, database_name: "app" }] });

        const { errors, logger } = recorder();
        const error = applySuppliedD1Ids({ command: "deploy", cwd: root, environment: { LUNORA_D1_ID_DB: "sk-secret-typo" }, logger });

        expect(error).toMatch(/^deploy blocked: LUNORA_D1_ID_DB is not a D1 database id/u);
        expect(errors).toStrictEqual([error]);
        expect(error).not.toContain("sk-secret-typo");
        expect(idsOf(config)).toStrictEqual([FIRST]);
    });

    it("lets two bindings that would share a variable keep their own ids while nothing supplies it", () => {
        expect.assertions(3);

        write({
            d1_databases: [
                { binding: "MY_DB", database_id: FIRST, database_name: "a" },
                { binding: "my-db", database_id: SECOND, database_name: "b" },
            ],
        });

        const { errors, logger } = recorder();
        const error = applySuppliedD1Ids({ command: "deploy", cwd: root, environment: {}, logger });

        expect(error).toBeUndefined();
        expect(errors).toStrictEqual([]);
        expect(idsOf(config)).toStrictEqual([FIRST, SECOND]);
    });
});

describe("a D1 binding that has no name", () => {
    let root: string;

    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), "lunora-d1-unnamed-"));
    });

    afterEach(() => {
        rmSync(root, { force: true, recursive: true });
    });

    it("is not sent to a variable that cannot fill it, since the supply step skips it", () => {
        expect.assertions(2);

        writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ d1_databases: [{ database_id: PLACEHOLDER, database_name: "app" }] }), "utf8");

        const { logger } = recorder();
        const error = checkD1Placeholder(root, logger, "deploy", "cloudflare");

        expect(error).toMatch(/^deploy blocked: the "<unnamed>" D1 binding has a placeholder/u);
        expect(error).not.toContain("LUNORA_D1_ID_");
    });
});
