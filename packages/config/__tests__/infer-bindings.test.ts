import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";

import type { CapabilityProbe } from "@lunora/codegen";
import { CAPABILITY_PROBES, discoverSandboxUsage } from "@lunora/codegen";
import { parse as parseJsonc } from "jsonc-parser";
import { Program, Project, ts } from "ts-morph";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Not part of codegen's public API: only this drift guard needs the whole-project probe.
import { discoverFeatureUsage } from "../../codegen/src/discover/feature-usage";
import { discoverAgentInfo } from "../src/agent-info";
import { authEnvKeys } from "../src/auth-env-keys";
import { reconcileWranglerBindings } from "../src/cloudflare/apply-bindings";
import { validateWranglerProject } from "../src/cloudflare/wrangler-project";
import { discoverContainerInfo } from "../src/container-info";
import type { InferredBindings } from "../src/infer-bindings";
import { inferExportedClasses, inferLunoraBindings, releaseBindingScan, secretSourcesFromBindings } from "../src/infer-bindings";
import { mintableSecretKeysFor, secretsForPackages, SHARD_RELAY_HOST_PLACEHOLDER } from "../src/package-secrets-registry";
import { parseModule } from "../src/replica-export-graph";
import { discoverWorkflowInfo } from "../src/workflow-info";

const SCHEMA_WITH_GLOBAL = `import { defineSchema, defineTable, v } from "@lunora/server";

export const schema = defineSchema({
    messages: defineTable({ channelId: v.id("channels"), text: v.string() }).shardBy("channelId"),
    users: defineTable({ email: v.string() }).global(),
});
`;

const SCHEMA_HYPERDRIVE_GLOBAL = `import { defineSchema, defineTable, v } from "@lunora/server";

export const schema = defineSchema({
    messages: defineTable({ channelId: v.id("channels"), text: v.string() }).shardBy("channelId"),
    users: defineTable({ email: v.string() }).global({ backend: "hyperdrive" }),
});
`;

const SCHEMA_NO_GLOBAL = `import { defineSchema, defineTable, v } from "@lunora/server";

export const schema = defineSchema({
    messages: defineTable({ channelId: v.id("channels"), text: v.string() }).shardBy("channelId"),
});
`;

const WRANGLER = `{
    "name": "app",
    "main": "src/server/index.ts",
    "compatibility_date": "2026-04-07"
}
`;

const ENTRY_SHARD_ONLY = `import { createShardDO } from "../../lunora/_generated/shard.js";

export const ShardDO = createShardDO({});

export default { fetch() { return new Response("ok"); } };
`;

const ENTRY_SHARD_REGISTRY = `import { createShardDO } from "../../lunora/_generated/shard.js";

export { ShardRegistryDO } from "../../lunora/_generated/shardRegistry.js";
export const ShardDO = createShardDO({});
`;

const ENTRY_SHARD_AND_SCHEDULER = `import { createShardDO } from "../../lunora/_generated/shard.js";

export { SchedulerDO } from "./scheduler-do.js";
export const ShardDO = createShardDO({});
`;

describe("inferLunoraBindings", () => {
    let root: string;

    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), "lunora-infer-"));
    });

    afterEach(() => {
        rmSync(root, { force: true, recursive: true });
    });

    const write = (relativePath: string, content: string): void => {
        const fullPath = join(root, relativePath);

        mkdirSync(join(fullPath, ".."), { recursive: true });
        writeFileSync(fullPath, content, "utf8");
    };

    it("keeps its parse for the next scan until it is released", async () => {
        expect.assertions(3);

        write("wrangler.jsonc", WRANGLER);
        write("lunora/schema.ts", SCHEMA_NO_GLOBAL);
        // A relative import makes the file a scan candidate, so the scan parses it.
        write("lunora/messages.ts", `import { limit } from "./limits";\nexport const page = limit;\n`);
        write("lunora/limits.ts", `export const limit = 20;\n`);

        const parses = vi.spyOn(Project.prototype, "createSourceFile");
        const scan = async (): Promise<number> => {
            parses.mockClear();
            await inferLunoraBindings({ projectRoot: root });

            return parses.mock.calls.length;
        };

        try {
            await expect(scan()).resolves.toBeGreaterThan(0);
            // Unchanged files keep the last scan's parse: what a dev server that scans on every pass relies on.
            await expect(scan()).resolves.toBe(0);

            releaseBindingScan();

            // Released, the parse is gone, so the next scan builds it again.
            await expect(scan()).resolves.toBeGreaterThan(0);
        } finally {
            parses.mockRestore();
            releaseBindingScan();
        }
    });

    it("releases the parse of every module the scan followed", () => {
        expect.assertions(2);

        write("src/mailer.ts", "export const mailer = 1;\n");

        const file = join(root, "src/mailer.ts");
        const parsed = parseModule(file);

        expect(parseModule(file)).toBe(parsed);

        releaseBindingScan();

        expect(parseModule(file)).not.toBe(parsed);
    });

    describe("inferExportedClasses", () => {
        const declareOneExportedOneNot = (): void => {
            write("wrangler.jsonc", WRANGLER);
            write("lunora/schema.ts", SCHEMA_NO_GLOBAL);
            write(
                "lunora/containers.ts",
                `import { defineContainer } from "@lunora/container";\n\nexport const transcoder = defineContainer({ image: "./a", maxInstances: 1 });\nexport const thumbnailer = defineContainer({ image: "./b", maxInstances: 1 });\n`,
            );
            write(
                "lunora/workflows.ts",
                `import { defineWorkflow } from "@lunora/workflow";\n\nexport const orderPipeline = defineWorkflow({ run: async () => {} });\nexport const refundPipeline = defineWorkflow({ run: async () => {} });\n`,
            );
            write(
                "lunora/agents.ts",
                `import { defineAgent } from "@lunora/agent";\n\nexport const support = defineAgent({ model: "m" });\nexport const sales = defineAgent({ model: "m" });\n`,
            );
            write(
                "src/server/index.ts",
                `${ENTRY_SHARD_ONLY}
export { TranscoderContainer } from "../../lunora/_generated/containers.js";
export { OrderPipelineWorkflow } from "../../lunora/_generated/workflows.js";
export { SupportAgentWorkflow } from "../../lunora/_generated/agents.js";
`,
            );
        };

        it("reports the same containers, workflows and agents as inferLunoraBindings", async () => {
            expect.assertions(4);

            declareOneExportedOneNot();

            const exported = await inferExportedClasses({ projectRoot: root });
            const full = await inferLunoraBindings({ projectRoot: root });

            releaseBindingScan();

            expect(exported).toStrictEqual({ agents: full.agents, containers: full.containers, workflows: full.workflows });
            expect(exported.containers.map(({ exported: isExported }) => isExported).toSorted((a, b) => Number(a) - Number(b))).toStrictEqual([false, true]);
            expect(exported.workflows.map(({ exported: isExported }) => isExported).toSorted((a, b) => Number(a) - Number(b))).toStrictEqual([false, true]);
            expect(exported.agents.map(({ exported: isExported }) => isExported).toSorted((a, b) => Number(a) - Number(b))).toStrictEqual([false, true]);
        });

        it("checks the classes a caller already discovered without building a TypeScript program", async () => {
            expect.assertions(2);

            declareOneExportedOneNot();

            const declared = {
                agents: discoverAgentInfo(root, "lunora").agents,
                containers: discoverContainerInfo(root, "lunora").containers,
                workflows: discoverWorkflowInfo(root, "lunora").workflows,
            };
            const expected = await inferExportedClasses({ projectRoot: root });
            const programs = vi.spyOn(Program.prototype, "compilerObject", "get");

            try {
                const exported = await inferExportedClasses({ declared, projectRoot: root });

                expect(exported).toStrictEqual(expected);
                expect(programs).not.toHaveBeenCalled();
            } finally {
                programs.mockRestore();
                releaseBindingScan();
            }
        });

        it("does not run the capability scan", async () => {
            expect.assertions(2);

            declareOneExportedOneNot();
            // Names a capability package, so only the capability scan would parse it.
            const scanOnly = join(root, "src/feature.ts");

            write("src/feature.ts", `import { createAi } from "@lunora/ai";\nexport const ai = createAi;\n`);

            releaseBindingScan();

            const parses = vi.spyOn(Project.prototype, "createSourceFile");

            try {
                const result = await inferExportedClasses({ projectRoot: root });
                const parsedPaths = parses.mock.calls.map(([file]) => (typeof file === "string" ? file : ""));

                expect(result.workflows).toHaveLength(2);
                expect(parsedPaths).not.toContain(scanOnly);
            } finally {
                parses.mockRestore();
                releaseBindingScan();
            }
        });
    });

    describe("module resolution within one inference", () => {
        const TSCONFIG_ALIAS = JSON.stringify({ compilerOptions: { baseUrl: ".", paths: { "~/*": ["src/shared/*"] } } });
        const REPLICA_BARREL = `export { EventLogDO } from "@lunora/replica";\n`;

        it("follows a tsconfig paths alias and leaves an installed package unread", async () => {
            expect.assertions(2);

            write("wrangler.jsonc", WRANGLER);
            write("tsconfig.json", TSCONFIG_ALIAS);
            write("src/shared/replica.ts", REPLICA_BARREL);
            write("node_modules/replica-barrel/package.json", JSON.stringify({ name: "replica-barrel", types: "./index.d.ts", version: "1.0.0" }));
            write("node_modules/replica-barrel/index.d.ts", REPLICA_BARREL);
            write("src/server/index.ts", `${ENTRY_SHARD_ONLY}export * from "replica-barrel";\n`);

            await expect(inferLunoraBindings({ projectRoot: root })).resolves.toMatchObject({ hostsEventLog: false });

            write("src/server/index.ts", `${ENTRY_SHARD_ONLY}export * from "replica-barrel";\nexport * from "~/replica";\n`);

            await expect(inferLunoraBindings({ projectRoot: root })).resolves.toMatchObject({ hostsEventLog: true });

            releaseBindingScan();
        });

        it("sees a module created after the previous inference", async () => {
            expect.assertions(2);

            write("wrangler.jsonc", WRANGLER);
            write("tsconfig.json", TSCONFIG_ALIAS);
            write("src/server/index.ts", `${ENTRY_SHARD_ONLY}export * from "~/replica";\n`);

            // The alias names no file yet, so the first pass resolves nothing for it.
            await expect(inferLunoraBindings({ projectRoot: root })).resolves.toMatchObject({ hostsEventLog: false });

            write("src/shared/replica.ts", REPLICA_BARREL);

            await expect(inferLunoraBindings({ projectRoot: root })).resolves.toMatchObject({ hostsEventLog: true });

            releaseBindingScan();
        });
    });

    it("provisions only the Durable Objects the worker entry exports", async () => {
        expect.assertions(2);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_AND_SCHEDULER);

        const result = await inferLunoraBindings({ projectRoot: root });
        const bindings = result.durableObjects.map((object) => object.binding).toSorted((a, b) => a.localeCompare(b));

        expect(bindings).toEqual(["SCHEDULER", "SHARD"]);
        expect(result.durableObjects.find((object) => object.binding === "SHARD")?.className).toBe("ShardDO");
    });

    it("binds no auth Durable Object for a D1-backed auth app, and says which mode it is in", async () => {
        expect.assertions(3);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", `${ENTRY_SHARD_ONLY}\nimport { createAuth } from "@lunora/auth";\nexport const auth = createAuth();`);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesAuth).toBe(true);
        expect(result.durableObjects.some((object) => object.binding === "SESSION")).toBe(false);
        // The hint used to promise that exporting `SessionDO` produced DO-backed
        // sessions. `@lunora/auth` has never called that class, so following the hint
        // got you a bound, secret-configured, entirely unused Durable Object. It now
        // names the mechanism that actually exists.
        expect(result.signals.some((signal) => signal.includes("pass `namespace` to .auth()"))).toBe(true);
    });

    it("lists the paths the Worker serves: each httpRoute path, auth's default base path and its OAuth discovery documents", async () => {
        expect.assertions(2);

        write("wrangler.jsonc", WRANGLER);
        write("lunora/schema.ts", SCHEMA_NO_GLOBAL);
        write(
            "lunora/http.ts",
            'import { httpRoute } from "@lunora/server";\nexport const getTodo = httpRoute.get("/api/todos/:id").handler(async () => new Response("x"));\n',
        );
        write("src/server/index.ts", ENTRY_SHARD_ONLY);

        const routesOnly = await inferLunoraBindings({ projectRoot: root });

        expect(routesOnly.workerRoutes).toStrictEqual(["/api/todos/:id"]);

        write("src/server/index.ts", `${ENTRY_SHARD_ONLY}\nimport { createAuth } from "@lunora/auth";\nexport const auth = createAuth();`);

        const withAuth = await inferLunoraBindings({ projectRoot: root });

        expect(withAuth.workerRoutes).toStrictEqual([
            "/api/todos/:id",
            "/api/auth/*",
            "/.well-known/oauth-protected-resource/*",
            "/.well-known/oauth-authorization-server/*",
        ]);
    });

    it("routes a literal auth basePath instead of the default, and ignores one in a comment or an unrelated file", async () => {
        expect.assertions(2);

        write("wrangler.jsonc", WRANGLER);
        write("lunora/schema.ts", SCHEMA_NO_GLOBAL);
        write(
            "src/server/index.ts",
            `${ENTRY_SHARD_ONLY}\nimport { createAuth } from "@lunora/auth";\n// basePath: "/commented-out"\nexport const auth = createAuth({ basePath: "/auth/" });`,
        );
        write("src/router.ts", 'export const router = { basePath: "/not-auth" };\n');

        const custom = await inferLunoraBindings({ projectRoot: root });

        expect(custom.workerRoutes).toStrictEqual(["/auth/*", "/.well-known/oauth-protected-resource/*", "/.well-known/oauth-authorization-server/*"]);

        write("src/worker-options.ts", 'export const workerOptions = { authBasePath: "/identity" };\n');

        const withWorkerOption = await inferLunoraBindings({ projectRoot: root });

        expect(withWorkerOption.workerRoutes?.slice(0, 2)).toStrictEqual(["/auth/*", "/identity/*"]);
    });

    it("infers D1 from a .global() table even with no env.DB access", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/schema.ts", SCHEMA_WITH_GLOBAL);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.needsD1).toBe(true);
    });

    it("does not infer D1 for a shard-only schema", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/schema.ts", SCHEMA_NO_GLOBAL);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.needsD1).toBe(false);
    });

    it("does not infer D1 for a Hyperdrive-backed .global() table", async () => {
        expect.assertions(1);

        // `.global({ backend: "hyperdrive" })` lives on Postgres/MySQL behind the
        // HYPERDRIVE binding and touches no D1 database. Reading "declares a global
        // table" as "needs D1" provisioned a database the app never opens, and the
        // wrangler validator then demanded a `DB` binding of a project with none.
        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/schema.ts", SCHEMA_HYPERDRIVE_GLOBAL);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.needsD1).toBe(false);
    });

    it("falls back to a known entry path when wrangler has no main", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", '{ "name": "app", "compatibility_date": "2026-04-07" }');
        write("src/server/index.ts", ENTRY_SHARD_ONLY);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.durableObjects.map((object) => object.binding)).toEqual(["SHARD"]);
    });

    it("prefers src/server.ts over src/index.ts when nothing names the entry", async () => {
        expect.assertions(2);

        // This list decides what `reconcile` PROVISIONS, so the precedence is
        // load-bearing beyond the export cross-check that shares it:
        // `src/server.ts` is where the astro / solid-v2 / standalone templates
        // compose, and reading `src/index.ts` instead saw no exported class and
        // provisioned nothing — green deploy, missing binding at runtime.
        write("wrangler.jsonc", '{ "name": "app", "compatibility_date": "2026-04-07" }');
        write("src/index.ts", "export const clientEntry = 1;\n");
        write("src/server.ts", ENTRY_SHARD_ONLY.replaceAll("../../lunora", "../lunora"));

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.durableObjects.map((object) => object.binding)).toEqual(["SHARD"]);
        // Same order as `lunora registry`'s reconcile probe, which had it first.
        expect(result.durableObjects).toHaveLength(1);
    });

    it("lexes src/worker.ts over an adapter-built main, matching what deploy bundles", async () => {
        expect.assertions(1);

        // Class-B (SvelteKit/Astro): `main` points at the framework adapter's
        // build output, which exists after `vite build` and exports only the SSR
        // fetch handler — while `lunora deploy` bundles `src/worker.ts` as the
        // positional entry. Lexing `main` there reads every class as unexported.
        write("wrangler.jsonc", '{ "name": "app", "main": "build/_worker.js", "compatibility_date": "2026-04-07" }');
        write("build/_worker.js", "export default { fetch() { return new Response('ok'); } };\n");
        write("src/worker.ts", ENTRY_SHARD_ONLY);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.durableObjects.map((object) => object.binding)).toEqual(["SHARD"]);
    });

    it("provisions off a `./`-prefixed main rather than treating it as build output", async () => {
        expect.assertions(1);

        // The build-output gate read `.` as a tool-state directory, so a `./`
        // main was discarded and inference ran on whichever fallback existed —
        // provisioning nothing at all, not even SHARD. Green deploy, missing
        // binding at runtime.
        write("wrangler.jsonc", '{ "name": "app", "main": "./src/entry.ts", "compatibility_date": "2026-04-07" }');
        write("src/entry.ts", ENTRY_SHARD_ONLY.replaceAll("../../lunora", "../lunora"));
        write("src/index.ts", "export const clientEntry = 1;\n");

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.durableObjects.map((object) => object.binding)).toEqual(["SHARD"]);
    });

    it.each([
        ["a traversal that cancels a build directory", "dist/../src/entry.ts"],
        ["a `./` prefix", "./src/entry.ts"],
        ["no prefix at all", "src/entry.ts"],
    ])("provisions off a main written with %s", async (_label, main) => {
        expect.assertions(1);

        // The build-output gate classifies by path segment, so it has to resolve
        // the path first: dropping `..` on its own left `dist` behind and read
        // `dist/../src/entry.ts` as build output, discarding the declared entry.
        write("wrangler.jsonc", `{ "name": "app", "main": "${main}", "compatibility_date": "2026-04-07" }`);
        write("dist/_worker.js", "export default { fetch() { return new Response('ok'); } };\n");
        write("src/entry.ts", ENTRY_SHARD_ONLY.replaceAll("../../lunora", "../lunora"));
        write("src/index.ts", "export const clientEntry = 1;\n");

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.durableObjects.map((object) => object.binding)).toEqual(["SHARD"]);
    });

    it("does not lex a BUILT adapter artifact named by main — it provisions nothing", async () => {
        expect.assertions(2);

        // The sibling test above is the case where `src/worker.ts` shadows the
        // artifact. Without one, an existing `main` was accepted as the entry —
        // and an adapter bundle exports only the SSR handler, so every class read
        // as unexported and reconcile wrote NO bindings, not even SHARD. A green
        // deploy that fails at runtime on a missing binding.
        write("wrangler.jsonc", '{ "name": "app", "main": "dist/_worker.js", "compatibility_date": "2026-04-07" }');
        write("dist/_worker.js", "export default { fetch() { return new Response('ok'); } };\n");
        write("src/server.ts", ENTRY_SHARD_ONLY.replaceAll("../../lunora", "../lunora"));

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.durableObjects.map((object) => object.binding)).toEqual(["SHARD"]);
        // Read off the authored entry, not the artifact.
        expect(result.durableObjects).toHaveLength(1);
    });

    it("reports no Durable Objects when the worker entry cannot be found", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", '{ "name": "app", "main": "does/not/exist.ts" }');

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.durableObjects).toEqual([]);
    });

    it("detects an aliased re-export of a Durable Object class", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", "class AppShard {}\nexport { AppShard as ShardDO };");

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.durableObjects.map((object) => object.binding)).toEqual(["SHARD"]);
    });

    it("does NOT bind a class that is only exported as a type (inline `type` modifier)", async () => {
        expect.assertions(1);

        // es-module-lexer lists `ShardDO` as an export here even though it
        // compiles away; binding it would break `wrangler deploy`.
        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", `${ENTRY_SHARD_ONLY}\nexport { type SchedulerDO } from "./scheduler-types.js";`);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.durableObjects.map((object) => object.binding)).toEqual(["SHARD"]);
    });

    it.each([
        ["a type-only re-export", 'export type { SchedulerDO } from "./scheduler-types.js";'],
        ["an exported type alias", "export type SchedulerDO = unknown;"],
        ["an exported interface", "export interface SchedulerDO { id: string }"],
    ])("does NOT bind a class that is only exported as a type (%s)", async (_form, typeExport) => {
        expect.assertions(1);

        // The lexer lists these and flags them type-only; binding one would break `wrangler deploy`.
        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", `${ENTRY_SHARD_ONLY}\n${typeExport}`);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.durableObjects.map((object) => object.binding)).toEqual(["SHARD"]);
    });

    it("binds a class the entry also names in a type-only IMPORT", async () => {
        expect.assertions(1);

        // `import { type ShardDO, createShardDO }` is the ordinary way to reach
        // the generated class's type. The old detector was a whole-file
        // `/\btype\s+ShardDO\b/` with no `export` anchor, so that import read as
        // a type-only EXPORT and reconcile refused the SHARD binding — after
        // which `wrangler-validator` failed the deploy telling the user "your
        // dev server auto-reconciles this on startup", which is precisely what
        // it had just declined to do.
        write("wrangler.jsonc", WRANGLER);
        write(
            "src/server/index.ts",
            `import type { ShardDO } from "../../lunora/_generated/shard.js";\nimport { type SchedulerDO, createShardDO } from "../../lunora/_generated/shard.js";\n\nexport const ShardDO = createShardDO({});\nexport const SchedulerDO = createShardDO({});\n\nexport default { fetch() { return new Response("ok"); } };\n`,
        );

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.durableObjects.map((object) => object.binding).toSorted((a, b) => a.localeCompare(b))).toEqual(["SCHEDULER", "SHARD"]);
    });

    it("infers D1 from an env.DB access even without a global schema", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/schema.ts", SCHEMA_NO_GLOBAL);
        write("lunora/admin.ts", "export const handler = (c) => c.env.DB.prepare('select 1');");

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.needsD1).toBe(true);
    });

    it("infers AI from a @lunora/ai import", async () => {
        expect.assertions(2);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/summarize.ts", `import { generateText } from "@lunora/ai";\nexport const summarize = () => generateText;`);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesAi).toBe(true);
        expect(result.signals.some((signal) => signal.includes("AI"))).toBe(true);
    });

    it("re-reads an edited file on the next scan of the same project, and forgets a deleted one", async () => {
        expect.assertions(3);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/summarize.ts", `import { generateText } from "@lunora/ai";\nexport const summarize = () => generateText;`);
        write("lunora/other.ts", `import { generateText } from "@lunora/ai";\nexport const other = () => generateText;`);

        await expect(inferLunoraBindings({ projectRoot: root })).resolves.toHaveProperty("usesAi", true);

        // Still a candidate file (it names the package), but a type-only import implies nothing.
        write("lunora/summarize.ts", `import type { generateText } from "@lunora/ai";\nexport type Summarize = typeof generateText;`);
        rmSync(join(root, "lunora", "other.ts"));

        await expect(inferLunoraBindings({ projectRoot: root })).resolves.toHaveProperty("usesAi", false);

        write("lunora/summarize.ts", `import { generateText } from "@lunora/ai";\nexport const summarize = () => generateText;`);

        await expect(inferLunoraBindings({ projectRoot: root })).resolves.toHaveProperty("usesAi", true);
    });

    it("scans a project named by a relative root", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/summarize.ts", `import { generateText } from "@lunora/ai";\nexport const summarize = () => generateText;`);

        await expect(inferLunoraBindings({ projectRoot: relative(process.cwd(), root) })).resolves.toHaveProperty("usesAi", true);
    });

    it("infers AI from an env.AI access without importing @lunora/ai", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/classify.ts", "export const handler = (c) => c.env.AI.run('@cf/meta/llama-3.1-8b-instruct', {});");

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesAi).toBe(true);
    });

    it("does not infer AI for a project that uses neither @lunora/ai nor env.AI", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesAi).toBe(false);
    });

    const CONTAINERS_TS = `import { defineContainer } from "@lunora/container";

export const transcoder = defineContainer({ image: "./containers/transcoder", maxInstances: 5 });
`;

    it("infers a declared container as exported via the star re-export", async () => {
        expect.assertions(3);

        write("wrangler.jsonc", WRANGLER);
        write("lunora/containers.ts", CONTAINERS_TS);
        write(
            "src/server/index.ts",
            `${ENTRY_SHARD_ONLY}
export * from "../../lunora/_generated/containers.js";
`,
        );

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.containers).toHaveLength(1);
        expect(result.containers[0]).toMatchObject({ bindingName: "CONTAINER_TRANSCODER", className: "TranscoderContainer", exported: true });
        expect(result.signals.join(" ")).toContain('container "transcoder" declared and exported');
    });

    it("infers a declared container as exported via a named re-export", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("lunora/containers.ts", CONTAINERS_TS);
        write(
            "src/server/index.ts",
            `${ENTRY_SHARD_ONLY}
export { TranscoderContainer } from "../../lunora/_generated/containers.js";
`,
        );

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.containers[0]).toMatchObject({ exported: true });
    });

    it("flags a declared container the entry does not export", async () => {
        expect.assertions(2);

        write("wrangler.jsonc", WRANGLER);
        write("lunora/containers.ts", CONTAINERS_TS);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.containers[0]).toMatchObject({ exported: false });
        expect(result.signals.join(" ")).toContain("not exported by the worker entry");
    });

    it("still detects a value class export when a separate `export type { … }` of the same name coexists", async () => {
        expect.assertions(1);

        // A value re-export of the generated class AND a separate type-only export of
        // the same name — the type-only line must NOT suppress the value binding, or
        // `wrangler deploy` fails on a missing `class_name`. (Prior whole-file regex bug.)
        write("wrangler.jsonc", WRANGLER);
        write("lunora/containers.ts", CONTAINERS_TS);
        write(
            "src/server/index.ts",
            `${ENTRY_SHARD_ONLY}
export { TranscoderContainer } from "../../lunora/_generated/containers.js";
export type { TranscoderContainer } from "../../lunora/_generated/containers.js";
`,
        );

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.containers[0]).toMatchObject({ exported: true });
    });

    it("reports no containers for a project without lunora/containers.ts", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.containers).toEqual([]);
    });

    const WORKFLOWS_TS = `import { defineWorkflow } from "@lunora/workflow";

export const orderPipeline = defineWorkflow({ run: async () => {} });
`;

    it("infers a declared workflow as exported via the star re-export", async () => {
        expect.assertions(3);

        write("wrangler.jsonc", WRANGLER);
        write("lunora/workflows.ts", WORKFLOWS_TS);
        write(
            "src/server/index.ts",
            `${ENTRY_SHARD_ONLY}
export * from "../../lunora/_generated/workflows.js";
`,
        );

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.workflows).toHaveLength(1);
        expect(result.workflows[0]).toMatchObject({ className: "OrderPipelineWorkflow", exported: true });
        expect(result.signals.join(" ")).toContain('workflow "orderPipeline" declared and exported');
    });

    it("infers a declared workflow as exported via a named re-export", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("lunora/workflows.ts", WORKFLOWS_TS);
        write(
            "src/server/index.ts",
            `${ENTRY_SHARD_ONLY}
export { OrderPipelineWorkflow } from "../../lunora/_generated/workflows.js";
`,
        );

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.workflows[0]).toMatchObject({ exported: true });
    });

    it("flags a declared workflow the entry does not export", async () => {
        expect.assertions(2);

        write("wrangler.jsonc", WRANGLER);
        write("lunora/workflows.ts", WORKFLOWS_TS);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.workflows[0]).toMatchObject({ exported: false });
        expect(result.signals.join(" ")).toContain("not exported by the worker entry");
    });

    it("infers the queues a module's own queues.ts declares, with no root lunora/queues.ts", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/billing/module.ts", `import { defineModule } from "@lunora/server";\n\nexport default defineModule({});\n`);
        write(
            "lunora/billing/queues.ts",
            `import { defineQueue } from "@lunora/queue";\n\nexport const invoices = defineQueue({ handler: async () => {} });\n`,
        );

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.queues).toStrictEqual([expect.objectContaining({ bindingName: "QUEUE_INVOICES", filePath: "billing/queues", name: "invoices" })]);
    });

    it("treats a class-A composed worker entry as exporting the declared classes", async () => {
        expect.assertions(3);

        // Regression: every class-A template sets `main: "virtual:lunora/worker"`
        // and ships NO entry file, so the `existsSync(main)` probe used to fall
        // through to "no worker entry" — every declaration was stamped
        // `exported: false`, reconcile filtered them out, and the app deployed
        // green then failed at runtime on a missing binding.
        write("wrangler.jsonc", `{\n    "name": "app",\n    "main": "virtual:lunora/worker",\n    "compatibility_date": "2026-04-07"\n}\n`);
        write("lunora/workflows.ts", WORKFLOWS_TS);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.workflows[0]).toMatchObject({ className: "OrderPipelineWorkflow", exported: true });
        expect(result.durableObjects).toEqual([{ binding: "SHARD", className: "ShardDO" }]);
        expect(result.signals.join(" ")).not.toContain("not exported by the worker entry");
    });

    it("binds only SHARD to the merged LunoraDO when codegen wrote the merge module", async () => {
        expect.assertions(1);

        // Plan 462: the composed entry exports `LunoraDO` in place of the
        // per-role classes, so SCHEDULER and SHARD_REGISTRY must not be bound.
        write("wrangler.jsonc", `{\n    "name": "app",\n    "main": "virtual:lunora/worker",\n    "compatibility_date": "2026-04-07"\n}\n`);
        write("lunora/_generated/durableObjects.ts", "export {};\n");
        write("lunora/_generated/scheduler.ts", 'export { SchedulerDO } from "@lunora/scheduler";\n');
        write("lunora/_generated/shardRegistry.ts", 'export { ShardRegistryDO } from "@lunora/do";\n');

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.durableObjects).toEqual([{ binding: "SHARD", className: "LunoraDO" }]);
    });

    const boundObjects = async (): Promise<Awaited<ReturnType<typeof inferLunoraBindings>>["durableObjects"]> => {
        const result = await inferLunoraBindings({ projectRoot: root });

        return result.durableObjects;
    };

    it("binds ADMIN_REVOCATIONS for a composed app whose codegen wrote the revocation module", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", `{\n    "name": "app",\n    "main": "virtual:lunora/worker",\n    "compatibility_date": "2026-04-07"\n}\n`);
        write("lunora/_generated/adminRevocations.ts", 'export { AdminRevocationDO } from "@lunora/do";\n');

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.durableObjects).toEqual([
            { binding: "SHARD", className: "ShardDO" },
            { binding: "ADMIN_REVOCATIONS", className: "AdminRevocationDO" },
        ]);
    });

    it("binds ADMIN_REVOCATIONS for a hand-written entry that exports the class, and not otherwise", async () => {
        expect.assertions(2);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);

        await expect(boundObjects()).resolves.toEqual([{ binding: "SHARD", className: "ShardDO" }]);

        write("src/server/index.ts", `${ENTRY_SHARD_ONLY}\nexport { AdminRevocationDO } from "@lunora/do";\n`);

        await expect(boundObjects()).resolves.toContainEqual({
            binding: "ADMIN_REVOCATIONS",
            className: "AdminRevocationDO",
        });
    });

    it("hosts the admin revocation store in the merged LunoraDO, binding no class of its own", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", `{\n    "name": "app",\n    "main": "virtual:lunora/worker",\n    "compatibility_date": "2026-04-07"\n}\n`);
        write("lunora/_generated/durableObjects.ts", "export {};\n");
        write("lunora/_generated/adminRevocations.ts", 'export { AdminRevocationDO } from "@lunora/do";\n');

        await expect(boundObjects()).resolves.toEqual([{ binding: "SHARD", className: "LunoraDO" }]);
    });

    it("reports the shard registry's relay secret for an app that binds the registry, merged or not", async () => {
        expect.assertions(3);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).not.toContain("@lunora/do:shardRegistry");

        write("src/server/index.ts", `${ENTRY_SHARD_ONLY}\nexport { ShardRegistryDO } from "@lunora/do";\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/do:shardRegistry");

        // A merged app exports `LunoraDO` and binds no `SHARD_REGISTRY`; the generated module still says it has one.
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/_generated/durableObjects.ts", "export {};\n");
        write("lunora/_generated/shardRegistry.ts", 'export { ShardRegistryDO } from "@lunora/do";\n');

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/do:shardRegistry");
    });

    it("declares no relay secret for a worker that only calls a registry another worker hosts", async () => {
        expect.assertions(1);

        // Such a worker takes the host's RPC over a service binding, so the binding is its capability and no secret is needed.
        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/registry.ts", "export const registry = createDynamicShardRegistry({ namespace: env.SERVICE_REGISTRY });\n");

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).not.toContain("@lunora/do:shardRegistry");
    });

    it("does not make a sharded app a registry host just because codegen wrote the registry module", async () => {
        expect.assertions(1);

        // Codegen writes `shardRegistry.ts` for every `.shardBy()` schema; this entry exports only the shard.
        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/_generated/shardRegistry.ts", 'export { ShardRegistryDO } from "@lunora/do";\n');

        const sources = secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }));

        expect(sources).not.toContain("@lunora/do:shardRegistry");
    });

    it("gives a worker that hosts the registry the host's secret, and not the client's", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", `${ENTRY_SHARD_ONLY}\nexport { ShardRegistryDO } from "@lunora/do";\n`);

        const sources = secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }));

        expect(sources).toContain("@lunora/do:shardRegistry");
    });

    it("reconciles a fresh merged app into a config the validator accepts", async () => {
        expect.assertions(3);

        // End to end, the path `lunora dev` runs: infer → reconcile → validate.
        write("wrangler.jsonc", `{\n    "name": "app",\n    "main": "virtual:lunora/worker",\n    "compatibility_date": "2026-04-07"\n}\n`);
        write("lunora/schema.ts", 'import { defineSchema } from "@lunora/server";\nexport default defineSchema({});\n');
        write("lunora/_generated/durableObjects.ts", "export {};\n");
        write("lunora/_generated/shardRegistry.ts", 'export { ShardRegistryDO } from "@lunora/do";\n');

        reconcileWranglerBindings(root, await inferLunoraBindings({ projectRoot: root }));

        const wrangler = parseJsonc(readFileSync(join(root, "wrangler.jsonc"), "utf8")) as {
            durable_objects?: { bindings?: unknown[] };
            migrations?: { new_sqlite_classes?: string[] }[];
        };

        expect(wrangler.durable_objects?.bindings).toStrictEqual([{ class_name: "LunoraDO", name: "SHARD" }]);
        expect(wrangler.migrations?.flatMap((migration) => migration.new_sqlite_classes ?? [])).toStrictEqual(["LunoraDO"]);
        expect(
            validateWranglerProject({ projectRoot: root }).report.errors.filter((error) => error.includes("LunoraDO") || error.includes("ShardDO")),
        ).toStrictEqual([]);
    });

    it("hints that the merge changed nothing for a hand-written entry without LunoraDO", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/_generated/durableObjects.ts", "export {};\n");

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.signals.join(" ")).toContain("exports no LunoraDO");
    });

    it("collapses a hand-written entry that exports LunoraDO onto one SHARD binding", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write(
            "src/server/index.ts",
            `${ENTRY_SHARD_AND_SCHEDULER}export const LunoraDO = mergeDurableObjects({ shard: ShardDO });\nexport default { fetch() { return new Response("ok"); } };\n`,
        );

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.durableObjects).toEqual([{ binding: "SHARD", className: "LunoraDO" }]);
    });

    it("reports no workflows for a project without lunora/workflows.ts", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.workflows).toEqual([]);
    });

    const AGENTS_TS = `import { defineAgent } from "@lunora/agent";

export const support = defineAgent({ model: "m" });
`;

    it("infers a declared agent as exported via the star re-export", async () => {
        expect.assertions(3);

        write("wrangler.jsonc", WRANGLER);
        write("lunora/agents.ts", AGENTS_TS);
        write(
            "src/server/index.ts",
            `${ENTRY_SHARD_ONLY}
export * from "../../lunora/_generated/agents.js";
`,
        );

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.agents).toHaveLength(1);
        expect(result.agents[0]).toMatchObject({ className: "SupportAgentWorkflow", exported: true });
        expect(result.signals.join(" ")).toContain('agent "support" declared and exported');
    });

    it("infers a declared agent as exported via a named re-export of the AgentWorkflow class", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("lunora/agents.ts", AGENTS_TS);
        write(
            "src/server/index.ts",
            `${ENTRY_SHARD_ONLY}
export { SupportAgentWorkflow } from "../../lunora/_generated/agents.js";
`,
        );

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.agents[0]).toMatchObject({ exported: true });
    });

    it("flags a declared agent the entry does not export", async () => {
        expect.assertions(2);

        write("wrangler.jsonc", WRANGLER);
        write("lunora/agents.ts", AGENTS_TS);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.agents[0]).toMatchObject({ exported: false });
        expect(result.signals.join(" ")).toContain('agent "support" is declared but SupportAgentWorkflow is not exported');
    });

    it("infers the AI binding for a declared agent that never imports @lunora/ai", async () => {
        expect.assertions(2);

        write("wrangler.jsonc", WRANGLER);
        // The startup-light entry: no `@lunora/ai` import, yet a `@cf/...` model runs on `env.AI`.
        write(
            "lunora/agents.ts",
            `import { defineAgent } from "@lunora/agent/core";\n\nexport const support = defineAgent({ model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast" });\n`,
        );
        write("src/server/index.ts", ENTRY_SHARD_ONLY);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesAi).toBe(true);
        expect(result.signals.join(" ")).toContain("or an agent is declared");
    });

    it("reports no agents for a project without lunora/agents.ts", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.agents).toEqual([]);
    });

    it("infers payment from a @lunora/payment import and hints at the provider secrets, without binding a class", async () => {
        expect.assertions(4);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/billing.ts", `import { createPayment } from "@lunora/payment";\nexport const payment = () => createPayment;`);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesPayments).toBe(true);
        // Payment rides the existing ShardDO via ctx.db — no extra DO binding.
        expect(result.durableObjects.map((object) => object.binding)).toEqual(["SHARD"]);
        expect(result.signals.some((signal) => signal.includes("@lunora/payment"))).toBe(true);

        const hint = result.signals.find((signal) => signal.includes("STRIPE_SECRET_KEY"));

        expect(["POLAR_ACCESS_TOKEN", "CREEM_API_KEY", "AUTUMN_SECRET_KEY", "DODO_PAYMENTS_API_KEY"].filter((key) => !hint?.includes(key))).toStrictEqual([]);
    });

    it("reports the imported payment adapter's subpath, so only its secrets are scaffolded (#1022)", async () => {
        expect.assertions(2);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write(
            "lunora/billing.ts",
            `import { createPayment } from "@lunora/payment";\nimport { creem } from "@lunora/payment/creem";\nexport const payment = () => [createPayment, creem];`,
        );

        const packages = secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }));

        expect(packages).toContain("@lunora/payment/creem");
        expect(packages.filter((name) => name.startsWith("@lunora/payment/"))).toStrictEqual(["@lunora/payment/creem"]);
    });

    it("reports the dev payment provider's subpath, so its webhook secret is scaffolded", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/billing.ts", `import { createDevPaymentProvider } from "@lunora/payment/dev";\nexport const dev = createDevPaymentProvider;`);

        const packages = secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }));

        expect(packages.filter((name) => name.startsWith("@lunora/payment/"))).toStrictEqual(["@lunora/payment/dev"]);
    });

    it.each([
        ["an import nothing uses", `import { createCreemAdapter } from "@lunora/payment/creem";\nexport const payment = undefined;`, []],
        [
            "an import used only as a type",
            `import { createCreemAdapter } from "@lunora/payment/creem";\nexport type Adapter = ReturnType<typeof createCreemAdapter>;`,
            [],
        ],
        [
            "an adapter built on a runtime condition",
            `import { createCreemAdapter } from "@lunora/payment/creem";\nexport const payment = (env) => (env.BILLING === "on" ? createCreemAdapter({}) : undefined);`,
            ["@lunora/payment/creem"],
        ],
        ["an import handed on", `import { createCreemAdapter } from "@lunora/payment/creem";\nexport { createCreemAdapter };`, ["@lunora/payment/creem"]],
        ["a type-only export", `import { createCreemAdapter } from "@lunora/payment/creem";\nexport type { createCreemAdapter };`, []],
        ["an export marked as a type", `import { createCreemAdapter } from "@lunora/payment/creem";\nexport { type createCreemAdapter };`, []],
        ["a re-export", `export { createCreemAdapter } from "@lunora/payment/creem";`, ["@lunora/payment/creem"]],
        [
            "a re-export of a type beside an unused import",
            `import { createCreemAdapter } from "@lunora/payment/creem";\nexport { type CreemAdapterOptions } from "@lunora/payment/creem";`,
            [],
        ],
        [
            "an unused import beside a module loaded by a computed name",
            `import { createCreemAdapter } from "@lunora/payment/creem";\nexport const load = (name) => import(name);`,
            ["@lunora/payment/creem"],
        ],
        ["a namespace import", `import * as creem from "@lunora/payment/creem";\nexport const names = [];`, ["@lunora/payment/creem"]],
        ["a lazy import", `export const load = () => import("@lunora/payment/creem");`, ["@lunora/payment/creem"]],
        [
            "a class that extends what the adapter builds",
            `import { createCreemAdapter } from "@lunora/payment/creem";\nexport class Billing extends createCreemAdapter({}) {}`,
            ["@lunora/payment/creem"],
        ],
        [
            "an import whose name only a property and a parameter share",
            `import { createCreemAdapter } from "@lunora/payment/creem";\nexport const build = (registry, createCreemAdapter) => [registry.createCreemAdapter, createCreemAdapter()];`,
            [],
        ],
    ])("reports a payment adapter's secrets for %s only when a provider may be built", async (_label, code, expected) => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/billing.ts", code);

        const packages = secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }));

        expect(packages.filter((name) => name.startsWith("@lunora/payment/"))).toStrictEqual(expected);
    });

    it("still reports an adapter one file leaves unused and another, outside the scanned directories, builds", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER.replace("src/server/index.ts", "worker.ts"));
        write("worker.ts", `import { createCreemAdapter } from "@lunora/payment/creem";\n${ENTRY_SHARD_ONLY}\nexport const payment = createCreemAdapter({});`);
        write("lunora/billing.ts", `import { createCreemAdapter } from "@lunora/payment/creem";\nexport const unused = 1;`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/payment/creem");
    });

    it.each([
        ["a helper", `import { createCreemAdapter } from "@lunora/payment/creem";\nexport const payment = createCreemAdapter({});`],
        ["a barrel", `export { createCreemAdapter } from "@lunora/payment/creem";`],
    ])("still reports an adapter a scanned file leaves unused and reaches through %s outside the scanned directories", async (_label, code) => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("server/payment.ts", code);
        write("lunora/billing.ts", `import { createCreemAdapter } from "@lunora/payment/creem";\nexport * from "../server/payment";`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/payment/creem");
    });

    it.each([
        ["only a framework route", "app/api/billing/route.ts", ["@lunora/payment/creem"]],
        ["only a module a component imports", "lib/billing.ts", ["@lunora/payment/creem"]],
        ["only a test", "lunora/billing.test.ts", []],
    ])("reports a payment adapter's secrets when %s builds it", async (_label, path, expected) => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("pages/pricing.vue", `<script setup lang="ts">\nimport "../lib/billing";\n</script>`);
        write("lib/billing.ts", "export const price = 1;");
        write(path, `import { createCreemAdapter } from "@lunora/payment/creem";\nexport const payment = createCreemAdapter({});`);

        const packages = secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }));

        expect(packages.filter((name) => name.startsWith("@lunora/payment/"))).toStrictEqual(expected);
    });

    // Root reads every directory, whatever its mode.
    it.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
        "fails on a source directory it cannot read, rather than leaving its code out",
        async () => {
            expect.assertions(1);

            write("wrangler.jsonc", WRANGLER);
            write("src/server/index.ts", ENTRY_SHARD_ONLY);
            write("lunora/billing/adapter.ts", `import { createCreemAdapter } from "@lunora/payment/creem";\nexport const payment = createCreemAdapter({});`);
            chmodSync(join(root, "lunora/billing"), 0o000);

            try {
                await expect(inferLunoraBindings({ projectRoot: root })).rejects.toThrow("EACCES");
            } finally {
                chmodSync(join(root, "lunora/billing"), 0o755);
            }
        },
    );

    describe("the Resend key of an app that sends mail", () => {
        const WRANGLER_WITH_EMAIL = JSON.stringify({
            compatibility_date: "2026-04-07",
            env: { production: { name: "app-production" } },
            main: "src/server/index.ts",
            name: "app",
            send_email: [{ name: "SEND_EMAIL" }],
        });
        // The form `lunora add mail` and `lunora add auth` scaffold.
        const GUARDED = `import { env as workerEnv } from "cloudflare:workers";
import { createMailerFromEnv } from "@lunora/mail";
// Delivers through RESEND_API_KEY without the binding.
const env = workerEnv as CloudflareBindings;
const cloudflareSend = async (from: string, to: string, raw: string): Promise<void> => {};
export const mailer = () => createMailerFromEnv(env, env["SEND_EMAIL"] === undefined ? {} : { cloudflareSend });
`;
        const needsResend = async (options: { environment?: string; target?: string } = {}): Promise<boolean> =>
            secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root, ...options })).includes("@lunora/mail");

        beforeEach(() => {
            write("wrangler.jsonc", WRANGLER_WITH_EMAIL);
            write("src/server/index.ts", ENTRY_SHARD_ONLY);
        });

        it("is not needed when every mailer sends through a configured send_email binding", async () => {
            expect.assertions(3);

            write("lunora/mail.ts", GUARDED);

            const result = await inferLunoraBindings({ projectRoot: root });

            expect(result.usesMail).toBe(true);
            expect(secretSourcesFromBindings(result)).not.toContain("@lunora/mail");
            expect(result.signals.some((signal) => signal.includes("RESEND_API_KEY"))).toBe(false);
        });

        it.each([
            "registry/mail/mail.ts",
            "registry/auth/index.ts",
            "registry/auth-otp/otp.ts",
            "registry/auth-magic-link/magic-link.ts",
            "templates/saas/lunora/auth/index.ts",
        ])("is not needed for the mailer %s scaffolds", async (scaffold) => {
            expect.assertions(1);

            write("node_modules/better-auth/package.json", JSON.stringify({ exports: { "./api": "./api.js" }, name: "better-auth" }));
            write("node_modules/better-auth/api.js", "");
            // What the saas template imports from beside its `auth` folder.
            write("seats.ts", "export const INVITATION_EXPIRES_SECONDS = 1;");
            write("lunora/mail.ts", readFileSync(join(__dirname, "../../..", scaffold), "utf8"));

            await expect(needsResend()).resolves.toBe(false);
        });

        it("is needed in a wrangler environment that has no send_email binding, which none inherits", async () => {
            expect.assertions(1);

            write("lunora/mail.ts", GUARDED);

            await expect(needsResend({ environment: "production" })).resolves.toBe(true);
        });

        it("is needed on a target without send_email bindings", async () => {
            expect.assertions(1);

            write("lunora/mail.ts", GUARDED);

            await expect(needsResend({ target: "node" })).resolves.toBe(true);
        });

        it("is needed when the configured binding is not the one the code checks", async () => {
            expect.assertions(1);

            write("wrangler.jsonc", WRANGLER_WITH_EMAIL.replace("SEND_EMAIL", "OTHER"));
            write("lunora/mail.ts", GUARDED);

            await expect(needsResend()).resolves.toBe(true);
        });

        it.each([
            ["is not", `createMailerFromEnv(env, { cloudflareSend })`, false],
            ["is not", `createMailerFromEnv(env, { ...(env.SEND_EMAIL ? { cloudflareSend } : {}), queue: env.MAIL_QUEUE })`, false],
            ["is not", `createMailerFromEnv(env, !env.SEND_EMAIL ? undefined : { cloudflareSend: () => {} })`, false],
            ["is not", `createMailerFromEnv(env, undefined !== env.SEND_EMAIL ? { cloudflareSend } : {})`, false],
            ["is", `createMailerFromEnv(env, undefined === env.SEND_EMAIL ? { cloudflareSend } : {})`, true],
            ["is", `((undefined) => createMailerFromEnv(env, undefined !== env.SEND_EMAIL ? { cloudflareSend } : {}))(1)`, true],
            ["is", `((env) => createMailerFromEnv(env, env.SEND_EMAIL ? { cloudflareSend } : {}))({})`, true],
            ["is", `createMailerFromEnv(env, process.env.SEND_EMAIL ? { cloudflareSend } : {})`, true],
            ["is", `((undefined) => createMailerFromEnv(env, env.SEND_EMAIL === undefined ? {} : { cloudflareSend }))(env.SEND_EMAIL)`, true],
            ["is", `createMailerFromEnv(env)`, true],
            ["is", `createMailerFromEnv(env, {})`, true],
            ["is", `createMailerFromEnv(env, env.SEND_EMAIL ? {} : { cloudflareSend })`, true],
            ["is", `createMailerFromEnv(env, env.MODE === "x" ? { cloudflareSend } : { cloudflareSend })`, true],
            ["is", `createMailerFromEnv(env, { cloudflareSend, ...options() })`, true],
            ["is", `createMailerFromEnv(env, { cloudflareSend, ...{ cloudflareSend: undefined } })`, true],
            ["is", `createMailerFromEnv(env, { cloudflareSend: maybe })`, true],
            ["is", `createMailerFromEnv(env, { cloudflareSend, [key]: undefined })`, true],
            ["is", `[createMailerFromEnv(env, { cloudflareSend }), createMailerFromEnv(env)]`, true],
            ["is", `[createMailerFromEnv(env, { cloudflareSend }), createMailerFromEnv]`, true],
            ["is", `[createMailerFromEnv(env, { cloudflareSend }), env.RESEND_API_KEY]`, true],
            ["is", `[createMailerFromEnv(env, { cloudflareSend }), import("@lunora/mail")]`, true],
            ["is", `[createMailerFromEnv(env, { cloudflareSend }), createResendTransport(env.MAIL_KEY, "a@b.c")]`, true],
            ["is", `[createMailerFromEnv(env, { cloudflareSend }), createMailer({ apiKey: env.MAIL_KEY, from: "a@b.c" })]`, true],
        ])("%s needed for %s", async (_label, expression, expected) => {
            expect.assertions(1);

            const names = ["createMailer", "createMailerFromEnv", "createResendTransport"].filter((name) => expression.includes(`${name}(`));

            write(
                "lunora/mail.ts",
                `import { env } from "cloudflare:workers";
import { ${names.join(", ")} } from "@lunora/mail";
const cloudflareSend = async () => {};
declare const key: string;
declare const maybe: undefined | typeof cloudflareSend;
declare const options: () => object;
export const mailer = () => ${expression};
`,
            );

            await expect(needsResend()).resolves.toBe(expected);
        });

        it.each([
            ["is not", "", false],
            ["is not", "void cloudflareSend();", false],
            ["is", "cloudflareSend = undefined;", true],
            ["is", "({ cloudflareSend } = options());", true],
            ["is", "for (cloudflareSend of [undefined]);", true],
        ])("%s needed for a sender declared as a function, followed by %j", async (_label, statement, expected) => {
            expect.assertions(1);

            write(
                "lunora/mail.ts",
                `import { env } from "cloudflare:workers";
import { createMailerFromEnv } from "@lunora/mail";
declare const options: () => any;
async function cloudflareSend() {}
${statement}
export const mailer = () => createMailerFromEnv(env, { cloudflareSend });
`,
            );

            await expect(needsResend()).resolves.toBe(expected);
        });

        it("is needed when a module the worker entry reaches outside the scanned directories builds a Resend mailer", async () => {
            expect.assertions(1);

            write("wrangler.jsonc", WRANGLER_WITH_EMAIL.replace("src/server/index.ts", "worker.ts"));
            write("worker.ts", `import "./server/mail";\n${ENTRY_SHARD_ONLY}`);
            write("server/mail.ts", `import { createMailerFromEnv } from "@lunora/mail";\nexport const mailer = (env) => createMailerFromEnv(env);`);
            write("lunora/mail.ts", GUARDED);

            await expect(needsResend()).resolves.toBe(true);
        });

        it("is needed when a scanned module imports a Resend mailer from outside the scanned directories", async () => {
            expect.assertions(1);

            write("server/mail.ts", `import { createMailerFromEnv } from "@lunora/mail";\nexport const mailer = (env) => createMailerFromEnv(env);`);
            write("lunora/mail.ts", `import "../server/mail";\n${GUARDED}`);

            await expect(needsResend()).resolves.toBe(true);
        });

        it("is needed when a module imports another package of the workspace, which may build its own mailer", async () => {
            expect.assertions(2);

            write("lunora/mail.ts", GUARDED);
            write("packages/emails/package.json", JSON.stringify({ exports: "./index.ts", name: "@acme/emails" }));
            write("packages/emails/index.ts", "export const send = 1;");

            await expect(needsResend()).resolves.toBe(false);

            write("lunora/mail.ts", `import "@acme/emails";\n${GUARDED}`);
            mkdirSync(join(root, "node_modules/@acme"), { recursive: true });
            symlinkSync(join(root, "packages/emails"), join(root, "node_modules/@acme/emails"), "junction");

            await expect(needsResend()).resolves.toBe(true);
        });

        it.each([
            ["is", { "@lunora/mail": "*" }, true],
            ["is not", { react: "*" }, false],
        ])("%s needed when a module imports an installed package that depends on %j", async (_label, dependencies, expected) => {
            expect.assertions(1);

            write("lunora/mail.ts", `import "acme-emails";\n${GUARDED}`);
            write("node_modules/acme-emails/package.json", JSON.stringify({ dependencies, main: "./index.js", name: "acme-emails" }));
            write("node_modules/acme-emails/index.js", "");

            await expect(needsResend()).resolves.toBe(expected);
        });

        it.each([
            ["is", { "@lunora/mail": "*" }, true],
            ["is not", { "acme-emails": "*", "acme-missing": "*" }, false],
        ])("%s needed when an installed package depends on one that depends on %j", async (_label, dependencies, expected) => {
            expect.assertions(1);

            write("lunora/mail.ts", `import "acme-emails";\n${GUARDED}`);
            write("node_modules/acme-emails/package.json", JSON.stringify({ dependencies: { "acme-sender": "*" }, main: "./index.js", name: "acme-emails" }));
            write("node_modules/acme-emails/index.js", "");
            // As pnpm lays it out: the link's target has the dependencies beside it, not above the app.
            write("store/acme-sender/node_modules/acme-sender/package.json", JSON.stringify({ dependencies: { "acme-core": "*" }, name: "acme-sender" }));
            write("store/acme-sender/node_modules/acme-core/package.json", JSON.stringify({ dependencies, name: "acme-core" }));
            symlinkSync(join(root, "store/acme-sender/node_modules/acme-sender"), join(root, "node_modules/acme-sender"), "junction");

            await expect(needsResend()).resolves.toBe(expected);
        });

        it.each([
            ["is not", { dependencies: { "acme-emails": "^1.0.0" } }, "acme-emails/send", false],
            ["is not", { devDependencies: { "@acme/emails": "catalog:web" } }, "@acme/emails", false],
            ["is", { dependencies: { "acme-other": "^1.0.0" } }, "acme-emails", true],
            ["is", { dependencies: { "acme-emails": "workspace:*" } }, "acme-emails", true],
            ["is", { dependencies: { "acme-emails": "npm:@lunora/mail@*" } }, "acme-emails", true],
            ["is", { dependencies: { "acme-emails": "github:acme/emails" } }, "acme-emails", true],
            ["is", { dependencies: { "acme-emails": "acme/emails" } }, "acme-emails", true],
        ])("%s needed with %j when a module imports %s, which is not installed", async (_label, manifest, specifier, expected) => {
            expect.assertions(1);

            write("package.json", JSON.stringify(manifest));
            write("lunora/mail.ts", `import "${specifier}";\n${GUARDED}`);

            await expect(needsResend()).resolves.toBe(expected);
        });

        it.each([
            ["is", { "@lunora/mail": "*" }, true],
            ["is not", {}, false],
        ])("%s needed when a module imports a path its package does not have, and the package depends on %j", async (_label, dependencies, expected) => {
            expect.assertions(1);

            write("package.json", JSON.stringify({ dependencies: { "acme-emails": "^1.0.0" } }));
            write("node_modules/acme-emails/package.json", JSON.stringify({ dependencies, name: "acme-emails" }));
            write("lunora/mail.ts", `import "acme-emails/generated";\n${GUARDED}`);

            await expect(needsResend()).resolves.toBe(expected);
        });

        it("is needed when an installed package depends on the mail package under an npm alias", async () => {
            expect.assertions(1);

            write("lunora/mail.ts", `import "acme-emails";\n${GUARDED}`);
            write(
                "node_modules/acme-emails/package.json",
                JSON.stringify({ dependencies: { mailer: "npm:@lunora/mail@*" }, main: "./index.js", name: "acme-emails" }),
            );
            write("node_modules/acme-emails/index.js", "");
            write("node_modules/mailer/package.json", JSON.stringify({ name: "@lunora/mail" }));

            await expect(needsResend()).resolves.toBe(true);
        });

        it.each(["(name) => import('../mailers/' + name)", "(name) => require(name)", "() => import.meta.glob('../mailers/*.ts')"])(
            "is needed when a module loads others by a name it does not spell out (%s)",
            async (load) => {
                expect.assertions(1);

                write("lunora/mail.ts", `${GUARDED}export const load = ${load};\n`);

                await expect(needsResend()).resolves.toBe(true);
            },
        );

        it.each([
            ["is", "app/api/send/route.ts", true],
            ["is", "pages/api/send.ts", true],
            ["is", "plugins/mail.ts", true],
            ["is", "server/api/send.post.ts", true],
            ["is", "middleware.ts", true],
            ["is", "proxy.js", true],
            ["is", "instrumentation.ts", true],
            ["is", "app.vue", true],
            ["is", "pages/contact.vue", true],
            ["is", "src/pages/contact.astro", true],
            ["is not", "app/api/send/route.test.ts", false],
            ["is not", "server/__tests__/send.ts", false],
            ["is not", "lunora/mail.spec.ts", false],
            ["is not", "scripts/send.ts", false],
            ["is not", "vite.config.ts", false],
        ])("%s needed when only %s, which nothing imports, builds a Resend mailer", async (_label, path, expected) => {
            expect.assertions(1);

            write("lunora/mail.ts", GUARDED);
            write(path, `import { createMailer } from "@lunora/mail";\nexport const mailer = (apiKey) => createMailer({ apiKey, from: "a@b.c" });\n`);

            await expect(needsResend()).resolves.toBe(expected);
        });

        it.each([
            ["is", "src/pages/contact.astro", '---\nimport { mailer } from "../../lib/email";\n---\n<p>hi</p>', true],
            ["is", "pages/contact.vue", '<script setup lang="ts" generic="T extends Array<string>">\nimport { mailer } from "../lib/email";\n</script>', true],
            ["is", "pages/contact.vue", '<script setup>import Form from "@/lib/Form.svelte";</script>', true],
            // HTML ends a script at such a tag too.
            ["is", "pages/contact.vue", '<script setup>import Form from "@/lib/Form.svelte";</script\t\n bar>', true],
            // A longer tag name in a string is not the script's end.
            ["is", "pages/contact.vue", '<script setup>const tag = "</script-example>";\nimport Form from "@/lib/Form.svelte";</script>', true],
            ["is", "pages/contact.vue", '<script setup>import Form from "@/lib/Missing.vue";</script>', true],
            ["is not", "pages/contact.vue", '<script setup>import Plain from "@/lib/Plain.vue";</script>', false],
            ["is not", "src/pages/contact.astro", '---\nimport { getCollection } from "astro:content";\n---\n<p>hi</p>', false],
        ])("%s needed when only %s, which holds %j, leads to a Resend mailer", async (_label, path, code, expected) => {
            expect.assertions(1);

            write("tsconfig.json", JSON.stringify({ compilerOptions: { paths: { "@/*": ["./*"] } } }));
            write("lib/email.ts", `import { createMailerFromEnv } from "@lunora/mail";\nexport const mailer = (env) => createMailerFromEnv(env);`);
            write("lib/Form.svelte", `<script>import { mailer } from "./email";</script>`);
            write("lib/Plain.vue", "<template><p>hi</p></template>");
            write("lunora/mail.ts", GUARDED);
            write(path, code);

            await expect(needsResend()).resolves.toBe(expected);
        });

        it("is needed when only a framework route sends mail, and no send_email binding exists", async () => {
            expect.assertions(1);

            write("wrangler.jsonc", WRANGLER);
            write("app/api/send/route.ts", `import { createMailerFromEnv } from "@lunora/mail";\nexport const mailer = (env) => createMailerFromEnv(env);`);

            await expect(needsResend()).resolves.toBe(true);
        });

        it.each(["...[env, {}], { cloudflareSend }", "...[env], { cloudflareSend }", "env, ...[{}], { cloudflareSend }"])(
            "is needed when a spread hides which argument holds the options (%s)",
            async (parameters) => {
                expect.assertions(1);

                write(
                    "lunora/mail.ts",
                    `import { env } from "cloudflare:workers";\nimport { createMailerFromEnv } from "@lunora/mail";\nconst cloudflareSend = async () => {};\nexport const mailer = () => createMailerFromEnv(${parameters});\n`,
                );

                await expect(needsResend()).resolves.toBe(true);
            },
        );

        it("is not needed for an app that itself sits below a __tests__ folder", async () => {
            expect.assertions(1);

            const projectRoot = join(root, "__tests__/app");

            write("__tests__/app/wrangler.jsonc", WRANGLER_WITH_EMAIL);
            write("__tests__/app/src/server/index.ts", ENTRY_SHARD_ONLY);
            write("__tests__/app/lunora/mail.ts", GUARDED);

            expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot }))).not.toContain("@lunora/mail");
        });

        it("is not needed because of a component that does not name the mail package", async () => {
            expect.assertions(1);

            write("lunora/mail.ts", GUARDED);
            write("app.vue", `<script setup>import { useQuery } from "@lunora/vue";</script>`);
            write("src/widgets/node_modules/acme/Form.vue", `<script setup>import { createMailer } from "@lunora/mail";</script>`);

            await expect(needsResend()).resolves.toBe(false);
        });

        it.each([
            ["is", "import mailers = require", true],
            ["is not", "import type mailers = require", false],
        ])("%s needed when a module reaches a Resend mailer through `%s`", async (_label, load, expected) => {
            expect.assertions(1);

            write(
                "lib/mailers.ts",
                `import { createMailer } from "@lunora/mail";\nexport const mailer = (apiKey: string) => createMailer({ apiKey, from: "a@b.c" });\n`,
            );
            write("lunora/mail.ts", `${load}("../lib/mailers");\n${GUARDED}export type Mailers = typeof mailers;\n`);

            await expect(needsResend()).resolves.toBe(expected);
        });

        it.each([
            ["is", "../lib/Form.svelte", true],
            ["is", "../app/missing", true],
            ["is not", "../app/welcome.html?raw", false],
            ["is not", "./_generated/server", false],
        ])("%s needed when a module imports %s, which no file it can read resolves", async (_label, specifier, expected) => {
            expect.assertions(1);

            write("lib/Form.svelte", `<script>import { createMailer } from "@lunora/mail";</script>`);
            write("app/welcome.html", "<p>hi</p>");
            write("lunora/mail.ts", `import "${specifier}";\n${GUARDED}`);

            await expect(needsResend()).resolves.toBe(expected);
        });

        it("is not needed when the factory that takes the key is imported only for its type", async () => {
            expect.assertions(1);

            write("lunora/mail.ts", `import { createMailer } from "@lunora/mail";\n${GUARDED}export type Mailer = ReturnType<typeof createMailer>;\n`);

            await expect(needsResend()).resolves.toBe(false);
        });

        it.each(["delete env.SEND_EMAIL;", "env.SEND_EMAIL = undefined;", "Object.assign(env, { SEND_EMAIL: undefined });"])(
            "is needed when the app changes the binding through a name for the imported env (%s)",
            async (change) => {
                expect.assertions(1);

                write("lunora/mail.ts", `${GUARDED}${change}\n`);

                await expect(needsResend()).resolves.toBe(true);
            },
        );

        it("reads the source config when the built copy is for another environment", async () => {
            expect.assertions(2);

            write("lunora/mail.ts", GUARDED);
            write(".wrangler/deploy/config.json", JSON.stringify({ configPath: "../../dist/wrangler.json" }));
            write("dist/wrangler.json", JSON.stringify({ definedEnvironments: ["production"], name: "app-production", targetEnvironment: "production" }));

            await expect(needsResend()).resolves.toBe(false);
            await expect(needsResend({ environment: "production" })).resolves.toBe(true);
        });

        it.each([
            ["is", "@/server/mail", true],
            ["is", "@app/mail", true],
            ["is", "$lib/mail", true],
            ["is not", "@/styles/app.css?url", false],
            ["is not", "node:crypto", false],
            ["is not", "$app/environment", false],
        ])("%s needed when a module imports %s through an alias no tsconfig maps", async (_label, specifier, expected) => {
            expect.assertions(1);

            write("lunora/mail.ts", `import "${specifier}";\n${GUARDED}`);

            await expect(needsResend()).resolves.toBe(expected);
        });
    });

    it("does not infer payment for a project that does not import @lunora/payment", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesPayments).toBe(false);
    });

    // Cloudflare-coverage capability arms (plans 027/028/031/032/035/036).
    // Each maps an `@lunora/*` import to a capability flag + signal. Hint
    // bindings (kv/hyperdrive) emit a `hint:` signal; self-describing bindings
    // (browser/images/analytics) emit a plain provisioning signal. Pipelines is
    // NOT import-driven (it ships from @lunora/bindings/pipelines, reached via
    // ctx.pipelines) and is covered by its own test below.
    it.each([
        ["@lunora/bindings/kv", "usesKv", /kv_namespaces \(@lunora\/bindings\/kv/u],
        ["@lunora/hyperdrive", "usesHyperdrive", /hyperdrive \(@lunora\/hyperdrive/u],
        ["@lunora/browser", "usesBrowser", /browser \(@lunora\/browser/u],
        ["@lunora/bindings/images", "usesImages", /images \(@lunora\/bindings\/images/u],
        ["@lunora/bindings/analytics", "usesAnalytics", /analytics_engine_datasets/u],
        ["@lunora/x402/charge", "usesX402Charge", /hint: @lunora\/x402\/charge/u],
        ["@lunora/x402/pay", "usesX402", /hint: @lunora\/x402\/pay/u],
    ] as const)("infers %s usage and emits the expected signal", async (source, flag, signalRe) => {
        expect.assertions(2);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/feature.ts", `import { thing } from "${source}";\nexport const handler = () => thing;`);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result[flag]).toBe(true);
        expect(result.signals.join(" ")).toMatch(signalRe);
    });

    // The CIMD transport has no binding, so no signal either: the flag it needs is
    // `lunora doctor`'s to check, against the wrangler config inference never reads.
    it.each([
        ["a static import", `import workersCimdFetch from "@lunora/auth/cimd/workers";\nexport const transport = workersCimdFetch;`],
        ["a dynamic import()", `export const transport = async () => (await import("@lunora/auth/cimd/workers")).default();`],
        // Unparseable mid-edit file: inference falls back to the regex sweep.
        ["a dynamic import() in a file the lexer rejects", `export const transport = async () => (await import("@lunora/auth/cimd/workers")).default(;`],
    ] as const)("infers usesCimdWorkers from %s without emitting a signal", async (_label, code) => {
        expect.assertions(2);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/auth.ts", code);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesCimdWorkers).toBe(true);
        expect(result.signals.join(" ")).not.toContain("cimd");
    });

    it("leaves every Cloudflare-coverage flag false for a project importing none of them", async () => {
        expect.assertions(6);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesKv).toBe(false);
        expect(result.usesHyperdrive).toBe(false);
        expect(result.usesPipelines).toBe(false);
        expect(result.usesBrowser).toBe(false);
        expect(result.usesImages).toBe(false);
        expect(result.usesAnalytics).toBe(false);
    });

    it("provisions BROWSER from a sandbox browserTool import even without a direct @lunora/browser import", async () => {
        expect.assertions(2);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        // The batteries-included browserTool drives ctx.browser inside the sandbox
        // dispatcher, so importing it must provision the BROWSER binding.
        write("lunora/agents.ts", `import { browserTool } from "@lunora/agent/sandbox";\nexport const t = browserTool();`);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesBrowser).toBe(true);
        expect(result.signals.join(" ")).toMatch(/browser \(@lunora\/browser/u);
    });

    it("provisions BROWSER from a browserTool re-exported by the @lunora/agent main entry", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        // The documented import is from the package root (index.ts re-exports it),
        // so this must provision BROWSER too — not only the /sandbox subpath.
        write("lunora/agents.ts", `import { browserTool, defineAgent } from "@lunora/agent";\nexport const t = browserTool();`);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesBrowser).toBe(true);
    });

    it("provisions LOADER from a jsCodeTool import in lunora/, and not from src/ or a type-only import", async () => {
        expect.assertions(4);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("src/agents.ts", `import { jsCodeTool } from "@lunora/agent";\nexport const t = jsCodeTool();`);
        write("lunora/agents.ts", `import type { jsCodeTool } from "@lunora/agent";\nexport const t = 1;`);

        await expect(inferLunoraBindings({ projectRoot: root })).resolves.toMatchObject({ usesBrowser: false, usesWorkerLoader: false });

        write("lunora/agents.ts", `import { defineAgent, jsCodeTool } from "@lunora/agent";\nexport const t = jsCodeTool();`);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesWorkerLoader).toBe(true);
        expect(result.usesBrowser).toBe(false);
        expect(result.signals.join(" ")).toMatch(/worker_loaders \(jsCodeTool/u);
    });

    it("does not provision BROWSER for a sandbox containerTool-only import", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/agents.ts", `import { containerTool } from "@lunora/agent/sandbox";\nexport const t = containerTool("worker");`);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesBrowser).toBe(false);
    });

    it("does not provision BROWSER for a type-only browserTool import", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        // A type-only import wires nothing at runtime, so it must not provision a
        // binding — mirroring codegen's `declaration.isTypeOnly()` exclusion.
        write("lunora/agents.ts", `import type { browserTool } from "@lunora/agent/sandbox";\nexport const t = 1;`);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesBrowser).toBe(false);
    });

    it("does not provision BROWSER for a specifier-level `{ type browserTool }` import (CONFIG-01)", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        // The declaration itself is a VALUE import (containerTool rides along as a
        // real value), but `browserTool` specifically is marked `type` — it compiles
        // away, so it must not provision BROWSER. The OLD regex matched `browserTool`
        // anywhere in the brace list regardless of a per-specifier `type` prefix.
        write("lunora/agents.ts", `import { containerTool, type browserTool } from "@lunora/agent/sandbox";\nexport const t = containerTool("worker");`);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesBrowser).toBe(false);
    });

    it("does not provision BROWSER for a browserTool import inside a comment (CONFIG-01)", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        // The OLD detector was a blind whole-file regex sweep, so a commented-out
        // import (never a real declaration) still matched.
        write("lunora/agents.ts", '// import { browserTool } from "@lunora/agent/sandbox";\nexport const t = 1;');

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesBrowser).toBe(false);
    });

    it("does not provision BROWSER for a browserTool import outside lunora/ (src/-only) (CONFIG-01)", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        // discover/sandbox.ts (codegen) only ever scans `lunora/` — a `src/`-only
        // import never registers the sandbox:invoke dispatcher, so config must not
        // provision BROWSER for it either (config previously also scanned `src/`).
        write("src/tools.ts", `import { browserTool } from "@lunora/agent/sandbox";\nexport const t = browserTool();`);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesBrowser).toBe(false);
    });

    describe("agreement with discover/sandbox.ts (CONFIG-01 shared fixture matrix)", () => {
        /**
         * Feed the SAME `lunora/agents.ts` source through both browserTool
         * detectors — codegen's AST-based `discoverSandboxUsage` and config's
         * lexer-based `inferLunoraBindings` — and assert they agree. This is the
         * drift guard: a fix applied to one detector without the other would
         * fail here.
         */
        const agree = async (source: string): Promise<{ codegen: boolean; config: boolean }> => {
            write("wrangler.jsonc", WRANGLER);
            write("src/server/index.ts", ENTRY_SHARD_ONLY);
            write("lunora/agents.ts", source);

            const project = new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: false });
            const codegenResult = discoverSandboxUsage(project, join(root, "lunora"));
            const configResult = await inferLunoraBindings({ projectRoot: root });

            return { codegen: codegenResult.usesSandboxBrowser, config: configResult.usesBrowser };
        };

        it("agree: value import (main entry)", async () => {
            expect.assertions(1);

            const result = await agree(`import { browserTool } from "@lunora/agent";\nexport const t = browserTool();`);

            expect(result).toStrictEqual({ codegen: true, config: true });
        });

        it("agree: value import (/sandbox subpath)", async () => {
            expect.assertions(1);

            const result = await agree(`import { browserTool } from "@lunora/agent/sandbox";\nexport const t = browserTool();`);

            expect(result).toStrictEqual({ codegen: true, config: true });
        });

        it("agree: whole-declaration type-only import", async () => {
            expect.assertions(1);

            const result = await agree(`import type { browserTool } from "@lunora/agent/sandbox";\nexport const t = 1;`);

            expect(result).toStrictEqual({ codegen: false, config: false });
        });

        it("agree: specifier-level `{ type browserTool }` import", async () => {
            expect.assertions(1);

            const result = await agree(`import { containerTool, type browserTool } from "@lunora/agent/sandbox";\nexport const t = containerTool("worker");`);

            expect(result).toStrictEqual({ codegen: false, config: false });
        });

        it("agree: commented-out import", async () => {
            expect.assertions(1);

            const result = await agree('// import { browserTool } from "@lunora/agent/sandbox";\nexport const t = 1;');

            expect(result).toStrictEqual({ codegen: false, config: false });
        });
    });

    it("infers pipelines from a ctx.pipelines access and emits the hint signal", async () => {
        expect.assertions(2);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        // Pipelines ships from @lunora/bindings/pipelines but is codegen-wired onto
        // ActionCtx; the binding hint keys off the `ctx.pipelines` read, not the import.
        write("lunora/ingest.ts", `import { createPipelines } from "@lunora/bindings/pipelines";\nexport const handler = (ctx) => ctx.pipelines.send([]);`);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesPipelines).toBe(true);
        expect(result.signals.some((signal) => signal.includes("wrangler pipelines create"))).toBe(true);
    });

    it("does not infer a ctx-access capability from a mention inside a comment or a string", async () => {
        expect.assertions(3);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write(
            "lunora/notes.ts",
            `// TODO: move this to ctx.pipelines.send(...)\n// ctx.aiSearch.get("docs") once the index exists\nexport const label = "see ctx.r2sql.query() for reports";`,
        );

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesPipelines).toBe(false);
        expect(result.usesR2sql).toBe(false);
        // A comment must not auto-write `ai_search_namespaces` into wrangler.jsonc.
        expect(result.usesAiSearch).toBe(false);
    });

    it("infers a ctx-access capability from a destructured read off ctx", async () => {
        expect.assertions(3);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/ingest.ts", `export const handler = async (ctx) => {\n    const { pipelines } = ctx;\n    await pipelines.send([]);\n};`);
        write("lunora/reports.ts", `export const report = async ({ ctx: { r2sql } }) => r2sql.query("select 1");`);
        write(
            "lunora/search.ts",
            `export const ask = async ({ ctx }) => {\n    const { aiSearch } = ctx;\n    return aiSearch.get("docs").search({ query: "q" });\n};`,
        );

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesPipelines).toBe(true);
        expect(result.usesR2sql).toBe(true);
        expect(result.usesAiSearch).toBe(true);
    });

    it("ignores a capability import whose every specifier is type-only", async () => {
        expect.assertions(3);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write(
            "lunora/types.ts",
            `import type { Kv } from "@lunora/bindings/kv";\nimport { type AnalyticsClient, type AnalyticsEngineDatasetLike } from "@lunora/bindings/analytics";\nexport type T = [Kv, AnalyticsClient, AnalyticsEngineDatasetLike];`,
        );
        write("lunora/images.ts", `import { createImages, type Images } from "@lunora/bindings/images";\nexport const make = (): Images => createImages();`);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesKv).toBe(false);
        expect(result.usesAnalytics).toBe(false);
        // One value specifier beside a type one is a real import.
        expect(result.usesImages).toBe(true);
    });

    // A handler reading a codegen-wired helper with no import gets the helper
    // wired by codegen, so inference must add or hint its binding too — before,
    // only the pipelines/r2sql/aiSearch/artifacts rows read `ctx`, and the rest
    // built green and threw on first use.
    it.each([
        ["kv", "usesKv", /kv_namespaces \(@lunora\/bindings\/kv/u],
        ["images", "usesImages", /images \(@lunora\/bindings\/images/u],
        ["analytics", "usesAnalytics", /analytics_engine_datasets/u],
        ["browser", "usesBrowser", /browser \(@lunora\/browser/u],
        ["sql", "usesHyperdrive", /hyperdrive \(@lunora\/hyperdrive/u],
    ] as const)("infers a bare ctx.%s read with no import", async (property, flag, signalRe) => {
        expect.assertions(2);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/handler.ts", `export const handler = async ({ ctx }) => ctx.${property};`);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result[flag]).toBe(true);
        expect(result.signals.join(" ")).toMatch(signalRe);
    });

    // Codegen probes `lunora/` only, so only a read there gets a helper wired. A
    // hand-written Durable Object in `src/` reads its OWN `ctx.storage` (the
    // `DurableObjectState`) — that must not hint an R2 bucket.
    it("counts ctx reads under lunora/ only, never a src/ Durable Object's own ctx", async () => {
        expect.assertions(2);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("src/server/counter-do.ts", `export class CounterDO {\n    constructor(ctx) {\n        this.sql = ctx.storage.sql;\n    }\n}`);

        const fromSource = await inferLunoraBindings({ projectRoot: root });

        write("lunora/upload.ts", `export const upload = async ({ ctx }) => ctx.storage.upload("a", new Blob());`);

        const fromLunora = await inferLunoraBindings({ projectRoot: root });

        expect(fromSource.usesStorage).toBe(false);
        expect(fromLunora.usesStorage).toBe(true);
    });

    describe("agreement with codegen's discoverFeatureUsage over every capability row", () => {
        /**
         * Config's flag for each codegen capability it reports. Every row of
         * codegen's table must be either here or in {@link CODEGEN_ONLY}, so a
         * row added there fails this suite until someone decides what config
         * infers from it.
         */
        const FLAG_FOR: Readonly<Record<string, keyof InferredBindings>> = {
            ai: "usesAi",
            aiSearch: "usesAiSearch",
            analytics: "usesAnalytics",
            analyticsSql: "usesAnalyticsSql",
            artifacts: "usesArtifacts",
            browser: "usesBrowser",
            hyperdrive: "usesHyperdrive",
            images: "usesImages",
            kv: "usesKv",
            mail: "usesMail",
            notify: "usesNotify",
            payments: "usesPayments",
            pipelines: "usesPipelines",
            r2sql: "usesR2sql",
            scheduler: "usesScheduler",
            storage: "usesStorage",
            x402: "usesX402",
        };
        /** Codegen rows with no binding or secret for config to infer: their wiring is a declaration file or a ctx facade over existing state. */
        const CODEGEN_ONLY = new Set(["access", "container", "flags", "vectors", "workflows"]);
        const PROBES: ReadonlyArray<readonly [string, CapabilityProbe]> = Object.entries(CAPABILITY_PROBES);
        const MAPPED = PROBES.filter(([key]) => FLAG_FOR[key] !== undefined);

        /** Feed the SAME `lunora/` source through codegen's probe and config's inference, and read both verdicts for every mapped row. */
        const verdicts = async (source: string): Promise<{ codegen: Record<string, boolean>; config: Record<string, boolean> }> => {
            write("wrangler.jsonc", WRANGLER);
            write("src/server/index.ts", ENTRY_SHARD_ONLY);
            write("lunora/handler.ts", source);

            const project = new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: false });
            const usage: Readonly<Record<string, boolean>> = discoverFeatureUsage(project, join(root, "lunora"));
            const inferred = await inferLunoraBindings({ projectRoot: root });

            return {
                codegen: Object.fromEntries(MAPPED.map(([key]) => [key, usage[key] === true])),
                config: Object.fromEntries(MAPPED.map(([key]) => [key, inferred[FLAG_FOR[key] as keyof InferredBindings] === true])),
            };
        };

        it("maps every codegen capability row to a config flag or a deliberate omission", () => {
            expect.assertions(1);

            expect(PROBES.filter(([key]) => FLAG_FOR[key] === undefined && !CODEGEN_ONLY.has(key)).map(([key]) => key)).toStrictEqual([]);
        });

        it.each(MAPPED)("agree on %s: a value import, a re-export, a ctx read, and a type-only import", async (key, { contextProperty, moduleSpecifier }) => {
            expect.assertions(5);

            const valueImport = await verdicts(`import * as capability from "${moduleSpecifier}";\nexport const used = capability;`);

            expect(valueImport.config).toStrictEqual(valueImport.codegen);

            const reExport = await verdicts(`export * from "${moduleSpecifier}";`);

            expect(reExport.config).toStrictEqual(reExport.codegen);
            expect(reExport.config[key]).toBe(true);

            const contextRead = await verdicts(
                contextProperty === undefined ? "export const none = 1;" : `export const handler = async ({ ctx }) => ctx.${contextProperty};`,
            );

            expect(contextRead.config).toStrictEqual(contextRead.codegen);

            const typeOnly = await verdicts(`import type { Thing } from "${moduleSpecifier}";\nexport type T = Thing;`);

            // The type-only import compiles away: neither side marks `key` used.
            expect([typeOnly.codegen[key], typeOnly.config[key]]).toStrictEqual([false, false]);
        });

        it("agree: comment and string mentions imply nothing", async () => {
            expect.assertions(1);

            const result = await verdicts(`// ctx.pipelines\n// ctx.kv\nexport const s = "ctx.r2sql";`);

            expect(result.config).toStrictEqual(result.codegen);
        });

        it("agree: destructured and renamed ctx reads", async () => {
            expect.assertions(2);

            const result = await verdicts(
                `export const a = ({ ctx: { pipelines } }) => pipelines;\nexport const b = ({ ctx: context }) => context.kv;\nexport const c = (ctx) => {\n    const { aiSearch } = ctx;\n    return aiSearch;\n};`,
            );

            expect(result.config).toStrictEqual(result.codegen);
            expect([result.config.pipelines, result.config.kv, result.config.aiSearch]).toStrictEqual([true, true, true]);
        });

        it("agree: an import of binding-free helpers only infers no binding", async () => {
            expect.assertions(2);

            const helpers = await verdicts(
                `import { buildSignedUrl } from "@lunora/storage";\nimport { buildSignedImageUrl } from "@lunora/bindings/images";\nexport const used = [buildSignedUrl, buildSignedImageUrl];`,
            );

            expect(helpers.config).toStrictEqual(helpers.codegen);
            expect([helpers.config.storage, helpers.config.images]).toStrictEqual([false, false]);
        });
    });

    // Config detects a superset of codegen: a lazily loaded package needs its
    // binding or secret even though codegen wires no helper off a dynamic import.
    it("counts a dynamic import() of a codegen-backed package", async () => {
        expect.assertions(3);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/shots.ts", `export const shot = async () => (await import("@lunora/browser")).createBrowser;`);
        write("src/mailer.ts", `export const send = async () => (await import("@lunora/mail")).sendMail();`);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesBrowser).toBe(true);
        expect(result.usesMail).toBe(true);
        // `@lunora/mail` is what carries `RESEND_API_KEY` into `.dev.vars.example`.
        expect(secretSourcesFromBindings(result)).toContain("@lunora/mail");
    });

    it("counts a value re-export of a capability package", async () => {
        expect.assertions(2);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("src/lib/mail.ts", `export { sendMail } from "@lunora/mail";`);
        write("lunora/kv.ts", `export * from "@lunora/bindings/kv";`);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesMail).toBe(true);
        expect(result.usesKv).toBe(true);
    });

    it("never parses a file that names no capability package and reads no ctx helper (JSX included)", async () => {
        expect.assertions(2);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        // JSX is what `es-module-lexer` rejects: a lex failure used to send every
        // such file to the TypeScript parser.
        write("src/App.tsx", `import { useState } from "react";\nexport const App = () => <div onClick={() => useState(0)}>ctx</div>;`);
        write("lunora/view.tsx", `export const View = ({ ctx }) => <span>{ctx.db}</span>;`);
        write("lunora/upload.tsx", `export const Upload = ({ ctx }) => <span>{String(ctx.kv)}</span>;`);
        // Generated code names a capability package, but the scan skips `_generated` and the entry walk must stop there too.
        write("lunora/_generated/shard.ts", `import "@lunora/replica";\n\nexport const createShardDO = (options: object) => options;\n`);

        const parse = vi.spyOn(Project.prototype, "createSourceFile");

        try {
            const result = await inferLunoraBindings({ projectRoot: root });
            const parsed = parse.mock.calls.map(([fileName]) => fileName);

            // Only the file that may read a ctx helper reaches the parser.
            expect(parsed.map((fileName) => fileName.slice(fileName.lastIndexOf("/") + 1))).toStrictEqual(["upload.tsx"]);
            expect(result.usesKv).toBe(true);
        } finally {
            parse.mockRestore();
        }
    });

    it("infers artifacts from a ctx.artifacts read, never naming a jurisdiction for an unpinned schema", async () => {
        expect.assertions(3);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/schema.ts", SCHEMA_NO_GLOBAL);
        write("lunora/repos.ts", `export const handler = (ctx) => ctx.artifacts.list();`);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesArtifacts).toBe(true);
        expect(result.jurisdiction).toBeUndefined();
        expect(result.signals.some((signal) => signal.startsWith("artifacts (") && !signal.includes("jurisdiction") && !signal.includes("lunora deploy"))).toBe(
            true,
        );
    });

    it("tells a jurisdiction-pinned app to create its Artifacts namespace first, instead of saying a binding is written", async () => {
        expect.assertions(4);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/schema.ts", SCHEMA_NO_GLOBAL.replace("});\n", '}).jurisdiction("eu");\n'));
        write(
            "lunora/repos.ts",
            `import type { ArtifactsClient } from "@lunora/bindings/artifacts";\nimport { createArtifacts } from "@lunora/bindings/artifacts";\nexport const make = (env) => createArtifacts({ binding: env.ARTIFACTS });`,
        );

        const result = await inferLunoraBindings({ projectRoot: root });
        const hint = result.signals.find((signal) => signal.includes("ctx.artifacts"));

        expect(result.usesArtifacts).toBe(true);
        expect(result.jurisdiction).toBe("eu");
        expect(hint?.startsWith("hint:")).toBe(true);
        expect(hint).toContain('pins data to "eu", so create the namespace in that jurisdiction first');
    });

    it("treats a fedramp-pinned app like eu or us: the namespace is created in that jurisdiction first", async () => {
        expect.assertions(2);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/schema.ts", SCHEMA_NO_GLOBAL.replace("});\n", '}).jurisdiction("fedramp");\n'));
        write(
            "lunora/repos.ts",
            `import { createArtifacts } from "@lunora/bindings/artifacts";\nexport const make = (env) => createArtifacts({ binding: env.ARTIFACTS });`,
        );

        const result = await inferLunoraBindings({ projectRoot: root });
        const hint = result.signals.find((signal) => signal.includes("ctx.artifacts"));

        expect(result.usesArtifacts).toBe(true);
        expect(hint).toContain('pins data to "fedramp", so create the namespace in that jurisdiction first');
    });

    it("does not infer artifacts from a type-only import of its event payload", async () => {
        expect.assertions(2);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/schema.ts", SCHEMA_NO_GLOBAL.replace("});\n", '}).jurisdiction("fedramp");\n'));
        write(
            "lunora/consumer.ts",
            `import type { ArtifactsEvent } from "@lunora/bindings/artifacts";\nexport const isPush = (event: ArtifactsEvent) => event.type === "cf.artifacts.repo.pushed";`,
        );

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesArtifacts).toBe(false);
        expect(result.signals.some((signal) => signal.includes("ctx.artifacts"))).toBe(false);
    });

    it("does not flip pipelines for an analytics-only project (no ctx.pipelines read)", async () => {
        expect.assertions(2);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/metrics.ts", `import { thing } from "@lunora/bindings/analytics";\nexport const handler = (ctx) => ctx.analytics.writeDataPoint(thing);`);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesAnalytics).toBe(true);
        expect(result.usesPipelines).toBe(false);
    });

    it("infers mail from a @lunora/mail import and emits a hint signal (LOW 3 regression)", async () => {
        expect.assertions(3);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/welcome.ts", `import { sendMail } from "@lunora/mail";\nexport const handler = () => sendMail;`);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesMail).toBe(true);
        // No extra Cloudflare binding — mail secret lives in .dev.vars only.
        expect(result.durableObjects.map((object) => object.binding)).toEqual(["SHARD"]);
        expect(result.signals.some((signal) => signal.includes("RESEND_API_KEY"))).toBe(true);
    });

    it("infers notify from a @lunora/notify import, keying its secrets by the configured channel (#1039)", async () => {
        expect.assertions(5);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/notify.ts", `import { defineNotify, webPushFromEnv } from "@lunora/notify";\nexport default defineNotify({ webPush: webPushFromEnv });`);

        const result = await inferLunoraBindings({ projectRoot: root });
        const packages = secretSourcesFromBindings(result);

        // `secretSourcesFromBindings` is the ONLY producer feeding `requiredSecrets`,
        // so the channel key is what gets the VAPID secrets into `.dev.vars.example`
        // and the missing-secret pre-flight — and a webPush-only app is not told
        // to set FCM_*.
        expect(result.usesNotify).toBe(true);
        expect(result.usesNotifyFcm).toBe(false);
        expect(packages).toContain("@lunora/notify:webPush");
        expect(packages).not.toContain("@lunora/notify:fcm");
        // The package itself carries no secret, so it is not a secret source.
        expect(packages).not.toContain("@lunora/notify");
    });

    it("keys LUNORA_RELAY_SECRET to a worker entry that exports ShardRegistryDO", async () => {
        expect.assertions(1);

        // The template shape: the entry re-exports the generated registry class, and that export is the signal.
        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_REGISTRY);
        write("lunora/_generated/shardRegistry.ts", 'export { ShardRegistryDO } from "@lunora/do";\n');

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(secretSourcesFromBindings(result)).toContain("@lunora/do:shardRegistry");
    });

    it("keys LUNORA_RELAY_SECRET for a composed app whose codegen wrote the registry module", async () => {
        expect.assertions(1);

        // A `.shardBy()` schema: the composed entry forwards `_generated/shardRegistry.ts`, which is the signal.
        write("wrangler.jsonc", `{\n    "name": "app",\n    "main": "virtual:lunora/worker",\n    "compatibility_date": "2026-04-07"\n}\n`);
        write("lunora/_generated/shardRegistry.ts", 'export { ShardRegistryDO } from "@lunora/do";\n');

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(secretSourcesFromBindings(result)).toContain("@lunora/do:shardRegistry");
    });

    it("does not key LUNORA_RELAY_SECRET for a worker with no shard registry", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(secretSourcesFromBindings(result)).not.toContain("@lunora/do:shardRegistry");
    });

    it("keys LUNORA_RELAY_SECRET to an app that declares a live stream, whose subscribes the shard refuses unsigned", async () => {
        expect.assertions(2);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write(
            "lunora/live.ts",
            'import { defineLiveStream, v } from "@lunora/server";\n\nexport const posts = defineLiveStream({ id: "posts", topics: { feed: { payload: v.string() } } });\n',
        );

        const sources = secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }));

        expect(sources).toContain("@lunora/do:liveStreams");
        expect(secretsForPackages(sources).map((entry) => entry.key)).toContain("LUNORA_RELAY_SECRET");
    });

    it("keys LUNORA_RELAY_SECRET to an app whose live stream declaration codegen cannot read", async () => {
        expect.assertions(1);

        // A spread `topics` map throws in discovery; the app still declares a stream, so it still needs the secret.
        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write(
            "lunora/live.ts",
            'import { defineLiveStream } from "@lunora/server";\n\nexport const posts = defineLiveStream({ id: "posts", topics: { ...shared } });\n',
        );

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/do:liveStreams");
    });

    it("does not key LUNORA_RELAY_SECRET for an app that declares no live stream", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/notes.ts", "export const notes = [];\n");

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).not.toContain("@lunora/do:liveStreams");
    });

    it("keys LUNORA_RELAY_SECRET to an app whose worker entry exports EventLogDO", async () => {
        expect.assertions(2);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", `${ENTRY_SHARD_ONLY}\nexport { EventLogDO } from "@lunora/replica";\n`);

        const sources = secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }));

        expect(sources).toContain("@lunora/replica:eventLog");
        expect(secretsForPackages(sources).map((entry) => entry.key)).toContain("LUNORA_RELAY_SECRET");
    });

    it("does not key LUNORA_RELAY_SECRET for an app whose entry does not export EventLogDO", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).not.toContain("@lunora/replica:eventLog");
    });

    it("keys LUNORA_RELAY_SECRET to an entry that star-re-exports the replica package", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", `${ENTRY_SHARD_ONLY}\nexport * from "@lunora/replica";\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/replica:eventLog");
    });

    it("does not key LUNORA_RELAY_SECRET for a commented-out star re-export of the replica package", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", `${ENTRY_SHARD_ONLY}\n// export * from "@lunora/replica";\n/* export * from "@lunora/replica"; */\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).not.toContain("@lunora/replica:eventLog");
    });

    it("keys LUNORA_RELAY_SECRET when the entry re-exports EventLogDO through a relative barrel", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", `${ENTRY_SHARD_ONLY}\nexport * from "./barrel.js";\n`);
        write("src/server/barrel.ts", `export { EventLogDO } from "@lunora/replica";\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/replica:eventLog");
    });

    it("keys LUNORA_RELAY_SECRET when the entry re-exports EventLogDO through a .mjs barrel", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", `${ENTRY_SHARD_ONLY}\nexport * from "./barrel.mjs";\n`);
        write("src/server/barrel.mjs", `export { EventLogDO } from "@lunora/replica";\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/replica:eventLog");
    });

    it("keys LUNORA_RELAY_SECRET when a relative barrel star-re-exports the replica package", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", `${ENTRY_SHARD_ONLY}\nexport * from "./barrel";\n`);
        write("src/server/barrel/index.ts", `export * from "@lunora/replica";\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/replica:eventLog");
    });

    it("does not key LUNORA_RELAY_SECRET for a barrel that star-re-exports other packages only", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", `${ENTRY_SHARD_ONLY}\nexport * from "./barrel";\n`);
        write("src/server/barrel.ts", `export * from "@lunora/do";\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).not.toContain("@lunora/replica:eventLog");
    });

    it("lists LUNORA_RELAY_SECRET once for an app that hosts both the shard registry and the event log", async () => {
        expect.assertions(2);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", `${ENTRY_SHARD_REGISTRY}\nexport { EventLogDO } from "@lunora/replica";\n`);

        const sources = secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }));

        expect(sources).toEqual(expect.arrayContaining(["@lunora/do:shardRegistry", "@lunora/replica:eventLog"]));
        expect(secretsForPackages(sources).filter((entry) => entry.key === "LUNORA_RELAY_SECRET")).toHaveLength(1);
    });

    it("does not key LUNORA_RELAY_SECRET for a barrel whose own EventLogDO shadows the replica star re-export", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", `${ENTRY_SHARD_ONLY}\nexport * from "./barrel";\n`);
        write("src/server/barrel.ts", `export class EventLogDO {}\nexport * from "@lunora/replica";\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).not.toContain("@lunora/replica:eventLog");
    });

    it("does not key LUNORA_RELAY_SECRET for an entry that declares its own EventLogDO class", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", `${ENTRY_SHARD_ONLY}\nexport class EventLogDO {}\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).not.toContain("@lunora/replica:eventLog");
    });

    it("does not key LUNORA_RELAY_SECRET for a relative barrel whose EventLogDO is its own class", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", `${ENTRY_SHARD_ONLY}\nexport { EventLogDO } from "./local";\n`);
        write("src/server/local.ts", "export class EventLogDO {}\n");

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).not.toContain("@lunora/replica:eventLog");
    });

    it("does not key LUNORA_RELAY_SECRET for an export that renames another class to EventLogDO", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", `${ENTRY_SHARD_ONLY}\nexport { Other as EventLogDO } from "@lunora/replica";\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).not.toContain("@lunora/replica:eventLog");
    });

    it("keys LUNORA_RELAY_SECRET for an entry that exports the replica EventLogDO under another name", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", `${ENTRY_SHARD_ONLY}\nexport { EventLogDO as Log } from "@lunora/replica";\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/replica:eventLog");
    });

    it("keys LUNORA_RELAY_SECRET for an entry that imports the replica EventLogDO and exports it by name", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", `${ENTRY_SHARD_ONLY}\nimport { EventLogDO } from "@lunora/replica";\nexport { EventLogDO };\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/replica:eventLog");
    });

    it("keys LUNORA_RELAY_SECRET for a star re-export that also forwards the replica EventLogDO under another name", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", `${ENTRY_SHARD_ONLY}\nexport class EventLogDO {}\nexport * from "./barrel";\n`);
        write("src/server/barrel.ts", `export { EventLogDO as Log } from "@lunora/replica";\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/replica:eventLog");
    });

    it("does not key LUNORA_RELAY_SECRET when a local EventLogDO hides the replica class a nested star re-exports", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", `${ENTRY_SHARD_ONLY}\nexport class EventLogDO {}\nexport * from "./barrel";\n`);
        write("src/server/barrel.ts", `export * from "@lunora/replica";\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).not.toContain("@lunora/replica:eventLog");
    });

    it("keys LUNORA_RELAY_SECRET for an entry that exports a subclass of the imported EventLogDO", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", `${ENTRY_SHARD_ONLY}\nimport { EventLogDO } from "@lunora/replica";\n\nexport class Log extends EventLogDO {}\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/replica:eventLog");
    });

    it("does not key LUNORA_RELAY_SECRET for an exported class that extends an unrelated import", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", `${ENTRY_SHARD_ONLY}\nimport { ShardDO as Base } from "@lunora/do";\n\nexport class Log extends Base {}\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).not.toContain("@lunora/replica:eventLog");
    });

    it("keys LUNORA_RELAY_SECRET for an entry that exports a property of the replica namespace as a value", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", `${ENTRY_SHARD_ONLY}\nimport * as replica from "@lunora/replica";\n\nexport const Log = replica.EventLogDO;\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/replica:eventLog");
    });

    it("keys LUNORA_RELAY_SECRET for an entry that exports the imported EventLogDO as a value", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", `${ENTRY_SHARD_ONLY}\nimport { EventLogDO } from "@lunora/replica";\n\nexport const Log = EventLogDO;\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/replica:eventLog");
    });

    it("keys LUNORA_RELAY_SECRET for a value export of a renamed EventLogDO import", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", `${ENTRY_SHARD_ONLY}\nimport { EventLogDO as Base } from "@lunora/replica";\n\nexport const Log = Base;\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/replica:eventLog");
    });

    it("does not key LUNORA_RELAY_SECRET for a value export of another replica import", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", `${ENTRY_SHARD_ONLY}\nimport { EventLogDOClient } from "@lunora/replica";\n\nexport const Client = EventLogDOClient;\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).not.toContain("@lunora/replica:eventLog");
    });

    it("keys LUNORA_RELAY_SECRET when the entry exports the replica EventLogDO through a relative barrel's value export", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", `${ENTRY_SHARD_ONLY}\nexport { Log } from "./barrel";\n`);
        write("src/server/barrel.ts", `import { EventLogDO } from "@lunora/replica";\n\nexport const Log = EventLogDO;\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/replica:eventLog");
    });

    it("keys LUNORA_RELAY_SECRET when the entry exports a relative barrel's EventLogDO under its own name", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", `${ENTRY_SHARD_ONLY}\nexport { Log as EventLogDO } from "./barrel";\n`);
        write("src/server/barrel.ts", `export { EventLogDO as Log } from "@lunora/replica";\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/replica:eventLog");
    });

    it("keys LUNORA_RELAY_SECRET when a barrel exports an imported EventLogDO under another name", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", `${ENTRY_SHARD_ONLY}\nexport * from "./barrel";\n`);
        write("src/server/barrel.ts", `import { EventLogDO as Log } from "@lunora/replica";\n\nexport { Log };\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/replica:eventLog");
    });

    it("does not key LUNORA_RELAY_SECRET when the entry's name is another barrel export, not EventLogDO", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", `${ENTRY_SHARD_ONLY}\nexport { Foo as EventLogDO } from "./barrel";\n`);
        write("src/server/barrel.ts", `export { EventLogDO as Log } from "@lunora/replica";\nexport { Other as Foo } from "@lunora/replica";\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).not.toContain("@lunora/replica:eventLog");
    });

    it("keys LUNORA_RELAY_SECRET for a remote-only worker that constructs EventLogDOClient for another worker's log", async () => {
        expect.assertions(3);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write(
            "src/server/events.ts",
            `import { EventLogDOClient } from "@lunora/replica";\n\nexport const log = (env: Env) => new EventLogDOClient({ env });\n`,
        );

        const sources = secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }));
        const entry = secretsForPackages(sources).find((candidate) => candidate.key === "LUNORA_RELAY_SECRET");

        expect(sources).toContain("@lunora/replica:eventLogClient");
        // The client takes the host's value: its line is a template, and the key is never minted here.
        expect(entry?.placeholderValue.startsWith("<")).toBe(true);
        expect(mintableSecretKeysFor(sources).has("LUNORA_RELAY_SECRET")).toBe(false);
    });

    it("keys LUNORA_RELAY_SECRET for a composed remote-only worker whose lunora/ code constructs EventLogDOClient", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", `{\n    "name": "app",\n    "main": "virtual:lunora/worker",\n    "compatibility_date": "2026-04-07"\n}\n`);
        write("lunora/events.ts", `import { EventLogDOClient } from "@lunora/replica";\n\nexport const log = (env: Env) => new EventLogDOClient({ env });\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/replica:eventLogClient");
    });

    it("lists LUNORA_RELAY_SECRET once, keeping the host's value, for a worker that hosts and constructs the log", async () => {
        expect.assertions(3);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", `${ENTRY_SHARD_ONLY}\nexport { EventLogDO } from "@lunora/replica";\n`);
        write(
            "src/server/events.ts",
            `import { EventLogDOClient } from "@lunora/replica";\n\nexport const log = (env: Env) => new EventLogDOClient({ env });\n`,
        );

        const sources = secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }));
        const entries = secretsForPackages(sources).filter((entry) => entry.key === "LUNORA_RELAY_SECRET");

        expect(entries).toHaveLength(1);
        expect(entries[0]?.placeholderValue).toBe(SHARD_RELAY_HOST_PLACEHOLDER);
        expect(mintableSecretKeysFor(sources).has("LUNORA_RELAY_SECRET")).toBe(true);
    });

    it("does not key LUNORA_RELAY_SECRET for a worker that imports EventLogDOClient as a type only", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("src/server/events.ts", `import type { EventLogDOClient } from "@lunora/replica";\n\nexport type Log = EventLogDOClient;\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).not.toContain("@lunora/replica:eventLogClient");
    });

    it("does not key the client's relay secret for a namespace import that reads only other replica exports", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("src/server/replica.ts", `import * as replica from "@lunora/replica";\n\nexport const host = replica.EventLogDO;\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).not.toContain("@lunora/replica:eventLogClient");
    });

    it("keys the client's relay secret for a namespace import that passes the whole namespace on", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("src/server/replica.ts", `import * as replica from "@lunora/replica";\n\nexport const all = replica;\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/replica:eventLogClient");
    });

    it("does not key the client's relay secret for a dynamic import that destructures only other replica exports", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write(
            "src/server/load.ts",
            `export const load = async () => {\n    const { EventLogDO } = await import("@lunora/replica");\n\n    return EventLogDO;\n};\n`,
        );

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).not.toContain("@lunora/replica:eventLogClient");
    });

    it("keys the client's relay secret for a dynamic import whose module object is kept as a value", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("src/server/load.ts", `const replicaModule = await import("@lunora/replica");\n\nexport const load = () => replicaModule;\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/replica:eventLogClient");
    });

    it("keys the client's relay secret for a worker that reaches EventLogDOClient through a namespace import", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write(
            "src/server/events.ts",
            `import * as replica from "@lunora/replica";\n\nexport const log = (env: Env) => new replica.EventLogDOClient({ env });\n`,
        );

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/replica:eventLogClient");
    });

    it("keys the client's relay secret for a barrel that re-exports EventLogDOClient", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("src/server/client.ts", `export { EventLogDOClient } from "@lunora/replica";\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/replica:eventLogClient");
    });

    it("keys the client's relay secret for an aliased import of EventLogDOClient", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write(
            "src/server/events.ts",
            `import { EventLogDOClient as Client } from "@lunora/replica";\n\nexport const log = (env: Env) => new Client({ env });\n`,
        );

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/replica:eventLogClient");
    });

    it("keys the client's relay secret for a worker that imports EventLogDOClient through a local star-exporting barrel", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("src/server/client.ts", `export * from "@lunora/replica";\n`);
        write("src/server/events.ts", `import { EventLogDOClient } from "./client";\n\nexport const log = (env: Env) => new EventLogDOClient({ env });\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/replica:eventLogClient");
    });

    it("keys the client's relay secret for a namespace import of a local barrel that re-exports EventLogDOClient", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("src/server/client.ts", `export * from "@lunora/replica";\n`);
        write("src/server/events.ts", `import * as replica from "./client";\n\nexport const log = (env: Env) => new replica.EventLogDOClient({ env });\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/replica:eventLogClient");
    });

    it("does not key the client's relay secret for a namespace import of a local barrel that reads only other exports", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("src/server/client.ts", `export * from "@lunora/replica";\n`);
        write("src/server/events.ts", `import * as replica from "./client";\n\nexport const host = replica.EventLogDO;\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).not.toContain("@lunora/replica:eventLogClient");
    });

    it("does not key the client's relay secret for a namespace import that names EventLogDOClient only as a type", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("src/server/types.ts", `import * as replica from "@lunora/replica";\n\nexport type Log = replica.EventLogDOClient;\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).not.toContain("@lunora/replica:eventLogClient");
    });

    it("does not key the client's relay secret for a local class that only shares the name EventLogDOClient", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("src/server/local.ts", `export class EventLogDOClient {}\n`);
        write("src/server/events.ts", `import { EventLogDOClient } from "./local";\n\nexport const log = () => new EventLogDOClient();\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).not.toContain("@lunora/replica:eventLogClient");
    });

    it("keys LUNORA_RELAY_SECRET when the entry re-exports the replica package through a tsconfig path alias", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("tsconfig.json", `{\n    "compilerOptions": { "baseUrl": ".", "paths": { "@/*": ["src/*"] } }\n}\n`);
        write("src/server/index.ts", `${ENTRY_SHARD_ONLY}\nexport * from "@/server/barrel";\n`);
        write("src/server/barrel.ts", `export * from "@lunora/replica";\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/replica:eventLog");
    });

    it("keys the client's relay secret for a client imported through a tsconfig path alias", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("tsconfig.json", `{\n    "compilerOptions": { "baseUrl": ".", "paths": { "@/*": ["src/*"] } }\n}\n`);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("src/server/client.ts", `export * from "@lunora/replica";\n`);
        write(
            "src/server/events.ts",
            `import { EventLogDOClient } from "@/server/client";\n\nexport const log = (env: Env) => new EventLogDOClient({ env });\n`,
        );

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/replica:eventLogClient");
    });

    it("keys LUNORA_RELAY_SECRET for a barrel reached first through a path that hides the replica class and then through an open one", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", `${ENTRY_SHARD_ONLY}\nexport * from "./hidden";\nexport * from "./open";\n`);
        write("src/server/hidden.ts", `export class EventLogDO {}\nexport * from "./log";\n`);
        write("src/server/open.ts", `export * from "./log";\n`);
        write("src/server/log.ts", `export * from "@lunora/replica";\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/replica:eventLog");
    });

    it("keys the client's relay secret for a named import of a namespace a barrel re-exports from the replica package", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("src/server/barrel.ts", `export * as replica from "@lunora/replica";\n`);
        write("src/server/events.ts", `import { replica } from "./barrel";\n\nexport const log = (env: Env) => new replica.EventLogDOClient({ env });\n`);

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/replica:eventLogClient");
    });

    it("keys the client's relay secret for a worker entry at the project root that constructs the client", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", `{\n    "name": "app",\n    "main": "worker.ts",\n    "compatibility_date": "2026-04-07"\n}\n`);
        write(
            "worker.ts",
            `import { EventLogDOClient } from "@lunora/replica";\n\nexport const log = (env: Env) => new EventLogDOClient({ env });\n\nexport default { fetch() { return new Response("ok"); } };\n`,
        );

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/replica:eventLogClient");
    });

    it("keys the client's relay secret for a dynamic import that destructures the client under a computed key", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write(
            "src/server/load.ts",
            `export const load = async (env: Env) => {\n    const { ["EventLogDOClient"]: Client } = await import("@lunora/replica");\n\n    return new Client({ env });\n};\n`,
        );

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/replica:eventLogClient");
    });

    describe("a root-level worker entry's imports", () => {
        const ROOT_WRANGLER = `{\n    "name": "app",\n    "main": "worker.ts",\n    "compatibility_date": "2026-04-07"\n}\n`;
        const CLIENT_LOG = `import { EventLogDOClient } from "@lunora/replica";\n\nexport const log = (env: Env) => new EventLogDOClient({ env });\n`;
        const ROOT_FETCH_ENTRY = `export default { fetch() { return new Response("ok"); } };\n`;

        it("keys the client's relay secret for a module the root-level entry imports that constructs the client", async () => {
            expect.assertions(1);

            write("wrangler.jsonc", ROOT_WRANGLER);
            write("lib/log.ts", CLIENT_LOG);
            write(
                "worker.ts",
                `import { log } from "./lib/log";\n\nexport default { fetch(_request: Request, env: Env) { log(env); return new Response("ok"); } };\n`,
            );

            expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/replica:eventLogClient");
        });

        it("keys the client's relay secret through a barrel the root-level entry imports", async () => {
            expect.assertions(1);

            write("wrangler.jsonc", ROOT_WRANGLER);
            write("lib/index.ts", `export * from "./log";\n`);
            write("lib/log.ts", CLIENT_LOG);
            write(
                "worker.ts",
                `import { log } from "./lib";\n\nexport default { fetch(_request: Request, env: Env) { log(env); return new Response("ok"); } };\n`,
            );

            expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/replica:eventLogClient");
        });

        it("keys the client's relay secret for a module the root-level entry loads with a dynamic import", async () => {
            expect.assertions(1);

            write("wrangler.jsonc", ROOT_WRANGLER);
            write("lib/log.ts", CLIENT_LOG);
            write(
                "worker.ts",
                `export default { async fetch(_request: Request, env: Env) { const { log } = await import("./lib/log"); log(env); return new Response("ok"); } };\n`,
            );

            expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/replica:eventLogClient");
        });

        it("keys the client's relay secret for a root-level entry that loads the module with a no-substitution template import()", async () => {
            expect.assertions(1);

            write("wrangler.jsonc", ROOT_WRANGLER);
            write("lib/log.ts", CLIENT_LOG);
            write(
                "worker.ts",
                'export default { async fetch(_request: Request, env: Env) { const { log } = await import(`./lib/log`); log(env); return new Response("ok"); } };\n',
            );

            expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/replica:eventLogClient");
        });

        it("reads the tsconfig once for two path-aliased imports from the root-level entry", async () => {
            expect.assertions(1);

            write("wrangler.jsonc", ROOT_WRANGLER);
            write("tsconfig.json", `{ "compilerOptions": { "baseUrl": ".", "paths": { "@app/*": ["./lib/*"] } } }\n`);
            write("lib/a.ts", "export const a = 1;\n");
            write("lib/b.ts", "export const b = 2;\n");
            write("worker.ts", `import { a } from "@app/a";\nimport { b } from "@app/b";\n\nexport const total = a + b;\n\n${ROOT_FETCH_ENTRY}`);

            // Every parse of the nearest tsconfig reads its file once, so the reads count the parses.
            const read = vi.spyOn(ts.sys, "readFile");

            try {
                await inferLunoraBindings({ projectRoot: root });

                expect(read.mock.calls.filter(([file]) => file.endsWith("/tsconfig.json"))).toHaveLength(1);
            } finally {
                read.mockRestore();
            }
        });

        it("does not key the client's relay secret for a type-only import of a module that constructs the client", async () => {
            expect.assertions(1);

            write("wrangler.jsonc", ROOT_WRANGLER);
            write("lib/log.ts", `${CLIENT_LOG}\nexport type LogFn = typeof log;\n`);
            write("worker.ts", `import type { LogFn } from "./lib/log";\n\nexport type Entry = LogFn;\n\n${ROOT_FETCH_ENTRY}`);

            expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).not.toContain("@lunora/replica:eventLogClient");
        });

        it("finishes an import cycle back to the entry, and keys nothing when no module in it constructs the client", async () => {
            expect.assertions(1);

            write("wrangler.jsonc", ROOT_WRANGLER);
            write("lib/a.ts", `import "../worker";\n\nexport const ready = true;\n`);
            write("worker.ts", `import "./lib/a";\n\n${ROOT_FETCH_ENTRY}`);

            expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).not.toContain("@lunora/replica:eventLogClient");
        });
    });

    it("keys the client's relay secret for a worker that loads EventLogDOClient lazily", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write(
            "src/server/events.ts",
            `export const log = async (env: Env) => {\n    const { EventLogDOClient } = await import("@lunora/replica");\n\n    return new EventLogDOClient({ env });\n};\n`,
        );

        expect(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }))).toContain("@lunora/replica:eventLogClient");
    });

    it("keys the secret-value key to a tool imported through a relative barrel inside lunora/", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/tools.ts", `export { requestSecretTool } from "@lunora/agent";`);
        write(
            "lunora/agent.ts",
            `import { requestSecretTool } from "./tools";\nexport const ask = requestSecretTool({ consumer: "charge", description: "API key" });`,
        );

        const bindings = await inferLunoraBindings({ projectRoot: root });

        expect(secretSourcesFromBindings(bindings)).toContain("@lunora/agent:requestSecretTool");
    });

    it("asks for the signing key and key id only when a service declares identity, and for the caller keys only with incomingCalls", async () => {
        expect.assertions(6);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);

        const none = await inferLunoraBindings({ projectRoot: root });

        expect(none.callsWithIdentity).toBe(false);
        expect(none.acceptsServiceCalls).toBe(false);

        write("lunora.config.ts", `export default { services: { parser: { dir: "./parser", identity: true }, plain: { dir: "./plain" } } };`);

        const calls = await inferLunoraBindings({ projectRoot: root });

        expect(secretSourcesFromBindings(calls)).toContain("@lunora/server:serviceIdentity");
        expect(secretSourcesFromBindings(calls)).not.toContain("@lunora/runtime:incomingCalls");

        write("lunora.config.ts", `export default { incomingCalls: { dashboard: true }, services: { plain: { dir: "./plain" } } };`);

        const accepts = await inferLunoraBindings({ projectRoot: root });

        expect(secretSourcesFromBindings(accepts)).toContain("@lunora/runtime:incomingCalls");
        expect(secretSourcesFromBindings(accepts)).not.toContain("@lunora/server:serviceIdentity");
    });

    it("finds a capability reached through one barrel that several lunora/ files import", async () => {
        expect.assertions(2);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/tools.ts", `export { requestSecretTool } from "@lunora/agent";`);
        write("lunora/a.ts", `import { requestSecretTool } from "./tools";\nexport const askA = requestSecretTool({ consumer: "a", description: "A key" });`);
        write("lunora/b.ts", `import { requestSecretTool } from "./tools";\nexport const askB = requestSecretTool({ consumer: "b", description: "B key" });`);
        write("lunora/c.ts", "export const unrelated = 1;");

        const bindings = await inferLunoraBindings({ projectRoot: root });

        expect(bindings.usesRequestSecretTool).toBe(true);
        expect(secretSourcesFromBindings(bindings)).toContain("@lunora/agent:requestSecretTool");
    });

    it("keys the secret-value key to a value import of requestSecretTool, not to @lunora/agent alone", async () => {
        expect.assertions(4);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write(
            "lunora/agent.ts",
            `import { requestSecretTool } from "@lunora/agent";\nexport const ask = requestSecretTool({ consumer: "charge", description: "API key" });`,
        );

        const withTool = await inferLunoraBindings({ projectRoot: root });

        expect(withTool.usesRequestSecretTool).toBe(true);
        expect(secretSourcesFromBindings(withTool)).toContain("@lunora/agent:requestSecretTool");

        // A type-only import is not a wired tool, and an agent import without the tool needs no key.
        write("lunora/agent.ts", `import type { requestSecretTool } from "@lunora/agent";\nexport type Ask = typeof requestSecretTool;`);

        const typeOnly = await inferLunoraBindings({ projectRoot: root });

        expect(typeOnly.usesRequestSecretTool).toBe(false);
        expect(secretSourcesFromBindings(typeOnly)).not.toContain("@lunora/agent:requestSecretTool");
    });

    it("keys the secret-value key to requestSecretTool reached through a barrel or a namespace import", async () => {
        expect.assertions(2);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/tools.ts", `export { requestSecretTool } from "@lunora/agent";`);
        write(
            "lunora/agent.ts",
            `import { defineAgent } from "@lunora/agent";\nimport { requestSecretTool } from "./tools";\nexport const support = defineAgent({ model: "m", tools: { ask: requestSecretTool({ consumer: "charge", description: "API key" }) } });`,
        );

        const barrel = await inferLunoraBindings({ projectRoot: root });

        expect(barrel.usesRequestSecretTool).toBe(true);

        write("lunora/tools.ts", "");
        write(
            "lunora/agent.ts",
            `import * as agent from "@lunora/agent";\nexport const ask = agent.requestSecretTool({ consumer: "charge", description: "API key" });`,
        );

        const namespace = await inferLunoraBindings({ projectRoot: root });

        expect(namespace.usesRequestSecretTool).toBe(true);
    });

    it("scaffolds only the webPush secrets when defineNotify gets a readable variable config (webPush-only, #1039)", async () => {
        expect.assertions(2);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write(
            "lunora/notify.ts",
            `import { defineNotify, webPushFromEnv } from "@lunora/notify";\nconst config = { webPush: webPushFromEnv };\nexport default defineNotify(config);`,
        );

        const packages = secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }));

        // The variable config is readable as an object literal, so a webPush-only
        // app still does not get FCM secrets scaffolded.
        expect(packages).toContain("@lunora/notify:webPush");
        expect(packages).not.toContain("@lunora/notify:fcm");
    });

    it("reports both notify channels when defineNotify's config is not a plain object literal", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write(
            "lunora/notify.ts",
            `import { defineNotify, webPushFromEnv } from "@lunora/notify";\nconst base = { webPush: webPushFromEnv };\nexport default defineNotify({ ...base });`,
        );

        const packages = secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }));

        expect(packages.filter((name) => name.startsWith("@lunora/notify:"))).toStrictEqual(["@lunora/notify:fcm", "@lunora/notify:webPush"]);
    });

    it("reports both notify channels when defineNotify configures webPush and fcm", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write(
            "lunora/notify.ts",
            `import { defineNotify, fcmFromEnv, webPushFromEnv } from "@lunora/notify";\nexport default defineNotify({ fcm: fcmFromEnv, webPush: webPushFromEnv });`,
        );

        const packages = secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }));

        expect(packages.filter((name) => name.startsWith("@lunora/notify:"))).toStrictEqual(["@lunora/notify:fcm", "@lunora/notify:webPush"]);
    });

    it("asks an fcm channel with its own getAccessToken for FCM_PROJECT_ID, not FCM_SERVICE_ACCOUNT", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write(
            "lunora/notify.ts",
            `import { defineNotify, fcmFromEnv } from "@lunora/notify";\nimport { getAccessToken } from "./google-auth";\nexport default defineNotify({ fcm: (env) => ({ ...fcmFromEnv(env), getAccessToken }) });`,
        );

        const packages = secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }));

        expect(packages.filter((name) => name.startsWith("@lunora/notify:"))).toStrictEqual(["@lunora/notify:fcmTokenSource"]);
    });

    it("reports no fcm secret source when the channel sets both its own getAccessToken and projectId", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write(
            "lunora/notify.ts",
            `import { defineNotify } from "@lunora/notify";\nimport { getAccessToken } from "./google-auth";\nexport default defineNotify({ fcm: { getAccessToken, projectId: "acme" } });`,
        );

        const packages = secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }));

        expect(packages.filter((name) => name.startsWith("@lunora/notify:"))).toStrictEqual([]);
    });

    it("infers r2sql from a ctx.r2sql access so its R2_SQL_* secrets reach the pre-flights", async () => {
        expect.assertions(2);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        // `ctx.r2sql` is codegen-wired onto ActionCtx (nothing imports the subpath),
        // exactly like `ctx.pipelines` — so the signal is the access, not an import.
        write("lunora/reports.ts", `export const handler = (ctx) => ctx.r2sql.query("select 1");`);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesR2sql).toBe(true);
        expect(secretSourcesFromBindings(result)).toContain("@lunora/bindings/r2sql");
    });

    it("infers AI Search from a ctx.aiSearch access, the only signal an app gives", async () => {
        expect.assertions(2);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        // `@lunora/bindings/ai-search` is types only — an app reads the generated
        // `ctx.aiSearch` and never imports it at runtime.
        write("lunora/search.ts", `export const handler = (ctx) => ctx.aiSearch.get("docs").search({ query: "q" });`);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesAiSearch).toBe(true);
        expect(
            result.signals.some((signal) => signal.startsWith("ai_search_namespaces (@lunora/bindings/ai-search is imported or ctx.aiSearch is read)")),
        ).toBe(true);
    });

    it("infers Analytics SQL from a ctx.analyticsSql access", async () => {
        expect.assertions(3);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/usage.ts", `export const handler = (ctx) => ctx.analyticsSql.query("SELECT 1");`);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesAnalyticsSql).toBe(true);
        // The read surface does not imply the write-only Analytics Engine dataset.
        expect(result.usesAnalytics).toBe(false);
        expect(result.signals.some((signal) => signal.startsWith("analytics (@lunora/bindings/analytics-sql is imported or ctx.analyticsSql is read)"))).toBe(
            true,
        );
    });

    it("adds the analytics binding end to end when a handler reads ctx.analyticsSql", async () => {
        expect.assertions(2);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/usage.ts", `export const handler = async ({ ctx }) => ctx.analyticsSql.query("SELECT 1");`);

        const result = reconcileWranglerBindings(root, await inferLunoraBindings({ projectRoot: root }));

        expect(result.added).toContain("ANALYTICS_SQL (Analytics SQL)");
        expect((parseJsonc(readFileSync(join(root, "wrangler.jsonc"), "utf8")) as { analytics?: unknown }).analytics).toStrictEqual({
            binding: "ANALYTICS_SQL",
        });
    });

    it("does not infer Analytics SQL from a type-only import or from the Analytics Engine write subpath", async () => {
        expect.assertions(2);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write(
            "lunora/types.ts",
            `import type { AnalyticsSql } from "@lunora/bindings/analytics-sql";\nimport { createAnalytics } from "@lunora/bindings/analytics";\nexport const label = (sql: AnalyticsSql) => [sql, createAnalytics];`,
        );

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesAnalyticsSql).toBe(false);
        expect(result.usesAnalytics).toBe(true);
    });

    it("does not infer AI Search from a type-only import or an unrelated `aiSearch` name", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write(
            "lunora/types.ts",
            `import type { AiSearch } from "@lunora/bindings/ai-search";\nexport const aiSearchLabel = (search: AiSearch) => String(search);`,
        );

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesAiSearch).toBe(false);
    });

    it("does not infer mail for a project that does not import @lunora/mail", async () => {
        expect.assertions(1);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesMail).toBe(false);
    });

    it("infers the flagship binding + hint from a Flagship binding-mode lunora/flags.ts", async () => {
        expect.assertions(3);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write(
            "lunora/flags.ts",
            `import { defineFlags } from "@lunora/flags";\nimport { flagshipProvider } from "@lunora/flags/providers/flagship";\nexport default defineFlags({ provider: flagshipProvider({ binding: "FLAGS" }) });`,
        );

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesFlags).toBe(true);
        expect(result.flagshipBinding).toBe("FLAGS");
        expect(result.signals.some((signal) => signal.includes('flagship binding ({ binding: "FLAGS"'))).toBe(true);
    });

    it("infers flags but no flagship binding for an HTTP-mode Flagship provider", async () => {
        expect.assertions(2);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write(
            "lunora/flags.ts",
            `import { defineFlags } from "@lunora/flags";\nimport { flagshipProvider } from "@lunora/flags/providers/flagship";\nexport default defineFlags({ provider: flagshipProvider({ appId: "app-abc", accountId: "acct" }) });`,
        );

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesFlags).toBe(true);
        expect(result.flagshipBinding).toBeUndefined();
    });

    it("infers flags but no binding for a custom OpenFeature provider", async () => {
        expect.assertions(2);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);
        write("lunora/flags.ts", `import { defineFlags } from "@lunora/flags";\nexport default defineFlags({ provider: (env) => new Custom(env.KEY) });`);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesFlags).toBe(true);
        expect(result.flagshipBinding).toBeUndefined();
    });

    it("does not infer flags for a project without a lunora/flags.ts", async () => {
        expect.assertions(2);

        write("wrangler.jsonc", WRANGLER);
        write("src/server/index.ts", ENTRY_SHARD_ONLY);

        const result = await inferLunoraBindings({ projectRoot: root });

        expect(result.usesFlags).toBe(false);
        expect(result.flagshipBinding).toBeUndefined();
    });
});

// An app that passes `secret: env.BETTER_AUTH_SECRET` never reads the registry's `AUTH_SECRET`: the keys the gate asks for follow the app.
describe("the auth keys an app reads", () => {
    let root: string;

    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), "lunora-auth-keys-"));
        writeFileSync(join(root, "wrangler.jsonc"), WRANGLER, "utf8");
        mkdirSync(join(root, "lunora"), { recursive: true });
    });

    afterEach(() => {
        releaseBindingScan();
        rmSync(root, { force: true, recursive: true });
    });

    const authKeys = async (): Promise<string[]> =>
        secretsForPackages(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root })))
            .map((entry) => entry.key)
            .filter((key) => key.includes("AUTH"));

    const auth = (body: string): void => {
        writeFileSync(join(root, "lunora", "auth.ts"), `import { createAuth } from "@lunora/auth";\n${body}\n`, "utf8");
    };

    it("keeps the registry's names when the app passes them", async () => {
        expect.assertions(1);

        auth("export const make = (env: Env) => createAuth({ secret: env.AUTH_SECRET, baseURL: env.AUTH_URL });");

        await expect(authKeys()).resolves.toStrictEqual(["AUTH_SECRET", "AUTH_URL"]);
    });

    it("lists the names the app reads instead, in an options object the call spreads", async () => {
        expect.assertions(2);

        auth(
            [
                "declare const env: Env;",
                "const options = { secret: env.BETTER_AUTH_SECRET, baseURL: env.BETTER_AUTH_URL };",
                "export const make = () => createAuth({ ...options });",
            ].join("\n"),
        );

        const sources = secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: root }));

        await expect(authKeys()).resolves.toStrictEqual(["BETTER_AUTH_SECRET", "BETTER_AUTH_URL"]);
        expect(mintableSecretKeysFor(sources).has("BETTER_AUTH_SECRET") && !mintableSecretKeysFor(sources).has("AUTH_SECRET")).toBe(true);
    });

    // `./worker` exports the same factory: an app that imports only that subpath still names its keys.
    it("reads the keys of an app that imports createAuth from the worker subpath", async () => {
        expect.assertions(1);

        writeFileSync(
            join(root, "lunora", "auth.ts"),
            'import { createAuth } from "@lunora/auth/worker";\nexport const make = (env: Env) => createAuth({ secret: env.ONE_AUTH_SECRET });\n',
            "utf8",
        );

        await expect(authKeys()).resolves.toStrictEqual(["ONE_AUTH_SECRET", "AUTH_URL"]);
    });

    // A name spelled with an escape is the same identifier to the Worker, so a file reading it still counts as reading the default.
    it("keeps the registry's key when another file reads it under a unicode escape", async () => {
        expect.assertions(1);

        auth("export const make = (env: Env) => createAuth({ secret: env.ONE_AUTH_SECRET });");
        writeFileSync(join(root, "lunora", "read.ts"), "export const read = (env: Env) => env.\\u0041UTH_SECRET;\n", "utf8");

        await expect(authKeys()).resolves.toStrictEqual(["AUTH_SECRET", "AUTH_URL"]);
    });

    // Only members a call's options reach are evidence: a `baseURL` on some other object says nothing about the auth's.
    it("ignores a baseURL and a secret on an object no createAuth call receives", async () => {
        expect.assertions(1);

        auth(
            [
                "declare const env: Env;",
                "const options = { secret: env.BETTER_AUTH_SECRET, baseURL: env.BETTER_AUTH_URL };",
                "const client = { baseURL: env.API_URL, secret: env.WEBHOOK_SECRET };",
                "export const make = () => createAuth({ ...options });",
            ].join("\n"),
        );

        await expect(authKeys()).resolves.toStrictEqual(["BETTER_AUTH_SECRET", "BETTER_AUTH_URL"]);
    });

    it("keeps both registry names when the call's options are opaque, whatever an unrelated object reads", async () => {
        expect.assertions(1);

        auth(
            [
                "declare const buildOptions: (env: Env) => object;",
                "const hook = (env: Env) => ({ secret: env.WEBHOOK_SECRET, baseURL: env.WEBHOOK_URL });",
                "export const make = (env: Env) => createAuth(buildOptions(env));",
            ].join("\n"),
        );

        await expect(authKeys()).resolves.toStrictEqual(["AUTH_SECRET", "AUTH_URL"]);
    });

    // Members apply in source order: what a later spread or computed key might set overrides what came before.
    it.each([
        ["a later opaque spread", "{ secret: env.OLD_SECRET, ...loadOverrides(env) }", ["AUTH_SECRET", "AUTH_URL"]],
        ["a later computed key", "{ secret: env.OLD_SECRET, [key]: env.OTHER }", ["AUTH_SECRET", "AUTH_URL"]],
        ["an earlier opaque spread, then a plain secret", "{ ...loadOverrides(env), secret: env.NEW_AUTH_SECRET }", ["NEW_AUTH_SECRET", "AUTH_URL"]],
        ["a later spread of a literal that does not set it", "{ secret: env.NEW_AUTH_SECRET, ...{ other: 1 } }", ["NEW_AUTH_SECRET", "AUTH_URL"]],
    ])("reads the options in source order with %s", async (_name, options, expected) => {
        expect.assertions(1);

        auth(
            [
                "declare const loadOverrides: (env: Env) => object;",
                "declare const key: string;",
                `export const make = (env: Env) => createAuth(${options});`,
            ].join("\n"),
        );

        await expect(authKeys()).resolves.toStrictEqual(expected);
    });

    // A file that spells the property with a space before the colon is still an option; it must not slip past the cheap pre-filter.
    it("counts a computed option written as `secret :` in another file", async () => {
        expect.assertions(1);

        auth("export const a = (env: Env) => createAuth({ secret: env.ONE_SECRET });");
        writeFileSync(
            join(root, "lunora", "other.ts"),
            'import { createAuth } from "@lunora/auth";\nexport const b = (env: Env) => createAuth({ secret : getSecret(env) });\n',
            "utf8",
        );

        await expect(authKeys()).resolves.toContain("AUTH_SECRET");
    });

    // Help text or a message that quotes an option is a string, not an option.
    it("ignores an option that only appears inside a string", async () => {
        expect.assertions(1);

        auth(['export const help = "createAuth({ secret: env.DOC_TOKEN, })";', "export const make = (env: Env) => createAuth(buildOptions(env));"].join("\n"));

        await expect(authKeys()).resolves.toContain("AUTH_SECRET");
    });

    it("keeps both registry names when the file does not call createAuth, whatever else it reads", async () => {
        expect.assertions(1);

        writeFileSync(
            join(root, "lunora", "auth.ts"),
            'import { handleAuthRequest } from "@lunora/auth";\nexport const x = [handleAuthRequest, { secret: env.SOMETHING_ELSE, baseURL: env.API_URL }];\n',
            "utf8",
        );

        await expect(authKeys()).resolves.toStrictEqual(["AUTH_SECRET", "AUTH_URL"]);
    });

    // The call is found by what the import binds, not by the spelling `createAuth`.
    it.each([
        [
            "an aliased import",
            'import { createAuth as make } from "@lunora/auth";\nexport const a = (env: Env) => make({ secret: env.BETTER_AUTH_SECRET, baseURL: env.BETTER_AUTH_URL });',
        ],
        [
            "a namespace import",
            'import * as lunoraAuth from "@lunora/auth";\nexport const a = (env: Env) => lunoraAuth.createAuth({ secret: env.BETTER_AUTH_SECRET, baseURL: env.BETTER_AUTH_URL });',
        ],
    ])("lists the names the app reads through %s", async (_name, source) => {
        expect.assertions(1);

        writeFileSync(join(root, "lunora", "auth.ts"), `${source}\n`, "utf8");

        await expect(authKeys()).resolves.toStrictEqual(["BETTER_AUTH_SECRET", "BETTER_AUTH_URL"]);
    });

    // A regex literal holding a backtick made the old scan open a template string there and blank the call that follows.
    it("reads the call that follows a backtick inside a regex literal", async () => {
        expect.assertions(1);

        auth(
            [
                "const TICK = /`/u;",
                "export const make = (env: Env) => createAuth({ secret: env.BETTER_AUTH_SECRET });",
                "export const note = `closes the template the old scan opened at the regex`;",
            ].join("\n"),
        );

        await expect(authKeys()).resolves.toStrictEqual(["BETTER_AUTH_SECRET", "AUTH_URL"]);
    });

    it("reads a name through a destructured env, a const alias, a cast and a bracket read", async () => {
        expect.assertions(1);

        auth(
            [
                "export const make = (c: { env: Env }) => {",
                "    const { BETTER_AUTH_SECRET: secret } = c.env;",
                '    const url = c.env["BETTER_AUTH_URL"] as string;',
                "    return createAuth({ secret, baseURL: url });",
                "};",
            ].join("\n"),
        );

        await expect(authKeys()).resolves.toStrictEqual(["BETTER_AUTH_SECRET", "BETTER_AUTH_URL"]);
    });

    it("reads a name destructured from env and passed straight through", async () => {
        expect.assertions(1);

        auth(
            [
                "export const make = (env: Env) => {",
                "    const { BETTER_AUTH_SECRET } = env;",
                "    return createAuth({ secret: BETTER_AUTH_SECRET });",
                "};",
            ].join("\n"),
        );

        await expect(authKeys()).resolves.toStrictEqual(["BETTER_AUTH_SECRET", "AUTH_URL"]);
    });

    it("counts a mention of the registry's name that is code, not a comment", async () => {
        expect.assertions(2);

        auth(["// AUTH_SECRET is the old name", "export const make = (env: Env) => createAuth({ secret: env.BETTER_AUTH_SECRET });"].join("\n"));

        await expect(authKeys()).resolves.toStrictEqual(["BETTER_AUTH_SECRET", "AUTH_URL"]);

        auth(
            ["export const make = (env: Env) => createAuth({ secret: env.BETTER_AUTH_SECRET });", 'export const old = (env: Env) => env["AUTH_SECRET"];'].join(
                "\n",
            ),
        );

        await expect(authKeys()).resolves.toContain("AUTH_SECRET");
    });

    // A file that reaches `createAuth` by a lazy import, a require or a type-only import is still a file that sets auth options.
    it.each([
        // The factory is called under a name other than `createAuth`, so only the run-time load itself can keep the registry's key.
        ["a lazy import", 'const { createAuth: make } = await import("@lunora/auth");\nexport const b = (env: Env) => make({ secret: getSecret(env) });'],
        ["a require", 'const { createAuth: make } = require("@lunora/auth");\nexport const b = (env: Env) => make({ secret: getSecret(env) });'],
        [
            "a parenthesised lazy import",
            'const { createAuth: make } = await import(("@lunora/auth"));\nexport const b = (env: Env) => make({ secret: getSecret(env) });',
        ],
        [
            "a type-only import beside a wrapper",
            'import type { AuthOptions } from "@lunora/auth";\nexport const b = (env: Env, createAuth: (o: AuthOptions) => void) => createAuth({ secret: getSecret(env) });',
        ],
    ])("keeps AUTH_SECRET when another file sets a computed secret through %s", async (_name, other) => {
        expect.assertions(1);

        auth("export const a = (env: Env) => createAuth({ secret: env.ONE_SECRET });");
        writeFileSync(join(root, "lunora", "other.ts"), `${other}\n`, "utf8");

        await expect(authKeys()).resolves.toContain("AUTH_SECRET");
    });

    // A name is a read of `env` only where the declaration is in scope at the use.
    it.each([
        [
            "a const in another function",
            "function f() { const s = env.ONE_SECRET; return s; }\nconst a = { secret: s };\nexport const run = () => createAuth(a);",
        ],
        ["a const in a block that has closed", "{ const s = env.ONE_SECRET; }\nconst a = { secret: s };\nexport const run = () => createAuth(a);"],
        // The call sits inside the function whose parameter shadows the outer alias, so `s` there is not `env.ONE_SECRET`.
        ["a parameter that shadows it", "const s = env.ONE_SECRET;\nexport const run = (s: string) => createAuth({ secret: s });"],
    ])("keeps AUTH_SECRET for %s", async (_name, body) => {
        expect.assertions(1);

        auth(`declare const env: Env;\n${body}`);

        await expect(authKeys()).resolves.toContain("AUTH_SECRET");
    });

    // Guard: the shape a handler most often has, `({ env }) => createAuth({ secret: env.X })`.
    it("reads a name through a destructured env parameter", async () => {
        expect.assertions(1);

        auth("export const make = ({ env }: { env: Env }) => createAuth({ secret: env.BETTER_AUTH_SECRET });");

        await expect(authKeys()).resolves.toStrictEqual(["BETTER_AUTH_SECRET", "AUTH_URL"]);
    });

    // A wrong substitution drops a key the app needs, so anything ambiguous keeps the registry's name.
    it.each([
        ["a destructured name with a default", "const { BETTER_AUTH_SECRET = 'x' } = env; const a = { secret: BETTER_AUTH_SECRET };"],
        ["a destructured rest", "const { ...rest } = env; const a = { secret: rest };"],
        ["a name bound with let, which may be reassigned", "let s = env.BETTER_AUTH_SECRET; const a = { secret: s };"],
        ["a name declared twice in one scope", "var s = env.ONE_SECRET; var s = env.TWO_SECRET; const a = { secret: s };"],
        [
            "a name an inner function redeclares is not the outer one",
            "const s = env.ONE_SECRET; function f() { const s = getSecret(); return s; } const a = { secret: f() };",
        ],
        ["a destructuring of something other than env", "const { BETTER_AUTH_SECRET } = process; const a = { secret: BETTER_AUTH_SECRET };"],
        ["a computed read", "const a = { secret: env[name] };"],
        ["a defaulted bracket read", "const a = { secret: env['BETTER_AUTH_SECRET'] ?? '' };"],
    ])("keeps AUTH_SECRET for %s", async (_name, body) => {
        expect.assertions(1);

        auth(`declare const env: Env;\ndeclare const name: string;\n${body}\nexport const make = () => createAuth(a);`);

        await expect(authKeys()).resolves.toContain("AUTH_SECRET");
    });

    it.each([
        ["two different names", "const a = { secret: env.ONE_SECRET }; const b = { secret: env.TWO_SECRET };"],
        ["a computed value", "const a = { secret: getSecret(env) };"],
        ["no secret option at all", "const a = { baseURL: env.API_URL };"],
        ["a defaulted value, whose first read is not the whole value", "const a = { secret: env.NEXT_AUTH_SECRET ?? env.CURRENT_AUTH_SECRET };"],
        ["a defaulted value on the next line", "const a = {\n    secret: env.APP_SECRET\n        ?? env.FALLBACK_SECRET,\n};"],
        ["one plain read beside a computed one", "const a = { secret: env.ONE_SECRET }; const b = { secret: getSecret(env) };"],
        ["the registry's own name referenced elsewhere", "const a = { secret: env.OTHER_SECRET }; const legacy = env.AUTH_SECRET;"],
    ])("keeps both registry names for %s", async (_name, body) => {
        expect.assertions(1);

        // Only the options a call receives are evidence, so each object the row builds is passed to one.
        const calls = body.includes("const b =") ? "[createAuth(a), createAuth(b)]" : "createAuth(a)";

        auth(`declare const env: Env;\n${body}\nexport const make = () => ${calls};`);

        // The `baseURL` row has no secret to trust: its `API_URL` must not replace `AUTH_URL` either.
        await expect(authKeys()).resolves.toStrictEqual(["AUTH_SECRET", "AUTH_URL"]);
    });

    // Every extension the scan reads parses into the one-file program the resolver asks about scope.
    it.each([[".mjs"], [".cjs"], [".mts"], [".cts"], [".jsx"], [".tsx"]])("resolves the names in a %s file", async (extension) => {
        expect.assertions(1);

        writeFileSync(
            join(root, "lunora", `auth${extension}`),
            'import { createAuth } from "@lunora/auth";\nexport const make = (env) => createAuth({ secret: env.BETTER_AUTH_SECRET });\n',
            "utf8",
        );

        await expect(authKeys()).resolves.toStrictEqual(["BETTER_AUTH_SECRET", "AUTH_URL"]);
    });

    // A parameter named like the import shadows it: that call is another function, whatever secret it is handed.
    it("does not attribute a call through a parameter that shadows the imported factory", async () => {
        expect.assertions(1);

        writeFileSync(
            join(root, "lunora", "shadow.ts"),
            [
                'import { createAuth as make } from "@lunora/auth";',
                "export const real = (env: Env) => make({ secret: env.REAL_AUTH_SECRET });",
                "export const run = (make: (o: object) => void, env: Env) => make({ secret: env.SHADOW_SECRET });",
            ].join("\n"),
            "utf8",
        );

        await expect(authKeys()).resolves.toStrictEqual(["REAL_AUTH_SECRET", "AUTH_URL"]);
    });

    // A `createAuth` call on a receiver that is not the import cannot be attributed to the package, so it keeps the registry's key.
    it("keeps AUTH_SECRET for a createAuth call on a receiver that shadows the namespace import", async () => {
        expect.assertions(1);

        writeFileSync(
            join(root, "lunora", "auth.ts"),
            [
                'import * as lunoraAuth from "@lunora/auth";',
                "export const real = (env: Env) => lunoraAuth.createAuth({ secret: env.REAL_AUTH_SECRET });",
                "export const run = (lunoraAuth: { createAuth: (o: object) => void }, env: Env) => lunoraAuth.createAuth({ secret: env.SHADOW_SECRET });",
            ].join("\n"),
            "utf8",
        );

        await expect(authKeys()).resolves.toContain("AUTH_SECRET");
    });

    // A second call the scan cannot attribute may read another key, so it must not be skipped: the call it does read cannot speak for it.
    it.each([
        [
            "a local alias of the factory",
            'import { createAuth } from "@lunora/auth";\nconst make = createAuth;\nexport const b = (env: Env) => make({ secret: env.TWO_SECRET });',
        ],
        [
            "a namespace element access",
            'import * as lunoraAuth from "@lunora/auth";\nexport const b = (env: Env) => lunoraAuth["createAuth"]({ secret: env.TWO_SECRET });',
        ],
        [
            "a factory destructured off the namespace",
            'import * as lunoraAuth from "@lunora/auth";\nconst { createAuth: make } = lunoraAuth;\nexport const b = (env: Env) => make({ secret: env.TWO_SECRET });',
        ],
    ])("keeps AUTH_SECRET when a second call reaches the factory through %s", async (_name, other) => {
        expect.assertions(1);

        auth("export const a = (env: Env) => createAuth({ secret: env.ONE_SECRET });");
        writeFileSync(join(root, "lunora", "other.ts"), `${other}\n`, "utf8");

        await expect(authKeys()).resolves.toContain("AUTH_SECRET");
    });

    // The factory named in a type, or a sibling export of the namespace, is not a call: the call that is read still decides.
    it("still reads the call when the file also names the factory in a type or takes another namespace member", async () => {
        expect.assertions(1);

        writeFileSync(
            join(root, "lunora", "auth.ts"),
            [
                'import * as lunoraAuth from "@lunora/auth";',
                'import { createAuth } from "@lunora/auth";',
                "export type Auth = ReturnType<typeof createAuth>;",
                "export type Same = typeof lunoraAuth.createAuth;",
                "export const handler = lunoraAuth.handleAuthRequest;",
                "export const a = (env: Env) => createAuth({ secret: env.ONE_AUTH_SECRET });",
            ].join("\n"),
            "utf8",
        );

        await expect(authKeys()).resolves.toStrictEqual(["ONE_AUTH_SECRET", "AUTH_URL"]);
    });

    // A file that loads the package at run time hands its factory out under a name this does not follow.
    it("keeps the registry's names when another file takes the factory from a lazy import under an alias", async () => {
        expect.assertions(1);

        auth("export const a = (env: Env) => createAuth({ secret: env.STATIC_SECRET, baseURL: env.STATIC_URL });");
        writeFileSync(
            join(root, "lunora", "lazy.ts"),
            'const { createAuth: make } = await import("@lunora/auth");\nexport const b = (env: Env) => make({ secret: env.LAZY_SECRET, baseURL: env.LAZY_URL });\n',
            "utf8",
        );

        await expect(authKeys()).resolves.toStrictEqual(["AUTH_SECRET", "AUTH_URL"]);
    });

    // `env` is the Worker's variables unless the file visibly makes its own object of that name.
    it("keeps the registry's key when `env` is a local object", async () => {
        expect.assertions(1);

        auth(
            [
                "declare const bindings: object;",
                "declare const readSecret: (b: object) => string;",
                "const env = { SIGNING_KEY: readSecret(bindings) };",
                "export const make = () => createAuth({ secret: env.SIGNING_KEY });",
            ].join("\n"),
        );

        await expect(authKeys()).resolves.toContain("AUTH_SECRET");
    });

    it.each([["let"], ["var"]])("keeps the registry's key when `env` is a %s object", async (keyword) => {
        expect.assertions(1);

        auth([`${keyword} env = { SIGNING_KEY: readSecret() };`, "export const make = () => createAuth({ secret: env.SIGNING_KEY });"].join("\n"));

        await expect(authKeys()).resolves.toContain("AUTH_SECRET");
    });

    it("keeps the registry's key when a destructuring reads a local `env` object", async () => {
        expect.assertions(1);

        auth(
            [
                "declare const readSecret: () => string;",
                "const env = { SIGNING_KEY: readSecret() };",
                "const { SIGNING_KEY } = env;",
                "export const make = () => createAuth({ secret: SIGNING_KEY });",
            ].join("\n"),
        );

        await expect(authKeys()).resolves.toContain("AUTH_SECRET");
    });

    // A `const` fixes the binding, not the object: a write between the declaration and the call changes what the call reads.
    it.each([
        ["a property assignment", "const o = { secret: env.OLD_SECRET };\no.secret = env.NEW_SECRET;", "createAuth(o)"],
        ["a property assignment before a spread", "const o = { secret: env.OLD_SECRET };\no.secret = env.NEW_SECRET;", "createAuth({ ...o })"],
        ["a bracket write", "const o = { secret: env.OLD_SECRET };\no['secret'] = env.NEW_SECRET;", "createAuth(o)"],
        ["an Object.assign", "const o = { secret: env.OLD_SECRET };\nObject.assign(o, overrides);", "createAuth(o)"],
        ["a pass to another function", "const o = { secret: env.OLD_SECRET };\npatch(o);", "createAuth(o)"],
    ])("keeps AUTH_SECRET when a const options object has %s", async (_name, setup, call) => {
        expect.assertions(1);

        auth(
            [
                "declare const env: Env;",
                "declare const overrides: object;",
                "declare const patch: (o: object) => void;",
                setup,
                `export const run = () => ${call};`,
            ].join("\n"),
        );

        await expect(authKeys()).resolves.toContain("AUTH_SECRET");
    });

    it.each([["createAuth(o)"], ["createAuth({ ...o })"]])("still reads a const options object nothing writes to, through %s", async (call) => {
        expect.assertions(1);

        auth(["declare const env: Env;", "const o = { secret: env.ONE_AUTH_SECRET };", `export const run = () => ${call};`].join("\n"));

        await expect(authKeys()).resolves.toStrictEqual(["ONE_AUTH_SECRET", "AUTH_URL"]);
    });

    // A call's result is not an options literal: what a helper returns depends on what runs in it, which this does not follow.
    it.each([
        ["a helper that returns the options", "const options = (env: Env) => ({ secret: env.SIGNING_KEY });", "createAuth(options(env))"],
        [
            "a helper whose `env` defaults to a local object",
            "const options = (env: Env = { SIGNING_KEY: 'x' } as Env) => ({ secret: env.SIGNING_KEY });",
            "createAuth(options())",
        ],
        [
            "a helper that reassigns its `env` before it returns",
            "const options = (env: Env) => { env = { SIGNING_KEY: 'x' } as Env; return { secret: env.SIGNING_KEY }; };",
            "createAuth(options(env))",
        ],
        [
            "an async helper spread over a plain secret",
            "const options = async (env: Env) => ({ secret: env.OVERRIDE_SECRET });",
            "createAuth({ secret: env.DEFAULT_SECRET, ...options(env) })",
        ],
    ])("keeps both registry names for %s", async (_name, helper, call) => {
        expect.assertions(1);

        auth(["declare const env: Env;", helper, `export const run = () => ${call};`].join("\n"));

        await expect(authKeys()).resolves.toStrictEqual(["AUTH_SECRET", "AUTH_URL"]);
    });

    // A `let` or `var` named `env` may hold anything by the read, whatever it was first set from.
    it.each([["let"], ["var"]])("keeps AUTH_SECRET when a %s `env` alias is reassigned to a local object", async (keyword) => {
        expect.assertions(1);

        auth(
            [
                "declare const local: { SIGNING_KEY: string };",
                `export const run = (c: { env: Env }) => {`,
                `    ${keyword} env = c.env;`,
                "    env = local as unknown as Env;",
                "    return createAuth({ secret: env.SIGNING_KEY });",
                "};",
            ].join("\n"),
        );

        await expect(authKeys()).resolves.toContain("AUTH_SECRET");
    });

    it("still reads a const `env` alias of the Worker's env", async () => {
        expect.assertions(1);

        auth(
            ["export const run = (c: { env: Env }) => {", "    const env = c.env;", "    return createAuth({ secret: env.ONE_AUTH_SECRET });", "};"].join("\n"),
        );

        await expect(authKeys()).resolves.toStrictEqual(["ONE_AUTH_SECRET", "AUTH_URL"]);
    });

    // A parameter, or a name destructured from one, is the Worker's only while nothing can put another object in its place.
    it.each([
        ["a parameter that is assigned another object", "export const run = (env: Env) => { env = local; return createAuth({ secret: env.SIGNING_KEY }); };"],
        [
            "a parameter that is assigned by a destructuring",
            "export const run = (env: Env) => { [env] = [local]; return createAuth({ secret: env.SIGNING_KEY }); };",
        ],
        ["a parameter with a default", "export const run = (env: Env = local) => createAuth({ secret: env.SIGNING_KEY });"],
        [
            "a let that is assigned after its declaration",
            "export const run = () => { let env: Env; env = local; return createAuth({ secret: env.SIGNING_KEY }); };",
        ],
        ["a name destructured from an app object", "export const run = () => { const { env } = config; return createAuth({ secret: env.SIGNING_KEY }); };"],
        ["an import from another module", 'import { env } from "./config";\nexport const run = () => createAuth({ secret: env.SIGNING_KEY });'],
        ["a property of an app object", "export const run = () => createAuth({ secret: config.env.SIGNING_KEY });"],
        ["an alias of a property of an app object", "export const run = () => { const env = config.env; return createAuth({ secret: env.SIGNING_KEY }); };"],
        ["a loop variable", "export const run = () => { for (const env of [local]) { return createAuth({ secret: env.SIGNING_KEY }); } };"],
        [
            "a name under a destructuring element that has a default",
            "export const run = ({ ctx: { env } = { env: local } }: { ctx?: { env: Env } }) => createAuth({ secret: env.SIGNING_KEY });",
        ],
        [
            "a name two levels down whose outer element has a default",
            "export const run = ({ a: { b: { env } } = { b: { env: local } } }: { a?: { b: { env: Env } } }) => createAuth({ secret: env.SIGNING_KEY });",
        ],
        [
            "a name in a class that sets its own `env` field",
            "class Gate extends DurableObject { env = local; sign() { return createAuth({ secret: this.env.SIGNING_KEY }); } }",
        ],
        [
            "a name destructured from a class's own `env` field",
            "class Gate extends DurableObject { env = local; sign() { const { SIGNING_KEY } = this.env; return createAuth({ secret: SIGNING_KEY }); } }",
        ],
        [
            "a name in a class that assigns `this.env` in its constructor",
            "class Gate extends DurableObject { constructor() { super(); this.env = local; } sign() { return createAuth({ secret: this.env.SIGNING_KEY }); } }",
        ],
        ["a `this.env` on an object literal's method", "const holder = { env: local, sign() { return createAuth({ secret: this.env.SIGNING_KEY }); } };"],
        [
            'a name in a class that assigns `this["env"]`',
            'class Gate extends DurableObject { constructor() { super(); this["env"] = local; } sign() { return createAuth({ secret: this.env.SIGNING_KEY }); } }',
        ],
        [
            "a name in the class after `this.env` is deleted",
            "class Gate extends DurableObject { sign() { delete this.env.SIGNING_KEY; return createAuth({ secret: this.env.SIGNING_KEY }); } }",
        ],
        [
            "a context whose `env` has a member deleted",
            "export const run = (c: { env: Env }) => { delete c.env.SIGNING_KEY; return createAuth({ secret: c.env.SIGNING_KEY }); };",
        ],
        [
            "a name extracted from a parameter under another key",
            "export const run = (_request: Request, { CONFIG: env }: { CONFIG: Env }) => createAuth({ secret: env.SIGNING_KEY });",
        ],
        [
            "a context whose `env` is assigned another object",
            "export const run = (c: { env: Env }) => { c.env = local; return createAuth({ secret: c.env.SIGNING_KEY }); };",
        ],
        [
            "a name destructured from a context whose `env` is replaced",
            "export const run = (c: { env: Env }) => { c.env = local; const { SIGNING_KEY } = c.env; return createAuth({ secret: SIGNING_KEY }); };",
        ],
        [
            "a context whose `env` is assigned through a bracket",
            'export const run = (c: { env: Env }) => { c["env"] = local; return createAuth({ secret: c.env.SIGNING_KEY }); };',
        ],
        [
            "a context whose `env` a destructuring assignment replaces",
            "export const run = (c: { env: Env }) => { ({ env: c.env } = { env: local }); return createAuth({ secret: c.env.SIGNING_KEY }); };",
        ],
        [
            "a context handed to Object.assign",
            "export const run = (c: { env: Env }) => { Object.assign(c, { env: local }); return createAuth({ secret: c.env.SIGNING_KEY }); };",
        ],
        [
            "a context assigned through a computed key",
            'export const run = (c: { env: Env }, key: "env") => { c[key] = local; return createAuth({ secret: c.env.SIGNING_KEY }); };',
        ],
        [
            "a context whose `env` gains a member",
            'export const run = (c: { env: Env }) => { c.env.SIGNING_KEY = "set here"; return createAuth({ secret: c.env.SIGNING_KEY }); };',
        ],
        [
            "a context whose `env` is handed to Object.assign",
            "export const run = (c: { env: Env }) => { Object.assign(c.env, local); return createAuth({ secret: c.env.SIGNING_KEY }); };",
        ],
        [
            "a context whose `env` is aliased by a destructuring assignment that is then written",
            'export const run = (c: { env: Env }) => { let held: Env; ({ env: held } = c); held.ONE_AUTH_SECRET = "set here"; return createAuth({ secret: c.env.ONE_AUTH_SECRET }); };',
        ],
        // Each function that writes to its first argument is a way to put a name on `env` that the Worker never supplied.
        ...[
            "Object.defineProperty(c.env, 'SIGNING_KEY', {})",
            "Object.defineProperties(c.env, {})",
            "Object.setPrototypeOf(c.env, local)",
            "Reflect.set(c.env, 'SIGNING_KEY', 'x')",
            "Reflect.deleteProperty(c.env, 'SIGNING_KEY')",
            "Reflect.defineProperty(c.env, 'SIGNING_KEY', {})",
            "Reflect.preventExtensions(c.env)",
            "Object.freeze(c.env)",
            "Object.seal(c.env)",
            "Object.preventExtensions(c.env)",
        ].map((write): [string, string] => [
            `a context whose \`env\` is handed to ${write.slice(0, write.indexOf("("))}`,
            `export const run = (c: { env: Env }) => { ${write}; return createAuth({ secret: c.env.SIGNING_KEY }); };`,
        ]),
        // The same calls spelled with a bracket, or with a name this cannot read.
        ...(
            [
                ['Object["assign"]', "Object['assign'](c.env, local)"],
                ['Reflect["set"]', "Reflect['set'](c.env, 'SIGNING_KEY', 'x')"],
                ["an Object function named by a computed key", "Object[name](c.env, local)"],
                ["a parenthesised Object.assign", "(Object.assign)(c.env, local)"],
                ['Reflect["deleteProperty"]', "Reflect['deleteProperty'](c.env, 'SIGNING_KEY')"],
                ['Object["freeze"]', "Object['freeze'](c.env)"],
            ] as ReadonlyArray<readonly [string, string]>
        ).map(([label, write]): [string, string] => [
            `a context whose \`env\` is handed to ${label}`,
            `declare const name: string;\nexport const run = (c: { env: Env }) => { ${write}; return createAuth({ secret: c.env.SIGNING_KEY }); };`,
        ]),
        // A write through a name bound to the env or its context is a write to it, even though the read goes by the original path.
        [
            "a context whose `env` is written through a const alias",
            "export const run = (c: { env: Env }) => { const runtimeEnv = c.env; runtimeEnv.SIGNING_KEY = runtimeEnv.REAL_SECRET; return createAuth({ secret: c.env.SIGNING_KEY }); };",
        ],
        [
            "a context whose `env` is handed to Object.assign through an alias of an alias",
            "export const run = (c: { env: Env }) => { const a = c.env; const b = a as Env; Object.assign(b, local); return createAuth({ secret: c.env.SIGNING_KEY }); };",
        ],
        [
            "a context whose `env` is destructured and then written",
            "export const run = (c: { env: Env }) => { const { env: held } = c; held.SIGNING_KEY = 'x'; return createAuth({ secret: c.env.SIGNING_KEY }); };",
        ],
        [
            "a context bound to another name that replaces its `env`",
            "export const run = (c: { env: Env }) => { const d = c; d.env = local; return createAuth({ secret: c.env.SIGNING_KEY }); };",
        ],
        [
            "a context whose `env` is written through a name assigned after its declaration",
            "export const run = (c: { env: Env }) => { let held: Env; held = c.env; held.SIGNING_KEY = held.REAL_SECRET; return createAuth({ secret: c.env.SIGNING_KEY }); };",
        ],
        [
            "a context whose rest copy writes to its `env`",
            "export const run = (c: { env: Env }) => { const { ...rest } = c; rest.env.SIGNING_KEY = 'x'; return createAuth({ secret: c.env.SIGNING_KEY }); };",
        ],
        // A receiver with no declaration here is a global another file installed, not the runtime's.
        ["a name read off a global an app installs", "export const run = () => createAuth({ secret: appGlobals.env.SIGNING_KEY });"],
        [
            "the runtime's `process` whose `env` gains a member",
            "export const run = () => { process.env.SIGNING_KEY = process.env.REAL_SECRET; return createAuth({ secret: process.env.SIGNING_KEY }); };",
        ],
        [
            "a global `env` that gains a member",
            "export const run = () => { env.SIGNING_KEY = env.REAL_SECRET; return createAuth({ secret: env.SIGNING_KEY }); };",
        ],
        ["a global `env` handed to Object.assign", "export const run = () => { Object.assign(env, local); return createAuth({ secret: env.SIGNING_KEY }); };"],
        [
            "an import of another export of the Workers runtime under the name `env`",
            'import { waitUntil as env } from "cloudflare:workers";\nexport const run = () => createAuth({ secret: env.SIGNING_KEY });',
        ],
        [
            "a renamed import of the Workers runtime's `env` that gains a member",
            'import { env as workerEnv } from "cloudflare:workers";\nexport const run = () => { workerEnv.SIGNING_KEY = "x"; return createAuth({ secret: workerEnv.SIGNING_KEY }); };',
        ],
        [
            "a parameter handed to Reflect by bracket",
            "export const run = (env: Env) => { Reflect['set'](env, 'SIGNING_KEY', env.REAL_SECRET); return createAuth({ secret: env.SIGNING_KEY }); };",
        ],
        [
            "a parameter written through a const alias",
            "export const run = (env: Env) => { const bindings = env; bindings.SIGNING_KEY = bindings.REAL_SECRET; return createAuth({ secret: env.SIGNING_KEY }); };",
        ],
        // The same writes, through the `env` binding itself instead of the context that holds it.
        [
            "a parameter that gains a member",
            'export const run = (env: Env) => { env.SIGNING_KEY = "set here"; return createAuth({ secret: env.SIGNING_KEY }); };',
        ],
        [
            "a destructured parameter handed to Object.assign",
            "export const run = ({ env }: { env: Env }) => { Object.assign(env, local); return createAuth({ secret: env.SIGNING_KEY }); };",
        ],
        [
            "a const alias of the context's env that gains a member",
            'export const run = (c: { env: Env }) => { const env = c.env; env.SIGNING_KEY = "set here"; return createAuth({ secret: env.SIGNING_KEY }); };',
        ],
        [
            "a name read after the class's `this.env` gains a member",
            'class Gate extends DurableObject { sign() { this.env.SIGNING_KEY = "set here"; return createAuth({ secret: this.env.SIGNING_KEY }); } }',
        ],
        [
            "a class handed to Object.assign through `this`",
            "class Gate extends DurableObject { sign() { Object.assign(this, { env: local }); return createAuth({ secret: this.env.SIGNING_KEY }); } }",
        ],
        // `this` is the class's instance only where nothing binds another receiver between the read and the class.
        [
            "an object literal's method inside a Durable Object's method",
            "class Gate extends DurableObject { sign() { const helper = { env: local, make() { return createAuth({ secret: this.env.SIGNING_KEY }); } }; return helper.make(); } }",
        ],
        [
            "an ordinary function inside a Durable Object's method",
            "class Gate extends DurableObject { sign() { return function (this: { env: Env }) { return createAuth({ secret: this.env.SIGNING_KEY }); }.call({ env: local }); } }",
        ],
        ["a static member of a Durable Object", "class Gate extends DurableObject { static sign() { return createAuth({ secret: this.env.SIGNING_KEY }); } }"],
        ["a class with no base that the runtime builds", "class Gate { sign() { return createAuth({ secret: this.env.SIGNING_KEY }); } }"],
        // A base this cannot see into may give the class an `env` of its own.
        [
            "a class whose app base class declares its own `env`",
            "class Base { env = local; }\nclass Gate extends Base { sign() { return createAuth({ secret: this.env.SIGNING_KEY }); } }",
        ],
        [
            "a class whose app base class has an `env` getter",
            "class Base { get env() { return local; } }\nclass Gate extends Base { sign() { return createAuth({ secret: this.env.SIGNING_KEY }); } }",
        ],
        [
            "a class that extends a Durable Object from another module",
            'import { DurableObject } from "./my-durable-object";\nclass Gate extends DurableObject { sign() { return createAuth({ secret: this.env.SIGNING_KEY }); } }',
        ],
        [
            "a class that extends a runtime class that carries no `env`",
            'import { RpcTarget } from "cloudflare:workers";\nclass Gate extends RpcTarget { sign() { return createAuth({ secret: this.env.SIGNING_KEY }); } }',
        ],
        [
            "a class that extends another runtime class under a Durable Object's name",
            'import { RpcTarget as DurableObject } from "cloudflare:workers";\nclass Gate extends DurableObject { sign() { return createAuth({ secret: this.env.SIGNING_KEY }); } }',
        ],
        [
            "a class that extends a file-local class named like a Durable Object",
            "class DurableObject { env = local; }\nclass Gate extends DurableObject { sign() { return createAuth({ secret: this.env.SIGNING_KEY }); } }",
        ],
        [
            "a class that extends a global that is not one of the runtime's",
            "class Gate extends Unrelated { sign() { return createAuth({ secret: this.env.SIGNING_KEY }); } }",
        ],
        [
            "a class that extends a mixin of the runtime's base",
            "class Gate extends mixin(DurableObject) { sign() { return createAuth({ secret: this.env.SIGNING_KEY }); } }",
        ],
        [
            "a name in a class with an `env` constructor parameter property",
            "class Gate extends DurableObject { constructor(private env: Env) { super(); } sign() { return createAuth({ secret: this.env.SIGNING_KEY }); } }",
        ],
        // A computed member may be named `env` by a constant this cannot follow, so the instance's `env` is not the runtime's.
        [
            "a computed member name that is a constant",
            'const ENV_FIELD = "env" as const;\nclass Gate extends DurableObject { [ENV_FIELD] = local; sign() { return createAuth({ secret: this.env.SIGNING_KEY }); } }',
        ],
    ])("keeps both registry names when `env` is %s", async (_name, body) => {
        expect.assertions(1);

        auth(["declare const local: Env;", "declare const config: { env: Env };", body].join("\n"));

        await expect(authKeys()).resolves.toStrictEqual(["AUTH_SECRET", "AUTH_URL"]);
    });

    it("still reads a name destructured with no default along the way", async () => {
        expect.assertions(1);

        auth("export const run = ({ ctx: { env } }: { ctx: { env: Env } }) => createAuth({ secret: env.ONE_AUTH_SECRET });");

        await expect(authKeys()).resolves.toStrictEqual(["ONE_AUTH_SECRET", "AUTH_URL"]);
    });

    // A nested arrow captures the instance's `this`, and the runtime's own classes are the ones whose `env` it supplies.
    it.each([
        ["a nested arrow function", "class Gate extends DurableObject { sign() { return [1].map(() => createAuth({ secret: this.env.ONE_AUTH_SECRET })); } }"],
        [
            "a base imported from cloudflare:workers",
            'import { WorkerEntrypoint } from "cloudflare:workers";\nclass Gate extends WorkerEntrypoint { sign() { return createAuth({ secret: this.env.ONE_AUTH_SECRET }); } }',
        ],
        ["a field initializer", "class Gate extends DurableObject { make = () => createAuth({ secret: this.env.ONE_AUTH_SECRET }); }"],
        [
            "a nested class that sets its own `this.env`",
            "declare const local: Env;\nclass Gate extends DurableObject { sign() { class Inner { constructor() { this.env = local; } } return createAuth({ secret: this.env.ONE_AUTH_SECRET }); } }",
        ],
        [
            "an object method that sets its own `this.env`",
            "declare const local: Env;\nclass Gate extends DurableObject { sign() { const o = { run() { this.env = local; } }; return createAuth({ secret: this.env.ONE_AUTH_SECRET }); } }",
        ],
        [
            "a base imported under another name",
            'import { DurableObject as DO } from "cloudflare:workers";\nclass Gate extends DO { sign() { return createAuth({ secret: this.env.ONE_AUTH_SECRET }); } }',
        ],
        // A static member is the class's, not the instance's: the instance's `env` is still the runtime's.
        [
            "a static member named `env`",
            "class Gate extends DurableObject { static env: Env; sign() { return createAuth({ secret: this.env.ONE_AUTH_SECRET }); } }",
        ],
        [
            "a workflow base imported under another name",
            'import { WorkflowEntrypoint as Flow } from "cloudflare:workers";\nclass Gate extends Flow { sign() { return createAuth({ secret: this.env.ONE_AUTH_SECRET }); } }',
        ],
    ])("still reads `this.env` through %s", async (_name, body) => {
        expect.assertions(1);

        auth(body);

        await expect(authKeys()).resolves.toStrictEqual(["ONE_AUTH_SECRET", "AUTH_URL"]);
    });

    // A name bound to the env that nothing writes through leaves the Worker's `env` as it was.
    it.each([
        ["a const alias that is only read", "const held = c.env; void held.OTHER;"],
        ["a destructured env that is only read", "const { env: held } = c; void held.OTHER;"],
        ["a context bound to another name and read", "const d = c; void d.env.OTHER;"],
        ["a literal bracket call to a function that does not write", "Object['keys'](c.env);"],
        ["an entries call", "Object.entries(c.env);"],
        ["a Reflect call that only reads", "Reflect.has(c.env, 'OTHER');"],
        ["a copy made with Object.assign", "Object.assign({}, c.env);"],
        // Pointing a name at another object leaves the object it was bound to as it was.
        ["a destructured env name that is pointed elsewhere", "let { env: held } = c; held = {} as Env;"],
        ["a name bound to the env that is pointed elsewhere", "let held = c.env; held = {} as Env;"],
        ["a name assigned the env after its declaration that is only read", "let held: Env; held = c.env; void held.OTHER;"],
        // A sibling destructured out of the context is not its `env`.
        ["a destructured sibling that is written", "const { state } = c; state.ready = true;"],
        ["a rest copy of the context written at another member", "const { ...rest } = c; rest.state = 1;"],
        ["a rest copy of the env written", "const { ...copy } = c.env; copy.ADDED = 'x';"],
    ])("still reads a context with %s", async (_name, use) => {
        expect.assertions(1);

        auth(`export const run = (c: { env: Env }) => { ${use} return createAuth({ secret: c.env.ONE_AUTH_SECRET }); };`);

        await expect(authKeys()).resolves.toStrictEqual(["ONE_AUTH_SECRET", "AUTH_URL"]);
    });

    // Writing to the context other than its `env` leaves the Worker's `env` as it was.
    it.each([
        ["a member by name", 'c.user = "a";'],
        ["a member by string key", 'c["user"] = "a";'],
    ])("still reads a context that has %s written", async (_name, write) => {
        expect.assertions(1);

        auth(`export const run = (c: { env: Env; user?: string }) => { ${write} return createAuth({ secret: c.env.ONE_AUTH_SECRET }); };`);

        await expect(authKeys()).resolves.toStrictEqual(["ONE_AUTH_SECRET", "AUTH_URL"]);
    });

    // The runtime supplies `this.env` to a class that does not set one itself.
    it("still reads `this.env` in a class that does not declare its own", async () => {
        expect.assertions(1);

        auth("class Gate extends DurableObject { sign() { return createAuth({ secret: this.env.ONE_AUTH_SECRET }); } }");

        await expect(authKeys()).resolves.toStrictEqual(["ONE_AUTH_SECRET", "AUTH_URL"]);
    });

    it("reads a name through the `env` the Workers runtime exports", async () => {
        expect.assertions(1);

        auth(['import { env } from "cloudflare:workers";', "export const run = () => createAuth({ secret: env.ONE_AUTH_SECRET });"].join("\n"));

        await expect(authKeys()).resolves.toStrictEqual(["ONE_AUTH_SECRET", "AUTH_URL"]);
    });

    // The export's own name decides, whatever the import calls it.
    it.each([
        ["read directly", "createAuth({ secret: workerEnv.ONE_AUTH_SECRET })"],
        ["aliased by a const named `env`", "{ const env = workerEnv as Env; return createAuth({ secret: env.ONE_AUTH_SECRET }); }"],
    ])("reads a name through the Workers runtime's `env` imported under another name, %s", async (_name, body) => {
        expect.assertions(1);

        auth(['import { env as workerEnv } from "cloudflare:workers";', `export const run = () => ${body};`].join("\n"));

        await expect(authKeys()).resolves.toStrictEqual(["ONE_AUTH_SECRET", "AUTH_URL"]);
    });

    // The runtime installs `process`, and `env` as a global; neither is the app's while the file leaves them as they were.
    it.each([
        ["`process.env`", "createAuth({ secret: process.env.ONE_AUTH_SECRET })"],
        ["the global `env`", "createAuth({ secret: env.ONE_AUTH_SECRET })"],
    ])("reads a name through %s that nothing writes", async (_name, body) => {
        expect.assertions(1);

        auth(`export const run = () => ${body};`);

        await expect(authKeys()).resolves.toStrictEqual(["ONE_AUTH_SECRET", "AUTH_URL"]);
    });

    // Another module can import an exported object and write to it before the call: this file's reference list cannot see that.
    it.each([
        ["an exported const", "export const o = { secret: env.OLD_AUTH_SECRET };"],
        ["a const in an export list", "const o = { secret: env.OLD_AUTH_SECRET };\nexport { o };"],
    ])("keeps both registry names when the options object is %s", async (_name, declaration) => {
        expect.assertions(1);

        auth(["declare const env: Env;", declaration, "export const run = () => createAuth(o);"].join("\n"));

        await expect(authKeys()).resolves.toStrictEqual(["AUTH_SECRET", "AUTH_URL"]);
    });

    // A type that names the object, and the casts the resolver already looks through, are not writes or escapes.
    it.each([
        ["a type query on it", "type Same = typeof o;", "createAuth(o)"],
        ["an angle-bracket assertion", "", "createAuth(<object>o)"],
        ["a parenthesised spread", "", "createAuth({ ...(o) })"],
        ["a spread through `as`", "", "createAuth({ ...(o as object) })"],
    ])("still reads a const options object used through %s", async (_name, extra, call) => {
        expect.assertions(1);

        auth(["declare const env: Env;", "const o = { secret: env.ONE_AUTH_SECRET };", extra, `export const run = () => ${call};`].join("\n"));

        await expect(authKeys()).resolves.toStrictEqual(["ONE_AUTH_SECRET", "AUTH_URL"]);
    });

    // Another module that takes the factory from here, or loads the package without naming it, can call it with any options.
    it.each([
        ["a named re-export", 'export { createAuth as make } from "@lunora/auth";'],
        ["a star re-export", 'export * from "@lunora/auth";'],
        ["a namespace re-export", 'export * as lunoraAuth from "@lunora/auth";'],
        ["a local export list", 'import { createAuth } from "@lunora/auth";\nexport { createAuth };'],
        ["a named re-export beside a type-only one", 'export { type AuthOptions, createAuth as make } from "@lunora/auth";'],
        ["an exported namespace import", 'import * as lunoraAuth from "@lunora/auth";\nexport { lunoraAuth };'],
        ["a lazy load that never names createAuth", 'export const load = () => import("@lunora/auth");'],
        ["a lazy load through a template literal", "export const load = () => import(`@lunora/auth`);"],
    ])("keeps AUTH_SECRET when another file exposes the factory through %s", async (_name, other) => {
        expect.assertions(1);

        auth("export const a = (env: Env) => createAuth({ secret: env.ONE_AUTH_SECRET });");
        writeFileSync(join(root, "lunora", "other.ts"), `${other}\n`, "utf8");

        await expect(authKeys()).resolves.toStrictEqual(["AUTH_SECRET", "AUTH_URL"]);
    });

    it("still reads the call when another file re-exports the package's other members and types", async () => {
        expect.assertions(1);

        auth("export const a = (env: Env) => createAuth({ secret: env.ONE_AUTH_SECRET });");
        writeFileSync(
            join(root, "lunora", "other.ts"),
            'export { handleAuthRequest } from "@lunora/auth";\nexport type * from "@lunora/auth";\nexport type { AuthOptions } from "@lunora/auth";\n',
            "utf8",
        );

        await expect(authKeys()).resolves.toStrictEqual(["ONE_AUTH_SECRET", "AUTH_URL"]);
    });

    // Only the root and `./worker` export `createAuth`: a plugin subpath cannot hand the factory to anyone, so loading or re-exporting it hides no call.
    it.each([
        ["a lazy load of a plugin subpath", 'export const load = () => import("@lunora/auth/plugins");'],
        ["a star re-export of a plugin subpath", 'export * from "@lunora/auth/plugins/passkey";'],
        ["an exported namespace import of a plugin subpath", 'import * as plugins from "@lunora/auth/plugins";\nexport { plugins };'],
    ])("still reads the call when another file touches the package through %s", async (_name, other) => {
        expect.assertions(1);

        auth("export const a = (env: Env) => createAuth({ secret: env.ONE_AUTH_SECRET });");
        writeFileSync(join(root, "lunora", "other.ts"), `${other}\n`, "utf8");

        await expect(authKeys()).resolves.toStrictEqual(["ONE_AUTH_SECRET", "AUTH_URL"]);
    });

    it.each([
        [
            "an aliased call through the `./worker` subpath that reads another name",
            'import { createAuth as make } from "@lunora/auth/worker";\nexport const b = (env: Env) => make({ secret: env.TWO_AUTH_SECRET });',
        ],
        ["a lazy load of the `./worker` subpath", 'export const load = () => import("@lunora/auth/worker");'],
    ])("keeps AUTH_SECRET for %s", async (_name, other) => {
        expect.assertions(1);

        auth("export const a = (env: Env) => createAuth({ secret: env.ONE_AUTH_SECRET });");
        writeFileSync(join(root, "lunora", "other.ts"), `${other}\n`, "utf8");

        await expect(authKeys()).resolves.toStrictEqual(["AUTH_SECRET", "AUTH_URL"]);
    });

    // A type export hands another module no function to call, so it adds no call this cannot read.
    it.each([
        ["a type-only re-export specifier", 'export { type createAuth } from "@lunora/auth";'],
        ["a type-only re-export statement", 'export type { createAuth } from "@lunora/auth";'],
        ["a type-only specifier in a local export list", 'import { createAuth } from "@lunora/auth";\nexport { type createAuth };'],
        ["a type-only local export list", 'import { createAuth } from "@lunora/auth";\nexport type { createAuth };'],
    ])("still reads the options when another file exports the factory as %s", async (_name, other) => {
        expect.assertions(1);

        auth("export const a = (env: Env) => createAuth({ secret: env.ONE_AUTH_SECRET });");
        writeFileSync(join(root, "lunora", "other.ts"), `${other}\n`, "utf8");

        await expect(authKeys()).resolves.toStrictEqual(["ONE_AUTH_SECRET", "AUTH_URL"]);
    });

    // Another export read off the namespace by a literal bracket is no more a second factory than the same read by a dot.
    it("still reads the options when the namespace's other export is read by a bracket", async () => {
        expect.assertions(1);

        auth(
            [
                'import * as lunoraAuth from "@lunora/auth";',
                "export const a = (env: Env) => lunoraAuth.createAuth({ secret: env.ONE_AUTH_SECRET });",
                'export const handler = lunoraAuth["handleAuthRequest"];',
            ].join("\n"),
        );

        await expect(authKeys()).resolves.toStrictEqual(["ONE_AUTH_SECRET", "AUTH_URL"]);
    });

    // The registry's rename source carries `\w+` and `.dev.vars` keys are written as `[A-Za-z_]\w*`: a name outside that is dropped after the fact.
    it.each([["BETTER-AUTH-SECRET"], ["better.auth.secret"], ["1_SECRET"], ["SECRET KEY"]])(
        "keeps AUTH_SECRET for the name %s the registry cannot carry",
        async (name) => {
            expect.assertions(2);

            auth(`export const make = (env: Env) => createAuth({ secret: env["${name}"] });`);

            // The resolver itself declines, rather than returning a name the registry's rename grammar would drop afterwards.
            expect(authEnvKeys(new Set([join(root, "lunora", "auth.ts")]), true)).toStrictEqual({});
            await expect(authKeys()).resolves.toContain("AUTH_SECRET");
        },
    );
});
