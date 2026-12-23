import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { CLOUDFLARE_CLI_CONFIG_WARNING_ENV } from "@lunora/config/cloudflare";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DoctorData } from "../../src/commands/doctor/handler";
import { DOCTOR_CODES, execute, runDoctor, runDoctorCommand } from "../../src/commands/doctor/handler";
import type { DoctorOptions } from "../../src/commands/doctor/index";
import type { Logger } from "../../src/util/logger";
import { setCommandLogger } from "../../src/util/logger";
import { runExecute } from "../helpers/execute";

/** Run async `body` while capturing everything written to `process.stdout`. */
const captureStdout = async (body: () => Promise<void>): Promise<string> => {
    let captured = "";
    const spy = vi.spyOn(process.stdout, "write").mockImplementation((chunk: string | Uint8Array): boolean => {
        captured += typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8");

        return true;
    });

    try {
        await body();
    } finally {
        spy.mockRestore();
    }

    return captured;
};

const makeLogger = (): { lines: string[]; logger: Logger } => {
    const lines: string[] = [];
    const push =
        (prefix: string) =>
        (message: string): number =>
            lines.push(`${prefix}${message}`);

    return { lines, logger: { error: push("error: "), info: push("info: "), success: push("success: "), warn: push("warn: ") } };
};

/**
 * A clean wrangler.jsonc: SHARD DO binding + its migration entry + a real-looking
 * D1 id. The migration is load-bearing — wrangler requires one per Durable Object
 * class, and doctor now reports every validator error rather than the three it
 * used to cherry-pick, so a fixture that omits it is not actually clean.
 */
const CLEAN_WRANGLER = JSON.stringify(
    {
        compatibility_date: "2026-10-01",
        d1_databases: [{ binding: "DB", database_id: "11111111-2222-3333-4444-555555555555" }],
        durable_objects: { bindings: [{ class_name: "ShardDO", name: "SHARD" }] },
        migrations: [{ new_sqlite_classes: ["ShardDO"], tag: "v1" }],
        name: "demo",
    },
    null,
    4,
);

/** Same, but the D1 id is a scaffold placeholder. */
const PLACEHOLDER_WRANGLER = JSON.stringify(
    {
        compatibility_date: "2026-04-07",
        d1_databases: [{ binding: "DB", database_id: "<replace-with-d1-create-id>" }],
        durable_objects: { bindings: [{ class_name: "ShardDO", name: "SHARD" }] },
        migrations: [{ new_sqlite_classes: ["ShardDO"], tag: "v1" }],
        name: "demo",
    },
    null,
    4,
);

const seed = (dir: string, wrangler: string): void => {
    writeFileSync(join(dir, "wrangler.jsonc"), wrangler, "utf8");
};

/** Write a `lunora/schema.ts` so the schema-derived checks have something to read. */
const seedSchema = (dir: string, source: string): void => {
    mkdirSync(join(dir, "lunora"), { recursive: true });
    writeFileSync(join(dir, "lunora", "schema.ts"), source, "utf8");
};

const SCHEMA_WITH_VECTOR_METADATA = `import { defineSchema, defineTable, v } from "@lunora/server";

const embed = async (text: string): Promise<number[]> => [text.length];

export const schema = defineSchema({
    docs: defineTable({
        body: v.string(),
        tags: v.array(v.string()),
        workspaceId: v.id("workspaces"),
    }).vectorize("body", { dimensions: 1024, embed, index: "docs-body", metadata: ["workspaceId", "tags"], metric: "cosine" }),
});
`;

let workdir: string;
let savedToken: string | undefined;

describe("runDoctor", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-cli-doctor-"));
        savedToken = process.env.LUNORA_ADMIN_TOKEN;
        delete process.env.LUNORA_ADMIN_TOKEN;
        // A shell that exports a database id must not change what these tests see.
        vi.stubEnv("LUNORA_D1_ID_DB", "");
        vi.stubEnv("LUNORA_D1_ID_MY_DB", "");
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        rmSync(workdir, { force: true, recursive: true });

        if (savedToken === undefined) {
            delete process.env.LUNORA_ADMIN_TOKEN;
        } else {
            process.env.LUNORA_ADMIN_TOKEN = savedToken;
        }
    });

    it("reports a failure on a placeholder D1 database_id", async () => {
        expect.assertions(2);

        seed(workdir, PLACEHOLDER_WRANGLER);

        const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });

        expect(result.code).toBe(1);
        expect(result.findings.some((finding) => finding.level === "fail" && /placeholder database_id/u.test(finding.message))).toBe(true);
    });

    it("points the placeholder failure at the variable that supplies the id", async () => {
        expect.assertions(1);

        seed(workdir, PLACEHOLDER_WRANGLER);

        const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });

        expect(result.findings.find((finding) => finding.code === "d1-placeholder-id")?.fix).toContain("LUNORA_D1_ID_DB");
    });

    it("does not fail a placeholder whose id the environment supplies, since deploy writes it first", async () => {
        expect.assertions(1);

        seed(workdir, PLACEHOLDER_WRANGLER);
        vi.stubEnv("LUNORA_D1_ID_DB", "0b8f1a52-6c1e-4f7d-9c53-1f2a3b4c5d6e");

        try {
            const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });

            expect(result.findings.some((finding) => finding.code === "d1-placeholder-id")).toBe(false);
        } finally {
            vi.unstubAllEnvs();
        }
    });

    it("keeps failing two placeholders that would read the same variable, which deploy refuses", async () => {
        expect.assertions(1);

        seed(
            workdir,
            PLACEHOLDER_WRANGLER.replace('"binding": "DB"', '"binding": "MY_DB"').replace(
                /"d1_databases": \[/u,
                '"d1_databases": [\n        { "binding": "my-db", "database_id": "<replace-with-d1-create-id>" },',
            ),
        );
        vi.stubEnv("LUNORA_D1_ID_MY_DB", "0b8f1a52-6c1e-4f7d-9c53-1f2a3b4c5d6e");

        try {
            const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });

            expect(result.findings.filter((finding) => finding.code === "d1-placeholder-id")).toHaveLength(2);
        } finally {
            vi.unstubAllEnvs();
        }
    });

    it("keeps failing a placeholder in each of two scopes that the environment's one variable would fill", async () => {
        expect.assertions(2);

        seed(
            workdir,
            JSON.stringify({
                d1_databases: [{ binding: "DB", database_id: "<replace-with-d1-create-id>", database_name: "app-db" }],
                env: {
                    staging: {
                        d1_databases: [{ binding: "DB", database_id: "<replace-with-d1-create-id>", database_name: "staging-db" }],
                    },
                },
                name: "app",
            }),
        );
        vi.stubEnv("LUNORA_D1_ID_DB", "0b8f1a52-6c1e-4f7d-9c53-1f2a3b4c5d6e");

        try {
            const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });

            // `--fix` refuses to write one variable into both scopes, so the report must not pass them as supplied.
            expect(result.code).toBe(1);
            expect(result.findings.filter((finding) => finding.code === "d1-placeholder-id")).toHaveLength(2);
        } finally {
            vi.unstubAllEnvs();
        }
    });

    it("does not treat the all-zero UUID as a supplied database id", async () => {
        expect.assertions(1);

        seed(workdir, PLACEHOLDER_WRANGLER);
        vi.stubEnv("LUNORA_D1_ID_DB", "00000000-0000-0000-0000-000000000000");

        try {
            const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });

            expect(result.findings.some((finding) => finding.code === "d1-placeholder-id" && finding.level === "fail")).toBe(true);
        } finally {
            vi.unstubAllEnvs();
        }
    });

    it("passes on a clean project (only an INFO for the missing admin token)", async () => {
        expect.assertions(3);

        seed(workdir, CLEAN_WRANGLER);

        const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });

        expect(result.code).toBe(0);
        expect(result.findings.some((finding) => finding.level === "fail")).toBe(false);
        expect(result.findings.some((finding) => finding.level === "warn")).toBe(false);
    });

    it("warns about a bound service still serving on workers.dev, per environment, but not one with a route", async () => {
        expect.assertions(3);

        seed(workdir, CLEAN_WRANGLER);
        writeFileSync(
            join(workdir, "lunora.config.ts"),
            `export default { services: { parser: { dir: "./services/parser" }, gateway: { dir: "./services/gateway" } } };\n`,
        );
        mkdirSync(join(workdir, "services", "parser"), { recursive: true });
        mkdirSync(join(workdir, "services", "gateway"), { recursive: true });
        writeFileSync(
            join(workdir, "services", "parser", "wrangler.jsonc"),
            `{ "name": "parser", "main": "src/index.ts", "env": { "production": { "workers_dev": false } } }\n`,
        );
        writeFileSync(
            join(workdir, "services", "gateway", "wrangler.jsonc"),
            `{ "name": "gateway", "main": "src/index.ts", "routes": [{ "pattern": "llm.example.com", "custom_domain": true }], "env": { "staging": { "routes": [] } } }\n`,
        );

        const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });

        expect(result.findings.filter((finding) => finding.code === "service-workers-dev").map((finding) => finding.message)).toStrictEqual([
            "service gateway (gateway) has no route in its wrangler config and still serves on workers.dev (env.staging); a custom domain set elsewhere would also be public.",
            "service parser (parser) has no route in its wrangler config and still serves on workers.dev; a custom domain set elsewhere would also be public.",
        ]);

        // A custom domain can sit outside the wrangler file, so the advice must
        // never tell the author to drop internal auth.
        const fixes = result.findings.filter((finding) => finding.code === "service-workers-dev").map((finding) => finding.fix ?? "");

        expect(fixes.every((fix) => !fix.includes("internal auth (HMAC) can go"))).toBe(true);
        expect(fixes.every((fix) => fix.includes("Keep its internal auth"))).toBe(true);
    });

    describe("service call identity", () => {
        const KEY = "A".repeat(43);
        const keysFor = (app: string, kid: string): string => JSON.stringify({ [app]: [{ key: KEY, kid }] });
        const seedPair = (callerVariables: string | undefined, serviceVariables: string | undefined, config: string): void => {
            seed(workdir, CLEAN_WRANGLER);
            writeFileSync(join(workdir, "lunora.config.ts"), config);
            mkdirSync(join(workdir, "services", "parser"), { recursive: true });
            writeFileSync(join(workdir, "services", "parser", "wrangler.jsonc"), `{ "name": "parser", "main": "src/index.ts", "workers_dev": false }\n`);

            if (callerVariables !== undefined) {
                writeFileSync(join(workdir, ".dev.vars"), callerVariables);
            }

            if (serviceVariables !== undefined) {
                writeFileSync(join(workdir, "services", "parser", ".dev.vars"), serviceVariables);
            }
        };
        const CALLS = `export default { services: { parser: { dir: "./services/parser", identity: true } } };\n`;
        const ACCEPTS = `export default { incomingCalls: { dashboard: true } };\n`;
        const codesOf = async (): Promise<string[]> => {
            const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });

            return result.findings.filter((finding) => finding.code.startsWith("service-identity")).map((finding) => finding.code);
        };

        it("warns when the service does not list the key id this app signs with", async () => {
            expect.assertions(1);

            seedPair("LUNORA_SERVICE_KEY_ID=2026-12\n", `LUNORA_SERVICE_CALLER_KEYS=${keysFor("demo", "2026-01")}\n`, CALLS);

            await expect(codesOf()).resolves.toStrictEqual(["service-identity-key-unlisted"]);
        });

        it("is quiet when the service lists that key id for this app", async () => {
            expect.assertions(1);

            seedPair("LUNORA_SERVICE_KEY_ID=2026-12\n", `LUNORA_SERVICE_CALLER_KEYS=${keysFor("demo", "2026-12")}\n`, CALLS);

            await expect(codesOf()).resolves.toStrictEqual([]);
        });

        it("skips a service with no .dev.vars: production values are not in the tree", async () => {
            expect.assertions(1);

            seedPair("LUNORA_SERVICE_KEY_ID=2026-12\n", undefined, CALLS);

            await expect(codesOf()).resolves.toStrictEqual([]);
        });

        it("says nothing about a variable that is still a scaffold placeholder: the secrets check reports that", async () => {
            expect.assertions(1);

            // eslint-disable-next-line no-secrets/no-secrets -- fake `.dev.vars` fixture values, not credentials
            seedPair("LUNORA_SERVICE_KEY_ID=<your-service-key-id>\n", "LUNORA_SERVICE_CALLER_KEYS=<your-service-caller-keys>\n", CALLS);

            await expect(codesOf()).resolves.toStrictEqual([]);
        });

        it("warns when an app listed in incomingCalls has no public key", async () => {
            expect.assertions(1);

            seedPair(`LUNORA_SERVICE_CALLER_KEYS=${keysFor("other", "k")}\n`, undefined, ACCEPTS);

            await expect(codesOf()).resolves.toStrictEqual(["service-identity-caller-key-missing"]);
        });

        it("reports a key list that is not a list of keys instead of crashing, and an entry the runtime would refuse", async () => {
            expect.assertions(2);

            // eslint-disable-next-line no-secrets/no-secrets -- fake `.dev.vars` fixture values, not credentials
            seedPair(`LUNORA_SERVICE_CALLER_KEYS={"dashboard":{"kid":"k","key":"${KEY}"}}\n`, undefined, ACCEPTS);

            await expect(codesOf()).resolves.toStrictEqual(["service-identity-config", "service-identity-caller-key-missing"]);

            seedPair(`LUNORA_SERVICE_CALLER_KEYS={"dashboard":[{"kid":"k","key":"not-a-key"}]}\n`, undefined, ACCEPTS);

            await expect(codesOf()).resolves.toStrictEqual(["service-identity-config", "service-identity-caller-key-missing"]);
        });

        it("reads the selected environment's files, not the base ones", async () => {
            expect.assertions(2);

            seedPair("LUNORA_SERVICE_KEY_ID=2026-12\n", `LUNORA_SERVICE_CALLER_KEYS=${keysFor("demo", "2026-01")}\n`, CALLS);
            // The staging files list the right key id; the base ones are stale.
            writeFileSync(join(workdir, ".dev.vars.staging"), "LUNORA_SERVICE_KEY_ID=2026-12\n");
            writeFileSync(join(workdir, "services", "parser", ".dev.vars.staging"), `LUNORA_SERVICE_CALLER_KEYS=${keysFor("demo", "2026-12")}\n`);

            const staging = await runDoctor({ cwd: workdir, env: "staging", logger: makeLogger().logger });

            expect(staging.findings.filter((finding) => finding.code.startsWith("service-identity"))).toStrictEqual([]);
            await expect(codesOf()).resolves.toStrictEqual(["service-identity-key-unlisted"]);
        });

        it("reports a callee's .dev.vars it cannot read, instead of passing the check on keys nobody looked at", async () => {
            expect.assertions(1);

            seedPair("LUNORA_SERVICE_KEY_ID=2026-12\n", undefined, CALLS);
            // A directory where the file should be: it exists, so it is not 'absent', and it cannot be read.
            mkdirSync(join(workdir, "services", "parser", ".dev.vars"));

            await expect(codesOf()).resolves.toStrictEqual(["service-identity-vars-unreadable"]);
        });

        it("does not read a filled key list as a placeholder because an app in it is named like one", async () => {
            expect.assertions(1);

            seedPair(`LUNORA_SERVICE_CALLER_KEYS=${keysFor("todo", "k")}\n`, undefined, `export default { incomingCalls: { todo: true } };\n`);

            await expect(codesOf()).resolves.toStrictEqual([]);
        });

        it("reports a malformed key list on the service, which would otherwise read as merely missing this app's key", async () => {
            expect.assertions(1);

            // eslint-disable-next-line no-secrets/no-secrets -- fake `.dev.vars` fixture values, not credentials
            seedPair("LUNORA_SERVICE_KEY_ID=2026-12\n", `LUNORA_SERVICE_CALLER_KEYS={"demo":{"kid":"2026-12","key":"${KEY}"}}\n`, CALLS);

            await expect(codesOf()).resolves.toStrictEqual(["service-identity-config", "service-identity-key-unlisted"]);
        });

        it("reports an app id codegen cannot find, rather than checking against a guess", async () => {
            expect.assertions(1);

            seedPair(undefined, undefined, ACCEPTS);
            writeFileSync(join(workdir, "wrangler.jsonc"), JSON.stringify({ compatibility_date: "2026-10-01" }));

            await expect(codesOf()).resolves.toStrictEqual(["service-identity-config"]);
        });
    });

    describe("blast-radius guardrails", () => {
        it("prompts for a CPU cap when none is set, without failing the run", async () => {
            expect.assertions(3);

            seed(workdir, CLEAN_WRANGLER);

            const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });
            const finding = result.findings.find((entry) => entry.code === "cpu-limit-missing");

            expect(finding?.level).toBe("info");
            expect(finding?.fix).toContain("cpu_ms");
            // A guardrail prompt must not turn a healthy project red.
            expect(result.code).toBe(0);
        });

        it("stays quiet once a CPU cap is configured", async () => {
            expect.assertions(1);

            seed(
                workdir,
                JSON.stringify({
                    compatibility_date: "2026-04-07",
                    d1_databases: [{ binding: "DB", database_id: "11111111-2222-3333-4444-555555555555" }],
                    durable_objects: { bindings: [{ class_name: "ShardDO", name: "SHARD" }] },
                    limits: { cpu_ms: 30_000 },
                    name: "demo",
                }),
            );

            const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });

            expect(result.findings.some((entry) => entry.code === "cpu-limit-missing")).toBe(false);
        });

        it("names R2 buckets whose lifecycle rules should be checked, and stays silent without one", async () => {
            expect.assertions(3);

            seed(
                workdir,
                JSON.stringify({
                    compatibility_date: "2026-04-07",
                    durable_objects: { bindings: [{ class_name: "ShardDO", name: "SHARD" }] },
                    name: "demo",
                    r2_buckets: [{ binding: "UPLOADS", bucket_name: "demo-uploads" }],
                }),
            );

            const withBucket = await runDoctor({ cwd: workdir, logger: makeLogger().logger });
            const finding = withBucket.findings.find((entry) => entry.code === "r2-lifecycle-unset");

            expect(finding?.message).toContain("demo-uploads");
            expect(finding?.fix).toContain("lifecycle");

            seed(workdir, CLEAN_WRANGLER);

            const withoutBucket = await runDoctor({ cwd: workdir, logger: makeLogger().logger });

            expect(withoutBucket.findings.some((entry) => entry.code === "r2-lifecycle-unset")).toBe(false);
        });
    });

    describe("paid products", () => {
        /** A fetch that fails the test if anything calls it: the check is config-only. */
        const noNetwork: typeof globalThis.fetch = async () => {
            throw new Error("paid-product check must not reach the network");
        };

        it("warns on each metered binding, naming the scope it is declared in, without any network call", async () => {
            expect.assertions(3);

            seed(
                workdir,
                JSON.stringify({
                    ai: { binding: "AI" },
                    compatibility_date: "2026-04-07",
                    env: { prod: { browser: { binding: "BROWSER" }, images: { binding: "IMAGES" } } },
                    name: "demo",
                }),
            );

            const result = await runDoctor({ cwd: workdir, fetch: noNetwork, logger: makeLogger().logger });
            const unguarded = result.findings.filter((finding) => finding.code === "paid-product-bound");

            expect(unguarded.map((finding) => finding.message)).toStrictEqual([
                expect.stringContaining("Workers AI is bound (top level)"),
                expect.stringContaining("Browser Rendering is bound (env.prod)"),
                expect.stringContaining("Cloudflare Images (Image Transformations) is bound (env.prod)"),
            ]);
            expect(unguarded.every((finding) => finding.level === "info")).toBe(true);
            expect(unguarded[0]?.fix).toContain("budget alert");
        });

        it("raises no metered warning for a clean project, and always reports the paid products it cannot read", async () => {
            expect.assertions(3);

            seed(workdir, CLEAN_WRANGLER);

            const result = await runDoctor({ cwd: workdir, fetch: noNetwork, logger: makeLogger().logger });

            expect(result.findings.some((finding) => finding.code === "paid-product-bound")).toBe(false);

            const unknown = result.findings.find((finding) => finding.code === "paid-product-unknown");

            expect(unknown?.level).toBe("info");
            expect(unknown?.message).toContain("Argo Smart Routing and Log Explorer");
        });
    });

    /**
     * The one check whose absence is invisible in production. Cloudflare only
     * filters on a Vectorize metadata property that has an explicit metadata
     * index; without one, `filter` matches nothing and returns an empty list
     * that reads exactly like "no documents matched". `lunora deploy` creates
     * them, so doctor's job is to name the command for anyone deploying with
     * wrangler directly — and to refuse to promise a filter that can never work.
     */
    it("names the exact command for each declared Vectorize metadata index", async () => {
        expect.assertions(2);

        seed(workdir, CLEAN_WRANGLER);
        seedSchema(workdir, SCHEMA_WITH_VECTOR_METADATA);

        const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });
        const finding = result.findings.find((entry) => entry.level === "info" && entry.message.includes(`metadata "workspaceId"`));

        expect(finding?.message).toContain(`vector index "docs-body"`);
        // Pasteable, with the type derived from the column — a metadata index
        // created with the wrong type never matches either.
        expect(finding?.fix).toBe("wrangler vectorize create-metadata-index docs-body --property-name=workspaceId --type=string");
    });

    it("warns about a metadata property whose type Vectorize cannot filter on", async () => {
        expect.assertions(2);

        seed(workdir, CLEAN_WRANGLER);
        seedSchema(workdir, SCHEMA_WITH_VECTOR_METADATA);

        const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });
        const finding = result.findings.find((entry) => entry.level === "warn" && entry.message.includes(`metadata "tags"`));

        // An array can be *stored* as metadata but never filtered on, so
        // creating an index for it would be a command that cannot help.
        expect(finding).toBeDefined();
        expect(finding?.message).toContain("cannot filter on");
    });

    it("fails on a schema it cannot parse instead of silently checking nothing", async () => {
        expect.assertions(3);

        seed(workdir, CLEAN_WRANGLER);
        // An unparseable `lunora/schema.ts` made `discoverSchemaInfo` return an
        // `error` the caller discarded, then `?? []` turned "I could not look" into
        // "I looked and found nothing" — so doctor reported a clean project over a
        // schema nothing downstream can read.
        seedSchema(workdir, "this is not valid typescript ((((\n");

        const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });
        const finding = result.findings.find((entry) => entry.code === "schema-unreadable");

        expect(result.code).toBe(1);
        expect(finding?.level).toBe("fail");
        expect(finding?.message).toContain("lunora/schema.ts");
    });

    it("announces that the worker-entry export check was skipped rather than passing silently", async () => {
        expect.assertions(2);

        seed(workdir, CLEAN_WRANGLER);
        // A worker-entry path that is a directory: `resolveWorkerEntry` finds it and
        // the read throws EISDIR, so binding inference fails. The check then
        // returned early in silence — a skipped check that says nothing is
        // indistinguishable from a clean one, which is the same quiet the check
        // itself looks for. `lunora codegen`'s sibling was fixed to announce it.
        mkdirSync(join(workdir, "src", "index.ts"), { recursive: true });

        const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });
        const finding = result.findings.find((entry) => entry.code === "declared-export-unchecked");

        expect(finding?.level).toBe("warn");
        expect(finding?.message).toContain("could not check");
    });

    it("fails when a declared Durable Object class is not exported by the worker entry", async () => {
        expect.assertions(2);

        // Doctor read the PURE config validator, which cannot see the entry — so
        // the `durable_objects.bindings[].class_name` cross-check never ran here
        // and doctor passed a tree wrangler refuses to bundle. Its own
        // `declared-export-missing` check covers containers/workflows/agents off
        // inference and stopped there — which is why this one has its own code
        // rather than reusing that one: both fire for a container, and
        // `DOCTOR_CODES` is the `--format json` contract a CI job counts.
        seed(
            workdir,
            JSON.stringify({
                compatibility_date: "2026-04-07",
                durable_objects: {
                    bindings: [
                        { class_name: "ShardDO", name: "SHARD" },
                        { class_name: "SchedulerDO", name: "SCHEDULER" },
                    ],
                },
                main: "src/server.ts",
                name: "demo",
            }),
        );
        mkdirSync(join(workdir, "src"), { recursive: true });
        writeFileSync(join(workdir, "src", "server.ts"), 'export { ShardDO } from "../lunora/_generated/shard.js";\n', "utf8");

        const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });

        expect(result.code).toBe(1);
        expect(result.findings.some((finding) => finding.code === "wrangler-class-unexported" && finding.message.includes("SchedulerDO"))).toBe(true);
    });

    it("reports wrangler errors no more specific check claimed, instead of dropping them", async () => {
        expect.assertions(2);

        // Doctor cherry-picked three findings out of the validator report and
        // discarded the rest, so a bad `compatibility_date` (and an unchained
        // `.vectors()`, a container image with no Dockerfile, a missing
        // migration entry) read as a clean bill of health.
        seed(
            workdir,
            JSON.stringify({
                compatibility_date: "not-a-date",
                durable_objects: { bindings: [{ class_name: "ShardDO", name: "SHARD" }] },
                name: "demo",
            }),
        );

        const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });

        expect(result.code).toBe(1);
        expect(result.findings.some((finding) => finding.code === "wrangler-invalid" && finding.message.includes("compatibility_date"))).toBe(true);
    });

    it("warns when a stale lunora.json is left behind", async () => {
        expect.assertions(2);

        // Nothing reads it any more, so nothing breaks — but a `target` in it used
        // to select the provider, and after the rename the project silently gets
        // the default one.
        seed(workdir, CLEAN_WRANGLER);
        writeFileSync(join(workdir, "lunora.json"), `{ "target": "node" }\n`, "utf8");

        const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });
        const finding = result.findings.find((entry) => entry.code === "stale-lunora-json");

        expect(finding?.level).toBe("warn");
        // A warning, not a failure: the file is inert, not invalid.
        expect(result.code).toBe(0);
    });

    it("reports a failure when wrangler.jsonc is missing", async () => {
        expect.assertions(2);

        const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });

        expect(result.code).toBe(1);
        expect(result.findings.some((finding) => finding.level === "fail" && /wrangler\.jsonc not found/u.test(finding.message))).toBe(true);
    });

    it("warns on unfilled .dev.vars secrets", async () => {
        expect.assertions(2);

        seed(workdir, CLEAN_WRANGLER);

        const secretKey = "AUTH_SECRET";
        const devVarsLines = [`${secretKey}=<replace-me>`, "PUBLIC_URL=http://localhost:8787", ""].join("\n");

        writeFileSync(join(workdir, ".dev.vars"), devVarsLines, "utf8");

        const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });

        expect(result.code).toBe(0);
        expect(result.findings.some((finding) => finding.level === "warn" && /AUTH_SECRET/u.test(finding.message))).toBe(true);
    });

    it("does not warn about an empty optional .dev.vars secret, but still about a placeholder one", async () => {
        expect.assertions(3);

        seed(workdir, CLEAN_WRANGLER);
        writeFileSync(
            join(workdir, ".dev.vars.example"),
            ["# lunora:optional", "SOMETHING_SECRET_PREVIOUS=", "", "# lunora:optional", "OTHER_SECRET_PREVIOUS=", ""].join("\n"),
            "utf8",
        );
        // eslint-disable-next-line no-secrets/no-secrets -- a throwaway .dev.vars fixture in a temp directory, not a credential
        writeFileSync(join(workdir, ".dev.vars"), ['SOMETHING_SECRET_PREVIOUS=""', 'OTHER_SECRET_PREVIOUS="changeme"', ""].join("\n"), "utf8");

        const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });
        const unfilled = result.findings.find((finding) => finding.code === "dev-vars-missing-secret")?.message ?? "";

        expect(unfilled).toContain("OTHER_SECRET_PREVIOUS");
        expect(unfilled).not.toContain("SOMETHING_SECRET_PREVIOUS");
        expect(result.code).toBe(0);
    });

    // `.dev.vars` against its example: every finding is a warning, so the exit code only moves under --strict.
    describe(".dev.vars against its example", () => {
        const codesOf = async (options: { env?: string; strict?: boolean } = {}): Promise<{ code: number; codes: string[] }> => {
            const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger, ...options });

            return { code: result.code, codes: result.findings.map((finding) => finding.code).filter((code) => code.startsWith("dev-vars-")) };
        };

        beforeEach(() => {
            seed(workdir, CLEAN_WRANGLER);
        });

        it("passes when .dev.vars covers the example with real values", async () => {
            expect.assertions(1);

            writeFileSync(join(workdir, ".dev.vars.example"), 'AUTH_SECRET="replace-me"\nAUTH_URL="x"\n', "utf8");
            // eslint-disable-next-line no-secrets/no-secrets -- a throwaway .dev.vars fixture in a temp directory, not a credential
            writeFileSync(join(workdir, ".dev.vars"), 'AUTH_SECRET="a-real-secret-value"\nAUTH_URL="http://localhost:5173"\n', "utf8");

            await expect(codesOf()).resolves.toStrictEqual({ code: 0, codes: ["dev-vars-ok"] });
        });

        it("warns about a missing key and a placeholder value, and exits 1 only under --strict", async () => {
            expect.assertions(3);

            writeFileSync(join(workdir, ".dev.vars.example"), 'AUTH_SECRET="replace-me"\nAUTH_URL="x"\n', "utf8");
            // AUTH_URL missing entirely; AUTH_SECRET present but still a placeholder.
            writeFileSync(join(workdir, ".dev.vars"), 'AUTH_SECRET="replace-me"\n', "utf8");

            const lenient = await codesOf();

            expect(lenient).toStrictEqual({ code: 0, codes: ["dev-vars-missing-key", "dev-vars-missing-secret"] });

            const strict = await runDoctor({ cwd: workdir, logger: makeLogger().logger, strict: true });

            expect(strict.code).toBe(1);
            expect(strict.ok).toBe(false);
        });

        it("reports the keys .dev.vars sets when the example exists but lists none", async () => {
            expect.assertions(2);

            writeFileSync(join(workdir, ".dev.vars"), 'STRAY="x"\n', "utf8");

            await expect(codesOf()).resolves.toStrictEqual({ code: 0, codes: [] });

            writeFileSync(join(workdir, ".dev.vars.example"), "# nothing to fill in yet\n", "utf8");

            await expect(codesOf()).resolves.toStrictEqual({ code: 0, codes: ["dev-vars-extra"] });
        });

        it("reports a placeholder on a key that is not secret-named, and a stray extra as info", async () => {
            expect.assertions(1);

            writeFileSync(join(workdir, ".dev.vars.example"), 'LOG_LEVEL="replace-me"\n', "utf8");
            writeFileSync(join(workdir, ".dev.vars"), 'LOG_LEVEL="replace-me"\nSTRAY="x"\n', "utf8");

            await expect(codesOf()).resolves.toStrictEqual({ code: 0, codes: ["dev-vars-placeholder", "dev-vars-extra"] });
        });

        it("warns that .dev.vars is missing when the example lists keys, and stays quiet with no example", async () => {
            expect.assertions(2);

            await expect(codesOf()).resolves.toStrictEqual({ code: 0, codes: [] });

            writeFileSync(join(workdir, ".dev.vars.example"), 'AUTH_SECRET="replace-me"\n', "utf8");

            await expect(codesOf()).resolves.toStrictEqual({ code: 0, codes: ["dev-vars-missing"] });
        });

        it("checks .dev.vars.<name> under --env, not the bare file", async () => {
            expect.assertions(2);

            writeFileSync(join(workdir, ".dev.vars.example"), 'AUTH_URL="x"\n', "utf8");
            writeFileSync(join(workdir, ".dev.vars"), 'AUTH_URL="http://localhost:5173"\n', "utf8");

            await expect(codesOf({ env: "staging" })).resolves.toStrictEqual({ code: 0, codes: ["dev-vars-missing"] });

            writeFileSync(join(workdir, ".dev.vars.staging"), 'AUTH_URL="https://staging.acme.dev"\n', "utf8");

            await expect(codesOf({ env: "staging" })).resolves.toStrictEqual({ code: 0, codes: ["dev-vars-ok"] });
        });

        // `--fix` writes the bare `.dev.vars`, so with `--env` the report would check one file while the fix changed another.
        it("refuses --fix together with --env, before writing anything", async () => {
            expect.assertions(3);

            writeFileSync(join(workdir, ".dev.vars"), 'OTHER="x"\n', "utf8");
            // With no ambient environment, the refusal can only come from the explicit --env.
            vi.stubEnv("CLOUDFLARE_ENV", "");

            const { code } = await runExecute<DoctorOptions, DoctorData>(execute, {
                commandName: "doctor",
                cwd: workdir,
                options: { env: "staging", fix: true },
            });

            expect(code).toBe(2);
            expect(readFileSync(join(workdir, ".dev.vars"), "utf8")).toBe('OTHER="x"\n');
            expect(existsSync(join(workdir, ".dev.vars.staging"))).toBe(false);
        });

        // Wrangler follows CLOUDFLARE_ENV, so the file it would load is the named one even when no --env is given.
        it("checks the environment CLOUDFLARE_ENV names when no --env is given", async () => {
            expect.assertions(2);

            writeFileSync(join(workdir, ".dev.vars.example"), "AUTH_URL=\n", "utf8");
            writeFileSync(join(workdir, ".dev.vars"), 'AUTH_URL="http://localhost:5173"\n', "utf8");
            vi.stubEnv("CLOUDFLARE_ENV", "staging");

            try {
                const { document } = await runExecute<DoctorOptions, DoctorData>(execute, { commandName: "doctor", cwd: workdir, options: { format: "json" } });
                const codes = document?.data?.findings.map((finding) => finding.code) ?? [];

                expect(codes).toContain("dev-vars-missing");
                expect(codes).not.toContain("dev-vars-ok");
            } finally {
                vi.unstubAllEnvs();
            }
        });

        it("refuses --fix while CLOUDFLARE_ENV names an environment, before writing anything", async () => {
            expect.assertions(2);

            writeFileSync(join(workdir, ".dev.vars"), 'OTHER="x"\n', "utf8");
            vi.stubEnv("CLOUDFLARE_ENV", "staging");

            try {
                const { code } = await runExecute<DoctorOptions, DoctorData>(execute, { commandName: "doctor", cwd: workdir, options: { fix: true } });

                expect(code).toBe(2);
                expect(readFileSync(join(workdir, ".dev.vars"), "utf8")).toBe('OTHER="x"\n');
            } finally {
                vi.unstubAllEnvs();
            }
        });

        it("reports an example it cannot read instead of aborting the report", async () => {
            expect.assertions(1);

            mkdirSync(join(workdir, ".dev.vars.example"));

            await expect(codesOf()).resolves.toStrictEqual({ code: 0, codes: ["dev-vars-example-unreadable"] });
        });

        it("reports a .dev.vars it cannot read instead of passing it", async () => {
            expect.assertions(1);

            writeFileSync(join(workdir, ".dev.vars.example"), "AUTH_SECRET=\n", "utf8");
            mkdirSync(join(workdir, ".dev.vars"));

            await expect(codesOf()).resolves.toStrictEqual({ code: 0, codes: ["dev-vars-unreadable"] });
        });

        it("points a named environment's unfilled secret at the commands that edit that file", async () => {
            expect.assertions(2);

            writeFileSync(join(workdir, ".dev.vars.example"), "AUTH_SECRET=\n", "utf8");
            writeFileSync(join(workdir, ".dev.vars.staging"), 'AUTH_SECRET="changeme"\n', "utf8");

            const result = await runDoctor({ cwd: workdir, env: "staging", logger: makeLogger().logger });
            const finding = result.findings.find((entry) => entry.code === "dev-vars-missing-secret");

            // A secret typed into `env set` lands in shell history, so the hint names the file to edit.
            expect(finding?.fix).toContain(".dev.vars.staging by hand");
            expect(finding?.fix).not.toContain("lunora env set");
        });

        it("does not warn that .dev.vars is missing when the example lists only optional keys", async () => {
            expect.assertions(1);

            writeFileSync(join(workdir, ".dev.vars.example"), ["# lunora:optional", "SOMETHING_PREVIOUS=", ""].join("\n"), "utf8");

            await expect(codesOf({ strict: true })).resolves.toStrictEqual({ code: 0, codes: [] });
        });

        it("refuses an --env the env command would refuse, instead of checking nothing", async () => {
            expect.assertions(1);

            const { code } = await runExecute<DoctorOptions, DoctorData>(execute, {
                commandName: "doctor",
                cwd: workdir,
                options: { env: "example", strict: true },
            });

            expect(code).toBe(2);
        });

        it("does not call an empty optional key unfilled or missing, from the example marker or from env.optional", async () => {
            expect.assertions(1);

            writeFileSync(
                join(workdir, ".dev.vars.example"),
                ["# lunora:optional", "SOMETHING_PREVIOUS=", "", "OTHER_PREVIOUS=", "", "REAL_KEY=replace-me", ""].join("\n"),
                "utf8",
            );
            writeFileSync(join(workdir, "lunora.config.ts"), "export default { env: { optional: ['OTHER_PREVIOUS'] } };\n", "utf8");
            writeFileSync(join(workdir, ".dev.vars"), ['SOMETHING_PREVIOUS=""', 'OTHER_PREVIOUS=""', 'REAL_KEY="real-value"', ""].join("\n"), "utf8");

            await expect(codesOf()).resolves.toStrictEqual({ code: 0, codes: ["dev-vars-ok"] });
        });
    });

    it("counts a .dev.vars LUNORA_ADMIN_TOKEN as set", async () => {
        expect.assertions(2);

        seed(workdir, CLEAN_WRANGLER);
        // eslint-disable-next-line no-secrets/no-secrets -- a throwaway .dev.vars fixture in a temp directory, not a credential
        writeFileSync(join(workdir, ".dev.vars"), 'LUNORA_ADMIN_TOKEN="local"\n', "utf8");

        const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });

        expect(result.findings.some((finding) => finding.code === "admin-token-missing")).toBe(false);
        expect(result.findings.some((finding) => finding.code === "admin-token-set")).toBe(true);
    });

    it("reports the token as missing when neither the environment nor .dev.vars has one", async () => {
        expect.assertions(1);

        seed(workdir, CLEAN_WRANGLER);

        const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });

        expect(result.findings.some((finding) => finding.code === "admin-token-missing")).toBe(true);
    });

    const seedContainerProject = (entry: string): void => {
        seed(
            workdir,
            JSON.stringify({
                compatibility_date: "2026-04-07",
                durable_objects: { bindings: [{ class_name: "ShardDO", name: "SHARD" }] },
                main: "src/server.ts",
                name: "demo",
            }),
        );
        mkdirSync(join(workdir, "src"), { recursive: true });
        mkdirSync(join(workdir, "lunora"), { recursive: true });
        writeFileSync(join(workdir, "src", "server.ts"), entry, "utf8");
        writeFileSync(
            join(workdir, "lunora", "containers.ts"),
            'import { defineContainer } from "@lunora/container";\nexport const transcoder = defineContainer({ image: "./containers/transcoder" });\n',
            "utf8",
        );
    };

    it("fails when a declared container is not exported by the worker entry", async () => {
        expect.assertions(2);

        seedContainerProject('import { createShardDO } from "../lunora/_generated/shard.js";\nexport const ShardDO = createShardDO();\n');

        const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });

        expect(result.code).toBe(1);
        expect(result.findings.some((finding) => finding.level === "fail" && /container "transcoder" is declared but/u.test(finding.message))).toBe(true);
    });

    it("passes when the declared container is exported by the worker entry", async () => {
        expect.assertions(1);

        seedContainerProject(
            'import { createShardDO } from "../lunora/_generated/shard.js";\nexport const ShardDO = createShardDO();\nexport * from "../lunora/_generated/containers.js";\n',
        );

        const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });

        expect(result.findings.some((finding) => finding.level === "pass" && /container "transcoder" is exported/u.test(finding.message))).toBe(true);
    });

    /**
     * Workflows and agents fail exactly the way containers do — wrangler rejects a
     * `class_name` the worker doesn't export — but only containers were checked
     * here, so a project could pass `doctor` and still deploy a workflow with
     * nothing to run. That is the failure the reporter hit on deploy day.
     */
    const seedWorkflowProject = (entry: string): void => {
        seed(
            workdir,
            JSON.stringify({
                compatibility_date: "2026-04-07",
                durable_objects: { bindings: [{ class_name: "ShardDO", name: "SHARD" }] },
                main: "src/server.ts",
                name: "demo",
            }),
        );
        mkdirSync(join(workdir, "src"), { recursive: true });
        mkdirSync(join(workdir, "lunora"), { recursive: true });
        writeFileSync(join(workdir, "src", "server.ts"), entry, "utf8");
        writeFileSync(
            join(workdir, "lunora", "workflows.ts"),
            'import { defineWorkflow } from "@lunora/workflow";\nexport const orderPipeline = defineWorkflow({ run: async () => undefined });\n',
            "utf8",
        );
    };

    it("fails when a declared workflow is not exported by the worker entry", async () => {
        expect.assertions(2);

        seedWorkflowProject('import { createShardDO } from "../lunora/_generated/shard.js";\nexport const ShardDO = createShardDO();\n');

        const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });

        expect(result.code).toBe(1);
        expect(result.findings.some((finding) => finding.level === "fail" && /workflow "orderPipeline" is declared but/u.test(finding.message))).toBe(true);
    });

    it("passes when the declared workflow is exported by the worker entry", async () => {
        expect.assertions(1);

        seedWorkflowProject(
            'import { createShardDO } from "../lunora/_generated/shard.js";\nexport const ShardDO = createShardDO();\nexport * from "../lunora/_generated/workflows.js";\n',
        );

        const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });

        expect(result.findings.some((finding) => finding.level === "pass" && /workflow "orderPipeline" is exported/u.test(finding.message))).toBe(true);
    });

    /**
     * Nothing in an app's manifest tells the adopter which combination of the
     * independently-versioned `@lunora/*` packages is coherent, so a partial
     * `pnpm update` produces a set that looks fine and behaves like a framework bug.
     */
    describe("version skew", () => {
        const seedManifest = (dependencies: Record<string, string>): void => {
            seed(workdir, CLEAN_WRANGLER);
            writeFileSync(join(workdir, "package.json"), JSON.stringify({ dependencies, name: "demo" }), "utf8");
        };

        const versionFinding = (findings: ReadonlyArray<{ level: string; message: string }>) => findings.find((finding) => /Lunora p/u.test(finding.message));

        it("warns when Lunora packages span different versions", async () => {
            expect.assertions(3);

            seedManifest({ "@lunora/db": "1.0.0-alpha.27", "@lunora/react": "1.1.0-alpha.4", lunorash: "1.0.0-alpha.98" });

            const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });
            const finding = versionFinding(result.findings);

            expect(finding?.level).toBe("warn");
            expect(finding?.message).toContain("@lunora/react@1.1.0-alpha.4");
            // A warning, never a failure: the doctor doesn't know the real
            // compatibility matrix and must not block a deliberate mix.
            expect(result.code).toBe(0);
        });

        it("does not count an experimental 0.x package as skew, and still warns when the others differ", async () => {
            expect.assertions(3);

            seedManifest({ "@lunora/agent": "0.1.0-alpha.3", "@lunora/og": "0.2.0-alpha.1", "@lunora/react": "1.0.0-alpha.31", lunorash: "1.0.0-alpha.98" });

            const coherent = await runDoctor({ cwd: workdir, logger: makeLogger().logger });

            expect(versionFinding(coherent.findings)?.level).toBe("info");

            seedManifest({ "@lunora/agent": "0.1.0-alpha.3", "@lunora/react": "1.1.0-alpha.4", lunorash: "1.0.0-alpha.98" });

            const skewed = await runDoctor({ cwd: workdir, logger: makeLogger().logger });

            expect(versionFinding(skewed.findings)?.level).toBe("warn");
            expect(versionFinding(skewed.findings)?.message).toContain("span 2 different versions");
        });

        it("warns when packages mix release channels", async () => {
            expect.assertions(2);

            seedManifest({ "@lunora/db": "1.0.0", "@lunora/react": "1.0.0-alpha.31" });

            const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });
            const finding = versionFinding(result.findings);

            expect(finding?.level).toBe("warn");
            expect(finding?.message).toContain("mix release channels");
        });

        it("reports same-channel counter drift as info, since independent versioning makes it normal", async () => {
            expect.assertions(2);

            seedManifest({ "@lunora/db": "1.0.0-alpha.27", "@lunora/react": "1.0.0-alpha.31", lunorash: "1.0.0-alpha.98" });

            const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });
            const finding = versionFinding(result.findings);

            expect(finding?.level).toBe("info");
            expect(finding?.message).toContain("27–98");
        });

        it("ignores non-Lunora dependencies and unpinnable specs", async () => {
            expect.assertions(1);

            seedManifest({ "@lunora/db": "workspace:*", "@lunora/react": "1.0.0-alpha.31", react: "^19.0.0" });

            const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });

            // Only one pinnable Lunora spec remains, so there is nothing to compare.
            expect(versionFinding(result.findings)).toBeUndefined();
        });

        it("skips silently when there is no package.json", async () => {
            expect.assertions(1);

            seed(workdir, CLEAN_WRANGLER);

            const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });

            expect(versionFinding(result.findings)).toBeUndefined();
        });
    });

    /**
     * A globally-installed `lunora` shadowing the project's pinned one makes every
     * other finding describe a project this CLI may be the wrong version for —
     * and `checkVersionSkew` cannot see it, because the manifest it reads is
     * exactly the file the shadowing binary ignores.
     */
    describe("cli shadowing", () => {
        /** Install `@lunora/cli` the way pnpm does: a symlink into a store directory. */
        const seedLocalCli = (): string => {
            const store = join(workdir, "node_modules", ".pnpm", "@lunora+cli@1.0.0", "node_modules", "@lunora", "cli", "dist");

            mkdirSync(store, { recursive: true });
            writeFileSync(join(store, "bin.mjs"), "// bin\n", "utf8");
            mkdirSync(join(workdir, "node_modules", "@lunora"), { recursive: true });
            symlinkSync(dirname(store), join(workdir, "node_modules", "@lunora", "cli"), "dir");

            return join(store, "bin.mjs");
        };

        const shadowFinding = (findings: ReadonlyArray<{ code: string; level: string }>) => findings.find((finding) => finding.code === "cli-shadowed");

        it("stays clean when the running binary is the project's own pnpm-linked install", async () => {
            expect.assertions(1);

            seed(workdir, CLEAN_WRANGLER);

            const localEntry = seedLocalCli();
            const result = await runDoctor({ cwd: workdir, executablePath: localEntry, logger: makeLogger().logger });

            // The bin is reached through a symlinked package directory, which is
            // the layout that a naive path-equality check reports as a mismatch.
            expect(shadowFinding(result.findings)).toBeUndefined();
        });

        it("warns exactly once when the running binary lives outside the project", async () => {
            expect.assertions(3);

            seed(workdir, CLEAN_WRANGLER);
            seedLocalCli();

            const globalDir = mkdtempSync(join(tmpdir(), "lunora-cli-global-"));
            const globalEntry = join(globalDir, "bin.mjs");

            writeFileSync(globalEntry, "// bin\n", "utf8");

            const result = await runDoctor({ cwd: workdir, executablePath: globalEntry, logger: makeLogger().logger });

            rmSync(globalDir, { force: true, recursive: true });

            expect(result.findings.filter((finding) => finding.code === "cli-shadowed")).toHaveLength(1);
            expect(shadowFinding(result.findings)?.level).toBe("warn");
            // A wrong binary is never a hard failure — it is often deliberate.
            expect(result.code).toBe(0);
        });

        it("skips silently when the project has no local install", async () => {
            expect.assertions(1);

            seed(workdir, CLEAN_WRANGLER);

            const result = await runDoctor({ cwd: workdir, executablePath: join(tmpdir(), "somewhere", "bin.mjs"), logger: makeLogger().logger });

            expect(shadowFinding(result.findings)).toBeUndefined();
        });
    });

    describe("--format json", () => {
        // Through `execute`, the only path that writes the envelope: the document
        // is `defineHandler`'s, and `runDoctorCommand` is the library entry point.
        it("puts one JSON document on stdout and the human report off it", async () => {
            expect.assertions(5);

            seed(workdir, PLACEHOLDER_WRANGLER);

            const { lines, logger } = makeLogger();

            setCommandLogger(logger);

            try {
                const { code, document } = await runExecute<DoctorOptions, DoctorData>(execute, {
                    commandName: "doctor",
                    cwd: workdir,
                    options: { format: "json" },
                });

                expect(code).toBe(1);
                // No `ok`: the envelope's `code` is the verdict, and two fields
                // answering that is how they end up disagreeing.
                expect(document?.code).toBe(1);
                expect(document?.data?.findings.some((finding) => finding.code === "d1-placeholder-id" && finding.level === "fail")).toBe(true);
                expect(document?.data?.summary.fail).toBe(1);
                // The report is still rendered, and off stdout so it stays pipeable.
                expect(lines.join("\n")).toContain("lunora doctor — project preflight");
            } finally {
                setCommandLogger(undefined);
            }
        });

        it("counts every level in the summary and keeps pass findings in the payload", async () => {
            expect.assertions(2);

            seed(workdir, CLEAN_WRANGLER);

            const result = await runDoctorCommand({ cwd: workdir, format: "json", logger: makeLogger().logger });

            expect(result.summary.pass).toBeGreaterThan(0);
            expect(result.findings.filter((finding) => finding.level === "pass")).toHaveLength(result.summary.pass);
        });

        it("renders the human report on the caller's logger in pretty mode", async () => {
            expect.assertions(2);

            seed(workdir, CLEAN_WRANGLER);

            const { lines, logger } = makeLogger();

            const stdout = await captureStdout(async () => {
                await runDoctorCommand({ cwd: workdir, logger });
            });

            expect(stdout).toBe("");
            expect(lines.some((line) => line.includes("lunora doctor — project preflight"))).toBe(true);
        });
    });

    describe("ai", () => {
        /** A wrangler config: {@link CLEAN_WRANGLER} plus the given top-level keys. */
        const wranglerWith = (extra: Record<string, unknown>): string => JSON.stringify({ ...(JSON.parse(CLEAN_WRANGLER) as object), ...extra }, null, 4);

        const seedAiUsage = (dir: string): void => {
            mkdirSync(join(dir, "lunora"), { recursive: true });
            writeFileSync(join(dir, "lunora", "chat.ts"), `import { createAi } from "@lunora/ai";\n\nexport const ai = createAi;\n`, "utf8");
        };

        const codes = (result: Awaited<ReturnType<typeof runDoctor>>): string[] => result.findings.map((finding) => finding.code);

        it("warns when ctx.ai is used without an `ai` binding, and notes the default gateway", async () => {
            expect.assertions(3);

            seed(workdir, CLEAN_WRANGLER);
            seedAiUsage(workdir);

            const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });

            expect(result.findings.find((finding) => finding.code === "ai-binding-missing")?.level).toBe("warn");
            expect(result.findings.find((finding) => finding.code === "ai-gateway-default")?.level).toBe("info");
            expect(result.findings.find((finding) => finding.code === "ai-gateway-default")?.fix).toContain("lunora cloudflare ai-gateway");
        });

        it("is quiet once the binding and gateway id are configured", async () => {
            expect.assertions(1);

            seed(workdir, wranglerWith({ ai: { binding: "AI" }, vars: { LUNORA_AI_GATEWAY_ID: "demo" } }));
            seedAiUsage(workdir);

            const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });

            expect(codes(result).filter((code) => code.startsWith("ai-"))).toStrictEqual([]);
        });

        it("is quiet when a self-hosted proxy replaces the binding and gateway", async () => {
            expect.assertions(1);

            seed(workdir, wranglerWith({ vars: { LUNORA_AI_PROXY_URL: "https://ai-proxy.internal/v1" } }));
            seedAiUsage(workdir);

            const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });

            expect(codes(result).filter((code) => code.startsWith("ai-"))).toStrictEqual([]);
        });

        it("reads an unreadable .dev.vars as unset instead of aborting", async () => {
            expect.assertions(1);

            seed(workdir, CLEAN_WRANGLER);
            seedAiUsage(workdir);
            // A directory where the file should be makes readFileSync throw EISDIR.
            mkdirSync(join(workdir, ".dev.vars"));

            const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });

            expect(codes(result)).toContain("ai-binding-missing");
        });

        it("warns that ctx.ai ignores a gateway token, even with a gateway id", async () => {
            expect.assertions(1);

            seed(workdir, wranglerWith({ ai: { binding: "AI" }, vars: { LUNORA_AI_GATEWAY_ID: "demo", LUNORA_AI_GATEWAY_TOKEN: "t" } }));
            seedAiUsage(workdir);

            const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });

            expect(result.findings.find((finding) => finding.code === "ai-gateway-token-unused")?.level).toBe("warn");
        });

        it("reads the proxy and gateway vars from .dev.vars and env blocks too", async () => {
            expect.assertions(1);

            seed(workdir, wranglerWith({ env: { staging: { vars: { LUNORA_AI_GATEWAY_ID: "demo" } } } }));
            seedAiUsage(workdir);
            writeFileSync(join(workdir, ".dev.vars"), `${["LUNORA_AI_PROXY_URL", "https://ai-proxy.internal/v1"].join("=")}\n`, "utf8");

            const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });

            expect(codes(result).filter((code) => code.startsWith("ai-"))).toStrictEqual([]);
        });

        it("reports nothing AI-related for a project that does not use ctx.ai", async () => {
            expect.assertions(1);

            seed(workdir, CLEAN_WRANGLER);

            const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });

            expect(codes(result).filter((code) => code.startsWith("ai-"))).toStrictEqual([]);
        });
    });

    describe("cimd", () => {
        const wranglerWith = (extra: Record<string, unknown>): string => JSON.stringify({ ...(JSON.parse(CLEAN_WRANGLER) as object), ...extra }, null, 4);

        const seedCimdUsage = (dir: string): void => {
            mkdirSync(join(dir, "lunora"), { recursive: true });
            writeFileSync(
                join(dir, "lunora", "auth.ts"),
                `import workersCimdFetch from "@lunora/auth/cimd/workers";\n\nexport const transport = workersCimdFetch;\n`,
                "utf8",
            );
        };

        const cimdFinding = (result: Awaited<ReturnType<typeof runDoctor>>) =>
            result.findings.find((finding) => finding.code === "cimd-fetch-not-strictly-public");

        it("warns when the Workers CIMD transport is imported without global_fetch_strictly_public", async () => {
            expect.assertions(2);

            seed(workdir, CLEAN_WRANGLER);
            seedCimdUsage(workdir);

            const finding = cimdFinding(await runDoctor({ cwd: workdir, logger: makeLogger().logger }));

            expect(finding?.level).toBe("warn");
            expect(finding?.message).toContain("the top level");
        });

        it("is quiet when the flag is set", async () => {
            expect.assertions(1);

            seed(workdir, wranglerWith({ compatibility_flags: ["nodejs_compat", "global_fetch_strictly_public"] }));
            seedCimdUsage(workdir);

            expect(cimdFinding(await runDoctor({ cwd: workdir, logger: makeLogger().logger }))).toBeUndefined();
        });

        // An env that declares its own `compatibility_flags` replaces the top-level
        // list, so the flag set at the top does not reach that deploy.
        it("names an env whose own compatibility_flags drop the flag", async () => {
            expect.assertions(2);

            seed(
                workdir,
                wranglerWith({
                    compatibility_flags: ["global_fetch_strictly_public"],
                    env: { production: { compatibility_flags: ["nodejs_compat"] }, staging: {} },
                }),
            );
            seedCimdUsage(workdir);

            const finding = cimdFinding(await runDoctor({ cwd: workdir, logger: makeLogger().logger }));

            expect(finding?.message).toContain("env.production");
            expect(finding?.message).not.toContain("env.staging");
        });

        it("says nothing for a project that does not import the transport", async () => {
            expect.assertions(1);

            seed(workdir, CLEAN_WRANGLER);

            expect(cimdFinding(await runDoctor({ cwd: workdir, logger: makeLogger().logger }))).toBeUndefined();
        });
    });

    describe("cloudflare cli config", () => {
        const cfFinding = (result: Awaited<ReturnType<typeof runDoctor>>) => result.findings.find((finding) => finding.code === "cf-config-present");

        it("warns when a cloudflare.config.ts sits beside wrangler.jsonc, without failing the run", async () => {
            expect.assertions(6);

            seed(workdir, CLEAN_WRANGLER);
            writeFileSync(join(workdir, "cloudflare.config.ts"), "export default {};\n", "utf8");

            const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });
            const finding = cfFinding(result);

            expect(finding?.level).toBe("warn");
            expect(finding?.message).toContain("cloudflare.config.ts found next to wrangler.jsonc");
            expect(finding?.message).toContain("Lunora manages wrangler.jsonc");
            expect(finding?.fix).toContain("resource commands");
            expect(finding?.fix).toContain("https://github.com/anolilab/lunora/issues/964");
            expect(result.code).toBe(0);
        });

        it("reports every run, even after a once-per-process-tree warning was already claimed", async () => {
            expect.assertions(2);

            // What `lunora dev` / codegen / deploy leave behind once they warned.
            vi.stubEnv(CLOUDFLARE_CLI_CONFIG_WARNING_ENV, "1");

            try {
                seed(workdir, CLEAN_WRANGLER);
                writeFileSync(join(workdir, "cloudflare.config.mjs"), "export default {};\n", "utf8");

                expect(cfFinding(await runDoctor({ cwd: workdir, logger: makeLogger().logger }))?.message).toContain("cloudflare.config.mjs");
                expect(cfFinding(await runDoctor({ cwd: workdir, logger: makeLogger().logger }))).toBeDefined();
            } finally {
                vi.unstubAllEnvs();
            }
        });

        it("does not contradict wrangler-missing when there is no wrangler config", async () => {
            expect.assertions(3);

            writeFileSync(join(workdir, "cloudflare.config.ts"), "export default {};\n", "utf8");

            const result = await runDoctor({ cwd: workdir, logger: makeLogger().logger });

            expect(result.findings.some((finding) => finding.code === "wrangler-missing")).toBe(true);
            expect(cfFinding(result)?.message).toContain("cloudflare.config.ts found in the project root.");
            expect(cfFinding(result)?.message).not.toContain("next to");
        });

        it("says nothing for a project without one", async () => {
            expect.assertions(1);

            seed(workdir, CLEAN_WRANGLER);

            expect(cfFinding(await runDoctor({ cwd: workdir, logger: makeLogger().logger }))).toBeUndefined();
        });
    });

    describe("d1 placeholder on a celld project", () => {
        // celld's projection gives the placeholder a name-derived id, so a deploy never sees it.
        it.each(["<replace-with-d1-create-id>", "<replace-with-d1-create-id-DB_AUDIT>"])(
            "does not fail a celld project for the reconcile placeholder %s",
            async (placeholder) => {
                expect.assertions(1);

                seed(workdir, PLACEHOLDER_WRANGLER.replace("<replace-with-d1-create-id>", placeholder));
                writeFileSync(join(workdir, "lunora.config.ts"), 'export default { target: "celld" };\n', "utf8");

                const { findings } = await runDoctor({ cwd: workdir, environment: {}, logger: makeLogger().logger });

                expect(findings.some((finding) => finding.code === "d1-placeholder-id")).toBe(false);
            },
        );

        // A replace-with stand-in is unfinished too: celld would take it as the database identity.
        it("still fails a celld project for a replace-with stand-in, but not for a real identity that starts with replace", async () => {
            expect.assertions(2);

            seed(workdir, PLACEHOLDER_WRANGLER.replace("<replace-with-d1-create-id>", "REPLACE_WITH_ID"));
            writeFileSync(join(workdir, "lunora.config.ts"), 'export default { target: "celld" };\n', "utf8");

            const stand = await runDoctor({ cwd: workdir, environment: {}, logger: makeLogger().logger });

            expect(stand.findings.find((finding) => finding.code === "d1-placeholder-id")).toMatchObject({
                fix: "Set database_id to the database celld should use.",
                level: "fail",
            });

            seed(workdir, PLACEHOLDER_WRANGLER.replace("<replace-with-d1-create-id>", "replacement-orders"));

            const identity = await runDoctor({ cwd: workdir, environment: {}, logger: makeLogger().logger });

            expect(identity.findings.some((finding) => finding.code === "d1-placeholder-id")).toBe(false);
        });

        // The projection replaces only reconcile's own placeholders, so any other empty id still reaches celld as a database identity.
        it("still fails a celld project for a placeholder the projection does not replace", async () => {
            expect.assertions(1);

            seed(workdir, PLACEHOLDER_WRANGLER.replace("<replace-with-d1-create-id>", ""));
            writeFileSync(join(workdir, "lunora.config.ts"), 'export default { target: "celld" };\n', "utf8");

            const { findings } = await runDoctor({ cwd: workdir, environment: {}, logger: makeLogger().logger });

            expect(findings.some((finding) => finding.code === "d1-placeholder-id" && finding.level === "fail")).toBe(true);
        });
    });

    it("completes when an env block's d1_databases is not an array", async () => {
        expect.assertions(1);

        seed(workdir, JSON.stringify({ ...(JSON.parse(CLEAN_WRANGLER) as object), env: { staging: { d1_databases: "bad" } } }));

        await expect(runDoctor({ cwd: workdir, environment: {}, logger: makeLogger().logger })).resolves.toHaveProperty("findings");
    });

    describe("d1 placeholder in an env block on celld", () => {
        const envWrangler = JSON.stringify({
            compatibility_date: "2026-04-07",
            d1_databases: [{ binding: "DB", database_id: "11111111-2222-3333-4444-555555555555" }],
            env: { staging: { d1_databases: [{ binding: "DB", database_id: "" }] } },
            name: "demo",
        });

        // celld rejects --env and projects only the top level, so an env block never reaches it.
        it("ignores env blocks for a celld project but still fails them for cloudflare", async () => {
            expect.assertions(2);

            seed(workdir, envWrangler);

            const cloudflare = await runDoctor({ cwd: workdir, environment: {}, logger: makeLogger().logger });

            expect(cloudflare.findings.some((finding) => finding.code === "d1-placeholder-id" && finding.level === "fail")).toBe(true);

            writeFileSync(join(workdir, "lunora.config.ts"), 'export default { target: "celld" };\n', "utf8");

            const celld = await runDoctor({ cwd: workdir, environment: {}, logger: makeLogger().logger });

            expect(celld.findings.some((finding) => finding.code === "d1-placeholder-id")).toBe(false);
        });
    });

    describe("celld toolchain", () => {
        // `lunora dev` and a dry-run deploy never touch the fleet bucket, so a
        // dev-only celld project must not fail doctor for lacking one.
        it("warns, never fails, when CELLD_BUCKET is unset", async () => {
            expect.assertions(2);

            // The probe reads the host environment too, so an inherited CELLD_BUCKET would hide the warning.
            vi.stubEnv("CELLD_BUCKET", "");

            try {
                seed(workdir, CLEAN_WRANGLER);
                writeFileSync(join(workdir, "lunora.config.ts"), 'export default { target: "celld" };\n', "utf8");

                const { findings } = await runDoctor({ cwd: workdir, environment: {}, logger: makeLogger().logger });
                const bucket = findings.filter((finding) => finding.message.includes("CELLD_BUCKET"));

                expect(bucket.map((finding) => finding.level)).toStrictEqual(["warn"]);
                expect(bucket[0]?.code).toBe("celld-toolchain-warn");
            } finally {
                vi.unstubAllEnvs();
            }
        });

        // The override carries only credentials. The tools live on the host PATH, so the probe must still find them.
        it("finds celld and esbuild on the host PATH when the override carries credentials only", async () => {
            expect.assertions(1);

            const bin = mkdtempSync(join(tmpdir(), "doctor-celld-bin-"));
            const hostPath = process.env["PATH"] ?? "";

            try {
                for (const tool of ["celld", "esbuild"]) {
                    writeFileSync(join(bin, tool), "#!/bin/sh\necho 1.0.0\n", "utf8");
                    chmodSync(join(bin, tool), 0o755);
                }

                process.env["PATH"] = `${bin}:${hostPath}`;
                seed(workdir, CLEAN_WRANGLER);
                writeFileSync(join(workdir, "lunora.config.ts"), 'export default { target: "celld" };\n', "utf8");

                const { findings } = await runDoctor({ cwd: workdir, environment: { CELLD_BUCKET: "fleet" }, logger: makeLogger().logger });

                expect(findings.filter((finding) => finding.code === "celld-toolchain-missing")).toStrictEqual([]);
            } finally {
                process.env["PATH"] = hostPath;
                rmSync(bin, { force: true, recursive: true });
            }
        });

        // The bucket is read from the same merge the probe runs with, so a host-set CELLD_BUCKET is not reported unset.
        it("reads CELLD_BUCKET from the host environment when the override carries credentials only", async () => {
            expect.assertions(1);

            const hostBucket = process.env["CELLD_BUCKET"];

            try {
                process.env["CELLD_BUCKET"] = "fleet";
                seed(workdir, CLEAN_WRANGLER);
                writeFileSync(join(workdir, "lunora.config.ts"), 'export default { target: "celld" };\n', "utf8");

                const { findings } = await runDoctor({ cwd: workdir, environment: { CELLD_ACCOUNT: "acct" }, logger: makeLogger().logger });

                expect(findings.filter((finding) => finding.code === "celld-toolchain-warn")).toStrictEqual([]);
            } finally {
                if (hostBucket === undefined) {
                    delete process.env["CELLD_BUCKET"];
                } else {
                    process.env["CELLD_BUCKET"] = hostBucket;
                }
            }
        });
    });

    describe("observability sampling", () => {
        const wranglerWith = (extra: Record<string, unknown>): string => JSON.stringify({ ...(JSON.parse(CLEAN_WRANGLER) as object), ...extra }, null, 4);

        const samplingFinding = (result: Awaited<ReturnType<typeof runDoctor>>) =>
            result.findings.find((finding) => finding.code === "observability-full-sampling");

        it("informs about the pricing when the block is absent (the reconciled default samples everything)", async () => {
            expect.assertions(5);

            seed(workdir, CLEAN_WRANGLER);

            const finding = samplingFinding(await runDoctor({ cwd: workdir, logger: makeLogger().logger }));

            expect(finding?.level).toBe("info");
            expect(finding?.message).toContain("logs (top level)");
            expect(finding?.message).toContain("2026-12-01");
            expect(finding?.message).toContain("0.5 GB/day");
            expect(finding?.fix).toContain("under observability.traces for traces");
        });

        it("names traces too when they are enabled at the default rate", async () => {
            expect.assertions(1);

            seed(workdir, wranglerWith({ observability: { enabled: true, head_sampling_rate: 1, traces: { enabled: true } } }));

            const finding = samplingFinding(await runDoctor({ cwd: workdir, logger: makeLogger().logger }));

            expect(finding?.message).toContain("logs + traces (top level)");
        });

        it("is quiet once both rates are lowered", async () => {
            expect.assertions(1);

            seed(workdir, wranglerWith({ observability: { enabled: true, head_sampling_rate: 0.1, traces: { enabled: true, head_sampling_rate: 0.05 } } }));

            expect(samplingFinding(await runDoctor({ cwd: workdir, logger: makeLogger().logger }))).toBeUndefined();
        });

        it("is quiet when observability is disabled", async () => {
            expect.assertions(1);

            seed(workdir, wranglerWith({ observability: { enabled: false } }));

            expect(samplingFinding(await runDoctor({ cwd: workdir, logger: makeLogger().logger }))).toBeUndefined();
        });

        it("names an env whose own block samples everything", async () => {
            expect.assertions(2);

            seed(
                workdir,
                wranglerWith({
                    env: { production: { observability: { enabled: true, logs: { head_sampling_rate: 1 } } }, staging: {} },
                    observability: { enabled: true, head_sampling_rate: 0.2 },
                }),
            );

            const finding = samplingFinding(await runDoctor({ cwd: workdir, logger: makeLogger().logger }));

            expect(finding?.message).toContain("logs (env.production)");
            expect(finding?.message).not.toContain("top level");
        });
    });

    describe("observability query-string redaction", () => {
        const wranglerWith = (extra: Record<string, unknown>): string => JSON.stringify({ ...(JSON.parse(CLEAN_WRANGLER) as object), ...extra }, null, 4);

        const redactionFinding = (result: Awaited<ReturnType<typeof runDoctor>>) =>
            result.findings.find((finding) => finding.code === "observability-query-unredacted");

        it("warns when an explicit block keeps query strings in request logs", async () => {
            expect.assertions(3);

            seed(workdir, wranglerWith({ observability: { enabled: true, head_sampling_rate: 0.1 } }));

            const finding = redactionFinding(await runDoctor({ cwd: workdir, logger: makeLogger().logger }));

            expect(finding?.level).toBe("warn");
            expect(finding?.message).toContain("top level");
            expect(finding?.fix).toContain("redact_query_string");
        });

        it("names traces, not request logs, when only traces are on", async () => {
            expect.assertions(2);

            seed(workdir, wranglerWith({ observability: { enabled: false, traces: { enabled: true } } }));

            const finding = redactionFinding(await runDoctor({ cwd: workdir, logger: makeLogger().logger }));

            expect(finding?.message).toContain("traces keep query strings");
            expect(finding?.message).not.toContain("request logs");
        });

        it("names each env whose own block keeps query strings", async () => {
            expect.assertions(2);

            seed(
                workdir,
                wranglerWith({
                    env: { production: { observability: { enabled: true, redact_query_string: true } }, staging: { observability: { enabled: true } } },
                    observability: { enabled: true, head_sampling_rate: 0.1, redact_query_string: true },
                }),
            );

            const finding = redactionFinding(await runDoctor({ cwd: workdir, logger: makeLogger().logger }));

            expect(finding?.message).toContain("env.staging");
            expect(finding?.message).not.toContain("env.production");
        });

        it("is quiet when the block redacts query strings", async () => {
            expect.assertions(1);

            seed(workdir, wranglerWith({ observability: { enabled: true, head_sampling_rate: 0.1, redact_query_string: true } }));

            expect(redactionFinding(await runDoctor({ cwd: workdir, logger: makeLogger().logger }))).toBeUndefined();
        });

        it("warns when only traces are on, since traces keep the request URL too", async () => {
            expect.assertions(1);

            seed(workdir, wranglerWith({ observability: { enabled: false, traces: { enabled: true } } }));

            expect(redactionFinding(await runDoctor({ cwd: workdir, logger: makeLogger().logger }))?.level).toBe("warn");
        });

        it("is quiet when the enabled signal samples no requests", async () => {
            expect.assertions(1);

            seed(workdir, wranglerWith({ observability: { enabled: true, head_sampling_rate: 0 } }));

            expect(redactionFinding(await runDoctor({ cwd: workdir, logger: makeLogger().logger }))).toBeUndefined();
        });

        it("names only the signal that samples requests", async () => {
            expect.assertions(2);

            seed(workdir, wranglerWith({ observability: { enabled: true, head_sampling_rate: 0, traces: { enabled: true } } }));

            const finding = redactionFinding(await runDoctor({ cwd: workdir, logger: makeLogger().logger }));

            expect(finding?.message).toContain("traces keep query strings");
            expect(finding?.message).not.toContain("request logs");
        });

        it("completes when an env block is null", async () => {
            expect.assertions(1);

            seed(workdir, wranglerWith({ env: { staging: null } }));

            await expect(runDoctor({ cwd: workdir, logger: makeLogger().logger })).resolves.toHaveProperty("findings");
        });

        it("is quiet when logging is disabled", async () => {
            expect.assertions(1);

            seed(workdir, wranglerWith({ observability: { enabled: false } }));

            expect(redactionFinding(await runDoctor({ cwd: workdir, logger: makeLogger().logger }))).toBeUndefined();
        });

        it("is quiet for an absent block, because the reconciled default redacts", async () => {
            expect.assertions(1);

            seed(workdir, CLEAN_WRANGLER);

            expect(redactionFinding(await runDoctor({ cwd: workdir, logger: makeLogger().logger }))).toBeUndefined();
        });
    });

    describe("d1 placeholder in an env block", () => {
        it("reports the env block that holds it, since deploy --env reads that block", async () => {
            expect.assertions(2);

            const config = {
                ...(JSON.parse(CLEAN_WRANGLER) as object),
                env: { staging: { d1_databases: [{ binding: "DB", database_id: "<replace-with-d1-create-id>" }] } },
            };

            seed(workdir, JSON.stringify(config, null, 4));

            const { findings } = await runDoctor({ cwd: workdir, environment: {}, logger: makeLogger().logger });
            const finding = findings.find((candidate) => candidate.code === "d1-placeholder-id");

            expect(finding?.message).toContain('"DB" in env.staging');
            expect(finding?.level).toBe("fail");
        });
    });

    describe("cloudflare api token", () => {
        /** The URL a fetch call was made to, whichever form the caller passed it in. */
        const urlOf = (input: RequestInfo | URL): string => (input instanceof Request ? input.url : input.toString());

        const tokenFinding = async (fetchImpl: typeof globalThis.fetch, environment: Record<string, string>) => {
            const cwd = mkdtempSync(join(tmpdir(), "lunora-doctor-token-"));

            try {
                const result = await runDoctor({ cwd, environment, fetch: fetchImpl, logger: makeLogger().logger });

                return result.findings.find((finding) => finding.code.startsWith("cloudflare-token"));
            } finally {
                rmSync(cwd, { force: true, recursive: true });
            }
        };

        const credentials = { CLOUDFLARE_ACCOUNT_ID: "acc", CLOUDFLARE_API_TOKEN: "token" };

        it("passes a user-owned token that the user endpoint reports as active", async () => {
            expect.assertions(3);

            const fetchImpl = vi.fn<typeof globalThis.fetch>(async () => Response.json({ result: { status: "active" }, success: true }));

            await expect(tokenFinding(fetchImpl, credentials)).resolves.toMatchObject({ code: "cloudflare-token-ok", level: "pass" });

            const [url, init] = vi.mocked(fetchImpl).mock.calls.find(([called]) => urlOf(called).endsWith("/tokens/verify")) ?? [];

            expect(urlOf(url ?? "")).toBe("https://api.cloudflare.com/client/v4/user/tokens/verify");
            expect(init).toMatchObject({ headers: { Authorization: "Bearer token" } });
        });

        it("does not pass a token whose verify answer reports active inside a failed envelope", async () => {
            expect.assertions(1);

            const fetchImpl = vi.fn<typeof globalThis.fetch>(async () => Response.json({ result: { status: "active" }, success: false }));

            await expect(tokenFinding(fetchImpl, credentials)).resolves.not.toMatchObject({ code: "cloudflare-token-ok" });
        });

        it("passes an account-owned token once its account endpoint reports it active, after the user endpoint refuses it", async () => {
            expect.assertions(2);

            const fetchImpl = vi.fn<typeof globalThis.fetch>(async (url) =>
                urlOf(url).endsWith("/user/tokens/verify")
                    ? Response.json({ errors: [{ code: 1000, message: "Invalid API Token" }], success: false }, { status: 401 })
                    : Response.json({ result: { status: "active" }, success: true }),
            );

            await expect(tokenFinding(fetchImpl, credentials)).resolves.toMatchObject({ code: "cloudflare-token-ok", level: "pass" });

            const verifyUrls = vi
                .mocked(fetchImpl)
                .mock.calls.map(([called]) => urlOf(called))
                .filter((called) => called.endsWith("/tokens/verify"));

            expect(verifyUrls).toStrictEqual([
                "https://api.cloudflare.com/client/v4/user/tokens/verify",
                "https://api.cloudflare.com/client/v4/accounts/acc/tokens/verify",
            ]);
        });

        it("falls back to the account endpoint on a user-endpoint 403, too", async () => {
            expect.assertions(1);

            const fetchImpl = vi.fn<typeof globalThis.fetch>(async (url) =>
                urlOf(url).endsWith("/user/tokens/verify")
                    ? Response.json({ errors: [{ code: 9109, message: "forbidden" }], success: false }, { status: 403 })
                    : Response.json({ result: { status: "active" }, success: true }),
            );

            await expect(tokenFinding(fetchImpl, credentials)).resolves.toMatchObject({ code: "cloudflare-token-ok", level: "pass" });
        });

        it("fails a token that both endpoints refuse with 401, as a rejection", async () => {
            expect.assertions(1);

            const fetchImpl = vi.fn<typeof globalThis.fetch>(async () =>
                Response.json({ errors: [{ code: 1000, message: "Invalid API Token" }], success: false }, { status: 401 }),
            );

            await expect(tokenFinding(fetchImpl, credentials)).resolves.toMatchObject({ code: "cloudflare-token-rejected", level: "fail" });
        });

        it("leaves a token unchecked, not rejected, when the user endpoint refuses it and no account id is set", async () => {
            expect.assertions(2);

            const fetchImpl = vi.fn<typeof globalThis.fetch>(async () =>
                Response.json({ errors: [{ code: 1000, message: "Invalid API Token" }], success: false }, { status: 401 }),
            );

            await expect(tokenFinding(fetchImpl, { CLOUDFLARE_API_TOKEN: "token" })).resolves.toMatchObject({ code: "cloudflare-token-unchecked" });
            expect(fetchImpl).toHaveBeenCalledTimes(1);
        });

        it("fails a token that both endpoints refuse with 401 or 403", async () => {
            expect.assertions(1);

            const fetchImpl = vi.fn<typeof globalThis.fetch>(async (url) =>
                Response.json({ success: false }, { status: urlOf(url).endsWith("/user/tokens/verify") ? 401 : 403 }),
            );

            await expect(tokenFinding(fetchImpl, credentials)).resolves.toMatchObject({ code: "cloudflare-token-rejected", level: "fail" });
        });

        it("leaves a 200 with no readable status unchecked, rather than rejected", async () => {
            expect.assertions(2);

            const fetchImpl = vi.fn<typeof globalThis.fetch>(async () => Response.json({ success: true }));

            await expect(tokenFinding(fetchImpl, credentials)).resolves.toMatchObject({ code: "cloudflare-token-unchecked" });

            const verifyCalls = vi.mocked(fetchImpl).mock.calls.filter(([called]) => urlOf(called).endsWith("/tokens/verify"));

            expect(verifyCalls).toHaveLength(1);
        });

        it("passes a token that only one of several configured accounts accepts", async () => {
            // An account-owned token answers only at its own account; the top-level account refusing it is not a rejection.
            expect.assertions(1);

            const cwd = mkdtempSync(join(tmpdir(), "lunora-doctor-token-"));

            try {
                seed(
                    cwd,
                    JSON.stringify({ ...(JSON.parse(CLEAN_WRANGLER) as object), account_id: "top-acc", env: { production: { account_id: "prod-acc" } } }),
                );

                const fetchImpl = vi.fn<typeof globalThis.fetch>(async (url) =>
                    urlOf(url).endsWith("/accounts/prod-acc/tokens/verify")
                        ? Response.json({ result: { status: "active" }, success: true })
                        : Response.json({ success: false }, { status: 401 }),
                );
                const result = await runDoctor({ cwd, environment: { CLOUDFLARE_API_TOKEN: "token" }, fetch: fetchImpl, logger: makeLogger().logger });

                expect(result.findings.find((finding) => finding.code.startsWith("cloudflare-token"))).toMatchObject({ code: "cloudflare-token-ok" });
            } finally {
                rmSync(cwd, { force: true, recursive: true });
            }
        });

        it("probes a configured account id with its surrounding whitespace trimmed", async () => {
            expect.assertions(1);

            const cwd = mkdtempSync(join(tmpdir(), "lunora-doctor-token-"));

            try {
                seed(cwd, JSON.stringify({ ...(JSON.parse(CLEAN_WRANGLER) as object), account_id: "  top-acc \n" }));

                const fetchImpl = vi.fn<typeof globalThis.fetch>(async (url) =>
                    urlOf(url).endsWith("/accounts/top-acc/tokens/verify")
                        ? Response.json({ result: { status: "active" }, success: true })
                        : Response.json({ success: false }, { status: 401 }),
                );
                const result = await runDoctor({ cwd, environment: { CLOUDFLARE_API_TOKEN: "token" }, fetch: fetchImpl, logger: makeLogger().logger });

                expect(result.findings.find((finding) => finding.code.startsWith("cloudflare-token"))).toMatchObject({ code: "cloudflare-token-ok" });
            } finally {
                rmSync(cwd, { force: true, recursive: true });
            }
        });

        it("checks the remaining accounts when one account probe fails on the network", async () => {
            expect.assertions(1);

            const cwd = mkdtempSync(join(tmpdir(), "lunora-doctor-token-"));

            try {
                seed(
                    cwd,
                    JSON.stringify({ ...(JSON.parse(CLEAN_WRANGLER) as object), account_id: "top-acc", env: { production: { account_id: "prod-acc" } } }),
                );

                const fetchImpl = vi.fn<typeof globalThis.fetch>(async (url) => {
                    if (urlOf(url).endsWith("/accounts/top-acc/tokens/verify")) {
                        throw new TypeError("fetch failed");
                    }

                    return urlOf(url).endsWith("/accounts/prod-acc/tokens/verify")
                        ? Response.json({ result: { status: "active" }, success: true })
                        : Response.json({ success: false }, { status: 401 });
                });
                const result = await runDoctor({ cwd, environment: { CLOUDFLARE_API_TOKEN: "token" }, fetch: fetchImpl, logger: makeLogger().logger });

                expect(result.findings.find((finding) => finding.code.startsWith("cloudflare-token"))).toMatchObject({ code: "cloudflare-token-ok" });
            } finally {
                rmSync(cwd, { force: true, recursive: true });
            }
        });

        it("asks every configured account at once rather than one after another", async () => {
            expect.assertions(2);

            const cwd = mkdtempSync(join(tmpdir(), "lunora-doctor-token-"));

            try {
                seed(
                    cwd,
                    JSON.stringify({ ...(JSON.parse(CLEAN_WRANGLER) as object), account_id: "top-acc", env: { production: { account_id: "prod-acc" } } }),
                );

                const pending: ((response: Response) => void)[] = [];
                const fetchImpl = vi.fn<typeof globalThis.fetch>(async (url) => {
                    if (urlOf(url).endsWith("/user/tokens/verify")) {
                        return Response.json({ success: false }, { status: 401 });
                    }

                    // Other doctor checks call Cloudflare too; only the account token probes are held.
                    if (!urlOf(url).endsWith("/tokens/verify")) {
                        return Response.json({ result: [], success: true });
                    }

                    // Held open until both account probes are in flight: a sequential loop never asks the second.
                    return await new Promise<Response>((resolve) => {
                        pending.push(resolve);

                        if (pending.length === 2) {
                            for (const answer of pending) {
                                answer(Response.json({ result: { status: "active" }, success: true }));
                            }
                        }
                    });
                });
                const result = await runDoctor({ cwd, environment: { CLOUDFLARE_API_TOKEN: "token" }, fetch: fetchImpl, logger: makeLogger().logger });

                expect(pending).toHaveLength(2);
                expect(result.findings.find((finding) => finding.code.startsWith("cloudflare-token"))).toMatchObject({ code: "cloudflare-token-ok" });
            } finally {
                rmSync(cwd, { force: true, recursive: true });
            }
        });

        it("checks an account that is configured only in an env block", async () => {
            expect.assertions(2);

            const cwd = mkdtempSync(join(tmpdir(), "lunora-doctor-token-"));

            try {
                seed(
                    cwd,
                    JSON.stringify({ ...(JSON.parse(CLEAN_WRANGLER) as object), account_id: undefined, env: { staging: { account_id: "staging-acc" } } }),
                );

                const fetchImpl = vi.fn<typeof globalThis.fetch>(async (url) =>
                    Response.json({ success: false }, { status: urlOf(url).endsWith("/user/tokens/verify") ? 401 : 200 }),
                );

                await runDoctor({ cwd, environment: { CLOUDFLARE_API_TOKEN: "token" }, fetch: fetchImpl, logger: makeLogger().logger });

                const urls = vi.mocked(fetchImpl).mock.calls.map(([called]) => urlOf(called));

                expect(urls).toContain("https://api.cloudflare.com/client/v4/accounts/staging-acc/tokens/verify");
                expect(urls.some((called) => called.includes("/accounts/undefined/"))).toBe(false);
            } finally {
                rmSync(cwd, { force: true, recursive: true });
            }
        });

        it("fails a token the account reports as disabled", async () => {
            expect.assertions(1);

            const fetchImpl = vi.fn<typeof globalThis.fetch>(async () => Response.json({ result: { status: "disabled" }, success: true }));

            await expect(tokenFinding(fetchImpl, credentials)).resolves.toMatchObject({ code: "cloudflare-token-rejected", level: "fail" });
        });

        it("does not fail a network error, which says nothing about the token", async () => {
            expect.assertions(1);

            const fetchImpl = vi.fn<typeof globalThis.fetch>(async () => {
                throw new TypeError("fetch failed");
            });

            await expect(tokenFinding(fetchImpl, credentials)).resolves.toMatchObject({ code: "cloudflare-token-unchecked", level: "info" });
        });

        it("says it did not check when no token is set, and makes no request", async () => {
            expect.assertions(2);

            const fetchImpl = vi.fn<typeof globalThis.fetch>(async () => Response.json({ success: true }));

            await expect(tokenFinding(fetchImpl, { CLOUDFLARE_ACCOUNT_ID: "acc" })).resolves.toMatchObject({ code: "cloudflare-token-unchecked" });
            expect(fetchImpl).not.toHaveBeenCalled();
        });
    });

    describe("workers.dev subdomain", () => {
        const subdomainFindings = async (wrangler: Record<string, unknown>, environment: Record<string, string>, fetchImpl: typeof globalThis.fetch) => {
            seed(workdir, JSON.stringify({ ...(JSON.parse(CLEAN_WRANGLER) as object), ...wrangler }));

            const { findings } = await runDoctor({ cwd: workdir, environment, fetch: fetchImpl, logger: makeLogger().logger });

            return findings.filter((finding) => finding.code.startsWith("workers-subdomain"));
        };

        it("fails only the account that has none, and gives the fix", async () => {
            expect.assertions(1);

            const fetchImpl = vi.fn<typeof globalThis.fetch>(async (url) =>
                (url as string).includes("/accounts/staging-acc/")
                    ? Response.json({ errors: [{ code: 10_007, message: "no subdomain" }], success: false }, { status: 404 })
                    : Response.json({ result: { subdomain: "acme" }, success: true }),
            );

            await expect(
                subdomainFindings({ account_id: "top-acc", env: { staging: { account_id: "staging-acc" } } }, { CLOUDFLARE_API_TOKEN: "token" }, fetchImpl),
            ).resolves.toMatchObject([
                { code: "workers-subdomain-ok", level: "pass" },
                {
                    code: "workers-subdomain-missing",
                    fix: expect.stringContaining("/accounts/staging-acc/workers/subdomain") as string,
                    level: "fail",
                    message: expect.stringContaining("account staging-acc:") as string,
                },
            ]);
        });

        it("checks the accounts of the app's services too", async () => {
            expect.assertions(1);

            mkdirSync(join(workdir, "services", "parser"), { recursive: true });
            writeFileSync(join(workdir, "lunora.config.ts"), `export default { services: { parser: { dir: "./services/parser" } } };\n`, "utf8");
            writeFileSync(
                join(workdir, "services", "parser", "wrangler.jsonc"),
                JSON.stringify({ account_id: "parser-acc", main: "src/index.ts", name: "parser" }),
                "utf8",
            );

            const fetchImpl = vi.fn<typeof globalThis.fetch>(async (url) =>
                (url as string).includes("/accounts/parser-acc/")
                    ? Response.json({ errors: [{ code: 10_007, message: "no subdomain" }], success: false }, { status: 404 })
                    : Response.json({ result: { subdomain: "acme" }, success: true }),
            );

            await expect(subdomainFindings({ account_id: "app-acc" }, { CLOUDFLARE_API_TOKEN: "token" }, fetchImpl)).resolves.toMatchObject([
                { code: "workers-subdomain-ok", level: "pass" },
                { code: "workers-subdomain-missing", level: "fail", message: expect.stringContaining("account parser-acc:") as string },
            ]);
        });

        it("asks CLOUDFLARE_ACCOUNT_ID only for a config without a top-level account, as wrangler does", async () => {
            expect.assertions(3);

            const credentials = { CLOUDFLARE_ACCOUNT_ID: "env-acc", CLOUDFLARE_API_TOKEN: "token" };
            const askedWith = async (wrangler: Record<string, unknown>): Promise<string[]> => {
                const fetchImpl = vi.fn<typeof globalThis.fetch>(async () => Response.json({ result: { subdomain: "acme" }, success: true }));

                await subdomainFindings(wrangler, credentials, fetchImpl);

                return fetchImpl.mock.calls.map(([url]) => url as string).filter((url) => url.endsWith("/workers/subdomain"));
            };

            await expect(askedWith({ account_id: "app-acc" })).resolves.toStrictEqual([
                "https://api.cloudflare.com/client/v4/accounts/app-acc/workers/subdomain",
            ]);
            await expect(askedWith({})).resolves.toStrictEqual(["https://api.cloudflare.com/client/v4/accounts/env-acc/workers/subdomain"]);
            await expect(askedWith({ env: { staging: { account_id: "staging-acc" } } })).resolves.toStrictEqual([
                "https://api.cloudflare.com/client/v4/accounts/env-acc/workers/subdomain",
                "https://api.cloudflare.com/client/v4/accounts/staging-acc/workers/subdomain",
            ]);
        });

        it("says it did not check without credentials, and does not fail", async () => {
            expect.assertions(2);

            const fetchImpl = vi.fn<typeof globalThis.fetch>();

            await expect(subdomainFindings({}, {}, fetchImpl)).resolves.toMatchObject([
                { code: "workers-subdomain-unchecked", level: "info", message: expect.stringContaining("CLOUDFLARE_API_TOKEN is not set") as string },
            ]);
            expect(fetchImpl).not.toHaveBeenCalled();
        });
    });

    describe("durable object class budget", () => {
        /** A Cloudflare namespaces response reporting `total` classes on the account. */
        const namespacesApi = (total: number): typeof globalThis.fetch =>
            vi.fn<typeof globalThis.fetch>(async () => Response.json({ result: [], result_info: { total_count: total }, success: true }));

        const budgetFinding = async (fetchImpl: typeof globalThis.fetch, environment: Record<string, string>) => {
            const cwd = mkdtempSync(join(tmpdir(), "lunora-doctor-budget-"));

            try {
                const result = await runDoctor({ cwd, environment, fetch: fetchImpl, logger: makeLogger().logger });

                return result.findings.find((finding) => finding.code.startsWith("do-class-budget"));
            } finally {
                rmSync(cwd, { force: true, recursive: true });
            }
        };

        const credentials = { CLOUDFLARE_ACCOUNT_ID: "acc", CLOUDFLARE_API_TOKEN: "token" };

        it.each([
            [40, "do-class-budget-ok"],
            [95, "do-class-budget-near"],
            // Exactly the Free cap: a Free account cannot add another class.
            [100, "do-class-budget-near"],
            [101, "do-class-budget-ok"],
            [250, "do-class-budget-ok"],
            [495, "do-class-budget-near"],
            [500, "do-class-budget-full"],
        ])("judges %i classes as %s", async (total, code) => {
            expect.assertions(1);

            await expect(budgetFinding(namespacesApi(total), credentials)).resolves.toMatchObject({ code });
        });

        it("warns rather than fails at the Paid cap — the count is an account fact, not this project's", async () => {
            expect.assertions(1);

            await expect(budgetFinding(namespacesApi(500), credentials)).resolves.toMatchObject({ code: "do-class-budget-full", level: "warn" });
        });

        it("skips the check for a non-Cloudflare target", async () => {
            expect.assertions(2);

            const cwd = mkdtempSync(join(tmpdir(), "lunora-doctor-budget-"));
            const fetchImpl = namespacesApi(40);

            try {
                writeFileSync(join(cwd, "lunora.config.ts"), 'export default { target: "celld" };\n', "utf8");

                const result = await runDoctor({ cwd, environment: credentials, fetch: fetchImpl, logger: makeLogger().logger });

                expect(result.findings.some((finding) => finding.code.startsWith("do-class-budget"))).toBe(false);
                expect(fetchImpl).not.toHaveBeenCalled();
            } finally {
                rmSync(cwd, { force: true, recursive: true });
            }
        });

        it("stays offline without credentials", async () => {
            expect.assertions(2);

            const fetchImpl = namespacesApi(0);

            await expect(budgetFinding(fetchImpl, {})).resolves.toMatchObject({ code: "do-class-budget-unchecked", level: "info" });
            expect(fetchImpl).not.toHaveBeenCalled();
        });

        it("reports a refused API call as unchecked, never as a failure", async () => {
            expect.assertions(1);

            const refused = vi.fn<typeof globalThis.fetch>(async () => Response.json({ errors: [{ message: "auth" }], success: false }, { status: 403 }));

            await expect(budgetFinding(refused, credentials)).resolves.toMatchObject({ code: "do-class-budget-unchecked", level: "info" });
        });

        describe("with accounts set per environment", () => {
            /** Run doctor over `wrangler` with only a token in the environment; returns the budget findings and the accounts the API was asked about. */
            const tokenOnly = { CLOUDFLARE_API_TOKEN: "token" };

            const budgetFindings = async (wrangler: Record<string, unknown>, environment: Record<string, string> = tokenOnly) => {
                const fetchImpl = namespacesApi(40);

                seed(workdir, JSON.stringify(wrangler));

                const result = await runDoctor({ cwd: workdir, environment, fetch: fetchImpl, logger: makeLogger().logger });
                const asked = vi
                    .mocked(fetchImpl)
                    .mock.calls.map(([url]) => (url instanceof Request ? url.url : url.toString()))
                    .filter((url) => url.includes("/durable_objects/namespaces"))
                    .map((url) => /accounts\/([^/]+)\//u.exec(url)?.[1]);

                return { asked, findings: result.findings.filter((finding) => finding.code.startsWith("do-class-budget")) };
            };

            it("checks an account that only a named environment sets", async () => {
                expect.assertions(2);

                const { asked, findings } = await budgetFindings({ env: { staging: { account_id: "staging-acc" } }, name: "app" });

                expect(asked).toStrictEqual(["staging-acc"]);
                expect(findings).toMatchObject([{ code: "do-class-budget-ok" }]);
            });

            it("checks each distinct account once, naming the blocks it came from", async () => {
                expect.assertions(3);

                const { asked, findings } = await budgetFindings({
                    account_id: "main-acc",
                    env: { production: { account_id: "main-acc" }, staging: { account_id: "staging-acc" } },
                    name: "app",
                });

                expect(asked.toSorted((a, b) => String(a).localeCompare(String(b)))).toStrictEqual(["main-acc", "staging-acc"]);
                expect(findings.map((finding) => finding.message.split(":")[0])).toStrictEqual([
                    "account main-acc (top level, env.production)",
                    "account staging-acc (env.staging)",
                ]);
                expect(findings.every((finding) => finding.code === "do-class-budget-ok")).toBe(true);
            });

            it("checks only CLOUDFLARE_ACCOUNT_ID when it is set, as wrangler does", async () => {
                expect.assertions(1);

                const { asked } = await budgetFindings(
                    { account_id: "main-acc", env: { staging: { account_id: "staging-acc" } }, name: "app" },
                    { CLOUDFLARE_ACCOUNT_ID: "override-acc", CLOUDFLARE_API_TOKEN: "token" },
                );

                expect(asked).toStrictEqual(["override-acc"]);
            });
        });
    });

    describe("artifacts namespace jurisdiction", () => {
        const credentials = { CLOUDFLARE_ACCOUNT_ID: "acc", CLOUDFLARE_API_TOKEN: "token" };

        /** Answers the namespace lookups with `jurisdictions[namespace]` (a 404 when absent) and anything else with an empty success. */
        const artifactsApi = (jurisdictions: Record<string, string>) =>
            vi.fn<typeof globalThis.fetch>(async (url) => {
                const namespace = /artifacts\/namespaces\/([^/?]+)/u.exec(url instanceof Request ? url.url : url.toString())?.[1];

                if (namespace === undefined) {
                    return Response.json({ result: [], result_info: { total_count: 0 }, success: true });
                }

                const jurisdiction = jurisdictions[namespace];

                return jurisdiction === undefined
                    ? Response.json({ errors: [{ message: "not found" }], success: false }, { status: 404 })
                    : Response.json({ result: { jurisdiction, namespace }, success: true });
            });

        const artifactsFindings = async (wrangler: Record<string, unknown>, fetchImpl: typeof globalThis.fetch, jurisdiction?: string) => {
            seed(workdir, JSON.stringify(wrangler));
            seedSchema(
                workdir,
                `import { defineSchema, defineTable, v } from "@lunora/server";\n\nexport const schema = defineSchema({ notes: defineTable({ body: v.string() }) })${jurisdiction === undefined ? "" : `.jurisdiction("${jurisdiction}")`};\n`,
            );

            const result = await runDoctor({ cwd: workdir, environment: credentials, fetch: fetchImpl, logger: makeLogger().logger });

            return result.findings.filter((finding) => finding.code.startsWith("artifacts-"));
        };

        it("passes a namespace in the schema's jurisdiction and fails one elsewhere, and passes a missing one that deploy will create", async () => {
            expect.assertions(2);

            const findings = await artifactsFindings(
                {
                    artifacts: [
                        { binding: "ARTIFACTS", namespace: "eu-repos" },
                        { binding: "OPEN", namespace: "open-repos" },
                    ],
                    env: { staging: { artifacts: [{ binding: "ARTIFACTS", namespace: "new-repos" }] } },
                    name: "app",
                },
                artifactsApi({ "eu-repos": "eu", "open-repos": "unrestricted" }),
                "eu",
            );

            expect(findings.map(({ code, level }) => [code, level])).toStrictEqual([
                ["artifacts-jurisdiction-ok", "pass"],
                ["artifacts-jurisdiction-mismatch", "fail"],
                ["artifacts-jurisdiction-ok", "pass"],
            ]);
            // Said, not hidden: `lunora deploy` makes it, so doctor has no manual step to ask for.
            expect(findings.at(-1)?.message).toContain("does not exist yet; it will be created");
        });

        it("checks nothing for a schema without a jurisdiction", async () => {
            expect.assertions(2);

            const fetchImpl = artifactsApi({});
            const findings = await artifactsFindings({ artifacts: [{ binding: "ARTIFACTS", namespace: "repos" }], name: "app" }, fetchImpl);

            expect(findings).toStrictEqual([]);
            expect(fetchImpl.mock.calls.some(([url]) => (url instanceof Request ? url.url : url.toString()).includes("/artifacts/"))).toBe(false);
        });

        it("skips the check for a non-Cloudflare target", async () => {
            expect.assertions(1);

            writeFileSync(join(workdir, "lunora.config.ts"), 'export default { target: "celld" };\n', "utf8");

            const findings = await artifactsFindings({ artifacts: [{ binding: "ARTIFACTS", namespace: "repos" }], name: "app" }, artifactsApi({}), "eu");

            expect(findings).toStrictEqual([]);
        });
    });

    /**
     * The codes are the machine-readable contract, so adding or renaming one has
     * to be a deliberate act rather than a side effect of editing a check. The
     * docs table is the committed fixture: it is the artefact consumers read, so
     * asserting against it keeps the contract and its documentation in one place
     * instead of two that can drift.
     */
    describe("finding codes", () => {
        const DOCS_PATH = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "docs", "index.mdx");

        it("is a sorted, duplicate-free list", () => {
            expect.assertions(2);

            expect([...DOCTOR_CODES]).toStrictEqual([...DOCTOR_CODES].toSorted((left, right) => left.localeCompare(right)));
            expect(new Set(DOCTOR_CODES).size).toBe(DOCTOR_CODES.length);
        });

        it("documents exactly the codes the doctor can emit", () => {
            expect.assertions(1);

            const documented = [...readFileSync(DOCS_PATH, "utf8").matchAll(/^\| `(?<code>[a-z\d-]+)` +\| +(?:fail|info|pass|warn) /gmu)].map(
                (match) => match.groups?.code ?? "",
            );

            expect(documented).toStrictEqual([...DOCTOR_CODES]);
        });
    });
});
