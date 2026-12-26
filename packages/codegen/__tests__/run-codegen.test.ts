import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { LunoraPayment } from "@lunora/payment";
import { ModuleKind, ModuleResolutionKind, Project, ScriptTarget, ts } from "ts-morph";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { emitQueues, queueAliasFindings, UMBRELLA_BASE_PACKAGES } from "../src/emit";
import {
    createCodegenProject,
    emitApi,
    emitDataModel,
    emitDrizzleSchema,
    emitFunctions,
    emitServer,
    emitShard,
    emitVectors,
    refreshCodegenProject,
    runCodegen,
} from "../src/index";
import type { FunctionIR, SchemaIR, ShapeIR } from "../src/ir";
import emittedJsonData from "./emitted-json-data";

const here = dirname(fileURLToPath(import.meta.url));
const fixtureRoot = join(here, "fixtures", "simple");
const expectedDirectory = join(fixtureRoot, "expected", "_generated");
const SCHEMA_NOT_FOUND_RE = /schema\.ts not found/u;

type CallableKey = { [K in keyof LunoraPayment]: LunoraPayment[K] extends (...args: never[]) => unknown ? K : never }[keyof LunoraPayment];

// Fails to type-check when a method is added to or removed from `LunoraPayment`.
const PAYMENT_METHODS = {
    attach: true,
    cancelPayment: true,
    cancelSubscription: true,
    capturePayment: true,
    check: true,
    createCheckout: true,
    createPortalSession: true,
    getSubscriptionStatus: true,
    handleWebhook: true,
    listBalances: true,
    listSubscriptions: true,
    refundPayment: true,
    resumeSubscription: true,
    scoped: true,
    settlePendingRefund: true,
    track: true,
    updateSubscription: true,
} satisfies Record<CallableKey, true>;

/**
 * Slice a single `export interface <Name> ... { ... }` block out of emitted
 * `server.ts` so a ctx-augmentation assertion can scope to exactly one context
 * (e.g. assert a field is on `ActionCtx` but absent from `QueryCtx`).
 */
const ctxInterface = (server: string, name: "ActionCtx" | "MutationCtx" | "QueryCtx"): string => {
    const start = server.indexOf(`export interface ${name} `);
    const open = server.indexOf("{", start);
    const close = server.indexOf("\n}", open);

    return server.slice(open, close);
};

/** Every relative `import("…")` qualifier the emitted text carries — the ones that must resolve from inside `_generated/`. */
const RELATIVE_QUALIFIER_RE = /import\("(?<specifier>\.\.?\/[^"]+)"\)/gu;

/** TS2307 unresolved module, TS2835 missing extension, TS5097 a `.ts` extension the config does not allow. */
const UNRESOLVED_DIAGNOSTIC_CODES = new Set([2307, 2835, 5097]);

/**
 * Every relative qualifier in `rendered` that does not resolve from
 * `lunora/_generated/`, asked of the compiler rather than of a path heuristic.
 *
 * Seven distinct compile errors have shipped inside generated output — each
 * caught late, then pinned afterwards by a `toContain` on the one string that
 * was wrong at the time. A qualifier is not a string though, it is a promise
 * that a module exists, so this writes the qualifiers into a probe file beside
 * the files that will carry them and lets TypeScript answer.
 *
 * Deliberately compiled under a config of its own rather than the app's: what
 * makes these failures unrepairable is that the generated files are read
 * elsewhere — by a sibling package, or under a dedicated strict config for
 * generated output, the pattern this repo itself ships. A qualifier that needs
 * the authoring project's own settings to resolve has already lost.
 *
 * Scoped to the probe file, so a fixture workdir with no `node_modules` does not
 * drown the answer in unresolved `@lunora/*` imports from `api.ts` itself.
 */
const unresolvableQualifiers = (root: string, rendered: ReadonlyArray<string>): string[] => {
    const specifiers = [...new Set(rendered.flatMap((text) => [...text.matchAll(RELATIVE_QUALIFIER_RE)].map((match) => match.groups?.specifier ?? "")))];

    if (specifiers.length === 0) {
        return [];
    }

    const probePath = join(root, "lunora", "_generated", "qualifier-probe.ts");

    writeFileSync(probePath, specifiers.map((specifier, index) => `export type Probe${String(index)} = import("${specifier}");`).join("\n"));

    const project = new Project({
        compilerOptions: {
            module: ModuleKind.NodeNext,
            moduleResolution: ModuleResolutionKind.NodeNext,
            noEmit: true,
            strict: true,
            target: ScriptTarget.ES2022,
        },
        skipAddingFilesFromTsConfig: true,
        useInMemoryFileSystem: false,
    });
    const unresolved = project
        .addSourceFileAtPath(probePath)
        .getPreEmitDiagnostics()
        .filter((diagnostic) => UNRESOLVED_DIAGNOSTIC_CODES.has(diagnostic.getCode()))
        .map((diagnostic) => specifiers[(diagnostic.getSourceFile()?.getLineAndColumnAtPos(diagnostic.getStart() ?? 0).line ?? 1) - 1] ?? "");

    rmSync(probePath, { force: true });

    return unresolved;
};

/**
 * The terminal types of the builder chains, declared locally so a probe file
 * RESOLVES inside a fixture workdir that has no `node_modules`. The
 * dropped-procedure check is type-level, and against an unresolvable
 * `@lunora/server` every type is `any` — so a probe that imports the real
 * package tests the unavailable path, never the check. Only the terminal
 * identities are mirrored; `__tests__/discover/unregistered-procedures.test.ts`
 * covers the per-kind detail.
 */
const PROBE_BUILDERS = `export interface RegisteredFunction<A, R, Kind extends "query" | "mutation" | "action"> {
    handler: (context: unknown, args: A) => R;
    kind: Kind;
}
export type RegisteredQuery<A, R> = RegisteredFunction<A, R, "query">;
export declare const probeQuery: { input<A>(validators: A): { query<R>(handler: (options: { args: A }) => R): RegisteredQuery<A, Awaited<R>> } };
`;

let workdir: string;

describe("run-codegen", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-codegen-"));
        cpSync(join(fixtureRoot, "lunora"), join(workdir, "lunora"), { recursive: true });
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    describe("runCodegen", () => {
        it("emits dataModel.ts with per-table Doc interfaces", () => {
            expect.assertions(6);

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            expect(result.generated.dataModel).toContain('TableName = "messages" | "users"');
            expect(result.generated.dataModel).toContain("export interface Doc_messages");
            expect(result.generated.dataModel).toContain("export interface Doc_users");
            expect(result.generated.dataModel).toContain('_id: Id<"messages">');
            expect(result.generated.dataModel).toContain('channelId: Id<"channels">;');
            expect(result.generated.dataModel).toContain("text: string;");
        });

        it('hands the worker the tables an .rls("required") schema protects, and nothing without the mode', () => {
            expect.assertions(2);

            const schemaSource = (chain: string): string =>
                `import { defineSchema, defineTable, v } from "@lunora/server";\n\nexport const schema = defineSchema({ docs: defineTable({ body: v.string() }), lobby: defineTable({ body: v.string() }).public() })${chain};\n\nexport default schema;\n`;

            writeFileSync(join(workdir, "lunora", "schema.ts"), schemaSource(`.rls("required")`));

            expect(runCodegen({ dryRun: true, projectRoot: workdir, wranglerQueueProducers: [] }).generated.app).toMatch(
                /^ {12}rlsProtectedTables: \["docs"\],$/mu,
            );

            writeFileSync(join(workdir, "lunora", "schema.ts"), schemaSource(""));

            expect(runCodegen({ dryRun: true, projectRoot: workdir, wranglerQueueProducers: [] }).generated.app).not.toContain("rlsProtectedTables");
        });

        it('reads .rls("required") off the export when the schema is bound to a local first', () => {
            expect.assertions(1);

            writeFileSync(
                join(workdir, "lunora", "schema.ts"),
                `import { defineSchema, defineTable, v } from "@lunora/server";\n\nconst schema = defineSchema({ docs: defineTable({ body: v.string() }) });\n\nexport default schema.rls("required");\n`,
            );

            expect(runCodegen({ dryRun: true, projectRoot: workdir, wranglerQueueProducers: [] }).generated.app).toMatch(
                /^ {12}rlsProtectedTables: \["docs"\],$/mu,
            );
        });

        it("pins voice sessions without an acknowledgement, and refuses DO-backed auth until acknowledged", () => {
            expect.assertions(3);

            const schemaSource = (chain: string): string =>
                `import { defineSchema, defineTable, v } from "@lunora/server";\n\nexport const schema = defineSchema({ notes: defineTable({ body: v.string() }) })${chain};\n\nexport default schema;\n`;

            writeFileSync(join(workdir, "lunora", "schema.ts"), schemaSource(`.jurisdiction("eu")`));
            writeFileSync(
                join(workdir, "lunora", "agents.ts"),
                `import { defineAgent } from "@lunora/agent";\nexport const support = defineAgent({ model: "m", voice: {} });\n`,
            );

            // A voice session object stores nothing (transcripts are shard rows, already
            // pinned), so a voice-only app passes and its voice namespaces are pinned
            // through the worker's jurisdiction.
            const voiceOnly = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).generated.app;

            expect([voiceOnly.includes('jurisdiction: "eu"'), voiceOnly.includes("options.voiceAgents = {")]).toStrictEqual([true, true]);

            mkdirSync(join(workdir, "src"), { recursive: true });
            writeFileSync(
                join(workdir, "src", "index.ts"),
                `import { app } from "./app";\nexport default app.auth({ namespace: (env) => env.AUTH, options: () => ({}) }).build();\n`,
            );

            // An app that already declared `.jurisdiction()` upgrades with no schema
            // change: this is the only thing that stops its users starting empty.
            expect(() => runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] })).toThrow(/DO-backed auth[\s\S]*src\/index\.ts:2/u);

            writeFileSync(join(workdir, "lunora", "schema.ts"), schemaSource(`.jurisdiction("eu", { pinAuth: true })`));

            expect(runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).generated.app).toContain('jurisdiction: "eu"');
        });

        it("hands the worker the agent classes, so a scheduled agent job's forged shardKey is stripped", () => {
            expect.assertions(2);

            writeFileSync(
                join(workdir, "lunora", "agents.ts"),
                `import { defineAgent } from "@lunora/agent";\nexport const support = defineAgent({ model: "m" });\n`,
            );

            const { app, shard } = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).generated;

            // Without this list the worker passes a scheduled agent job's args straight through.
            expect(app).toContain('options.agentWorkflows = ["SupportAgentWorkflow"];');
            // A scheduled agent run starts on the shard that scheduled it, as every job does.
            expect(shard).toContain("withDeferredSchedules(schedulerBase, this.scheduleOutbox(), () => caller.userId, this.currentShardKey())");
        });

        it("requires agents for a declared agent even without a ctx.ai read", () => {
            expect.assertions(2);

            writeFileSync(
                join(workdir, "lunora", "agents.ts"),
                `import { defineAgent } from "@lunora/agent";\nexport const support = defineAgent({ model: "m" });\n`,
            );
            writeFileSync(
                join(workdir, "package.json"),
                JSON.stringify({ dependencies: { "@lunora/agent": "*", "@lunora/d1": "*", "@lunora/storage": "*" }, name: "agent-app" }),
            );

            // The agent's model runtime bundles `@lunora/ai/create`, whose provider
            // import a bundler cannot resolve without the optional peer.
            expect(() => runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] })).toThrow(/ {2}- agents — .*optional peer.*pnpm add agents/u);

            writeFileSync(
                join(workdir, "package.json"),
                JSON.stringify({
                    dependencies: { "@lunora/agent": "*", "@lunora/d1": "*", "@lunora/storage": "*", agents: "*", ai: "*", "@ai-sdk/provider-utils": "*" },
                    name: "agent-app",
                }),
            );

            expect(() => runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] })).not.toThrow();
        });

        it("narrows ctx.db.asId to a real TableName", () => {
            expect.assertions(5);

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            // The conditional `AsIdTable` is what makes a misspelled literal fail. An
            // intersection with a wide `(string, string) => string` overload would look
            // narrowed but silently fall through for a bad literal — verified by probe —
            // so assert the emitted form has no such overload.
            expect(result.generated.server).toContain("type AsIdTable<T extends string> = T extends TableName ? T : string extends T ? T : never;");
            expect(result.generated.server).toContain("type TypedAsId = <T extends string>(tableName: AsIdTable<T>, id: string) => IdOfTable<T & TableName>;");
            expect(result.generated.server).not.toContain("(tableName: string, id: string) => string)");
            expect(ctxInterface(result.generated.server, "QueryCtx")).toContain("asId: TypedAsId");
            // Overridden, so the wide `<T extends string>` signature is omitted first.
            expect(result.generated.server).toContain('Omit<DatabaseReader, "asId" | "query" | "get">');
        });

        it("excludes an add-on's tables from AppTableName while keeping them in TableName", () => {
            expect.assertions(4);

            // Replace the fixture schema with one that pulls in an extension, the shape
            // `.extend(ratelimit.extension)` produces in a real app.
            writeFileSync(
                join(workdir, "lunora", "schema.ts"),
                `import { defineSchema, defineSchemaExtension, defineTable, v } from "@lunora/server";

export default defineSchema({
    nodes: defineTable({ text: v.string() }),
}).extend(
    defineSchemaExtension("ratelimit", {
        tables: { buckets: defineTable({ key: v.string() }) },
    }),
);
`,
                "utf8",
            );

            const result = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

            // The add-on's table is real and queryable…
            expect(result.generated.dataModel).toContain('TableName = "nodes" | "ratelimit_buckets"');
            expect(result.generated.dataModel).toContain("export interface Doc_ratelimit_buckets");
            // …but an app enumerating its own tables never has to mention it.
            expect(result.generated.dataModel).toContain('AppTableName = "nodes"');
            expect(result.generated.dataModel).not.toContain('AppTableName = "nodes" | "ratelimit_buckets"');
        });

        it("rejects two http-stream route files whose namespaces collide", () => {
            expect.assertions(1);

            // `renderHttpStreamsRef` groups streaming routes by `sanitizeNamespace(file)`
            // into both the `HttpStreamsRef` interface and the `httpStreams` object
            // literal, but http routes were never fed to the collision assert — so
            // `feed-a.ts` + `feed_a.ts` emitted the key `feed_a` twice (TS2300 in the
            // interface, TS1117 in the literal) inside generated code, with nothing
            // naming either source file. That is the exact failure the assert exists
            // to replace.
            writeFileSync(
                join(workdir, "lunora", "feed-a.ts"),
                `import { httpRoute } from "@lunora/server";
                 export const feed = httpRoute.get("/api/a").stream(async function* () { yield "a"; });
                `,
            );
            writeFileSync(
                join(workdir, "lunora", "feed_a.ts"),
                `import { httpRoute } from "@lunora/server";
                 export const other = httpRoute.get("/api/b").stream(async function* () { yield "b"; });
                `,
            );

            expect(() => runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] })).toThrow(
                /both map to the http-stream namespace "feed_a"/u,
            );
        });

        it("rejects a workflow and an agent that share a deployed name (CODEGEN-01 cross-kind)", () => {
            expect.assertions(1);

            // discoverWorkflows/discoverAgents each dedup WITHIN their own kind,
            // but both land in the exact same wrangler workflows[] array — a
            // collision across kinds must be rejected before reconcile, not left
            // to fail late in wrangler or silently clobber a binding.
            writeFileSync(
                join(workdir, "lunora", "workflows.ts"),
                `
                import { defineWorkflow } from "@lunora/workflow";
                export const sweep = defineWorkflow({ handler: async () => undefined, name: "shared-name" });
            `,
            );
            writeFileSync(
                join(workdir, "lunora", "agents.ts"),
                `
                import { defineAgent } from "@lunora/agent";
                export const support = defineAgent({ model: "m", name: "shared-name" });
            `,
            );

            expect(() => runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] })).toThrow(/Duplicate deployed name "shared-name"/u);
        });

        it("hands the shard a registry of the declared workflow events, and none without any", () => {
            expect.assertions(4);

            writeFileSync(
                join(workdir, "lunora", "workflows.ts"),
                `
                import { defineWorkflow } from "@lunora/workflow";
                export const orderPipeline = defineWorkflow({ handler: async () => undefined });
            `,
            );

            const without = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] }).generated.shard;

            expect(without).not.toContain("LUNORA_WORKFLOW_EVENTS");
            expect(without).not.toContain("eventTypes");

            writeFileSync(
                join(workdir, "lunora", "events.ts"),
                `
                import { defineWorkflowEvent } from "@lunora/workflow";
                import { v } from "@lunora/values";
                export const orderApproved = defineWorkflowEvent("order-approved", v.object({ approvedBy: v.string() }));
            `,
            );

            const withEvents = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] }).generated.shard;

            expect(withEvents).toContain('["order-approved", () => import("../events.js").then((module) => module.orderApproved)],');
            expect(emittedJsonData(withEvents, "LUNORA_WORKFLOWS_INFO")).toMatchObject({ eventTypes: ["order-approved"] });
        });

        it("seeds the shard's address-keyed set with a shape whose where reads ctx.ip, and with nothing for one that does not", () => {
            expect.assertions(4);

            writeFileSync(
                join(workdir, "lunora", "shapes.ts"),
                `
                import { defineShape } from "@lunora/server";
                export const calm = defineShape({ table: "messages", where: () => ({}) });
            `,
            );

            const calm = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] }).generated;

            expect(calm.functions).not.toContain("LUNORA_IP_READER_PATHS");

            writeFileSync(
                join(workdir, "lunora", "shapes.ts"),
                `
                import { defineShape } from "@lunora/server";
                export const nearby = defineShape({ table: "messages", where: (ctx) => ({ ip: ctx.ip }) });
            `,
            );

            const nearby = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] }).generated;

            expect(nearby.functions).toContain('new Set(["nearby"])');
            expect(nearby.shard).toContain("LUNORA_IP_READER_PATHS");
            expect(nearby.shard).toContain("this.ipKeyedFunctionPaths.add(path)");
        });

        it("rejects a defineShape that replicates a table a mask() chain masks a column on (plan 208, fail closed)", () => {
            expect.assertions(1);

            // A shape runs no procedure, so `.use(mask(...))` never executes for
            // its membership reads — the fixture's `users` table is masked on
            // `email` by one procedure and separately replicated whole by a shape.
            writeFileSync(
                join(workdir, "lunora", "userMask.ts"),
                `
                import { mask, query } from "@lunora/server";
                export const listUsers = query.use(mask({ users: { email: "redact" } })).query(async ({ ctx }) => ctx.db.findMany("users"));
            `,
            );
            writeFileSync(
                join(workdir, "lunora", "shapes.ts"),
                `
                import { defineShape } from "@lunora/server";
                export const allUsers = defineShape({ table: "users", where: () => ({}) });
            `,
            );

            expect(() => runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] })).toThrow(
                /replicates table "users", which masks column\(s\) "email"/u,
            );
        });

        it("rejects a mask() policy keyed on a column or table the schema does not declare (a rename leaves it covering nothing)", () => {
            expect.assertions(2);

            writeFileSync(
                join(workdir, "lunora", "userMask.ts"),
                `
                import { mask, query } from "@lunora/server";
                export const listUsers = query.use(mask({ users: { ssnOld: "redact" } })).query(async ({ ctx }) => ctx.db.findMany("users"));
            `,
            );

            expect(() => runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] })).toThrow(
                /column "users\.ssnOld", which the schema does not declare/u,
            );

            writeFileSync(
                join(workdir, "lunora", "userMask.ts"),
                `
                import { mask, query } from "@lunora/server";
                export const listUsers = query.use(mask({ people: { email: "redact" } })).query(async ({ ctx }) => ctx.db.findMany("users"));
            `,
            );

            expect(() => runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] })).toThrow(/table "people", which the schema does not declare/u);
        });

        it("rejects an rls() policy keyed on a table the schema does not declare, and accepts one it does", () => {
            expect.assertions(2);

            const policies = (table: string) => `
                import { definePolicy, query, rls } from "@lunora/server";
                export const listUsers = query.use(rls([definePolicy({ on: "read", table: "${table}", when: () => true })])).query(async ({ ctx }) => ctx.db.findMany("users"));
            `;

            writeFileSync(join(workdir, "lunora", "userPolicy.ts"), policies("people"));

            expect(() => runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] })).toThrow(
                /rls\(\) policy in `listUsers` \(userPolicy\) names table "people", which the schema does not declare/u,
            );

            writeFileSync(join(workdir, "lunora", "userPolicy.ts"), policies("users"));

            expect(() => runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] })).not.toThrow();
        });

        it("says an rls() policy names the old name of a table renamed with .renamedFrom()", () => {
            expect.assertions(1);

            writeFileSync(
                join(workdir, "lunora", "schema.ts"),
                `import { defineSchema, defineTable, v } from "@lunora/server";

                export const schema = defineSchema({ messages: defineTable({ body: v.string() }), people: defineTable({ email: v.string() }).renamedFrom("users") });

                export default schema;
                `,
            );
            writeFileSync(
                join(workdir, "lunora", "userPolicy.ts"),
                `
                import { definePolicy, query, rls } from "@lunora/server";
                export const listPeople = query.use(rls([definePolicy({ on: "read", table: "users", when: () => true })])).query(async ({ ctx }) => ctx.db.findMany("people"));
            `,
            );

            expect(() => runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] })).toThrow(
                /table "users", which the schema does not declare.*"users" is the previous name of table "people" \(`\.renamedFrom\("users"\)`\): key the policy on "people" once it is meant to protect it/u,
            );
        });

        it("rejects a webhook export sink whose filter names a table the schema does not declare, and accepts one it does", () => {
            expect.assertions(2);

            const sink = (table: string) => `
                import { webhookExportSink } from "@lunora/runtime";
                export const hook = webhookExportSink({ filter: { tables: ["${table}"] }, name: "hook", url: "https://r.example/in" });
            `;

            writeFileSync(join(workdir, "lunora", "sinks.ts"), sink("user"));

            expect(() => runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] })).toThrow(
                /filters on table "user", which the schema does not declare/u,
            );

            writeFileSync(join(workdir, "lunora", "sinks.ts"), sink("users"));

            expect(() => runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] })).not.toThrow();
        });

        it("does not reject a mask() on a column that comes from a spread field map", () => {
            expect.assertions(1);

            writeFileSync(
                join(workdir, "lunora", "schema.ts"),
                `import { defineSchema, defineTable, v } from "@lunora/server";

                const audit = { createdBy: v.string() };

                export const schema = defineSchema({ messages: defineTable({ body: v.string() }), users: defineTable({ ...audit, email: v.string() }) });

                export default schema;
                `,
            );
            writeFileSync(
                join(workdir, "lunora", "userMask.ts"),
                `
                import { mask, query } from "@lunora/server";
                export const listUsers = query.use(mask({ users: { createdBy: "redact" } })).query(async ({ ctx }) => ctx.db.findMany("users"));
            `,
            );

            expect(() => runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] })).not.toThrow();
        });

        it("does not throw for a defineShape over a table no mask() chain touches", () => {
            expect.assertions(1);

            // Same mask as above, but the shape targets a DIFFERENT table
            // (`messages`) — no collision, so codegen must succeed normally.
            writeFileSync(
                join(workdir, "lunora", "userMask.ts"),
                `
                import { mask, query } from "@lunora/server";
                export const listUsers = query.use(mask({ users: { email: "redact" } })).query(async ({ ctx }) => ctx.db.findMany("users"));
            `,
            );
            writeFileSync(
                join(workdir, "lunora", "shapes.ts"),
                `
                import { defineShape } from "@lunora/server";
                export const channelMessages = defineShape({ table: "messages", where: () => ({}) });
            `,
            );

            expect(() => runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] })).not.toThrow();
        });

        it("rejects a defineShape whose table isn't a string literal when the project masks a column (fail closed on a non-literal shape table)", () => {
            expect.assertions(1);

            // `tableLiteralFrom` (discover/shapes.ts) returns `undefined` for any
            // `table` that isn't a plain string-literal AST node — a hoisted `const
            // t = "users"` passed as `table: t` is exactly that case. Without this
            // guard the shape would silently skip the mask collision check and ship
            // "users".email raw to every subscribed client.
            writeFileSync(
                join(workdir, "lunora", "userMask.ts"),
                `
                import { mask, query } from "@lunora/server";
                export const listUsers = query.use(mask({ users: { email: "redact" } })).query(async ({ ctx }) => ctx.db.findMany("users"));
            `,
            );
            writeFileSync(
                join(workdir, "lunora", "shapes.ts"),
                `
                import { defineShape } from "@lunora/server";
                const t = "users";
                export const allUsers = defineShape({ table: t, where: () => ({}) });
            `,
            );

            expect(() => runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] })).toThrow(/allUsers" has a non-literal `table`/u);
        });

        it("does not throw for a defineShape whose table isn't a string literal when the project masks no columns (no over-firing)", () => {
            expect.assertions(1);

            // Same non-literal `table` as above, but the project declares no
            // `.use(mask(...))` anywhere — nothing for the shape to leak, so the
            // fail-closed guard must not fire just because the table is dynamic.
            writeFileSync(
                join(workdir, "lunora", "shapes.ts"),
                `
                import { defineShape } from "@lunora/server";
                const t = "users";
                export const allUsers = defineShape({ table: t, where: () => ({}) });
            `,
            );

            expect(() => runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] })).not.toThrow();
        });

        it("rejects a shape when a mask() policies argument is a hoisted reference (fail closed on a non-literal mask policy)", () => {
            expect.assertions(1);

            // `extractMaskColumns`/`extractMaskColumnMetadata` (discover/mask-procedures.ts)
            // both return `[]` when `mask(...)`'s first argument isn't an object
            // literal, so `mask(sharedPolicies)` contributes ZERO masked columns to
            // `maskMetadata` — a shape over "users" then collides with nothing and
            // would ship raw. The shape's `table` is a plain string literal here, so
            // this exercises the mask-side (not the shape-side) non-literal signal.
            writeFileSync(
                join(workdir, "lunora", "userMask.ts"),
                `
                import { mask, query } from "@lunora/server";
                const sharedPolicies = { users: { email: "redact" } };
                export const listUsers = query.use(mask(sharedPolicies)).query(async ({ ctx }) => ctx.db.findMany("users"));
            `,
            );
            writeFileSync(
                join(workdir, "lunora", "shapes.ts"),
                `
                import { defineShape } from "@lunora/server";
                export const allUsers = defineShape({ table: "users", where: () => ({}) });
            `,
            );

            expect(() => runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] })).toThrow(
                /mask\(\.\.\.\)` policy whose argument isn't a plain object literal/u,
            );
        });

        it("rejects a shape when the mask() policy names its table with a quoted key", () => {
            expect.assertions(1);

            // A quoted key is ordinary TypeScript and fully enumerable, so neither
            // non-literal guard fires. `memberName` used to hand back the name
            // node's SOURCE TEXT, recording the table as `"users"` — quotes and all
            // — while `ShapeIR.table` is the unquoted `users`. The masked-column map
            // lookup missed, `assertNoMaskedShapeTable` cleared the shape, and the
            // masked column shipped raw to every subscriber. Both names must
            // normalize to the same string for the guard to see the collision.
            writeFileSync(
                join(workdir, "lunora", "userMask.ts"),
                `
                import { mask, query } from "@lunora/server";
                export const listUsers = query.use(mask({ "users": { "email": "redact" } })).query(async ({ ctx }) => ctx.db.findMany("users"));
            `,
            );
            writeFileSync(
                join(workdir, "lunora", "shapes.ts"),
                `
                import { defineShape } from "@lunora/server";
                export const allUsers = defineShape({ table: "users", where: () => ({}) });
            `,
            );

            expect(() => runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] })).toThrow(
                /replicates table "users", which masks column\(s\) "email"/u,
            );
        });

        it("rejects a shape when a mask() policies object literal spreads a variable (fail closed on spread/computed mask keys, plan 257)", () => {
            expect.assertions(1);

            // `mask({ ...sharedPolicies })`'s argument IS an object literal, so the
            // pre-plan-257 non-literal-policy guard (which only rejected a
            // non-object-literal argument) let this through — `extractMaskColumns`
            // still contributes ZERO pairs for the spread member, so a shape over
            // "users" would have shipped raw. Pre-fix this build SUCCEEDS; post-fix
            // it must throw MASK_UNSUPPORTED.
            writeFileSync(
                join(workdir, "lunora", "userMask.ts"),
                `
                import { mask, query } from "@lunora/server";
                const sharedPolicies = { users: { email: "redact" } };
                export const listUsers = query.use(mask({ ...sharedPolicies })).query(async ({ ctx }) => ctx.db.findMany("users"));
            `,
            );
            writeFileSync(
                join(workdir, "lunora", "shapes.ts"),
                `
                import { defineShape } from "@lunora/server";
                export const allUsers = defineShape({ table: "users", where: () => ({}) });
            `,
            );

            expect(() => runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] })).toThrow(/isn't a plain object literal.*spread.*computed key/su);
        });

        it("does not throw for a mask() policies object literal that spreads a variable when the project declares no shapes (scoping preserved)", () => {
            expect.assertions(1);

            // Same spread-bearing mask as above, but no `defineShape` anywhere —
            // `assertNoMaskedShapeTable` only fires when `shapes.length > 0`, so a
            // shape-free project stays buildable (degraded studio/advisor metadata,
            // no leak path since nothing replicates raw rows).
            writeFileSync(
                join(workdir, "lunora", "userMask.ts"),
                `
                import { mask, query } from "@lunora/server";
                const sharedPolicies = { users: { email: "redact" } };
                export const listUsers = query.use(mask({ ...sharedPolicies })).query(async ({ ctx }) => ctx.db.findMany("users"));
            `,
            );

            expect(() => runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] })).not.toThrow();
        });

        it("is silent and output-unchanged when LUNORA_CODEGEN_TIMING is unset", () => {
            expect.assertions(3);

            const priorFlag = process.env["LUNORA_CODEGEN_TIMING"];
            // eslint-disable-next-line no-console -- capture the opt-in timing line under test.
            const originalError = console.error;
            const errors: string[] = [];

            // eslint-disable-next-line no-console -- temporarily intercept the diagnostic line.
            console.error = (...arguments_: unknown[]): void => {
                errors.push(arguments_.map(String).join(" "));
            };

            let withFlag: ReturnType<typeof runCodegen>;
            let withoutFlag: ReturnType<typeof runCodegen>;

            try {
                delete process.env["LUNORA_CODEGEN_TIMING"];
                withoutFlag = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

                process.env["LUNORA_CODEGEN_TIMING"] = "1";
                withFlag = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });
            } finally {
                // eslint-disable-next-line no-console -- restore the original implementation.
                console.error = originalError;

                if (priorFlag === undefined) {
                    delete process.env["LUNORA_CODEGEN_TIMING"];
                } else {
                    process.env["LUNORA_CODEGEN_TIMING"] = priorFlag;
                }
            }

            // Exactly one diagnostic line — emitted by the flagged run only.
            expect(errors).toHaveLength(1);
            expect(errors[0]).toMatch(/@lunora\/codegen: codegen took \d+ms \(discovery \d+ms, emit \d+ms\)/u);
            // The instrumentation is side-effect-free on the generated output.
            expect(withFlag.generated).toStrictEqual(withoutFlag.generated);
        });

        it("does not wire @lunora/ai for a project that doesn't use it", () => {
            expect.assertions(2);

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            expect(result.generated.shard).not.toContain("@lunora/ai");
            expect(result.generated.server).not.toContain("@lunora/ai");
        });

        it("imports base packages directly when the project depends on the granular @lunora/* packages", () => {
            expect.assertions(6);

            // No package.json (or one without `lunora`) → granular form, the default.
            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            expect(result.generated.server).toContain('from "@lunora/server"');
            // The query-DSL bindings moved to server.ts so dataModel.ts stays free
            // of the server package — see its emitter docblock.
            expect(result.generated.server).toContain('from "@lunora/server/data-model"');
            expect(result.generated.api).toContain('import type { FunctionReference } from "@lunora/client";');
            expect(result.generated.internal).toContain('from "@lunora/client"');
            expect(result.generated.shard).toContain('from "@lunora/do"');
            expect(result.generated.drizzleShard).toContain('from "@lunora/server/drizzle"');
        });

        it("imports base packages through the lunorash umbrella subpaths when the project depends on `lunorash`", () => {
            expect.assertions(9);

            writeFileSync(
                join(workdir, "package.json"),
                JSON.stringify({ dependencies: { "@lunora/d1": "*", "@lunora/storage": "*", lunorash: "*" }, name: "umbrella-app" }),
            );

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            // Base surface routed through the umbrella…
            expect(result.generated.server).toContain('from "lunorash/server"');
            expect(result.generated.server).toContain('from "lunorash/server/data-model"');
            expect(result.generated.api).toContain('import type { FunctionReference } from "lunorash/client";');
            expect(result.generated.internal).toContain('from "lunorash/client"');
            expect(result.generated.shard).toContain('from "lunorash/do"');
            expect(result.generated.drizzleShard).toContain('from "lunorash/server/drizzle"');
            // …and never the granular base specifiers.
            expect(result.generated.server).not.toContain('from "@lunora/server"');
            expect(result.generated.shard).not.toContain('from "@lunora/do"');
            expect(result.generated.api).not.toContain('from "@lunora/client"');
        });

        describe("local-first sync engine (shapes, mutators, collections)", () => {
            const writeShapes = (): void => {
                writeFileSync(
                    join(workdir, "lunora", "shapes.ts"),
                    `import { defineShape, v } from "@lunora/server";
export const channelMessages = defineShape({
    table: "messages",
    args: { channelId: v.id("channels") },
    columns: ["channelId", "text"],
    where: (_ctx, args) => ({ channelId: args.channelId }),
});
`,
                    "utf8",
                );
            };

            const writeMutators = (): void => {
                writeFileSync(
                    join(workdir, "lunora", "mutators.ts"),
                    `import { defineMutator, v } from "@lunora/server";
export const sendMessage = defineMutator({
    args: { channelId: v.id("channels"), text: v.string() },
    server: async (_ctx, args) => ({ channelId: args.channelId, text: args.text }),
    client: (_tx, _args) => {},
});
`,
                    "utf8",
                );
            };

            it("registers shapes into LUNORA_SHAPES and overrides resolveShape on the DO", () => {
                expect.assertions(10);

                writeShapes();

                const result = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

                // functions.ts gains the shape registry, keyed by export name.
                expect(result.generated.functions).toContain("export const LUNORA_SHAPES");
                expect(result.generated.functions).toContain('"channelMessages":');
                // The generated DO resolves shape subscriptions against the registry.
                expect(result.generated.shard).toContain("LUNORA_SHAPES");
                expect(result.generated.shard).toContain("protected override resolveShape");
                expect(result.generated.shard).toContain("compileWhere");
                // The cross-shard-join guard is imported + called against the compiled predicate.
                expect(result.generated.shard).toContain("assertShapeShardable");
                expect(result.generated.shard).toContain("assertShapeShardable(effectiveWhere, schema as unknown as SchemaLike, shape.table)");
                // The shape predicate is AND-merged with the read policies the SHAPE
                // declares (`defineShape({ use })`, pre-indexed by `defineShape` into
                // `shape.rlsRegistry`), before the shardability guard.
                expect(result.generated.shard).toContain("composeShapeReadWhere(shape.rlsRegistry,");
                // NOT a project-wide registry. Folding in every registered function's
                // read policies unions them, and a single allow-all policy inside an
                // admin-only procedure then unrestricted every shape on that table.
                expect(result.generated.shard).not.toContain("buildRlsReadRegistry");
                // No read policy anywhere in the project ⇒ nothing for a shape to
                // replicate around, so the boot-time guard is not stamped either.
                expect(result.generated.shard).not.toContain("assertShapesDeclareReadPolicies");
            });

            it("stamps the boot-time guard when a shape's table is governed on read but the shape names no use()", () => {
                expect.assertions(2);

                writeShapes();
                // A query tenant-scopes `messages` on read. The shape above declares no
                // `use`, so its registry is empty and it would replicate the channel
                // filter alone — every tenant's rows, silently. Codegen hands the runtime
                // the governed tables; `@lunora/server` holds the verdict, because only
                // the registry knows whether `use` was written.
                writeFileSync(
                    join(workdir, "lunora", "guarded.ts"),
                    `import { query, rls } from "@lunora/server";
export const listMessages = query
    .use(rls([{ on: "read", table: "messages", when: ({ auth }) => ({ tenantId: auth.userId }) }]))
    .query(async () => []);
`,
                    "utf8",
                );

                const result = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

                /* eslint-disable no-secrets/no-secrets -- dense generated-code assertions, not credentials */
                expect(result.generated.shard).toContain("assertShapesDeclareReadPolicies, beginDeferredDeletes, beginDeferredSchedules");
                expect(result.generated.shard).toContain(
                    'assertShapesDeclareReadPolicies(LUNORA_SHAPES, ["messages"], (schema as unknown as { rlsMode?: string }).rlsMode === "required");',
                );
                /* eslint-enable no-secrets/no-secrets */
            });

            it("registers mutators into the dispatch table + LUNORA_MUTATOR_PATHS and overrides isCustomMutator", () => {
                expect.assertions(4);

                writeMutators();

                const result = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

                // Mutators register into the function dispatch table (transaction-wrapped),
                // keyed by their file-scoped path.
                expect(result.generated.functions).toContain('"mutators:sendMessage"');
                expect(result.generated.functions).toContain("export const LUNORA_MUTATOR_PATHS");
                // The generated DO routes the push/watermark protocol through the override.
                expect(result.generated.shard).toContain("LUNORA_MUTATOR_PATHS");
                expect(result.generated.shard).toContain("protected override isCustomMutator");
            });

            it("emits each mutator as a typed api.mutators.<name> reference so a client serverRef is compile-checked", () => {
                expect.assertions(3);

                writeMutators();

                const result = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

                // `defineMutator({ serverRef: api.mutators.sendMessage })` in the browser
                // bundle now binds the dispatch path at compile time (and infers its args
                // from the server mutator's validators) instead of restating the
                // `"mutators:sendMessage"` string nothing checks.
                expect(result.generated.api).toContain("    mutators: {");
                expect(result.generated.api).toContain('sendMessage: FunctionReference<"mutation",');
                // A mutator is client-pushed, so it belongs on the public surface — not
                // the server-only `internal` one.
                expect(result.generated.internal).not.toContain("sendMessage");
            });

            it("emits _generated/collections.ts (options factory + collection per shape) when @lunora/db is a dependency", () => {
                expect.assertions(9);

                writeShapes();
                writeFileSync(
                    join(workdir, "package.json"),
                    JSON.stringify({ dependencies: { "@lunora/d1": "*", "@lunora/storage": "*", "@lunora/db": "*" }, name: "db-app" }),
                );

                const result = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

                expect(result.generated.collections).toContain('import { lunoraCollectionOptions } from "@lunora/db/collections"');
                expect(result.generated.collections).toContain('import type { LunoraClient, SubscriptionError } from "@lunora/client"');
                // The composable form returns `checkpoints` + `scope`, so an app with
                // custom mutators can actually use what codegen produced.
                expect(result.generated.collections).toContain("export const channelMessagesCollectionOptions");
                expect(result.generated.collections).toContain("export const channelMessagesCollection");
                // eslint-disable-next-line no-secrets/no-secrets -- a generated TS type name, not a credential
                expect(result.generated.collections).toContain('LunoraCollectionOptions<Doc<"messages"> & Row>');
                expect(result.generated.collections).toContain('name: "channelMessages"');
                // The shape's own validators type its partition selector, instead of the
                // caller passing an opaque `Record<string, unknown>`.
                expect(result.generated.collections).toContain('args: { channelId: Id<"channels"> };');
                // `shardKey` reaches the subscription (a `.shardBy()` table needs it for
                // the watermark to land in the right bucket) and `getKey` is overridable.
                expect(result.generated.collections).toContain("shardKey?: string;");
                expect(result.generated.collections).toContain('getKey?: (row: Doc<"messages"> & Row) => string;');
            });

            it("routes the collection client import through the umbrella but keeps @lunora/db scoped", () => {
                expect.assertions(3);

                writeShapes();
                writeFileSync(
                    join(workdir, "package.json"),
                    JSON.stringify({ dependencies: { "@lunora/d1": "*", "@lunora/storage": "*", "@lunora/db": "*", lunorash: "*" }, name: "umbrella-db-app" }),
                );

                const result = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

                // @lunora/client is in the umbrella base → remapped.
                expect(result.generated.collections).toContain('import type { LunoraClient, SubscriptionError } from "lunorash/client"');
                // @lunora/db is an opt-in add-on → stays scoped even under the umbrella.
                expect(result.generated.collections).toContain('from "@lunora/db/collections"');
                expect(result.generated.collections).not.toContain('from "lunorash/db');
            });

            it("does not emit collections.ts when shapes exist but @lunora/db is absent", () => {
                expect.assertions(2);

                writeShapes();

                const result = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

                expect(result.generated.collections).toBe("");
                expect(existsSync(join(workdir, "lunora", "_generated", "collections.ts"))).toBe(false);
            });

            it("prunes a stale collections.ts when the @lunora/db feature is later removed", () => {
                expect.assertions(3);

                const collectionsPath = join(workdir, "lunora", "_generated", "collections.ts");

                // Feature present: shapes + @lunora/db → collections.ts is written to disk.
                writeShapes();
                writeFileSync(
                    join(workdir, "package.json"),
                    JSON.stringify({ dependencies: { "@lunora/d1": "*", "@lunora/storage": "*", "@lunora/db": "*" }, name: "db-app" }),
                );
                runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

                expect(existsSync(collectionsPath)).toBe(true);

                // Feature removed: drop the @lunora/db dependency. The emitter now
                // returns "" and the prior file must be deleted, not left dangling
                // (it imports @lunora/db, which the app no longer installs).
                writeFileSync(join(workdir, "package.json"), JSON.stringify({ dependencies: { "@lunora/d1": "*", "@lunora/storage": "*" }, name: "db-app" }));

                const result = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

                expect(result.generated.collections).toBe("");
                expect(existsSync(collectionsPath)).toBe(false);
            });

            it("leaves generated output byte-identical when neither shapes nor mutators are declared", () => {
                expect.assertions(3);

                const baseline = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] }).generated;

                expect(baseline.collections).toBe("");
                expect(baseline.functions).not.toContain("LUNORA_SHAPES");
                expect(baseline.functions).not.toContain("LUNORA_MUTATOR_PATHS");
            });
        });

        describe("typed identity layer (defineIdentity)", () => {
            const writeIdentity = (): void => {
                writeFileSync(
                    join(workdir, "lunora", "identity.ts"),
                    `import { defineIdentity, v } from "@lunora/server";
export const identity = defineIdentity({
    userId: v.string(),
    tenantId: v.optional(v.string()),
    scopes: v.optional(v.array(v.string())),
});
`,
                    "utf8",
                );
            };

            it("leaves server.ts byte-identical when no defineIdentity is declared", () => {
                expect.assertions(6);

                const { server } = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] }).generated;

                // No contract ⇒ none of the narrowing fragments are emitted, so the
                // output is the untyped-identity baseline (the guardrail the item
                // was deferred to protect).
                expect(server).not.toContain("InferIdentity");
                expect(server).not.toContain("lunoraIdentityContract");
                expect(server).not.toContain("export type Identity");
                expect(server).not.toContain("NarrowedAuth");
                // The RLS DSL keeps the untyped-identity default binding.
                expect(server).toContain("export const definePolicy = createPolicyDsl<DataModel, Relations>();");
                // ctx.auth is inherited from the base (never re-declared / omitted).
                expect(server).not.toContain('"db" | "storage" | "auth"');
            });

            it("narrows ctx.auth.getIdentity() + the RLS policy identity to the declared contract", () => {
                expect.assertions(9);

                writeIdentity();

                const { server } = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] }).generated;

                // The claim type is recovered from the declaration itself (reused
                // `InferIdentity` machinery, `typeof` the imported contract) — no
                // parallel type system, no runtime import.
                expect(server).toContain('import type { InferIdentity } from "@lunora/server";');
                expect(server).toContain('import type * as lunoraIdentityContract from "../identity.js";');
                expect(server).toContain("export type Identity = InferIdentity<typeof lunoraIdentityContract.identity>;");
                // `getIdentity()` narrows to `Identity | null` via a NarrowedAuth override.
                expect(server).toContain('type NarrowedAuth = Omit<QueryCtxBase["auth"], "getIdentity"> & { getIdentity: () => Promise<Identity | null> };');
                expect(server).toContain("readonly auth: NarrowedAuth;");
                // Each ctx omits the base `auth` so the narrowed one replaces it.
                expect(ctxInterface(server, "QueryCtx")).toContain("readonly auth: NarrowedAuth;");
                expect(ctxInterface(server, "ActionCtx")).toContain("readonly auth: NarrowedAuth;");
                expect(server).toContain('export interface QueryCtx extends Omit<QueryCtxBase, "db" | "storage" | "auth">');
                // The RLS DSL is bound to the declared identity so a policy's
                // `ctx.auth.identity` narrows to it.
                expect(server).toContain("export const definePolicy = createPolicyDsl<DataModel, Relations, Identity>();");
            });

            it("leaves app.ts free of identity wiring when no defineIdentity is declared", () => {
                expect.assertions(2);

                const { app } = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] }).generated;

                // No contract ⇒ no import and no `options.identity` wiring, so the
                // runtime trust boundary is a no-op. (An unrelated `identity:` may
                // appear inside the D1 global-db factory, so we assert on the
                // contract-specific fragments rather than the bare substring.)
                expect(app).not.toContain("lunoraIdentityContract");
                expect(app).not.toContain(`from "../identity.js"`);
            });

            it("wires options.identity into app.ts so the trust boundary validates in the generated worker", () => {
                expect.assertions(3);

                writeIdentity();

                const { app } = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] }).generated;

                // Imported as a VALUE (not `import type`) — the contract must exist
                // at runtime for the worker's contract gate to run.
                expect(app).toContain('import * as lunoraIdentityContract from "../identity.js";');
                expect(app).not.toContain("import type * as lunoraIdentityContract");
                // Wired onto the worker options the runtime validates against.
                expect(app).toContain("identity: lunoraIdentityContract.identity,");
            });

            it("errors when more than one defineIdentity is declared", () => {
                expect.assertions(1);

                writeFileSync(
                    join(workdir, "lunora", "identity.ts"),
                    `import { defineIdentity, v } from "@lunora/server";
export const identity = defineIdentity({ userId: v.string() });
export const other = defineIdentity({ userId: v.string() });
`,
                    "utf8",
                );

                expect(() => runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] })).toThrow(/exactly one is allowed/u);
            });
        });

        describe("typed env layer (defineEnv)", () => {
            const writeEnv = (specifier = "@lunora/server"): void => {
                writeFileSync(
                    join(workdir, "lunora", "env.ts"),
                    `import { defineEnv, v } from "${specifier}";
export const env = defineEnv({
    STRIPE_KEY: v.string(),
    PORT: v.optional(v.number()),
});
`,
                    "utf8",
                );
            };

            it("leaves server.ts + shard.ts byte-identical when no defineEnv is declared", () => {
                expect.assertions(4);

                const { server, shard } = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] }).generated;

                // No contract ⇒ none of the wiring fragments are emitted, so the
                // output is the baseline (guards the golden-fixture invariant).
                expect(server).not.toContain("lunoraEnvContract");
                expect(server).not.toContain("export type LunoraEnv");
                expect(shard).not.toContain("lunoraEnvContract");
                expect(shard).not.toContain("envConfig");
            });

            it("types ctx.env as the validated shape on every ctx when the project declares lunora/env.ts", () => {
                expect.assertions(6);

                writeEnv();

                const { server } = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] }).generated;

                // The validated shape is recovered from the declaration itself
                // (`ReturnType` over the accessor's `typeof` — no parallel type
                // system, no runtime import in server.ts).
                expect(server).toContain('import type * as lunoraEnvContract from "../env.js";');
                expect(server).toContain("export type LunoraEnv = ReturnType<typeof lunoraEnvContract.env>;");
                // ctx.env is typed on EVERY ctx (query/mutation/action).
                expect(ctxInterface(server, "QueryCtx")).toContain("readonly env: LunoraEnv;");
                expect(ctxInterface(server, "MutationCtx")).toContain("readonly env: LunoraEnv;");
                expect(ctxInterface(server, "ActionCtx")).toContain("readonly env: LunoraEnv;");
                // Each ctx omits the base optional `env` so the narrowed one replaces it.
                expect(server).toContain('export interface QueryCtx extends Omit<QueryCtxBase, "db" | "storage" | "env">');
            });

            it("wires ctx.env end-to-end in the ShardDO by applying the accessor to the worker env", () => {
                expect.assertions(4);

                writeEnv();

                const { shard } = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] }).generated;

                // Imported as a VALUE namespace (the accessor must run at ctx-build time).
                expect(shard).toContain('import * as lunoraEnvContract from "../env.js";');
                expect(shard).toContain("const envConfig = lunoraEnvContract.env(env);");
                // Rides every ctx, so it is spliced into the shared ctx literal…
                expect(shard).toContain("\n                env: envConfig,");
                // …never gated behind the action-only block.
                expect(shard).not.toContain("ctx.env = envConfig;");
            });

            it("routes ctx.env types through the lunorash umbrella when the accessor is imported from lunorash/server", () => {
                expect.assertions(2);

                writeEnv("lunorash/server");

                const { server, shard } = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] }).generated;

                // The contract module is always `../env.js` regardless of the umbrella —
                // it is the user's own module, not a base-package specifier.
                expect(server).toContain("export type LunoraEnv = ReturnType<typeof lunoraEnvContract.env>;");
                expect(shard).toContain("const envConfig = lunoraEnvContract.env(env);");
            });

            it("errors when more than one defineEnv is declared", () => {
                expect.assertions(1);

                writeFileSync(
                    join(workdir, "lunora", "env.ts"),
                    `import { defineEnv, v } from "@lunora/server";
export const env = defineEnv({ PORT: v.number() });
export const other = defineEnv({ HOST: v.string() });
`,
                    "utf8",
                );

                expect(() => runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] })).toThrow(/exactly one is allowed/u);
            });
        });

        it("wires ctx.ai end-to-end when a function reads ctx.ai", () => {
            expect.assertions(3);

            writeFileSync(
                join(workdir, "lunora", "summarize.ts"),
                `import { action, v } from "@lunora/server";
export const summarize = action({ args: { text: v.string() }, handler: async (ctx, { text }) => ctx.ai.model("@cf/meta/llama-3.1-8b-instruct") });
`,
                "utf8",
            );

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            expect(result.generated.shard).toContain('import { createAi } from "@lunora/ai/create"');
            expect(result.generated.shard).toContain("ctx.ai = ai;");
            expect(result.generated.server).toContain('readonly ai: import("@lunora/ai").LunoraAi;');
        });

        it("does not wire @lunora/payment for a project that doesn't use it", () => {
            expect.assertions(2);

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            expect(result.generated.shard).not.toContain("@lunora/payment");
            expect(result.generated.server).not.toContain("@lunora/payment");
        });

        it("wires ctx.payments end-to-end when a function reads ctx.payments", () => {
            expect.assertions(4);

            writeFileSync(
                join(workdir, "lunora", "billing.ts"),
                `import { action, v } from "@lunora/server";
export const mySubs = action({ args: { reference: v.string() }, handler: async (ctx, { reference }) => ctx.payments.listSubscriptions(reference) });
`,
                "utf8",
            );

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            expect(result.generated.shard).toContain('import { paymentsFromContext } from "@lunora/payment"');
            expect(result.generated.shard).toContain("get payments(): LunoraPayment {");
            expect(result.generated.shard).toContain("paymentStub");
            expect(result.generated.server).toContain('readonly payments: import("@lunora/payment").LunoraPayment;');
        });

        // The emitter's `PAYMENT_METHODS` hand-mirrors `LunoraPayment`, and the stub's `as unknown` cast hides a missing member.
        it("stubs exactly the callable members of LunoraPayment", () => {
            expect.assertions(1);

            writeFileSync(
                join(workdir, "lunora", "billing.ts"),
                `import { action, v } from "@lunora/server";
export const mySubs = action({ args: { reference: v.string() }, handler: async (ctx, { reference }) => ctx.payments.listSubscriptions(reference) });
`,
                "utf8",
            );

            const { shard } = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).generated;
            const stub = shard.slice(shard.indexOf("const paymentStub"), shard.indexOf("} as unknown as LunoraPayment;"));
            const stubbed = [...stub.matchAll(/^ {4}(\w+): /gm)].map((match) => match[1] ?? "");

            expect(stubbed.toSorted((a, b) => a.localeCompare(b))).toStrictEqual(Object.keys(PAYMENT_METHODS).toSorted((a, b) => a.localeCompare(b)));
        });

        it("wires ctx.kv end-to-end (every ctx) when a query reads ctx.kv", () => {
            expect.assertions(4);

            writeFileSync(
                join(workdir, "lunora", "cache.ts"),
                `import { query, v } from "@lunora/server";
export const cached = query({ args: { key: v.string() }, handler: async (ctx, { key }) => ctx.kv.get(key) });
`,
                "utf8",
            );

            const result = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

            expect(result.generated.shard).toContain('import { createKv } from "@lunora/bindings/kv"');
            expect(result.generated.shard).toContain("\n                kv,");
            // KV rides every ctx, so it must NOT be gated behind the action-only block.
            expect(result.generated.shard).not.toContain("ctx.kv = kv;");
            expect(result.generated.server).toContain('readonly kv: import("@lunora/bindings/kv").Kv;');
        });

        it("wires ctx.access end-to-end (every ctx) when a query reads ctx.access", () => {
            expect.assertions(5);

            writeFileSync(
                join(workdir, "lunora", "whoami.ts"),
                `import { query } from "@lunora/server";
export const whoAmI = query({ args: {}, handler: async (ctx) => ({ email: ctx.access.email, isOps: ctx.access.hasGroup("ops") }) });
`,
                "utf8",
            );

            const result = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

            expect(result.generated.shard).toContain('import { lazyAccessFacade } from "@lunora/cloudflare-access/context"');
            // Lazy, so only a handler that reads ctx.access marks its live query as reading the caller.
            expect(result.generated.shard).toContain("const access = lazyAccessFacade(readIdentity, readUserId);");
            expect(result.generated.shard).toContain("\n                access,");
            // Access rides every ctx, so it must NOT be gated behind the action-only block.
            expect(result.generated.shard).not.toContain("ctx.access = access;");
            expect(result.generated.server).toContain('readonly access: import("@lunora/cloudflare-access/context").AccessFacade;');
        });

        it("does not wire ctx.access for a project that doesn't read it", () => {
            expect.assertions(2);

            const result = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

            expect(result.generated.shard).not.toContain("@lunora/cloudflare-access");
            expect(result.generated.server).not.toContain("@lunora/cloudflare-access");
        });

        it("does not wire @lunora/flags for a project without a lunora/flags.ts", () => {
            expect.assertions(2);

            const result = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

            expect(result.generated.shard).not.toContain("@lunora/flags");
            expect(result.generated.server).not.toContain("@lunora/flags");
        });

        it("wires ctx.flags end-to-end (every ctx) when the project declares lunora/flags.ts", () => {
            expect.assertions(5);

            writeFileSync(
                join(workdir, "lunora", "flags.ts"),
                `import { defineFlags } from "@lunora/flags";
export default defineFlags({ provider: (env) => env.PROVIDER, identify: (auth) => auth.userId ?? undefined });
`,
                "utf8",
            );

            const result = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

            expect(result.generated.shard).toContain('import { createFlags } from "@lunora/flags"');
            expect(result.generated.shard).toContain('import flagsConfig from "../flags.js"');
            expect(result.generated.shard).toContain("\n                flags,");
            // Flags ride every ctx, so they must NOT be gated behind the action-only block.
            expect(result.generated.shard).not.toContain("ctx.flags = flags;");
            expect(result.generated.server).toContain('readonly flags: import("@lunora/flags").LunoraFlags;');
        });

        it("does not wire ctx.flags or ctx.notify when codegen.exclude matches their modules", () => {
            expect.assertions(3);

            writeFileSync(
                join(workdir, "lunora", "flags.ts"),
                `import { defineFlags } from "@lunora/flags";
export default defineFlags({ provider: (env) => env.PROVIDER, identify: (auth) => auth.userId ?? undefined });
`,
                "utf8",
            );
            writeFileSync(join(workdir, "lunora.config.ts"), `export default { codegen: { exclude: ["flags.ts", "notify.ts"] } };\n`, "utf8");

            const result = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

            expect(result.generated.shard).not.toContain("@lunora/flags");
            expect(result.generated.shard).not.toContain("createNotify");
            expect(result.generated.server).not.toContain("LunoraNotify");
        });

        it("routes ctx.flags imports through the lunorash umbrella when the project depends on `lunorash`", () => {
            expect.assertions(4);

            writeFileSync(
                join(workdir, "package.json"),
                JSON.stringify({ dependencies: { "@lunora/d1": "*", "@lunora/storage": "*", lunorash: "*" }, name: "umbrella-flags-app" }),
            );
            writeFileSync(
                join(workdir, "lunora", "flags.ts"),
                `import { defineFlags } from "lunorash/flags";
export default defineFlags({ provider: (env) => env.PROVIDER, identify: (auth) => auth.userId ?? undefined });
`,
                "utf8",
            );

            const result = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

            // Flags surface routed through the umbrella…
            expect(result.generated.shard).toContain('import { createFlags } from "lunorash/flags"');
            expect(result.generated.server).toContain('readonly flags: import("lunorash/flags").LunoraFlags;');
            // …and never the granular `@lunora/flags` specifier (the pre-fix bug).
            expect(result.generated.shard).not.toContain("@lunora/flags");
            expect(result.generated.server).not.toContain("@lunora/flags");
        });

        it("does not wire @lunora/notify for a project without a lunora/notify.ts (default-closed)", () => {
            expect.assertions(4);

            // The `simple` fixture ships a `lunora/notify.ts` (golden coverage); remove
            // it to assert the default-closed path emits neither facade.
            rmSync(join(workdir, "lunora", "notify.ts"), { force: true });

            const result = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

            expect(result.generated.shard).not.toContain("@lunora/notify");
            expect(result.generated.shard).not.toContain("createNotify");
            expect(result.generated.server).not.toContain("@lunora/notify");
            // Default-closed: neither the notify nor the push ctx field is emitted.
            expect(result.generated.server).not.toContain("LunoraNotify");
        });

        it("wires ctx.notify + its ctx.push alias end-to-end (every ctx) when the project declares lunora/notify.ts", () => {
            expect.assertions(7);

            writeFileSync(
                join(workdir, "lunora", "notify.ts"),
                `import { defineNotify, webPushFromEnv } from "@lunora/notify";
export default defineNotify({ webPush: (env) => webPushFromEnv(env) });
`,
                "utf8",
            );

            const result = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

            // Runtime wiring (shard): the definition import + createNotify build + both ctx fields.
            expect(result.generated.shard).toContain('import { createNotify } from "@lunora/notify"');
            expect(result.generated.shard).toContain('import notifyConfig from "../notify.js"');
            // The facade is threaded `ctx.log` / `ctx.metrics` for delivery observability.
            expect(result.generated.shard).toContain("const { notify, push } = createNotify(notifyConfig, env, { log, metrics });");
            expect(result.generated.shard).toContain("\n                notify,\n                push,");
            // Notify rides every ctx, so it must NOT be gated behind the action-only block.
            expect(result.generated.shard).not.toContain("ctx.notify = notify;");
            // Type wiring (server): both facades typed via @lunora/notify (never umbrella-remapped).
            expect(result.generated.server).toContain('readonly notify: import("@lunora/notify").LunoraNotify;');
            expect(result.generated.server).toContain('readonly push: import("@lunora/notify").LunoraPush;');
        });

        it("wires ctx.notify (every ctx) even under the lunorash umbrella — @lunora/notify is an add-on, never remapped", () => {
            expect.assertions(3);

            writeFileSync(
                join(workdir, "package.json"),
                JSON.stringify({ dependencies: { "@lunora/d1": "*", "@lunora/storage": "*", lunorash: "*" }, name: "umbrella-notify-app" }),
            );
            writeFileSync(
                join(workdir, "lunora", "notify.ts"),
                `import { defineNotify, webPushFromEnv } from "@lunora/notify";
export default defineNotify({ webPush: (env) => webPushFromEnv(env) });
`,
                "utf8",
            );

            const result = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

            expect(result.generated.shard).toContain('import { createNotify } from "@lunora/notify"');
            expect(result.generated.server).toContain('import("@lunora/notify").LunoraNotify');
            // Never a `lunorash/notify` subpath — notify has no umbrella re-export.
            expect(result.generated.shard).not.toContain("lunorash/notify");
        });

        it("wires ctx.sql (Hyperdrive) end-to-end onto the ActionCtx ONLY (value-level) when an action reads ctx.sql", () => {
            expect.assertions(4);

            writeFileSync(
                join(workdir, "lunora", "external.ts"),
                `import { action, v } from "@lunora/server";
export const ext = action({ args: { id: v.string() }, handler: async (ctx, { id }) => ctx.sql.query("select 1") });
`,
                "utf8",
            );

            const result = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

            expect(result.generated.shard).toContain('import type { SqlClient } from "@lunora/hyperdrive";');
            // Attached only inside the `if (isAction)` block — never spliced into the shared ctx literal.
            expect(result.generated.shard).toContain("ctx.sql = sql;");

            const baseCtxBody = result.generated.shard.slice(0, result.generated.shard.indexOf("const isAction ="));

            expect(baseCtxBody).not.toContain("\n                sql,");
            expect(result.generated.server).toContain('readonly sql: import("@lunora/hyperdrive").SqlClient;');
        });

        it("wires ctx.r2sql (R2 SQL) end-to-end onto the ActionCtx ONLY (value-level) when an action reads ctx.r2sql", () => {
            expect.assertions(4);

            writeFileSync(
                join(workdir, "lunora", "analytics.ts"),
                `import { action, v } from "@lunora/server";
export const top = action({ args: { region: v.string() }, handler: async (ctx, { region }) => ctx.r2sql.from("s.orders").select("id").run() });
`,
                "utf8",
            );

            const result = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

            expect(result.generated.shard).toContain('import { createR2Sql } from "@lunora/bindings/r2sql";');
            // Attached only inside the `if (isAction)` block — never spliced into the shared ctx literal.
            expect(result.generated.shard).toContain("ctx.r2sql = r2sql;");

            const baseCtxBody = result.generated.shard.slice(0, result.generated.shard.indexOf("const isAction ="));

            expect(baseCtxBody).not.toContain("\n                r2sql,");
            expect(result.generated.server).toContain('readonly r2sql: import("@lunora/bindings/r2sql").R2SqlClient;');
        });

        it("gates studioFeatures end-to-end: payments on (ctx read), crons drive scheduler, storage column drives storage, mail/vectors off", () => {
            expect.assertions(5);

            writeFileSync(
                join(workdir, "lunora", "billing.ts"),
                `import { action, v } from "@lunora/server";
export const mySubs = action({ args: { reference: v.string() }, handler: async (ctx, { reference }) => ctx.payments.listSubscriptions(reference) });
`,
                "utf8",
            );
            writeFileSync(
                join(workdir, "lunora", "crons.ts"),
                `import { cronJobs } from "@lunora/scheduler";
import { internal } from "./_generated/internal.js";
const crons = cronJobs();
crons.cron("ping", "0 * * * *", internal.messages.list, {});
export default crons;
`,
                "utf8",
            );

            const result = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

            // payments via ctx read; scheduler via a declared cron (no @lunora/scheduler ctx use needed);
            // storage via the fixture's `attachments.fileKey: v.storage()` column (no ctx.storage use needed).
            const studioFeatures = emittedJsonData(result.generated.shard, "LUNORA_STUDIO_FEATURES");

            expect(studioFeatures).toHaveProperty("payments", true);
            expect(studioFeatures).toHaveProperty("scheduler", true);
            expect(studioFeatures).toHaveProperty("storage", true);
            // The fixture app declares no mail or vector usage, so those stay hidden.
            expect(studioFeatures).toHaveProperty("mail", false);
            expect(studioFeatures).toHaveProperty("vectors", false);
        });

        it("reports an every-minute cron at INFO and leaves a slower one alone", () => {
            expect.assertions(2);

            writeFileSync(
                join(workdir, "lunora", "crons.ts"),
                `import { cronJobs } from "@lunora/scheduler";
import { internal } from "./_generated/internal.js";
const crons = cronJobs();
crons.interval("poll", { minutes: 1 }, internal.messages.list, {});
crons.interval("hourly", { hours: 1 }, internal.messages.list, {});
export default crons;
`,
                "utf8",
            );

            const findings = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).advisories.filter(
                (advisory) => advisory.name === "cron_every_minute",
            );

            expect(findings.map((finding) => finding.cacheKey)).toStrictEqual(["cron_every_minute:poll"]);
            expect(findings[0]?.level).toBe("INFO");
        });

        it("wires the vector introspector on exactly the condition studioFeatures.vectors gates the nav on", () => {
            expect.assertions(6);

            // A visible tab with no backend: `studioFeatures.vectors` was true for
            // every vector-indexed app (and for any app merely depending on
            // `@lunora/bindings`), while `defineApp().build()` wired no
            // `vectorIntrospector` at all — so the Vectors page and the home
            // screen's "Vectorize Indexes" card both answered 400
            // `VECTORS_NOT_CONFIGURED`. The two must move together.
            writeFileSync(
                join(workdir, "package.json"),
                `{ "name": "vectorish", "dependencies": { "@lunora/bindings": "*", "@lunora/d1": "*", "@lunora/storage": "*" } }`,
                "utf8",
            );

            const withoutIndex = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

            // A bare `@lunora/bindings` dependency (installed for `ctx.kv` /
            // `ctx.images`) declares no index, so there is no registry to serve and
            // the tab stays hidden rather than failing open into an error.
            expect(emittedJsonData(withoutIndex.generated.shard, "LUNORA_STUDIO_FEATURES")).toHaveProperty("vectors", false);
            expect(withoutIndex.generated.app).not.toContain("vectorIntrospector");
            expect(emittedJsonData(withoutIndex.generated.shard, "LUNORA_STUDIO_FEATURES")).toHaveProperty("kv", true);

            writeFileSync(
                join(workdir, "lunora", "schema.ts"),
                `import { defineSchema, defineTable, v } from "@lunora/server";

export const schema = defineSchema({
    docs: defineTable({ body: v.string() }).vectorize("body", { dimensions: 768, index: "docs_search", metric: "cosine" }),
});

export default schema;
`,
                "utf8",
            );

            const withIndex = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

            expect(emittedJsonData(withIndex.generated.shard, "LUNORA_STUDIO_FEATURES")).toHaveProperty("vectors", true);
            expect(withIndex.generated.app).toContain("options.vectorIntrospector = createVectorAdminIntrospector({");
            // The index map is the app's own `.vectors(...)` selector, not a re-scan
            // of `env` — an arbitrary binding name still resolves to its logical index.
            expect(withIndex.generated.app).toContain("indexes: this.shardExtras.vectors(env as unknown as Record<string, unknown>),");
        });

        it("adds a worker entry's static backupCron and crons keys to the wrangler trigger set", () => {
            expect.assertions(4);

            mkdirSync(join(workdir, "src", "server"), { recursive: true });
            writeFileSync(
                join(workdir, "src", "server", "index.ts"),
                `import { createWorker } from "@lunora/runtime";

export default createWorker({
    backupCron: "0 3 * * *",
    crons: { "*/15 * * * *": async () => {} },
});
`,
                "utf8",
            );
            writeFileSync(
                join(workdir, "lunora", "crons.ts"),
                `import { cronJobs } from "@lunora/scheduler";
import { internal } from "./_generated/internal.js";
const crons = cronJobs();
crons.cron("ping", "0 * * * *", internal.messages.list, {});
export default crons;
`,
                "utf8",
            );

            const result = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

            // Declared crons lead, in the order `emitWranglerCronTriggers` renders
            // them; entry-derived expressions append.
            expect(result.cronTriggers).toStrictEqual(["0 * * * *", "0 3 * * *", "*/15 * * * *"]);
            // Neither entry expression names a dispatchable job — `createWorker`
            // runs those itself — so the generated dispatcher map must not grow one.
            expect(result.generated.crons).toContain('"0 * * * *"');
            expect(result.generated.crons).not.toContain("0 3 * * *");
            expect(result.generated.crons).not.toContain("*/15 * * * *");
        });

        it("leaves a computed backupCron out of the trigger set, for the ownership record to preserve", () => {
            expect.assertions(1);

            mkdirSync(join(workdir, "src", "server"), { recursive: true });
            writeFileSync(
                join(workdir, "src", "server", "index.ts"),
                `import { createWorker } from "@lunora/runtime";

export default createWorker({ backupCron: process.env.NIGHTLY_CRON });
`,
                "utf8",
            );

            const result = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

            // Out of reach for any AST scan, which is why `package.json`'s
            // `lunora.crons` ownership record stays: `reconcileWranglerCrons` keeps
            // an entry that is in neither the generated set nor that record — see
            // `@lunora/config`'s reconcile-crons tests.
            expect(result.cronTriggers).toStrictEqual([]);
        });

        it("reads a backupCron out of an `.extend()` callback's returned literal", () => {
            expect.assertions(1);

            mkdirSync(join(workdir, "src", "server"), { recursive: true });
            writeFileSync(
                join(workdir, "src", "server", "index.ts"),
                `import app from "../../lunora/_generated/app.js";

export default app.extend(() => ({ backupCron: "0 4 * * *" })).build();
`,
                "utf8",
            );

            const result = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

            expect(result.cronTriggers).toStrictEqual(["0 4 * * *"]);
        });

        it("does not emit a seed client for a project that doesn't depend on @lunora/seed", () => {
            expect.assertions(1);

            const result = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

            expect(result.generated.seed).toBe("");
        });

        it("emits a project-bound seed client when @lunora/seed is a declared dependency", () => {
            expect.assertions(5);

            writeFileSync(
                join(workdir, "package.json"),
                JSON.stringify({
                    dependencies: { "@lunora/d1": "*", "@lunora/storage": "*" },
                    devDependencies: { "@lunora/seed": "workspace:*" },
                    name: "demo",
                }),
                "utf8",
            );

            const result = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

            expect(result.generated.seed).toContain('import { createSeedClient as createSeedClientBase } from "@lunora/seed";');
            // The runtime schema is the default export of lunora/schema.ts (same import the ShardDO uses).
            expect(result.generated.seed).toContain('import schema from "../schema.js";');
            expect(result.generated.seed).toContain('import type { InsertModel } from "./dataModel.js";');
            // InsertModel is pre-bound and the schema pre-applied, so callers pass only options.
            expect(result.generated.seed).toContain(
                "export const createSeedClient = (options?: SeedClientOptions): SeedClient<InsertModel> => createSeedClientBase<InsertModel>(schema, options);",
            );
            expect(result.generated.seed).not.toContain("| undefined");
        });

        it("emits api.ts with grouped queries/mutations", () => {
            expect.assertions(8);

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            expect(result.generated.api).toContain("export interface ApiTypes");
            expect(result.generated.api).toContain("messages:");
            expect(result.generated.api).toContain('list: FunctionReference<"query"');
            expect(result.generated.api).toContain('send: FunctionReference<"mutation"');
            expect(result.generated.api).toContain('channelId: Id<"channels">');
            expect(result.generated.api).toContain("limit?: number");
            expect(result.generated.api).not.toContain("| undefined");
            expect(result.generated.api).toContain('export const api: ApiTypes = {\n    messages: {\n        list: { __lunoraRef: "messages:list" },');
        });

        it("routes internal functions to `internal`/InternalApiTypes, keeping them off the public `api`", () => {
            expect.assertions(8);

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            // `purge` is an internalMutation — it must NOT appear in the public api.ts.
            const publicHalf = result.generated.api;
            const internalHalf = result.generated.internal;

            expect(publicHalf).toContain("list:");
            expect(publicHalf).toContain("send:");
            expect(publicHalf).not.toContain("purge:");

            // …and it must appear in the internal half, typed as a mutation.
            expect(internalHalf).toContain('purge: FunctionReference<"mutation"');
            expect(internalHalf).toContain('purge: { __lunoraRef: "messages:purge" },');

            // The dispatch table still registers it (so `ctx.runMutation` can reach it),
            // and the external paths gate on `visibility`.
            expect(result.generated.functions).toContain('"messages:purge": lunora_messages_0.purge');
            expect(result.generated.functions).toContain('visibility?: "internal" | "public";');
            expect(result.generated.shard).toContain('registered.visibility === "internal"');
        });

        it("emits per-table index and searchIndex name unions in dataModel.ts", () => {
            expect.assertions(8);

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            // Indexes: messages -> "by_channel", users -> "by_email".
            expect(result.generated.dataModel).toContain("export interface IndexNamesByTable");
            expect(result.generated.dataModel).toContain('messages: "by_channel";');
            expect(result.generated.dataModel).toContain('users: "by_email";');
            expect(result.generated.dataModel).toContain("export type IndexName<T extends keyof DataModel>");

            // Search indexes: messages -> "by_text", users -> never.
            expect(result.generated.dataModel).toContain("export interface SearchIndexNamesByTable");
            expect(result.generated.dataModel).toContain('messages: "by_text";');
            expect(result.generated.dataModel).toContain("users: never;");
            expect(result.generated.dataModel).toContain("export type SearchIndexName<T extends keyof DataModel>");
        });

        it("emits literal validators as TS literal types and record as Record<K, V>", () => {
            expect.assertions(6);

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            // dataModel.ts: literal -> "admin", record -> Record<string, string>.
            expect(result.generated.dataModel).toContain('role: "admin";');
            expect(result.generated.dataModel).toContain("prefs: Record<string, string>;");

            // api.ts: literal inside a union -> "text" | "image"; record passes through.
            expect(result.generated.api).toContain('kind: "text" | "image"');
            expect(result.generated.api).toContain("tags: Record<string, string>");

            // Regression guard: if either kind ever falls through to the default
            // `unknown` we'd see the field type drop to `unknown`.
            expect(result.generated.api).not.toContain("kind: unknown");
            expect(result.generated.dataModel).not.toContain("prefs: unknown");
        });

        it("emits server.ts with project-typed query/mutation/action wrappers", () => {
            expect.assertions(15);

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            // The procedure builders come from `initLunora.dataModel<DataModel>().create()`
            // and are re-bound to the schema-typed contexts via the exported builder types.
            expect(result.generated.server).toContain(
                'import { createPolicyDsl, defineMutator as defineMutatorBase, initLunora, v as vBase } from "@lunora/server";',
            );
            expect(result.generated.server).toContain("const lunoraBuilders = initLunora.dataModel<DataModel>().create();");
            // The relation-aware RLS authoring DSL is bound to this schema's maps.
            expect(result.generated.server).toContain("export const definePolicy = createPolicyDsl<DataModel, Relations>();");
            expect(result.generated.server).toContain("export const query = lunoraBuilders.query as unknown as QueryBuilder<QueryCtx, EmptyArgs>;");
            expect(result.generated.server).toContain("export const mutation = lunoraBuilders.mutation as unknown as MutationBuilder<MutationCtx, EmptyArgs>;");
            expect(result.generated.server).toContain("export const action = lunoraBuilders.action as unknown as ActionBuilder<ActionCtx, EmptyArgs>;");

            // Internal builders are re-bound to typed contexts alongside the public ones.
            expect(result.generated.server).toContain(
                "export const internalQuery = lunoraBuilders.internalQuery as unknown as InternalQueryBuilder<QueryCtx, EmptyArgs>;",
            );
            expect(result.generated.server).toContain(
                "export const internalMutation = lunoraBuilders.internalMutation as unknown as InternalMutationBuilder<MutationCtx, EmptyArgs>;",
            );
            expect(result.generated.server).toContain(
                "export const internalAction = lunoraBuilders.internalAction as unknown as InternalActionBuilder<ActionCtx, EmptyArgs>;",
            );

            // The typed contexts widen `db` to the generated per-table facade while
            // intersecting the legacy structural reader/writer for back-compat.
            expect(result.generated.server).toContain('export interface QueryCtx extends Omit<QueryCtxBase, "db" | "storage">');
            expect(result.generated.server).toContain(
                'readonly db: Omit<DatabaseReader, "asId" | "query" | "get"> & DatabaseReaderFacade & { asId: TypedAsId; query: TypedTableQuery; get: TypedTableGet };',
            );
            expect(result.generated.server).toContain(
                'readonly db: Omit<DatabaseWriter, "asId" | "query" | "get"> & DatabaseWriterFacade & { asId: TypedAsId; query: TypedTableQuery; get: TypedTableGet };',
            );
            // server.ts is the builder file user code imports, so it must NOT import
            // the user function modules (that cycle lives in functions.ts). `Id as
            // IdOfTable` + `TableName` back the typed `v.id(...)`.
            expect(result.generated.server).not.toContain("import * as lunora_");
            expect(result.generated.server).toContain(
                'import type { DataModel, Doc, GeoIndexNamesByTable, Id as IdOfTable, IndexNamesByTable, Insert, InsertModel, RankIndexNamesByTable, Relations, SearchIndexNamesByTable, TableName } from "./dataModel.js"',
            );
            // The typed `v` whose `id(...)` autocompletes the schema's tables.
            // eslint-disable-next-line no-secrets/no-secrets -- generated TS type signature, not a credential
            expect(result.generated.server).toContain("id: <T extends TableName>(table: T) => ColumnValidator<IdOfTable<T>, IdOfTable<T>>;");
        });

        it("narrows ctx.storage to the declared bucket names", () => {
            expect.assertions(3);

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            // `StorageBucketName` is emitted (at minimum the default bucket) and
            // `ctx.storage` is narrowed to it on every context.
            expect(result.generated.server).toContain('export type StorageBucketName = "default"');
            // eslint-disable-next-line no-secrets/no-secrets -- generated TS type annotation, not a secret
            expect(result.generated.server).toContain("readonly storage: ReadOnlyStorage<StorageBucketName>;");

            expect(result.generated.server).toContain("readonly storage: StorageBase<StorageBucketName>;");
        });

        it("unions storage-rule buckets into StorageBucketName even with no v.storage column", () => {
            expect.assertions(2);

            // No schema storage columns; a rule references the "exports" bucket — it
            // must still be addressable via `ctx.storage.bucket("exports")`.
            const server = emitServer({ schema: { tables: [], vectorIndexes: [] }, storageRuleBuckets: ["exports", "avatars"] });

            expect(server).toContain('export type StorageBucketName = "default" | "avatars" | "exports"');
            // De-duped + "default" always first.
            expect(server).not.toContain('"default" | "default"');
        });

        it("emits a typed createCaller covering public and internal functions", () => {
            expect.assertions(7);

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            expect(result.generated.functions).toContain("export type CallerCtx = ActionCtx | MutationCtx | QueryCtx;");
            expect(result.generated.functions).toContain("export interface Caller {");
            expect(result.generated.functions).toContain("export const createCaller = (context: CallerCtx): Caller =>");

            // Every leaf dispatches through the shared `callRegistered` helper.
            expect(result.generated.functions).toContain('list: (args) => callRegistered(context, "messages:list", args),');

            // The caller reaches internal functions (server-to-server), unlike the
            // public `api`: `purge` (an internalMutation) is present here.
            expect(result.generated.functions).toContain('purge: (args: { channelId: Id<"channels"> }) => Promise<unknown>;');
            expect(result.generated.functions).toContain('purge: (args) => callRegistered(context, "messages:purge", args),');

            // Args are required when the function declares any, typed against dataModel.
            expect(result.generated.functions).toContain('list: (args: { channelId: Id<"channels">; limit?: number }) => Promise<unknown>;');
        });

        it("routes a mutation or query reached through createCaller through the caller's run*", () => {
            expect.assertions(3);

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            // `createCaller(ctx).ns.someMutation()` used to invoke the handler
            // directly, so a mutation composed this way from an action or a stream
            // got none of what `ctx.runMutation` gets: no BEGIN/COMMIT span, no
            // deferred schedules, no deferred-delete flush. Its writes autocommitted
            // one row at a time and its `ctx.scheduler` calls dispatched at once, so
            // a mid-handler throw left the earlier writes durable and the job
            // already enqueued. A query goes through \`ctx.runQuery\` so it gets the
            // same origin-free query view it would get composed directly.
            expect(result.generated.functions).toContain('if (registered.kind === "mutation" || registered.kind === "query") {');
            expect(result.generated.functions).toContain('[registered.kind === "mutation" ? "runMutation" : "runQuery"]');
            expect(result.generated.functions).toContain("await run.call(context, { __lunoraRef: functionPath }, args ?? {})");
        });

        it("refuses a stream over RPC and keeps a stream's ctx read-only, as its declared query ctx is", () => {
            expect.assertions(2);

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            // OpenRPC lists streams for MCP, but generated RPC dispatch rejects a stream call before it
            // invokes the handler, so a stream is never run as a single RPC result.
            expect(result.generated.shard).toContain('if (registered.kind === "stream") {');
            // A stream's typed ctx is the query ctx, so its `run*` must refuse a write as a query's does.
            expect(result.generated.shard).toContain('if ((callerKind === "query" || callerKind === "stream") && expected !== "query") {');
        });

        it("keeps dataModel.ts importable by a package with no server dependency (#18)", () => {
            expect.assertions(4);

            // A sibling package — a web app, another Worker — consumes `api.ts` for
            // its `Doc`/`Id` types. `api.ts` imports `dataModel.ts`, so every server
            // type `dataModel.ts` named had to be resolvable in that consumer too:
            // installing a SERVER package to compile a branded string and a few
            // interfaces. The query-DSL bindings that need it now live in
            // `server.ts`, which no consumer imports.
            const { api, dataModel } = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).generated;

            // The property, stated directly: no imports at all.
            expect(dataModel).not.toContain("import ");
            expect(dataModel).not.toContain("@lunora/server");
            expect(dataModel).not.toContain("lunorash/server");

            // …while still carrying everything `api.ts` reaches for.
            expect(api).toContain('from "./dataModel.js"');
        });

        it("emits per-table ctx.db facade types in dataModel.ts", () => {
            expect.assertions(9);

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            // Insert shapes — system fields optional, user fields carried through.
            expect(result.generated.dataModel).toContain("export interface Insert_messages");
            expect(result.generated.dataModel).toContain("export type Insert<T extends keyof DataModel>");

            // The typed `where` DSL is re-exported from the shipped
            // `@lunora/server/data-model` module and the per-table reader/writer
            // facades are bound to this project's maps — both in `server.ts`,
            // because both need the server package. `dataModel.ts` stays free of
            // it so a sibling package can compile `api.ts` without one.
            expect(result.generated.server).toContain('from "@lunora/server/data-model";');
            expect(result.generated.server).toContain("    Where,\n    WhereOf,\n    WhereOperators,");
            expect(result.generated.server).toContain("export type TableReaderFacade<T extends keyof DataModel> = TableReaderFacadeOf<");
            expect(result.generated.server).toContain("export type TableWriterFacade<T extends keyof DataModel> = TableWriterFacadeOf<");
            expect(result.generated.server).toContain("export type DatabaseReaderFacade = DatabaseReaderFacadeOf<");
            expect(result.generated.server).toContain("export type DatabaseWriterFacade = DatabaseWriterFacadeOf<");

            // Typed full-text search support is re-exported (the SearchReader /
            // SearchFilterBuilder bodies live in the shipped module now).
            expect(result.generated.server).toContain("    SearchFilterBuilder,\n    SearchReader,");
        });

        it("emits the ctx.orm namespace bound to the shipped facade generics", () => {
            expect.assertions(15);

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            // The read facade (with findFirstOrThrow) is bound from the shipped
            // module rather than emitted inline.
            expect(result.generated.server).toContain("= TableReaderFacadeOf<");

            // The kitcn-style ORM surfaces stay generated (they wire Insert/Id).
            expect(result.generated.server).toContain("export interface OrmReader");
            expect(result.generated.server).toContain("export interface OrmWriter extends OrmReader");
            expect(result.generated.server).toContain("export interface OrmInsertBuilder<T extends keyof DataModel>");
            expect(result.generated.server).toContain("export interface OrmUpdateBuilder<T extends keyof DataModel>");
            expect(result.generated.server).toContain("export interface OrmReplaceBuilder<T extends keyof DataModel>");

            // Wired onto the typed contexts: reads get OrmReader, writes get OrmWriter.
            expect(result.generated.server).toContain("readonly orm: OrmReader;");
            expect(result.generated.server).toContain("readonly orm: OrmWriter;");

            // Runtime: the database facade and ORM are built together for each
            // scheduler context. The outer ctx carries the matching ORM when it
            // gets a derived database context for a composed mutation.
            expect(result.generated.shard).toContain('import { bindOrm, installTableFacades, tableFacadeDescriptors } from "@lunora/server";');
            expect(result.generated.shard).toContain("installTableFacades(db, LUNORA_TABLE_FACADES);");
            // Bound on first read, not once per table on every dispatch.
            expect(result.generated.shard).not.toContain("bindTableFacade(");
            expect(result.generated.shard).toContain("return { db, orm: bindOrm(facade) };");
            expect(result.generated.shard).toContain("const databaseContext = makeDatabaseContext(scheduler, contextKind);");
            expect(result.generated.shard).toContain("orm: databaseContext.orm,");
            expect(result.generated.shard).toContain("value: mutationDatabase.orm, writable: true },");
        });

        it("emits functions.ts dispatch table keyed by `<namespace>:<fnName>`", () => {
            expect.assertions(6);

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            // The namespace must match the sanitized form `emitApi` uses so the
            // client-side `__lunoraRef` and the server-side dispatch key agree.
            expect(result.generated.functions).toContain('import * as lunora_messages_0 from "../messages.js"');
            expect(result.generated.functions).toContain("export const LUNORA_FUNCTIONS:");
            expect(result.generated.functions).toContain('"messages:list": lunora_messages_0.list');
            expect(result.generated.functions).toContain('"messages:send": lunora_messages_0.send');
            expect(result.generated.functions).toContain("export const dispatchLunoraFunction =");
            expect(result.generated.functions).toContain("FUNCTION_NOT_FOUND");
        });

        it("writes all generated files into _generated/", () => {
            expect.assertions(9);

            runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            const generatedDirectory = join(workdir, "lunora", "_generated");

            expect(existsSync(join(generatedDirectory, "api.ts"))).toBe(true);
            expect(existsSync(join(generatedDirectory, "server.ts"))).toBe(true);
            expect(existsSync(join(generatedDirectory, "functions.ts"))).toBe(true);
            expect(existsSync(join(generatedDirectory, "dataModel.ts"))).toBe(true);
            expect(existsSync(join(generatedDirectory, "drizzle.global.ts"))).toBe(true);
            expect(existsSync(join(generatedDirectory, "drizzle.shard.ts"))).toBe(true);
            expect(existsSync(join(generatedDirectory, "shard.ts"))).toBe(true);
            expect(existsSync(join(generatedDirectory, "openapi.json"))).toBe(true);
            // The importable spec module is written alongside the JSON so the
            // worker entry can load it with `import("./openapi.js")`.
            expect(existsSync(join(generatedDirectory, "openapi.ts"))).toBe(true);
        });

        it("writes lazy handler shims while keeping paid and admin metadata in functions.ts", () => {
            expect.assertions(8);

            const result = runCodegen({ lazyFunctions: true, projectRoot: workdir, wranglerQueueProducers: [] });
            const generatedDirectory = join(workdir, "lunora", "_generated");
            const modulePath = "lunora_messages_0.ts";

            expect(existsSync(join(generatedDirectory, "fn", modulePath))).toBe(true);
            expect(result.generated.functionModules[modulePath]).toContain('export * from "../../messages.js";');
            expect(result.writtenFiles).toContain(`fn/${modulePath}`);
            expect(result.generated.functions).not.toContain('import * as lunora_messages_0 from "../messages.js";');
            expect(result.generated.functions).toContain("export const LUNORA_FUNCTION_MANIFEST");
            expect(result.generated.functions).toContain('"argumentDescriptors"');
            expect(result.generated.shard).toContain(
                'protected override prepareFunction(functionPath: string, reason: "rpc" | "subscription" | "stream" | "reactor"): Promise<void> | undefined',
            );
            expect(result.generated.functions).toContain('"lunora_messages_0": () => import("./fn/lunora_messages_0.js")');
        });

        it("emits openapi.json covering httpRouter routes and RPC functions", () => {
            expect.assertions(9);

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });
            const document = JSON.parse(result.generated.openApi) as Record<string, unknown>;

            const paths = document.paths as Record<string, Record<string, { operationId: string }>>;

            // The typed REST routes from lunora/http.ts → real paths (with `:param`
            // rewritten to the OpenAPI `{param}` template form).
            expect(document.openapi).toBe("3.1.0");
            expect(paths["/api/messages"]?.get?.operationId).toBe("get__api_messages");
            expect(paths["/api/messages/{channelId}"]?.post).toBeDefined();

            // RPC functions → one POST operation each on /_lunora/rpc, disambiguated
            // by a #functionPath fragment; the internalMutation `purge` is excluded.
            expect(paths["/_lunora/rpc#messages:list"]?.post?.operationId).toBe("messages:list");
            expect(paths["/_lunora/rpc#messages:send"]?.post?.operationId).toBe("messages:send");
            expect(paths["/_lunora/rpc#messages:purge"]).toBeUndefined();

            // The reusable error component is referenced by operations.
            const components = document.components as {
                responses: { LunoraError: { content: Record<string, { schema: { properties: { error: { properties: { code: { enum: string[] } } } } } }> } };
            };

            expect(components.responses.LunoraError).toBeDefined();
            expect(components.responses.LunoraError.content["application/json"]?.schema.properties.error.properties.code.enum).toContain("UNAUTHORIZED");

            // Pretty-printed JSON ends with a trailing newline.
            expect(result.generated.openApi.endsWith("}\n")).toBe(true);
        });

        it('defaults to apiSpec:"openapi" — writes openapi.{json,ts} only, not openrpc.*', () => {
            expect.assertions(4);

            runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            const generatedDirectory = join(workdir, "lunora", "_generated");

            // The `.ts` module is gated on the SAME apiSpec choice as the `.json`,
            // so both regenerate together and never drift.
            expect(existsSync(join(generatedDirectory, "openapi.json"))).toBe(true);
            expect(existsSync(join(generatedDirectory, "openapi.ts"))).toBe(true);
            expect(existsSync(join(generatedDirectory, "openrpc.json"))).toBe(false);
            expect(existsSync(join(generatedDirectory, "openrpc.ts"))).toBe(false);
        });

        it('apiSpec:"openrpc" writes openrpc.{json,ts} only, not openapi.*', () => {
            expect.assertions(5);

            const result = runCodegen({ apiSpec: "openrpc", projectRoot: workdir, wranglerQueueProducers: [] });

            const generatedDirectory = join(workdir, "lunora", "_generated");

            expect(existsSync(join(generatedDirectory, "openrpc.json"))).toBe(true);
            expect(existsSync(join(generatedDirectory, "openrpc.ts"))).toBe(true);
            expect(existsSync(join(generatedDirectory, "openapi.json"))).toBe(false);
            expect(existsSync(join(generatedDirectory, "openapi.ts"))).toBe(false);

            const document = JSON.parse(result.generated.openRpc) as { methods: { name: string }[]; openrpc: string };

            expect(document.openrpc).toBe("1.3.2");
        });

        it('apiSpec:"both" writes both openapi.{json,ts} and openrpc.{json,ts}', () => {
            expect.assertions(4);

            runCodegen({ apiSpec: "both", projectRoot: workdir, wranglerQueueProducers: [] });

            const generatedDirectory = join(workdir, "lunora", "_generated");

            expect(existsSync(join(generatedDirectory, "openapi.json"))).toBe(true);
            expect(existsSync(join(generatedDirectory, "openapi.ts"))).toBe(true);
            expect(existsSync(join(generatedDirectory, "openrpc.json"))).toBe(true);
            expect(existsSync(join(generatedDirectory, "openrpc.ts"))).toBe(true);
        });

        it('apiSpec:"none" writes neither spec file (json or ts)', () => {
            expect.assertions(4);

            runCodegen({ apiSpec: "none", projectRoot: workdir, wranglerQueueProducers: [] });

            const generatedDirectory = join(workdir, "lunora", "_generated");

            expect(existsSync(join(generatedDirectory, "openapi.json"))).toBe(false);
            expect(existsSync(join(generatedDirectory, "openapi.ts"))).toBe(false);
            expect(existsSync(join(generatedDirectory, "openrpc.json"))).toBe(false);
            expect(existsSync(join(generatedDirectory, "openrpc.ts"))).toBe(false);
        });

        it("removes a now-stale spec file when apiSpec switches away from a format", () => {
            expect.assertions(4);

            const generatedDirectory = join(workdir, "lunora", "_generated");

            // First run writes the default openapi.* artifacts…
            runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            expect(existsSync(join(generatedDirectory, "openapi.json"))).toBe(true);
            expect(existsSync(join(generatedDirectory, "openapi.ts"))).toBe(true);

            // …switching to openrpc must delete the stale openapi.* files rather
            // than leave a portable artifact documenting the old API forever.
            runCodegen({ apiSpec: "openrpc", projectRoot: workdir, wranglerQueueProducers: [] });

            expect(existsSync(join(generatedDirectory, "openapi.json"))).toBe(false);
            expect(existsSync(join(generatedDirectory, "openapi.ts"))).toBe(false);
        });

        it("emits openrpc.json modelling RPC functions as methods, excluding internal/stream", () => {
            expect.assertions(5);

            const result = runCodegen({ apiSpec: "openrpc", projectRoot: workdir, wranglerQueueProducers: [] });
            const document = JSON.parse(result.generated.openRpc) as { methods: { name: string; params: { name: string }[] }[]; openrpc: string };

            const names = document.methods.map((method) => method.name);

            expect(document.openrpc).toBe("1.3.2");
            expect(names).toContain("messages:list");
            expect(names).toContain("messages:send");
            // The internalMutation `purge` is excluded, like the OpenAPI emitter.
            expect(names).not.toContain("messages:purge");
            expect(document.methods[0]?.params[0]?.name).toBe("args");
        });

        it("threads package.json version into info.version of both OpenAPI and OpenRPC docs", () => {
            expect.assertions(2);

            writeFileSync(
                join(workdir, "package.json"),
                JSON.stringify({ dependencies: { "@lunora/d1": "*", "@lunora/storage": "*" }, name: "test-app", version: "1.2.3" }),
                "utf8",
            );

            const result = runCodegen({ apiSpec: "both", projectRoot: workdir, wranglerQueueProducers: [] });
            const openApiDoc = JSON.parse(result.generated.openApi) as { info: { version: string } };
            const openRpcDoc = JSON.parse(result.generated.openRpc) as { info: { version: string } };

            expect(openApiDoc.info.version).toBe("1.2.3");
            expect(openRpcDoc.info.version).toBe("1.2.3");
        });

        it("falls back to 0.0.0 in info.version when package.json has no version", () => {
            expect.assertions(2);

            // workdir has no package.json by default (fixture copies lunora/ only).
            const result = runCodegen({ apiSpec: "both", projectRoot: workdir, wranglerQueueProducers: [] });
            const openApiDoc = JSON.parse(result.generated.openApi) as { info: { version: string } };
            const openRpcDoc = JSON.parse(result.generated.openRpc) as { info: { version: string } };

            expect(openApiDoc.info.version).toBe("0.0.0");
            expect(openRpcDoc.info.version).toBe("0.0.0");
        });

        it("emits drizzle.global.ts containing only `.global()` tables", () => {
            expect.assertions(3);

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            // `users` is .global() — must appear here.
            expect(result.generated.drizzleGlobal).toContain('export const users = sqliteTable("users"');
            expect(result.generated.drizzleGlobal).toContain('uniqueIndex("by_email").on(t.email)');

            // `messages` is shardBy — must NOT appear in global file.
            expect(result.generated.drizzleGlobal).not.toContain('sqliteTable("messages"');
        });

        it("emits drizzle column mappings for optional/array/bigint/bytes", () => {
            expect.assertions(8);

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            // `attachments` table covers the long-tail validator → drizzle column mappings.
            expect(result.generated.drizzleGlobal).toContain('export const attachments = sqliteTable("attachments"');

            // v.bytes() → blob with mode: "buffer".
            expect(result.generated.drizzleGlobal).toContain('bytes: blob("bytes", { mode: "buffer" }).notNull()');

            // v.bigint() → blob with mode: "bigint".
            expect(result.generated.drizzleGlobal).toContain('size: blob("size", { mode: "bigint" }).notNull()');

            // v.array(...) → json text column with `.$type<Array<…>>()`.
            expect(result.generated.drizzleGlobal).toContain('tags: text("tags", { mode: "json" }).$type<Array<string>>().notNull()');

            // v.optional(...) drops `.notNull()`.
            expect(result.generated.drizzleGlobal).toContain('title: text("title"),');
            expect(result.generated.drizzleGlobal).not.toContain('title: text("title").notNull()');

            // v.id("users") inside a same-bucket table → `.references(…)`, with the
            // `(): AnySQLiteColumn` return annotation drizzle requires so a
            // self-referential FK is not circular in its own initializer
            // (TS7022/TS7024 under `noImplicitAny`).
            expect(result.generated.drizzleGlobal).toContain('ownerId: text("ownerId").references((): AnySQLiteColumn => users._id).notNull()');
            expect(result.generated.drizzleGlobal).toContain('import type { AnySQLiteColumn } from "@lunora/server/drizzle";');
        });

        it("emits drizzle.shard.ts containing shardBy/root tables", () => {
            expect.assertions(5);

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            expect(result.generated.drizzleShard).toContain('export const messages = sqliteTable("messages"');
            expect(result.generated.drizzleShard).toContain('index("by_channel").on(t.channelId)');

            // Implicit _id + _creationTime columns are always emitted.
            expect(result.generated.drizzleShard).toContain('_id: text("_id").primaryKey()');
            expect(result.generated.drizzleShard).toContain('_creationTime: integer("_creationTime").notNull()');

            // `users` is global — must NOT appear in shard file.
            expect(result.generated.drizzleShard).not.toContain('sqliteTable("users"');
        });

        it("renders a v.from() column as typed plain text, not a JSON column", () => {
            expect.assertions(3);

            // `v.from()` used to be rejected in a column. It now maps to plain
            // TEXT — NOT the `mode: "json"` group — because that is how the value
            // actually round-trips: `sqliteEncode` keys off the runtime JS type,
            // so a `v.from(z.string())` column holds a bare `hello`, and drizzle's
            // json mode would `JSON.parse` that and throw on every read. The
            // `$type<…>()` annotation still carries the type recovered from
            // `~standard.types.output`, so `Doc_*` sees the real shape.
            writeFileSync(
                join(workdir, "lunora", "schema.ts"),
                `import { defineSchema, defineTable, v } from "@lunora/server";

interface Std<T> {
    "~standard": { types?: { input: T; output: T }; validate: (value: unknown) => { value: T }; vendor: string; version: 1 };
}

declare const serverSchema: Std<{ command: string; env: Record<string, string>; }>;

export const schema = defineSchema({
    agents: defineTable({ label: v.string(), mcpServers: v.from(serverSchema) }),
});
`,
            );

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            expect(result.generated.drizzleShard).toContain('mcpServers: text("mcpServers")');
            expect(result.generated.drizzleShard).not.toContain('text("mcpServers", { mode: "json" })');
            // The recovered type reaches Doc_agents too, not just the drizzle view.
            expect(result.generated.dataModel).toContain("mcpServers: { command: string; env: Record<string, string>; }");
        });

        it("rebases a v.from() column type that names a sibling module", () => {
            expect.assertions(4);

            // The column position is the one place a recovered `v.from()` type had
            // no rebasing: `api.ts`/`functions.ts` got it, `dataModel.ts` and the
            // drizzle view did not — because a `v.from()` column used to be
            // rejected outright, so the path was unreachable. The type is relative
            // to `lunora/schema.ts`, and both files sit one directory deeper.
            mkdirSync(join(workdir, "lunora", "lib"), { recursive: true });
            writeFileSync(
                join(workdir, "lunora", "lib", "schemas.ts"),
                `interface Std<T> {
    "~standard": { types?: { input: T; output: T }; validate: (value: unknown) => { value: T }; vendor: string; version: 1 };
}

export interface McpServer {
    command: string;
}

export declare const serverSchema: Std<McpServer>;
`,
            );
            writeFileSync(
                join(workdir, "lunora", "schema.ts"),
                `import { defineSchema, defineTable, v } from "@lunora/server";
import { serverSchema } from "./lib/schemas";

export const schema = defineSchema({
    agents: defineTable({ label: v.string(), server: v.from(serverSchema) }),
});
`,
            );

            const { dataModel, drizzleShard } = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).generated;

            for (const rendered of [dataModel, drizzleShard]) {
                expect(rendered).toContain('import("../lib/schemas.js").McpServer');
                expect(rendered).not.toContain('import("./lib/schemas")');
            }
        });

        it("output matches committed expected/ files (snapshot)", () => {
            expect.assertions(13);

            // `lint: false` keeps the emitted `LUNORA_ADVISORIES` empty so the
            // snapshot stays decoupled from advisor behaviour (a lint change
            // would otherwise churn the fixture). The advisory data path is
            // covered separately below.
            const result = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

            const expectedApp = readFileSync(join(expectedDirectory, "app.ts"), "utf8");
            const expectedApi = readFileSync(join(expectedDirectory, "api.ts"), "utf8");
            const expectedInternal = readFileSync(join(expectedDirectory, "internal.ts"), "utf8");
            const expectedServer = readFileSync(join(expectedDirectory, "server.ts"), "utf8");
            const expectedFunctions = readFileSync(join(expectedDirectory, "functions.ts"), "utf8");
            const expectedDataModel = readFileSync(join(expectedDirectory, "dataModel.ts"), "utf8");
            const expectedDrizzleGlobal = readFileSync(join(expectedDirectory, "drizzle.global.ts"), "utf8");
            const expectedDrizzleShard = readFileSync(join(expectedDirectory, "drizzle.shard.ts"), "utf8");
            const expectedShard = readFileSync(join(expectedDirectory, "shard.ts"), "utf8");
            const expectedOpenApi = readFileSync(join(expectedDirectory, "openapi.json"), "utf8");
            const expectedOpenApiModule = readFileSync(join(expectedDirectory, "openapi.ts"), "utf8");
            const expectedOpenRpc = readFileSync(join(expectedDirectory, "openrpc.json"), "utf8");
            const expectedOpenRpcModule = readFileSync(join(expectedDirectory, "openrpc.ts"), "utf8");

            expect(result.generated.app).toBe(expectedApp);
            expect(result.generated.api).toBe(expectedApi);
            expect(result.generated.internal).toBe(expectedInternal);
            expect(result.generated.server).toBe(expectedServer);
            expect(result.generated.functions).toBe(expectedFunctions);
            expect(result.generated.dataModel).toBe(expectedDataModel);
            expect(result.generated.drizzleGlobal).toBe(expectedDrizzleGlobal);
            expect(result.generated.drizzleShard).toBe(expectedDrizzleShard);
            expect(result.generated.shard).toBe(expectedShard);
            expect(result.generated.openApi).toBe(expectedOpenApi);
            expect(result.generated.openApiModule).toBe(expectedOpenApiModule);
            expect(result.generated.openRpc).toBe(expectedOpenRpc);
            expect(result.generated.openRpcModule).toBe(expectedOpenRpcModule);
        });

        it("emits shard.ts with a createShardDO factory wired to generated modules", () => {
            expect.assertions(8);

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            expect(result.generated.shard).toContain("export const createShardDO");
            expect(result.generated.shard).toContain('import { LUNORA_FUNCTIONS, LUNORA_LIFECYCLE_HOOKS, LUNORA_MIGRATIONS } from "./functions.js"');
            expect(result.generated.shard).toContain('import schema from "../schema.js"');
            expect(result.generated.shard).toContain("class extends ShardDOBase");
            expect(result.generated.shard).toContain("runShardMigrations");
            expect(result.generated.shard).toContain("createShardCtxDb");

            // The fixture schema declares no vector indexes, so the shard must stay
            // dependency-light and never reach for @lunora/bindings/vectors.
            expect(result.generated.shard).not.toContain("@lunora/bindings/vectors");
            expect(result.generated.shard).not.toContain("createVectorSyncHook");
        });

        it("emits app.ts with a feature-gated defineApp builder", () => {
            expect.assertions(9);

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            // Always present: the builder, the entry factory, and the always-on methods.
            expect(result.generated.app).toContain("class AppBuilder");
            // `object`, not `Record<string, unknown>`: an `interface Env` (what
            // wrangler's worker-configuration.d.ts emits) isn't assignable to an index
            // signature, so the stricter bound forced every app into a cast.
            expect(result.generated.app).toContain("const defineApp = <Env extends object>()");
            expect(result.generated.app).toContain("public shard(");
            expect(result.generated.app).toContain("public admin(");

            // The fixture declares `.global()` tables and a `v.storage()` column, so
            // those methods (and their package imports) are emitted…
            expect(result.generated.app).toContain("public global(");
            expect(result.generated.app).toContain("public storage(");

            // …but it uses neither auth nor the scheduler, so neither method nor the
            // package import is emitted (IntelliSense lists only what's configurable).
            expect(result.generated.app).not.toContain("public auth(");
            expect(result.generated.app).not.toContain("@lunora/auth");
            expect(result.generated.app).not.toContain("@lunora/scheduler");
        });

        it("emits a long-tail .kv() pass-through (into shardExtras) when a function reads ctx.kv", () => {
            expect.assertions(5);

            writeFileSync(
                join(workdir, "lunora", "cache.ts"),
                `import { query, v } from "@lunora/server";
export const cached = query.input({ key: v.string() }).query(async ({ args, ctx }) => {
    return ctx.kv.get(args.key);
});
`,
                "utf8",
            );

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            // The method, the config-type alias, and the pass-through state are all emitted…
            // eslint-disable-next-line no-secrets/no-secrets -- an emitted type signature, not a credential
            expect(result.generated.app).toContain('public kv(factory: (env: Env) => ReturnType<NonNullable<ShardConfig["kv"]>>): this');
            expect(result.generated.app).toContain("type ShardConfig = NonNullable<Parameters<typeof createShardDO>[0]>;");
            expect(result.generated.app).toContain("private readonly shardExtras: Partial<ShardConfig> = {};");
            expect(result.generated.app).toContain("...this.shardExtras,");
            // …and an unused long-tail capability still gets no method.
            expect(result.generated.app).not.toContain("public vectors(");
        });

        it("emits a long-tail .x402() pass-through and wires the ActionCtx-only pay rail when an action reads ctx.x402", () => {
            expect.assertions(3);

            writeFileSync(
                join(workdir, "lunora", "buy.ts"),
                `import { action, v } from "@lunora/server";
export const buyReport = action.input({ url: v.string() }).action(async ({ args, ctx }) => {
    const res = await ctx.x402.fetch(args.url);
    return res.text();
});
`,
                "utf8",
            );

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            // The fluent builder method + its config-type pass-through are emitted…
            // eslint-disable-next-line no-secrets/no-secrets -- asserting on a generated builder-method signature, not a credential
            expect(result.generated.app).toContain('public x402(factory: (env: Env) => ReturnType<NonNullable<ShardConfig["x402"]>>): this');
            // …the typed rail rides the ActionCtx…
            expect(result.generated.server).toContain('readonly x402: import("@lunora/x402/pay").X402Pay;');
            // …and the value is attached only inside the action-only `if (isAction)` block.
            expect(result.generated.shard).toContain("ctx.x402 = x402;");
        });

        it("emits app.ts with the .auth() method when @lunora/auth is a declared dependency", () => {
            expect.assertions(8);

            writeFileSync(
                join(workdir, "package.json"),
                `${JSON.stringify({ dependencies: { "@lunora/auth": "*", "@lunora/d1": "*", "@lunora/storage": "*" }, name: "fixture-app" }, undefined, 2)}\n`,
                "utf8",
            );

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            expect(result.generated.app).toContain("public auth(");
            // Loaded on the first event, not at isolate startup: types only at module scope, and the
            // loaded module imports from `@lunora/auth/worker`, so the barrel stays out of the `import()`.
            expect(result.generated.app).toContain('import type * as LunoraAuthModule from "./authModule.js";');
            expect(result.generated.authModule).toContain('lunoraD1Adapter, resolveSessionIdentity } from "@lunora/auth/worker";');
            // The `$auth` export section's data port loads with the rest of auth.
            expect(result.generated.authModule).toContain("createSqlAuthDataPort");
            expect(result.generated.app).toContain("options.authAuditReader = createAuthAuditReader(authAuditExecutor);");
            expect(result.generated.app).toContain("options.authAuditWriter = createAuthAuditWriter(authAuditExecutor, authInstance);");
            // The OAuth discovery documents (plan 461 B): served by the auth instance
            // as the worker's last matcher, after the app's own routes.
            expect(result.generated.app).toContain("return auth ? handleAuthDiscoveryRequest(auth, request) : Promise.resolve(undefined);");
            expect(result.generated.app).toContain("await ensureMigrated(");
        });

        it("emits the Durable-Object-backed auth branch alongside the D1 one", () => {
            expect.assertions(9);

            writeFileSync(
                join(workdir, "package.json"),
                `${JSON.stringify({ dependencies: { "@lunora/auth": "*", "@lunora/d1": "*", "@lunora/storage": "*" }, name: "fixture-app" }, undefined, 2)}\n`,
                "utf8",
            );

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });
            const app = result.generated.app ?? "";

            // `namespace` selects the DO mode — the tables live in the object because
            // `@better-auth/scim` needs transactions D1 cannot provide.
            // `AuthNamespaceLike`, not `ShardNamespaceLike`: `createDoAuthWiring`
            // resolves through `idFromName` + `get` with no `getByName` fallback,
            // so both members have to be required at the declaration.
            expect(app).toContain("namespace?: Selector<Env, AuthNamespaceLike>;");
            expect(app).toContain('import type { AuthBackfills, AuthNamespaceLike, LunoraAuth, LunoraAuthOptions } from "@lunora/auth";');
            expect(app).toContain("if (authDeclaration && authNamespace && authOptions) {");

            // Identity resolution becomes a call to the object, gated on the shared
            // secret, because DO storage is unreachable from the worker.
            expect(app).toContain("const authWiring = createDoAuthWiring({");
            expect(app).toContain("options.authAuditReader = authWiring.auditReader;");
            // The copy/purge admin ops for a jurisdiction move; `undefined` until pinned.
            expect(app).toContain("options.authJurisdictionMove = authWiring.jurisdictionMove;");
            // Discovery paths are derived in the worker, so only those exact paths
            // cost a round-trip to the object.
            expect(app).toContain("const discoveryPaths = authDiscoveryPathsFor(authOptions);");
            expect(app).toContain("options.authDiscoveryHandler = authWiring.discoveryHandler;");

            // Both modes must be rejected together — silently doing nothing is worse.
            expect(app).toContain("pass either `d1` or `namespace`, not both");
        });

        it("emits a .buildFrameworkWorker() terminal only when a worker-composition framework adapter is a dependency", () => {
            expect.assertions(7);

            // No framework adapter → standalone only.
            const standalone = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            expect(standalone.generated.app).not.toContain("buildFrameworkWorker");
            expect(standalone.generated.app).not.toContain("withFrameworkWorker");

            // Depending on @lunora/svelte surfaces the framework terminal + the runtime composer import.
            writeFileSync(
                join(workdir, "package.json"),
                `${JSON.stringify({ dependencies: { "@lunora/d1": "*", "@lunora/storage": "*", "@lunora/svelte": "*" }, name: "fixture-app" }, undefined, 2)}\n`,
                "utf8",
            );

            const framework = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            expect(framework.generated.app).toContain("public buildFrameworkWorker(host: FrameworkHostHandler): ComposedApp");
            expect(framework.generated.app).toContain("withFrameworkWorker");
            expect(framework.generated.app).toContain("private assemble(host?: FrameworkHostHandler)");

            // A hand-composed `src/worker.ts` (the Rsbuild TanStack Start template)
            // needs the terminal with no adapter installed — and a bundler plugin
            // alone must NOT switch on framework-host output for a plain SPA.
            writeFileSync(
                join(workdir, "package.json"),
                `${JSON.stringify({ dependencies: { "@lunora/d1": "*", "@lunora/storage": "*" }, devDependencies: { "@lunora/rspack": "*" }, name: "fixture-app" }, undefined, 2)}\n`,
                "utf8",
            );

            expect(runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).generated.app).not.toContain("buildFrameworkWorker");

            mkdirSync(join(workdir, "src"), { recursive: true });
            writeFileSync(join(workdir, "src", "worker.ts"), "export {};\n", "utf8");

            expect(runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).generated.app).toContain(
                "public buildFrameworkWorker(host: FrameworkHostHandler): ComposedApp",
            );
        });

        it("collects onConnect/onDisconnect exports into the LUNORA_LIFECYCLE_HOOKS manifest and wires the shard override", () => {
            expect.assertions(6);

            writeFileSync(
                join(workdir, "lunora", "hooks.ts"),
                `import { onConnect, onDisconnect } from "@lunora/server";
export const onJoin = onConnect(async (ctx, event) => { void ctx; void event; });
export const onLeave = onDisconnect(async (ctx, event) => { void ctx; void event; });
`,
                "utf8",
            );

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            // The hooks land in the dispatchable function table by their path…
            expect(result.generated.functions).toContain('"hooks:onJoin":');
            expect(result.generated.functions).toContain('"hooks:onLeave":');

            // …and in the connect/disconnect manifest the DO reads at runtime.
            expect(result.generated.functions).toContain('connect: ["hooks:onJoin"]');
            expect(result.generated.functions).toContain('disconnect: ["hooks:onLeave"]');

            // The generated ShardDO subclass exposes the manifest to the base via
            // the lifecycleHookPaths override.
            expect(result.generated.shard).toContain('import { LUNORA_FUNCTIONS, LUNORA_LIFECYCLE_HOOKS, LUNORA_MIGRATIONS } from "./functions.js"');
            expect(result.generated.shard).toContain("protected override lifecycleHookPaths(event:");
        });

        it("registers an onWhisper export as an internal QUERY in the whisper manifest", () => {
            expect.assertions(4);

            writeFileSync(
                join(workdir, "lunora", "whisper.ts"),
                `import { onWhisper } from "@lunora/server";
export const authorize = onWhisper(async (ctx, event) => { void ctx; return event.topic.startsWith("room:"); });
`,
                "utf8",
            );

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            expect(result.generated.functions).toContain('"whisper:authorize":');
            expect(result.generated.functions).toContain('whisper: ["whisper:authorize"]');

            // A query, NOT a mutation: `handleRpc` transaction-wraps a mutation, so
            // misclassifying the authorizer would open a write span on every topic
            // join — and would let an authorization check write.
            expect(result.generated.internal).toContain('authorize: FunctionReference<"query"');

            // Internal: the namespace lands in the server-only `internal.ts`, never the client-facing `api`.
            expect(result.generated.api).not.toContain("whisper: {");
        });

        it("emits self-referential FKs and Id-bearing json columns that typecheck under strict TS", () => {
            expect.assertions(5);

            // Two defects, both found by running `tsc --noEmit` over a real
            // port's `_generated/`. A folder tree and a supersession chain are the
            // ordinary shapes that hit them, so they land on most non-trivial apps.
            writeFileSync(
                join(workdir, "lunora", "schema.ts"),
                `import { defineSchema, defineTable, v } from "@lunora/server";

export const schema = defineSchema({
    folders: defineTable({
        name: v.string(),
        // Self-reference: the emitted column mentions its own table binding.
        parentId: v.optional(v.id("folders")),
    }).index("by_parent", ["parentId"]),

    streamingMessages: defineTable({
        // A nested v.id() inside a union — the \`.$type<…>()\` annotation spells
        // it \`Id<"folders">\`, which the drizzle file must import.
        state: v.union(v.object({ kind: v.literal("streaming"), targetId: v.id("folders") }), v.object({ kind: v.literal("aborted"), reason: v.string() })),
    }),
});

export default schema;
`,
            );

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            // #2: without the annotation TypeScript cannot infer through the cycle
            // (TS7022 on the binding, TS7024 on the callback) under noImplicitAny.
            expect(result.generated.drizzleShard).toContain('parentId: text("parentId").references((): AnySQLiteColumn => folders._id)');
            expect(result.generated.drizzleShard).toContain('import type { AnySQLiteColumn } from "@lunora/server/drizzle";');

            // #3: the annotation references `Id`, which used to be emitted without
            // an import → TS2304 "Cannot find name 'Id'".
            expect(result.generated.drizzleShard).toContain('Id<"folders">');
            expect(result.generated.drizzleShard).toContain('import type { Id } from "./dataModel.js";');

            // Both imports are type-only, so the `Id` edge back into dataModel.ts —
            // which is itself derived from these tables — is erased at compile time.
            expect(result.generated.drizzleShard).not.toContain("import { Id }");
        });

        it("types a .nullable() column as nullable, so strict TS rejects an unguarded read", () => {
            expect.assertions(5);

            // `.nullable()` is recorded on the column meta, not as its own kind,
            // and the type/drizzle emitters keyed only off the kind: `note` came
            // out as `note: string` + `.notNull()`, so `doc.note.length` compiled
            // against a value that is `null` at runtime.
            writeFileSync(
                join(workdir, "lunora", "schema.ts"),
                `import { defineSchema, defineTable, v } from "@lunora/server";

export const schema = defineSchema({
    notes: defineTable({ note: v.string().nullable(), tags: v.optional(v.array(v.string()).nullable()) }),
});

export default schema;
`,
            );

            const { generated } = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            expect(generated.dataModel.match(/ {4}note: string \| null;/gu)).toHaveLength(2);
            expect(generated.dataModel.match(/ {4}tags\?: Array<string> \| null;/gu)).toHaveLength(2);
            expect(generated.drizzleShard).toContain('note: text("note"),');

            const project = new Project({
                compilerOptions: { noEmit: true, strict: true, target: ScriptTarget.ES2022 },
                useInMemoryFileSystem: true,
            });

            project.createSourceFile("/p/dataModel.ts", generated.dataModel);

            const codesOf = (body: string): number[] =>
                project
                    .createSourceFile(
                        "/p/probe.ts",
                        `import type { Doc } from "./dataModel";\n\nexport const noteLength = (doc: Doc<"notes">): number => ${body};\n`,
                        {
                            overwrite: true,
                        },
                    )
                    .getPreEmitDiagnostics()
                    .map((diagnostic) => diagnostic.getCode());

            // TS18047: "'doc.note' is possibly 'null'."
            expect(codesOf("doc.note.length")).toStrictEqual([18_047]);
            expect(codesOf("doc.note?.length ?? 0")).toStrictEqual([]);
        });

        it("marks only an EQUALITY filter on _id as primary-key-addressable", () => {
            expect.assertions(2);

            // The regex used to be `[!=]==?`, which also matched `!==`. An
            // inequality filter is "every row except this one" — not something
            // `ctx.db.get(table, id)` can express — so flagging it inverted the query.
            writeFileSync(
                join(workdir, "lunora", "reads.ts"),
                `import { query, v } from "./_generated/server.js";

export const one = query.input({ id: v.string() }).query(async ({ ctx, args }) =>
    ctx.db.query("messages").filter((d) => d._id === args.id).first());

export const others = query.input({ id: v.string() }).query(async ({ ctx, args }) =>
    ctx.db.query("messages").filter((d) => d._id !== args.id).collect());
`,
            );

            const findings = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).advisories.filter((a) => a.name === "filter_on_primary_key");

            expect(findings).toHaveLength(1);
            expect(findings[0]?.detail).toContain("reads:");
        });

        it("reports an always-rescheduling function and an exitless loop, and not their guarded forms", () => {
            expect.assertions(2);

            writeFileSync(
                join(workdir, "lunora", "sweep.ts"),
                `import { internal } from "./_generated/api.js";
import { internalMutation } from "./_generated/server.js";

export const tick = internalMutation.mutation(async ({ ctx }) => {
    await ctx.db.query("messages").first();
    await ctx.scheduler.runAfter(1000, internal.sweep.tick, {});
});

export const guarded = internalMutation.mutation(async ({ ctx }) => {
    const next = await ctx.db.query("messages").first();
    if (next === null) return;
    await ctx.scheduler.runAfter(1000, internal.sweep.guarded, {});
});

export const spin = internalMutation.mutation(async ({ ctx }) => {
    while (true) {
        await ctx.db.query("messages").first();
    }
});

export const drain = internalMutation.mutation(async ({ ctx }) => {
    while (true) {
        if ((await ctx.db.query("messages").first()) === null) break;
    }
});
`,
            );

            const findings = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).advisories.filter(
                (advisory) => advisory.name === "dispatch_cycle" || advisory.name === "unbounded_loop",
            );

            expect(findings.map((finding) => finding.cacheKey)).toStrictEqual(["unbounded_loop:sweep:spin:while", "dispatch_cycle:sweep:tick"]);
            expect(findings.every((finding) => finding.level === "ERROR")).toBe(true);
        });

        it("reports the three sweep shapes through real codegen, and not their correct forms", () => {
            expect.assertions(2);

            // The sweep rules only mean something on code that codegen attributes
            // correctly. Each case here is a real `_generated/` project, not a
            // hand-built IR row, so a feeder that loses the table or the visibility
            // shows up as a missing finding instead of a passing unit test. The
            // delete uses the table facade because this workdir has no `node_modules`,
            // so an id's type cannot resolve; the id-typed `ctx.db.delete(row._id)`
            // form is covered against the real examples.
            writeFileSync(
                join(workdir, "lunora", "schema.ts"),
                `import { defineSchema, defineTable, v } from "@lunora/server";

export default defineSchema({
    sessions: defineTable({ ownerId: v.string(), expiresAt: v.number() })
        .index("by_owner", ["ownerId"])
        .index("by_expiry", ["expiresAt"]),
});
`,
            );
            writeFileSync(
                join(workdir, "lunora", "sweep.ts"),
                `import { internal } from "./_generated/api.js";
import { internalMutation, query, v } from "./_generated/server.js";

export const expire = internalMutation.mutation(async ({ ctx }) => {
    const rows = await ctx.db
        .query("sessions")
        .withIndex("by_expiry", (q) => q.gt("expiresAt", 0))
        .collect();
    if (rows.length > 0) await ctx.scheduler.runAfter(100, internal.sweep.expire, {});
});

export const mine = query.input({ ownerId: v.string() }).query(async ({ args, ctx }) =>
    ctx.db
        .query("sessions")
        .withIndex("by_owner", (q) => q.eq("ownerId", args.ownerId))
        .filter((row) => row.expiresAt < 9)
        .collect(),
);

export const expireAndDelete = internalMutation.mutation(async ({ ctx }) => {
    const rows = await ctx.db
        .query("sessions")
        .withIndex("by_expiry", (q) => q.gt("expiresAt", 0))
        .collect();
    await Promise.all(rows.map(async (row) => ctx.db.sessions.delete(row._id)));
    if (rows.length > 0) await ctx.scheduler.runAfter(100, internal.sweep.expireAndDelete, {});
});

export const expireWithCursor = internalMutation.input({ cursor: v.optional(v.string()) }).mutation(async ({ ctx }) => {
    const rows = await ctx.db
        .query("sessions")
        .withIndex("by_expiry", (q) => q.gt("expiresAt", 0))
        .take(50);
    if (rows.length > 0) await ctx.scheduler.runAfter(100, internal.sweep.expireWithCursor, { cursor: "next" });
});

export const internalReport = internalMutation.mutation(async ({ ctx }) => {
    await ctx.db
        .query("sessions")
        .withIndex("by_expiry", (q) => q.gt("expiresAt", 0))
        .collect();
});
`,
            );

            const findings = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).advisories.filter(
                (advisory) =>
                    advisory.name === "unbounded_collect_on_open_range" ||
                    advisory.name === "filter_after_index_scan" ||
                    advisory.name === "self_reschedule_without_progress",
            );

            // `expire` and `internalReport` are the open-range reads; `expire` also re-arms with no progress.
            // `mine` is the uncovered filter. `expireAndDelete` (facade delete) and `expireWithCursor` (take) must stay silent.
            expect(findings.map((finding) => finding.cacheKey).toSorted((a, b) => a.localeCompare(b))).toStrictEqual([
                "filter_after_index_scan:sweep:13:sessions",
                "self_reschedule_without_progress:sweep:9:expire",
                "unbounded_collect_on_open_range:sweep:38:sessions",
                "unbounded_collect_on_open_range:sweep:5:sessions",
            ]);
            expect(findings.map((finding) => finding.name)).not.toContain("dispatch_cycle");
        });

        it("reports a five-second poll that rewrites a row, at INFO, and not one that drains the rows it reads", () => {
            expect.assertions(2);

            writeFileSync(
                join(workdir, "lunora", "schema.ts"),
                `import { defineSchema, defineTable, v } from "@lunora/server";

export default defineSchema({
    jobs: defineTable({ state: v.string() }),
});
`,
            );
            writeFileSync(
                join(workdir, "lunora", "poll.ts"),
                `import { internal } from "./_generated/api.js";
import { internalMutation } from "./_generated/server.js";

export const rewrite = internalMutation.mutation(async ({ ctx }) => {
    const job = await ctx.db.query("jobs").first();
    if (job === null) return;
    await ctx.db.jobs.patch(job._id, { state: "seen" });
    await ctx.scheduler.runAfter(5000, internal.poll.rewrite, {});
});

export const drain = internalMutation.mutation(async ({ ctx }) => {
    const job = await ctx.db.query("jobs").first();
    if (job === null) return;
    await ctx.db.jobs.delete(job._id);
    await ctx.scheduler.runAfter(5000, internal.poll.drain, {});
});
`,
            );

            const findings = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).advisories.filter(
                (advisory) => advisory.name === "self_reschedule_without_progress",
            );

            // `rewrite` re-reads `jobs` and only rewrites it, so every tick costs a read and a write.
            // `drain` removes the row it reads, which is progress, so it stays silent.
            expect(findings.map((finding) => finding.cacheKey)).toStrictEqual(["self_reschedule_without_progress:poll:8:rewrite"]);
            expect(findings[0]?.level).toBe("INFO");
        });

        it("resolves a hoisted .output() validator to the same type as the inline form (#59)", () => {
            expect.assertions(2);

            // A shared validator (`const vDocumentDoc = v.object({…})`) reused by
            // several functions is the natural way to write a table's public
            // shape once. It used to reach the parser as a bare `Identifier`, fall
            // through to `{ kind: "any" }`, and render `unknown` — so the only way
            // to get a real type was to inline a 20-field literal at every call
            // site. Both forms must now render identically.
            writeFileSync(
                join(workdir, "lunora", "shared.ts"),
                `import { query, v } from "./_generated/server.js";

const todoOut = v.object({ title: v.string() });

export const hoisted = query.input({}).output(todoOut).query(async () => ({ title: "x" }));
export const inline = query.input({}).output(v.object({ title: v.string() })).query(async () => ({ title: "x" }));
`,
            );

            const { api } = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).generated;

            // Both render through validatorToType (no trailing `;` — that would be
            // TS's own type renderer, i.e. the handler-inference fallback).
            expect(api).toContain('hoisted: FunctionReference<"query", {}, { title: string }>');
            expect(api).toContain('inline: FunctionReference<"query", {}, { title: string }>');
        });

        it("falls back to the handler's type when .output() names something that is not a validator", () => {
            expect.assertions(1);

            // Alias resolution is gated on the const looking like a `v.*` chain, so
            // a const holding an unrelated call keeps the previous behaviour (the
            // handler's inferred type wins) rather than aborting the run.
            writeFileSync(
                join(workdir, "lunora", "opaque.ts"),
                `import { query, v } from "./_generated/server.js";

const buildOut = (): unknown => v.object({ title: v.string() });
const opaqueOut = buildOut();

export const opaque = query.input({}).output(opaqueOut).query(async () => ({ title: "x" }));
`,
            );

            const { api } = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).generated;

            // Asserted on the observable outcome — the handler's `{ title: "x" }`
            // survives — rather than on which renderer produced it. (The two
            // renderers happen to differ by a trailing `;`, but pinning a test to
            // that would pass on a broken code path the day either one changes
            // its spacing.)
            expect(api).toContain('opaque: FunctionReference<"query", {}, { title: string');
        });

        it("aborts on a typo inside a hoisted validator, exactly as the inline form does", () => {
            expect.assertions(2);

            // The failure mode a try/catch around alias resolution would have
            // introduced: a mistyped `v.*` member inside a HOISTED validator
            // silently rendering `unknown` while the identical expression written
            // inline aborted the run. Two forms that are supposed to be
            // interchangeable must not diverge on the error path either.
            const hoisted = `import { query, v } from "./_generated/server.js";

const badOut = v.object({ title: v.strng() });

export const one = query.input({}).output(badOut).query(async () => ({ title: "x" }));
`;

            writeFileSync(join(workdir, "lunora", "typo.ts"), hoisted);

            expect(() => runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] })).toThrow(/Unsupported validator kind: strng/u);

            writeFileSync(
                join(workdir, "lunora", "typo.ts"),
                `import { query, v } from "./_generated/server.js";

export const one = query.input({}).output(v.object({ title: v.strng() })).query(async () => ({ title: "x" }));
`,
            );

            expect(() => runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] })).toThrow(/Unsupported validator kind: strng/u);
        });

        it("renders a recovered v.from() type into the emitted api, end to end", () => {
            expect.assertions(2);

            // A lesson about where to test, as much as a regression. The unit test
            // in parse-validator-from.test.ts registers the resolver itself and
            // stops at the IR, so it passed while the real pipeline produced
            // `unknown` twice over: the resolver was registered AFTER discovery
            // ran, and `SCALAR_TYPE_BY_KIND` short-circuited `from` before the
            // switch arm that reads the recovered type. This asserts the thing
            // users actually get.
            writeFileSync(
                join(workdir, "lunora", "profile.ts"),
                `import { query, v } from "./_generated/server.js";

interface Std<T> {
    "~standard": { types?: { input: T; output: T }; validate: (value: unknown) => { value: T }; vendor: string; version: 1 };
}

declare const emailSchema: Std<string>;

export const byEmail = query.input({ email: v.from(emailSchema) }).query(async () => 1);
`,
            );

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            expect(result.generated.api).toContain('byEmail: FunctionReference<"query", { email: string }');
            expect(result.generated.api).not.toContain("{ email: unknown }");
        });

        it("rebases a relative import() qualifier that lands in an ARGUMENT type (#60)", () => {
            expect.assertions(4);

            // The #47 family, one position over. A recovered `v.from()` type that
            // names a type from the handler's own `./lib/…` renders as
            // `import("./lib/tools").Tool` — correct from `lunora/agent.ts`, but
            // one directory too deep once inlined into `lunora/_generated/*.ts`,
            // where it means `lunora/_generated/lib/tools`. Only the RETURN type
            // was rebased, so this was a TS2307 in a generated file while
            // `lunora codegen` exited 0.
            mkdirSync(join(workdir, "lunora", "lib"), { recursive: true });
            writeFileSync(
                join(workdir, "lunora", "lib", "tools.ts"),
                `interface Std<T> {
    "~standard": { types?: { input: T; output: T }; validate: (value: unknown) => { value: T }; vendor: string; version: 1 };
}

export interface Tool {
    name: string;
}

// Only the schema is imported by the handler, so \`Tool\` itself is NOT in scope
// there and the checker renders it with an \`import("./lib/tools")\` qualifier.
export declare const toolSchema: Std<Tool>;
`,
            );
            writeFileSync(
                join(workdir, "lunora", "agent.ts"),
                `import { query, v } from "./_generated/server.js";
import { toolSchema } from "./lib/tools";

export const run = query.input({ tool: v.from(toolSchema) }).query(async () => 1);
`,
            );

            const { api, functions } = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).generated;

            // `_generated/` sits one level under `lunora/`, so the qualifier must
            // climb out of it before naming the user's module.
            for (const rendered of [api, functions]) {
                expect(rendered).toContain('import("../lib/tools.js").Tool');
                expect(rendered).not.toContain('import("./lib/tools")');
            }
        });

        it("qualifies a type IMPORTED into the handler's module instead of leaking a bare name", () => {
            expect.assertions(4);

            // The other half of the same leak. When the handler DOES import the
            // type, the checker prints it bare (`Tool`) — correct in the source
            // file, an undeclared identifier (TS2304) once inlined into
            // `_generated/*`, which imports nothing from the user's modules. The
            // reachability guard only covered types declared in the handler's OWN
            // file, so a shared `./lib/types` interface — the ordinary way to
            // write one — leaked straight through.
            //
            // The handler's own `import` names the module, so the alias survives
            // as an `import("…")` qualifier rebased out of `_generated/`, rather
            // than being flattened to its members.
            mkdirSync(join(workdir, "lunora", "lib"), { recursive: true });
            writeFileSync(
                join(workdir, "lunora", "lib", "shapes.ts"),
                `export interface Badge {
    label: string;
}
`,
            );
            writeFileSync(
                join(workdir, "lunora", "badges.ts"),
                `import { query } from "./_generated/server.js";
import type { Badge } from "./lib/shapes";

export const get = query.input({}).query(async (): Promise<Badge> => ({ label: "x" }));
`,
            );

            const { api, functions } = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).generated;

            for (const rendered of [api, functions]) {
                // Qualified and rebased one level out of `_generated/`, so it
                // resolves without an import statement of its own.
                expect(rendered).toContain('import("../lib/shapes.js").Badge');
                expect(rendered).not.toMatch(/(?<![.\w])Badge\b/u);
            }
        });

        it("names the index module when the handler imports the type through a DIRECTORY", () => {
            expect.assertions(5);

            // `emit/qualifiers.ts` appends `.js` to a rebased relative qualifier, because
            // the generated files are consumed under NodeNext. Extension
            // substitution covers a file — `./lib/shapes.js` finds
            // `lib/shapes.ts` — but a directory has nothing to substitute, so
            // `../agent/client.js` for `agent/client/index.ts` was a TS2307 in a
            // file the user did not write and could not repair: `paths` does not
            // apply to a relative specifier and no ambient declaration satisfies
            // a qualified `import("…").T`.
            mkdirSync(join(workdir, "lunora", "agent", "client"), { recursive: true });
            writeFileSync(join(workdir, "lunora", "agent", "messages.ts"), `export interface UIMessage {\n    text: string;\n}\n`);
            writeFileSync(join(workdir, "lunora", "agent", "client", "index.ts"), `export type { UIMessage } from "../messages";\n`);
            writeFileSync(
                join(workdir, "lunora", "chat.ts"),
                `import { query } from "./_generated/server.js";
import type { UIMessage } from "./agent/client";

export const get = query.input({}).query(async (): Promise<UIMessage> => ({ text: "x" }));
`,
            );

            const { api, functions } = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).generated;

            for (const rendered of [api, functions]) {
                expect(rendered).toContain('import("../agent/client/index.js").UIMessage');
                expect(rendered).not.toContain('import("../agent/client.js")');
            }

            expect(unresolvableQualifiers(workdir, [api, functions])).toStrictEqual([]);
        });

        it("names a directory module by the file it resolved to, whatever that file is called", () => {
            expect.assertions(5);

            // Every shape below reads as a FILE to a heuristic over the written
            // string, and is a directory on disk — so each one emitted a
            // confidently wrong specifier rather than declining:
            //
            // - `./here/index` where `here/index/` is itself a directory, and
            //   `./at` where the directory is literally named `at`: an "already
            //   ends in /index" test suppresses the append that was needed.
            // - `./vendor`, resolved through its own `package.json` to a file
            //   not called `index` at all: a "the index file is named index"
            //   test never fires.
            // - `./shim`, whose index is `index.d.ts`: ts-morph reports that
            //   extension whole rather than as `.ts`, so a map of source
            //   extensions misses it and the blanket `.js` suffix applies.
            //
            // None of them are questions about the string. Rebuilding the
            // specifier from the resolved path answers all four at once.
            const directories: ReadonlyArray<readonly [string, string, string]> = [
                ["here/index", "index.ts", "Nested"],
                ["at", "index.ts", "Named"],
                ["shim", "index.d.ts", "Declared"],
                ["vendor/src", "main.ts", "Manifest"],
            ];

            for (const [directory, file, exported] of directories) {
                mkdirSync(join(workdir, "lunora", directory), { recursive: true });
                writeFileSync(join(workdir, "lunora", directory, file), `export interface ${exported} {\n    a: string;\n}\n`);
            }

            writeFileSync(join(workdir, "lunora", "vendor", "package.json"), `{ "types": "./src/main.ts" }\n`);
            writeFileSync(
                join(workdir, "lunora", "shapes.ts"),
                `import { query } from "./_generated/server.js";
import type { Nested } from "./here/index";
import type { Named } from "./at";
import type { Declared } from "./shim";
import type { Manifest } from "./vendor";

export const nested = query.input({}).query(async (): Promise<Nested> => ({ a: "x" }));
export const named = query.input({}).query(async (): Promise<Named> => ({ a: "x" }));
export const declared = query.input({}).query(async (): Promise<Declared> => ({ a: "x" }));
export const manifest = query.input({}).query(async (): Promise<Manifest> => ({ a: "x" }));
`,
            );

            const { api, functions } = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).generated;

            expect(api).toContain('import("../here/index/index.js").Nested');
            expect(api).toContain('import("../at/index.js").Named');
            expect(api).toContain('import("../shim/index.js").Declared');
            expect(api).toContain('import("../vendor/src/main.js").Manifest');
            expect(unresolvableQualifiers(workdir, [api, functions])).toStrictEqual([]);
        });

        it("retargets a TypeScript-extension specifier onto the extension its own family is emitted as", () => {
            expect.assertions(7);

            // `./lib/shapes.ts` is legal in the app's own source, and illegal
            // wherever the flag permitting it is off — which includes a dedicated
            // strict config for generated output, the pattern this repo itself
            // ships. Written through verbatim it is a TS5097 in a file the user
            // did not write.
            //
            // The replacement is per FAMILY, not a blanket `.js`: TypeScript
            // substitutes `.js`→`.ts` and `.cjs`→`.cts` but never across the two,
            // so a `.cts` module named `.js` is a TS2307 instead.
            writeFileSync(
                join(workdir, "tsconfig.json"),
                `{
    "compilerOptions": { "moduleResolution": "bundler", "module": "ESNext", "target": "ES2022", "strict": true, "noEmit": true, "allowImportingTsExtensions": true },
    "include": ["lunora/**/*"]
}
`,
            );
            mkdirSync(join(workdir, "lunora", "lib"), { recursive: true });
            writeFileSync(join(workdir, "lunora", "lib", "shapes.ts"), `export interface Badge {\n    label: string;\n}\n`);
            writeFileSync(join(workdir, "lunora", "lib", "legacy.cts"), `export interface Stamp {\n    at: number;\n}\n`);
            writeFileSync(
                join(workdir, "lunora", "badges.ts"),
                `import { query } from "./_generated/server.js";
import type { Badge } from "./lib/shapes.ts";
import type { Stamp } from "./lib/legacy.cts";

export const get = query.input({}).query(async (): Promise<Badge> => ({ label: "x" }));
export const stamp = query.input({}).query(async (): Promise<Stamp> => ({ at: 1 }));
`,
            );

            const { api, functions } = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).generated;

            for (const rendered of [api, functions]) {
                expect(rendered).toContain('import("../lib/shapes.js").Badge');
                expect(rendered).toContain('import("../lib/legacy.cjs").Stamp');
                expect(rendered).not.toMatch(/import\("\.\.\/lib\/(?:shapes|legacy)\.[cm]?ts"\)/u);
            }

            expect(unresolvableQualifiers(workdir, [api, functions])).toStrictEqual([]);
        });

        it("declines to name an imported type carrying a member the wire cannot encode", () => {
            expect.assertions(4);

            // Naming a type publishes every member of it. `Money` is a class, so
            // `encodeWire` throws on the value at the send site
            // (`packages/wire/src/wire-codec.ts`) — but `import("../lib/money.js").Envelope`
            // would type `result.at.format()` for every caller, a runtime
            // TypeError with no compile error anywhere. Structural expansion
            // already declined a bare class for exactly this reason; qualifying
            // must not become the way around it.
            mkdirSync(join(workdir, "lunora", "lib"), { recursive: true });
            writeFileSync(
                join(workdir, "lunora", "lib", "money.ts"),
                `export class Money {
    format(): string {
        return "x";
    }
}

export interface Envelope {
    at: Money;
    label: string;
}
`,
            );
            writeFileSync(
                join(workdir, "lunora", "wallet.ts"),
                `import { query } from "./_generated/server.js";
import type { Envelope } from "./lib/money";

export const get = query.input({}).query(async (): Promise<Envelope> => null as never);
`,
            );

            const { api, functions } = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).generated;

            expect(api).toContain('get: FunctionReference<"query", {}, unknown>');
            expect(functions).toContain("Promise<unknown>");

            for (const rendered of [api, functions]) {
                expect(rendered).not.toMatch(/Envelope|Money/u);
            }
        });

        it("declines a tsconfig `paths` alias — it resolves under the app's config and nowhere else", () => {
            expect.assertions(4);

            // The emitted qualifier is the specifier the USER wrote, and none of
            // emit/qualifiers.ts's three rebasers touch an alias. Written out verbatim it
            // resolves under the authoring project's own tsconfig and fails from a
            // sibling package or under a dedicated strict config for generated
            // output — which is the pattern this repo itself ships. Falling back
            // to structural expansion is what the type got before qualifying
            // existed, and it always resolves.
            writeFileSync(
                join(workdir, "tsconfig.json"),
                `{
    "compilerOptions": { "moduleResolution": "bundler", "module": "ESNext", "target": "ES2022", "strict": true, "baseUrl": ".", "paths": { "~/*": ["./lunora/lib/*"] } },
    "include": ["lunora/**/*"]
}
`,
            );
            mkdirSync(join(workdir, "lunora", "lib"), { recursive: true });
            writeFileSync(join(workdir, "lunora", "lib", "aliased.ts"), `export interface Badge {\n    label: string;\n}\n`);
            writeFileSync(
                join(workdir, "lunora", "aliased.ts"),
                `import { query } from "./_generated/server.js";
import type { Badge } from "~/aliased";

export const get = query.input({}).query(async (): Promise<Badge> => ({ label: "x" }));
`,
            );

            const { api, functions } = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).generated;

            for (const rendered of [api, functions]) {
                expect(rendered).not.toContain('import("~/aliased")');
                expect(rendered).toContain("{ label: string }");
            }
        });

        it("types the reference from .output(), not the handler's inferred return", () => {
            expect.assertions(4);

            // `.output()` is what validates at runtime and what
            // a reader takes as the contract, but the emitted `Return` came from
            // the handler — so a declared union whose handler currently returns
            // one arm typed as JUST that arm, leaving the other unreachable to
            // every consumer, and a single `as any` erased the whole signature.
            writeFileSync(
                join(workdir, "lunora", "access.ts"),
                `import { internalQuery, v } from "./_generated/server.js";

export const checkAccess = internalQuery
    .input({ id: v.string() })
    .output(v.union(v.object({ hasAccess: v.literal(true), role: v.string() }), v.object({ hasAccess: v.literal(false) })))
    .query(async () => ({ hasAccess: false as const }));

export const raw = internalQuery
    .input({ id: v.string() })
    .query(async () => "plain");
`,
            );

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            // Both arms of the declared union survive to the caller.
            expect(result.generated.internal).toContain("hasAccess: true");
            expect(result.generated.internal).toContain("role: string");
            expect(result.generated.internal).toContain("hasAccess: false");

            // No `.output()` → the handler still supplies the type, so projects
            // that never declare one are unaffected.
            expect(result.generated.internal).toContain('raw: FunctionReference<"query", { id: string }, string>');
        });

        it("keeps a stream on its handler's yield type — `.output()` is inert on that terminal", () => {
            expect.assertions(3);

            // `.output()` is not applied to a stream: `makeStreamHandler` is never
            // given `state.output`, and the terminal is generic over its own yield
            // type, so the builder does not type-check the declaration either.
            // Preferring it would describe chunks the handler never yields — and
            // preferring it in BOTH surfaces would only make the two agree on
            // something untrue.
            writeFileSync(
                join(workdir, "lunora", "ticker.ts"),
                `import { query, v } from "./_generated/server.js";

export const tick = query
    .input({ id: v.string() })
    .output(v.object({ n: v.string() }))
    .stream(async function* () {
        yield { n: 1 };
    });
`,
            );

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            expect(result.generated.functions).toContain("tick: (args: { id: string }) => Promise<AsyncIterable<{ n: number; }>>;");
            expect(result.generated.api).toContain("{ n: number; }");
            expect(result.generated.api).not.toContain("{ n: string }");
        });

        it("types the CALLER from .output() too, not just the api reference", () => {
            expect.assertions(3);

            // `_generated/server.ts`'s `Caller` read the handler's inferred type
            // directly while `api.ts` one function away read `.output()`, so the
            // two descriptions of the same procedure disagreed: a field declared
            // `v.optional(...)` typed as required through `ctx.run*`, and a
            // `v.string()` narrowed to a branded `Id<...>`.
            writeFileSync(
                join(workdir, "lunora", "audit.ts"),
                `import { internalQuery, v } from "./_generated/server.js";

export const page = internalQuery
    .input({ limit: v.number() })
    .output(v.object({ cursor: v.optional(v.string()), id: v.string() }))
    .query(async () => ({ cursor: "c", id: "abc" }));
`,
            );

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            expect(result.generated.functions).toContain("page: (args: { limit: number }) => Promise<{ cursor?: string; id: string }>;");
            // The declared `v.string()` stays opaque — it is not re-branded as an
            // `Id<...>` by whatever the handler happened to return.
            expect(result.generated.functions).not.toContain('Id<"audit">');
            expect(result.generated.internal).toContain("cursor?: string");
        });

        it("registers a default-exported procedure as <module>.default", () => {
            expect.assertions(2);

            // Convex registers a module's default export as
            // `internal.<module>.default`, so ported files keep that shape. Walking
            // only named exports did not merely lose the entry — the whole module
            // was ABSENT from api.ts, so the caller's error read "Property
            // '<module>' does not exist" and pointed at a file that was correct.
            writeFileSync(
                join(workdir, "lunora", "execute.ts"),
                `import { internalAction, v } from "./_generated/server.js";

const executeTrigger = internalAction.input({ id: v.string() }).action(async () => ({ ok: true }));

export default executeTrigger;
`,
            );

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            expect(result.generated.internal).toContain("execute: {");
            expect(result.generated.internal).toContain('default: FunctionReference<"action"');
        });

        it("reports an exported procedure the syntactic scan could not see", () => {
            expect.assertions(3);

            // Codegen registers an export only when its
            // initializer is literally a builder chain, so a factory-produced
            // procedure exists at runtime and never reaches api.ts — silently,
            // exit 0. The error then surfaced in another package as "Property
            // 'getUserSettings' does not exist", reading as a naming mistake
            // rather than a dropped function. This check is type-level, so the
            // indirection that causes the bug cannot hide it.
            writeFileSync(join(workdir, "lunora", "builders.d.ts"), PROBE_BUILDERS);
            writeFileSync(
                join(workdir, "lunora", "settings.ts"),
                `import { probeQuery } from "./builders.js";

const makeGetter = () => probeQuery.input({}).query(async () => "x");

export const getUserSettings = makeGetter();
`,
            );

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });
            const finding = result.advisories.find((entry) => entry.name === "procedure_not_registered");

            expect(finding).toBeDefined();
            expect(finding?.detail).toContain("`getUserSettings`");
            expect(finding?.remediation).toContain("query.input({ … }).query(handler)");
        });

        it("says so when it cannot type-check `lunora/` at all, rather than reporting a clean bill of health", () => {
            expect.assertions(2);

            // A builder chain importing the real `@lunora/server`, in a tmpdir
            // with no `node_modules` and no `tsconfig.json`: registered
            // syntactically, unreadable by type. The shared fixture cannot
            // stand in for this — its procedures use the bare factory form,
            // whose type is `any` even in a healthy install, so it would prove
            // the wrong thing. `__tests__/discover/unregistered-procedures.test.ts`
            // covers the resolving side, including that this stays quiet there.
            writeFileSync(
                join(workdir, "lunora", "probe.ts"),
                `import { query } from "@lunora/server";

export const probeListed = query.input({}).query(async () => "x");
`,
            );
            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });
            const finding = result.advisories.find((entry) => entry.name === "procedure_type_check_unavailable");

            expect(finding?.detail).toContain("Type resolution for `lunora/` is unavailable");
            expect(finding?.remediation).toContain("tsconfig.json");
        });

        it("keeps the type-check finding out of the generated shard while still returning it", () => {
            expect.assertions(2);

            // `_generated/shard.ts` is committed for the golden fixtures, and this
            // finding describes the machine codegen ran on — so regenerating
            // against a cold `dist/` must not write it into a tracked file.
            // Asserted on the output rather than by sharing the name constant
            // with the filter: the risk is the filter silently stopping to
            // match, and only the emitted bytes prove it still does.
            writeFileSync(
                join(workdir, "lunora", "probe.ts"),
                `import { query } from "@lunora/server";

export const probeListed = query.input({}).query(async () => "x");
`,
            );

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            expect(result.advisories.map((entry) => entry.name)).toContain("procedure_type_check_unavailable");
            expect(result.generated.shard).not.toContain("procedure_type_check_unavailable");
        });

        it("registers a procedure exported by a separate export statement under its exported name", () => {
            expect.assertions(4);

            // `export { a as b }` exports `b` and nothing called `a`. Discovery
            // used to read only the `export` keyword, so the procedure was
            // missing from `api.ts` and the dispatch table: not callable at all.
            writeFileSync(
                join(workdir, "lunora", "settings.ts"),
                `import { query } from "@lunora/server";

const listSettings = query.input({}).query(async () => "x");

export { listSettings as listUserSettings };
`,
            );

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            expect(result.generated.api).toContain("listUserSettings: FunctionReference<");
            expect(result.generated.api).not.toContain("listSettings:");
            expect(result.generated.functions).toContain('"settings:listUserSettings": lunora_settings_');
            expect(result.generated.functions).toMatch(/lunora_settings_\d+\.listUserSettings as unknown as RegisteredLunoraFunction/u);
        });

        it("dispatches a renamed mutator export by the name the module exports", () => {
            expect.assertions(3);

            // Mutator discovery registered `export { createPost as makePost }` as
            // `createPost`, so the dispatch table read `mutators.createPost` — a
            // name the module does not export — and wired `undefined`.
            writeFileSync(
                join(workdir, "lunora", "mutators.ts"),
                `import { defineMutator } from "@lunora/server";

const createPost = defineMutator({ owner: "userId", server: async () => {} });

export { createPost as makePost };
`,
            );

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            expect(result.generated.functions).toMatch(/"mutators:makePost": lunora_mutators_\d+\.makePost as unknown as RegisteredLunoraFunction/u);
            expect(result.generated.functions).not.toContain(".createPost");
            expect(result.generated.api).toContain("makePost: FunctionReference<");
        });

        it("lints a procedure exported by a separate specifier exactly like an `export const`", () => {
            expect.hasAssertions();

            // Item 3 made `export { removeIt as deletePost }` callable, so every
            // per-procedure lint must see it too: a newly callable endpoint must not
            // get weaker coverage than the keyword-exported twin below.
            const body = `mutation.input({ id: v.any(), note: v.string() }).mutation(async ({ ctx, args }) => {
    const row = await ctx.db.get("posts", args.id);
    await ctx.db.insert("posts", { userId: args.id, title: String(Math.random()) });
    return row;
})`;

            writeFileSync(join(workdir, "lunora", "keyword.ts"), `import { mutation, v } from "@lunora/server";\n\nexport const deletePost = ${body};\n`);
            writeFileSync(
                join(workdir, "lunora", "renamed.ts"),
                `import { mutation, v } from "@lunora/server";\n\nconst removeIt = ${body};\n\nexport { removeIt as deletePost };\n`,
            );

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });
            const namesFor = (file: string): string[] =>
                result.advisories
                    // The project-wide type-check notice names one witness procedure, not a finding about it.
                    .filter((finding) => finding.name !== "procedure_type_check_unavailable")
                    .filter((finding) => JSON.stringify(finding).includes(`"${file}"`) || JSON.stringify(finding).includes(`${file}:`))
                    .map((finding) => finding.name)
                    .toSorted((a, b) => a.localeCompare(b));

            expect(namesFor("keyword").length).toBeGreaterThan(0);
            expect(namesFor("renamed")).toStrictEqual(namesFor("keyword"));
        });

        it("does not register a string-literal export alias, and keeps the emitted output compiling", () => {
            expect.assertions(4);

            // `lunora_x."kebab-name"` is a syntax error, so a name that is not an
            // identifier is left out of `api.ts` and the dispatch table.
            writeFileSync(
                join(workdir, "lunora", "settings.ts"),
                `import { query } from "@lunora/server";\n\nconst listSettings = query.input({}).query(async () => "x");\n\nexport { listSettings as "list-settings" };\n`,
            );

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });
            const syntaxErrors = (text: string): number => {
                const file = ts.createSourceFile("probe.ts", text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);

                return (file as unknown as { parseDiagnostics: unknown[] }).parseDiagnostics.length;
            };

            expect(result.generated.functions).not.toContain("list-settings");
            expect(result.generated.api).not.toContain("list-settings");
            expect(syntaxErrors(result.generated.functions)).toBe(0);
            expect(syntaxErrors(result.generated.api)).toBe(0);
        });

        it("names a string-literal export alias as the reason a procedure was not registered", () => {
            expect.assertions(2);

            writeFileSync(join(workdir, "lunora", "builders.d.ts"), PROBE_BUILDERS);
            writeFileSync(
                join(workdir, "lunora", "settings.ts"),
                `import { probeQuery } from "./builders.js";\n\nconst listSettings = probeQuery.input({}).query(async () => "x");\n\nexport { listSettings as "list-settings" };\n`,
            );

            const finding = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).advisories.find(
                (entry) => entry.name === "procedure_not_registered",
            );

            expect(finding?.detail).toContain("`list-settings`");
            expect(finding?.detail).toContain("string name that is not an identifier");
        });

        it("flags a factory-made procedure behind a separate export statement as an indirect initializer", () => {
            expect.assertions(3);

            // The specifier is registered now, so what still drops this one is
            // the factory — and that is what the finding has to say.
            writeFileSync(join(workdir, "lunora", "builders.d.ts"), PROBE_BUILDERS);
            writeFileSync(
                join(workdir, "lunora", "settings.ts"),
                `import { probeQuery } from "./builders.js";

const makeGetter = () => probeQuery.input({}).query(async () => "x");
const listSettings = makeGetter();

export { listSettings as listUserSettings };
`,
            );

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });
            const finding = result.advisories.find((entry) => entry.name === "procedure_not_registered");

            expect(finding?.detail).toContain("`listUserSettings`");
            expect(finding?.detail).toContain("comes from a factory or an alias");
            // The local name is an implementation detail the caller never types.
            expect(finding?.metadata?.["exportName"]).toBe("listUserSettings");
        });

        it("rejects defineTable with a non-literal field map instead of emitting a column-less table", () => {
            expect.assertions(2);

            // The worst of the four dropped-registration forms: not a missing
            // function but a table that silently loses EVERY column.
            // `defineTable(fieldsIdentifier)` is what anyone writes to share a
            // field map with an `.input()`, and it produced a `Doc_*` with only
            // `_id` and `_creationTime`. No error, no advisory.
            writeFileSync(
                join(workdir, "lunora", "schema.ts"),
                `import { defineSchema, defineTable, v } from "@lunora/server";

const streamingMessagesFields = { state: v.string() };

export const schema = defineSchema({
    streamingMessages: defineTable(streamingMessagesFields),
});

export default schema;
`,
            );

            let thrown: unknown;

            try {
                runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });
            } catch (error: unknown) {
                thrown = error;
            }

            const message = thrown instanceof Error ? thrown.message : String(thrown);

            expect(message).toContain("codegen reads the field map syntactically");
            expect(message).toContain("Inline the fields into the defineTable(...) call");
        });

        it("emits a hyphenated index name rather than refusing it", () => {
            expect.assertions(2);

            // `emitDataModel` quotes non-identifier index names into its union and
            // its comment calls them legitimate; `.searchIndex("search-body")`
            // ships today. The drizzle renderer nonetheless asserted the name was
            // an identifier, so `.index("by-author")` died with an INTERNAL error
            // naming no file and no line — while the sibling index kinds accepted
            // the identical spelling.
            writeFileSync(
                join(workdir, "lunora", "schema.ts"),
                `import { defineSchema, defineTable, v } from "@lunora/server";
                 export default defineSchema({ posts: defineTable({ author: v.string() }).index("by-author", ["author"]) });`,
            );

            expect(() => runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] })).not.toThrow();

            const drizzle = readFileSync(join(workdir, "lunora", "_generated", "drizzle.shard.ts"), "utf8");

            // Quoted key, JSON-escaped literal — valid JS, and the same spelling
            // `emitDataModel` already put in the index-name union.
            expect(drizzle).toContain(`"by-author": index("by-author").on(t.author)`);
        });

        it("emits a `__proto__` index name as a computed key so the entry survives", () => {
            expect.assertions(2);

            // `__proto__` passes the identifier test AND survives quoting, but in
            // a VALUE position both `{ __proto__: x }` and `{ "__proto__": x }`
            // are the prototype setter — neither creates an own property, so the
            // index entry silently vanished from the emitted object.
            writeFileSync(
                join(workdir, "lunora", "schema.ts"),
                `import { defineSchema, defineTable, v } from "@lunora/server";
                 export default defineSchema({ posts: defineTable({ author: v.string() }).index("__proto__", ["author"]) });`,
            );

            expect(() => runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] })).not.toThrow();

            const drizzle = readFileSync(join(workdir, "lunora", "_generated", "drizzle.shard.ts"), "utf8");

            expect(drizzle).toContain(`["__proto__"]: index("__proto__").on(t.author)`);
        });

        it("names the constraint and the workaround for a nested index path", () => {
            expect.assertions(4);

            // `.index("by_state", ["state.kind"])` is a common
            // Convex idiom (discriminated-union column with an indexed `kind`).
            // It used to surface from the drizzle renderer as `drizzle index field
            // is not a valid JS identifier: "state.kind"`, which names neither the
            // real constraint nor what to do instead.
            writeFileSync(
                join(workdir, "lunora", "schema.ts"),
                `import { defineSchema, defineTable, v } from "@lunora/server";

export const schema = defineSchema({
    streamingMessages: defineTable({
        state: v.union(v.object({ kind: v.literal("streaming") }), v.object({ kind: v.literal("aborted") })),
    }).index("by_state", ["state.kind"]),
});

export default schema;
`,
            );

            let thrown: unknown;

            try {
                runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });
            } catch (error: unknown) {
                thrown = error;
            }

            const message = thrown instanceof Error ? thrown.message : String(thrown);

            expect(thrown).toMatchObject({ code: "INDEX_FIELD_NESTED_PATH" });
            expect(message).toContain('index "by_state" indexes the nested path "state.kind"');
            expect(message).toContain("Lunora indexes only top-level columns");
            // Names a concrete replacement column, and points at the mechanism
            // that keeps it in sync rather than leaving that as an exercise.
            expect(message).toContain("`stateKind`");
        });

        it("fails before emit when a schema feature's package is not declared", () => {
            expect.assertions(4);

            // Adding one `.global()` table to a project without
            // @lunora/d1 left codegen succeeding and `tsc` failing with
            // `Cannot find module '@lunora/d1'` inside generated code — far from
            // the `.global()` that caused it. The fixture `users` table is
            // already `.global()`, so a manifest is all this needs.
            const manifest = join(workdir, "package.json");

            writeFileSync(manifest, JSON.stringify({ dependencies: { "@lunora/server": "*" }, name: "app", version: "0.0.0" }));

            let thrown: unknown;

            try {
                runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });
            } catch (error: unknown) {
                thrown = error;
            }

            const message = thrown instanceof Error ? thrown.message : String(thrown);

            expect(message).toContain("@lunora/d1");
            // No hardcoded `pnpm add` — codegen has no package-manager
            // knowledge, and a pnpm-only command is wrong for the other
            // three managers' projects.
            expect(message).not.toContain("pnpm add");
            // Nothing was emitted, so the failure cannot be mistaken for a
            // type error in output the user did not write.
            expect(existsSync(join(workdir, "lunora", "_generated", "app.ts"))).toBe(false);

            // Declaring it clears the gate.
            writeFileSync(
                manifest,
                JSON.stringify({ dependencies: { "@lunora/d1": "*", "@lunora/storage": "*", "@lunora/server": "*" }, name: "app", version: "0.0.0" }),
            );

            expect(() => runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] })).not.toThrow();
        });

        it("skips the required-package gate when no manifest can be read", () => {
            expect.assertions(1);

            // The fixture has a `.global()` table and no package.json. An absent
            // manifest is "cannot tell", not "declares nothing" — otherwise every
            // manifest-less project (fixtures, embedded schemas, direct runCodegen
            // callers) would be told every add-on is missing.
            expect(() => runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] })).not.toThrow();
        });

        it("writes nothing when discovery fails, instead of emitting an empty api", () => {
            expect.assertions(5);

            // The costliest defect the first large port hit.
            // A failing codegen that still wrote `api.ts` as an empty shell turned
            // one invalid cron into ~600 "Property does not exist on
            // InternalApiTypes" errors spread across every module — each pointing
            // at a caller, none at the cron. Every write happens in one block
            // after all discovery, so a discovery throw must leave the tree alone;
            // this locks that ordering in.
            const badCron = `import { cronJobs } from "@lunora/scheduler";

import { internal } from "./_generated/internal.js";

const crons = cronJobs();

// Valid in Convex, where { hours: 24 } is the ordinary "once a day" idiom.
crons.interval("purgeDaily", { hours: 24 }, internal.messages.purge, {});

export default crons;
`;

            // Cold: no prior output, so nothing may appear.
            const outputDirectory = join(workdir, "lunora", "_generated");

            writeFileSync(join(workdir, "lunora", "crons.ts"), badCron);

            expect(() => runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] })).toThrow(/interval\.hours is capped at 23/u);
            expect(existsSync(join(outputDirectory, "api.ts"))).toBe(false);

            // Warm: a previous good run's output must survive the failure intact,
            // so the build breaks at the cron rather than at 600 call sites.
            rmSync(join(workdir, "lunora", "crons.ts"));
            runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            const goodApi = readFileSync(join(outputDirectory, "internal.ts"), "utf8");

            expect(goodApi).toContain("purge: FunctionReference<");

            writeFileSync(join(workdir, "lunora", "crons.ts"), badCron);

            expect(() => runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] })).toThrow(/interval\.hours is capped at 23/u);
            // Deliberately re-read rather than trusting the throw: the failure mode
            // being guarded is a write that happened anyway.
            expect(readFileSync(join(outputDirectory, "internal.ts"), "utf8")).toBe(goodApi);
        });

        it("throws when schema.ts is missing", () => {
            expect.assertions(1);

            const empty = mkdtempSync(join(tmpdir(), "lunora-empty-"));

            try {
                expect(() => runCodegen({ projectRoot: empty, wranglerQueueProducers: [] })).toThrow(SCHEMA_NOT_FOUND_RE);
            } finally {
                rmSync(empty, { force: true, recursive: true });
            }
        });
    });

    describe("project reuse", () => {
        const lunoraDirectory = (): string => join(workdir, "lunora");

        it("produces output identical to a fresh Project when the shared Project is reused unchanged", () => {
            expect.assertions(7);

            const reference = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

            // A second run over the same files through one shared, refreshed Project
            // must emit byte-identical content — reuse must never drift from the
            // fresh-Project baseline the first run captured.
            const project = createCodegenProject(lunoraDirectory());

            refreshCodegenProject(project, lunoraDirectory());

            const reused = runCodegen({ lint: false, project, projectRoot: workdir, wranglerQueueProducers: [] });

            expect(reused.generated.api).toBe(reference.generated.api);
            expect(reused.generated.server).toBe(reference.generated.server);
            expect(reused.generated.functions).toBe(reference.generated.functions);
            expect(reused.generated.dataModel).toBe(reference.generated.dataModel);
            expect(reused.generated.shard).toBe(reference.generated.shard);
            expect(reused.generated.openApi).toBe(reference.generated.openApi);

            // Re-running the SAME shared Project a third time (refreshed again, no
            // disk change) stays stable too.
            refreshCodegenProject(project, lunoraDirectory());

            const reusedAgain = runCodegen({ lint: false, project, projectRoot: workdir, wranglerQueueProducers: [] });

            expect(reusedAgain.generated.functions).toBe(reference.generated.functions);
        });

        it("reflects an edit to a function file on disk after refreshing the shared Project", () => {
            expect.assertions(4);

            const project = createCodegenProject(lunoraDirectory());

            refreshCodegenProject(project, lunoraDirectory());

            const before = runCodegen({ lint: false, project, projectRoot: workdir, wranglerQueueProducers: [] });

            expect(before.generated.api).toContain("send:");
            expect(before.generated.api).not.toContain("publish:");

            // Rename the `send` mutation to `publish` on disk, then refresh the
            // SHARED Project (what the plugin does) and re-run.
            const messagesPath = join(lunoraDirectory(), "messages.ts");
            const edited = readFileSync(messagesPath, "utf8").replace("export const send = mutation(", "export const publish = mutation(");

            writeFileSync(messagesPath, edited, "utf8");
            refreshCodegenProject(project, lunoraDirectory());

            const after = runCodegen({ lint: false, project, projectRoot: workdir, wranglerQueueProducers: [] });

            expect(after.generated.api).toContain("publish:");
            expect(after.generated.api).not.toContain("send:");
        });

        it("reflects an added file and drops a deleted one after refreshing the shared Project", () => {
            expect.assertions(4);

            const project = createCodegenProject(lunoraDirectory());

            refreshCodegenProject(project, lunoraDirectory());

            const before = runCodegen({ lint: false, project, projectRoot: workdir, wranglerQueueProducers: [] });

            expect(before.generated.api).toContain("messages:");
            expect(before.generated.functions).not.toContain("notifications:ping");

            // Add a brand-new function file and delete the existing one, then
            // refresh the shared Project and re-run.
            writeFileSync(
                join(lunoraDirectory(), "notifications.ts"),
                `import { query, v } from "@lunora/server";
export const ping = query({ args: { id: v.string() }, handler: async (_context, args) => ({ id: args.id }) });
`,
                "utf8",
            );
            rmSync(join(lunoraDirectory(), "messages.ts"), { force: true });
            refreshCodegenProject(project, lunoraDirectory());

            const after = runCodegen({ lint: false, project, projectRoot: workdir, wranglerQueueProducers: [] });

            // The new function is discovered…
            expect(after.generated.functions).toContain('"notifications:ping"');
            // …and the deleted file's functions are gone (stale-deleted-file guard).
            expect(after.generated.api).not.toContain("send:");
        });
    });

    describe("emitApi", () => {
        const makeFunction = (overrides: Partial<FunctionIR>): FunctionIR => {
            return {
                args: {},
                exportName: "list",
                filePath: "posts",
                kind: "query",
                returnType: "unknown",
                ...overrides,
            };
        };

        it("imports Doc when a return type references it", () => {
            expect.assertions(3);

            const output = emitApi({ functions: [makeFunction({ returnType: 'Doc<"posts">[]' })] });

            expect(output).toContain('import type { Doc } from "./dataModel.js";');
            expect(output).not.toContain("import type { Id }");
            expect(output).not.toContain("import type { Doc, Id }");
        });

        it("imports both Doc and Id when both are referenced", () => {
            expect.assertions(1);

            const output = emitApi({ functions: [makeFunction({ args: { id: { kind: "id", tableName: "posts" } }, returnType: 'Doc<"posts">' })] });

            expect(output).toContain('import type { Doc, Id } from "./dataModel.js";');
        });

        it("imports only Id when no Doc is referenced", () => {
            expect.assertions(2);

            const output = emitApi({ functions: [makeFunction({ args: { id: { kind: "id", tableName: "posts" } }, returnType: "{ ok: boolean }" })] });

            expect(output).toContain('import type { Id } from "./dataModel.js";');
            expect(output).not.toContain("Doc");
        });

        it("omits the dataModel import when neither is referenced", () => {
            expect.assertions(1);

            const output = emitApi({ functions: [makeFunction({ returnType: "{ ok: boolean }" })] });

            expect(output).not.toContain("./dataModel.js");
        });

        it("leaves a checker-rendered @lunora/flags qualifier untouched for a non-umbrella project", () => {
            expect.assertions(1);

            const output = emitApi({ functions: [makeFunction({ returnType: 'import("@lunora/flags").LunoraFlags' })] });

            expect(output).toContain('import("@lunora/flags").LunoraFlags');
        });

        it("rewrites a checker-rendered qualifier for each of the five newly-covered umbrella packages (errors, flags, observability, platform, ratelimit)", () => {
            expect.assertions(10);

            for (const pkg of ["errors", "flags", "observability", "platform", "ratelimit"]) {
                const output = emitApi({ functions: [makeFunction({ returnType: `import("@lunora/${pkg}").Placeholder` })], useUmbrella: true });

                expect(output).toContain(`import("lunorash/${pkg}").Placeholder`);
                expect(output).not.toContain(`import("@lunora/${pkg}")`);
            }
        });

        it("forwards a mirrored deep subpath (flags/web) but leaves an unmirrored one (flags/providers/env) unrewritten under the umbrella", () => {
            expect.assertions(2);

            const mirrored = emitApi({ functions: [makeFunction({ returnType: 'import("@lunora/flags/web").WebProvider' })], useUmbrella: true });
            const unmirrored = emitApi({
                functions: [makeFunction({ exportName: "list2", returnType: 'import("@lunora/flags/providers/env").EnvProvider' })],
                useUmbrella: true,
            });

            expect(mirrored).toContain('import("lunorash/flags/web").WebProvider');
            // Not mirrored by the umbrella (`./flags/env`, not `./flags/providers/env`) — left as-is rather than rewritten into a dead specifier.
            expect(unmirrored).toContain('import("@lunora/flags/providers/env").EnvProvider');
        });

        it("leaves a platform conformance subpath unrewritten (the umbrella exports only bare `./platform`) but still rewrites the bare import", () => {
            expect.assertions(2);

            const subpath = emitApi({ functions: [makeFunction({ returnType: 'import("@lunora/platform/conformance").Suite' })], useUmbrella: true });
            const bare = emitApi({ functions: [makeFunction({ exportName: "list2", returnType: 'import("@lunora/platform").ShardHost' })], useUmbrella: true });

            expect(subpath).toContain('import("@lunora/platform/conformance").Suite');
            expect(bare).toContain('import("lunorash/platform").ShardHost');
        });
    });

    describe("umbrella_base_packages parity (anti-drift lock for the umbrella qualifier rewrite)", () => {
        // Read the umbrella's manifest directly rather than importing it, so this
        // test exercises the same "static list vs. source of truth" comparison a
        // reviewer would do by hand — and fails loudly (ENOENT) if the umbrella
        // package ever moves, per plan 295 §8's accepted risk.
        const umbrellaPackageJsonPath = join(here, "..", "..", "lunora", "package.json");
        const umbrellaExports = JSON.parse(readFileSync(umbrellaPackageJsonPath, "utf8")) as { exports: Record<string, unknown> };

        /** First path segment of a subpath export key, e.g. `"./server/types"` -> `"server"`. */
        const topLevelExportNames: ReadonlyArray<string> = [
            ...new Set(
                Object.keys(umbrellaExports.exports)
                    .filter((key) => key !== "." && key !== "./package.json")
                    .map((key) => key.replace(/^\.\//u, "").split("/")[0] ?? ""),
            ),
        ];

        it("every UMBRELLA_BASE_PACKAGES entry has a matching top-level export in packages/lunora/package.json", () => {
            // One assertion per entry in the (10-entry) constant.
            expect.assertions(10);

            for (const pkg of UMBRELLA_BASE_PACKAGES) {
                expect(topLevelExportNames).toContain(pkg);
            }
        });

        it("every top-level export in packages/lunora/package.json (other than `.`/`./package.json`) is covered by UMBRELLA_BASE_PACKAGES", () => {
            // One assertion per distinct top-level export segment — currently the
            // same 10 as UMBRELLA_BASE_PACKAGES; a divergence changes this count
            // and fails loudly rather than silently under- or over-asserting.
            expect.assertions(10);

            for (const name of topLevelExportNames) {
                expect(UMBRELLA_BASE_PACKAGES as ReadonlyArray<string>).toContain(name);
            }
        });
    });

    describe("emitVectors", () => {
        it("emits a sorted LUNORA_VECTOR_INDEXES registry from the schema's vector indexes", () => {
            expect.assertions(4);

            const output = emitVectors([
                { dimensions: 1024, field: "body", metadata: ["title"], metric: "cosine", name: "by_body", table: "docs" },
                { dimensions: 768, metric: "euclidean", name: "abstracts", table: "papers" },
            ]);

            // eslint-disable-next-line no-secrets/no-secrets -- generated type annotation, not a secret
            expect(output).toContain("export const LUNORA_VECTOR_INDEXES: ReadonlyArray<LunoraVectorIndex> = [");
            // Sorted by name: `abstracts` precedes `by_body`.
            expect(output.indexOf('name: "abstracts"')).toBeLessThan(output.indexOf('name: "by_body"'));
            // Shape A entry carries field + metadata; the metric/dimensions ride along.
            expect(output).toContain('{ name: "by_body", table: "docs", field: "body", dimensions: 1024, metric: "cosine", metadata: ["title"] },');
            // Shape B entry (no source field) omits the `field` key entirely.
            expect(output).toContain('{ name: "abstracts", table: "papers", dimensions: 768, metric: "euclidean" },');
        });

        it("emits an empty registry when the schema declares no vector indexes", () => {
            expect.assertions(2);

            const output = emitVectors([]);

            // eslint-disable-next-line no-secrets/no-secrets -- generated type annotation, not a secret
            expect(output).toContain("export const LUNORA_VECTOR_INDEXES: ReadonlyArray<LunoraVectorIndex> = [];");
            expect(output).toContain("export interface LunoraVectorIndex");
        });
    });

    describe("emitShard — storage rules", () => {
        it("emits the discovered storage rules into the storageRulesMetadata() override", () => {
            expect.assertions(3);

            const schema: SchemaIR = { tables: [], vectorIndexes: [] };
            const output = emitShard({
                schema,
                storageRules: {
                    rules: [{ bucket: "avatars", file: "avatars", on: "read", prefix: "user/", procedure: "upload" }],
                },
            });

            expect(output).toContain("protected override storageRulesMetadata(): StorageRulesResult {");
            expect(output).toContain("const LUNORA_STORAGE_RULES = ");
            expect(emittedJsonData(output, "LUNORA_STORAGE_RULES")).toStrictEqual({
                rules: [{ bucket: "avatars", file: "avatars", on: "read", prefix: "user/", procedure: "upload" }],
            });
        });

        it("emits an empty storage-rules metadata when none are declared", () => {
            expect.assertions(1);

            const output = emitShard({ schema: { tables: [], vectorIndexes: [] } });

            expect(emittedJsonData(output, "LUNORA_STORAGE_RULES")).toStrictEqual({ rules: [] });
        });
    });

    describe("emitShard — studio features", () => {
        it("emits the passed feature flags into the studioFeatures() override", () => {
            expect.assertions(3);

            const output = emitShard({
                schema: { tables: [], vectorIndexes: [] },
                studioFeatures: {
                    analytics: false,
                    auth: false,
                    containers: false,
                    flags: false,
                    kv: false,
                    mail: false,
                    notifications: false,
                    payments: true,
                    privacy: false,
                    queues: false,
                    scheduler: false,
                    storage: true,
                    vectors: false,
                    workflows: false,
                },
            });

            expect(output).toContain("protected override studioFeatures(): StudioFeaturesResult {");
            expect(emittedJsonData(output, "LUNORA_STUDIO_FEATURES")).toHaveProperty("payments", true);
            expect(emittedJsonData(output, "LUNORA_STUDIO_FEATURES")).toHaveProperty("storage", true);
        });

        it("defaults every feature flag off when none are passed", () => {
            expect.assertions(1);

            const output = emitShard({ schema: { tables: [], vectorIndexes: [] } });

            expect(Object.values(emittedJsonData(output, "LUNORA_STUDIO_FEATURES") as Record<string, boolean>)).not.toContain(true);
        });
    });

    describe("emitShard — admin export/import", () => {
        it("overrides runShardExport and runShardImport so the base stubs never answer", () => {
            expect.assertions(4);

            // The base `ShardDO` returns `[]` / `{inserted:{}}` for these two.
            // Both are success-shaped — indistinguishable from a correct export
            // of an empty shard — so without the override `lunora backup` on a
            // sharded schema succeeded and backed up nothing, and an import
            // reported success and dropped every row.
            const output = emitShard({ schema: { tables: [], vectorIndexes: [] } });

            expect(output).toContain("protected override async runShardExport(");
            expect(output).toContain("protected override async runShardImport(");
            expect(output).toContain("exportShardRows(writer, schema as unknown as SchemaLike");
            expect(output).toContain("importShardRows(writer, schema as unknown as SchemaLike");
        });
    });

    describe("emitShard — feature flags", () => {
        it("emits no flag overrides when the app wires no flags", () => {
            expect.assertions(3);

            const output = emitShard({ schema: { tables: [], vectorIndexes: [] } });

            expect(output).not.toContain("LUNORA_FLAG_KEYS");
            expect(output).not.toContain("evaluateFlags");
            // eslint-disable-next-line no-secrets/no-secrets -- the generated override's method name asserted absent, not a secret
            expect(output).not.toContain("runFlagSubscriptionRead");
        });

        it("emits LUNORA_FLAG_KEYS plus the evaluateFlags + reactive read overrides when flags are wired", () => {
            expect.assertions(8);

            const output = emitShard({
                flagKeys: [
                    { key: "dark-mode", type: "boolean" },
                    { key: "page-size", type: "number" },
                ],
                hasFlags: true,
                schema: { tables: [], vectorIndexes: [] },
            });

            expect(output).toContain('const LUNORA_FLAG_KEYS = JSON.parse("');
            expect(emittedJsonData(output, "LUNORA_FLAG_KEYS")).toStrictEqual([
                { key: "dark-mode", type: "boolean" },
                { key: "page-size", type: "number" },
            ]);
            expect(output).toContain("protected override async evaluateFlags(context?: Record<string, unknown>): Promise<FlagsResult> {");
            expect(output).toContain("protected override runFlagSubscriptionRead(");
            expect(output).toContain("FlagsResult");
            // The per-type chain keeps the typed details.* calls sound.
            expect(output).toContain("await flags.details.boolean(entry.key, false, evalContext)");
            // Security: the public reactive channel must (a) serve only the keys the
            // app declared client-visible, never every key the server reads, and
            // (b) never honor client-supplied targeting context, so a subscriber
            // can't spoof attributes to unlock a gated flag.
            expect(output).toContain("!lunoraClientFlagKeys().includes(key)");
            // Robustness: identify is wrapped in a thunk so a throwing identify fails open.
            expect(output).toContain("targetingKey: () => flagsConfig.identify?.(");
        });
    });

    describe("emitShard — workflows metadata", () => {
        it("emits the declared workflows into the workflowsMetadata() override", () => {
            expect.assertions(4);

            const output = emitShard({
                schema: { tables: [], vectorIndexes: [] },
                workflows: [
                    {
                        className: "OrderPipelineWorkflow",
                        exportName: "orderPipeline",
                        name: "order-pipeline",
                        steps: [],
                    },
                ],
            });

            expect(output).toContain("protected override workflowsMetadata(): WorkflowsResult {");
            expect(output).toContain("const LUNORA_WORKFLOWS_INFO = JSON.parse(");
            expect(output).toContain(") as WorkflowsResult;");
            expect(emittedJsonData(output, "LUNORA_WORKFLOWS_INFO")).toStrictEqual({
                workflows: [{ className: "OrderPipelineWorkflow", exportName: "orderPipeline", name: "order-pipeline" }],
            });
        });

        it("registers declared events for the admin send and lists their types", () => {
            expect.assertions(4);

            const output = emitShard({
                schema: { tables: [], vectorIndexes: [] },
                workflowEvents: [
                    { exportName: "spaced", filePath: "events", type: " padded " },
                    { exportName: "orderApproved", filePath: "orders/events", type: "order-approved" },
                ],
                workflows: [{ className: "OrderPipelineWorkflow", exportName: "orderPipeline", name: "order-pipeline", steps: [] }],
            });

            expect(emittedJsonData(output, "LUNORA_WORKFLOWS_INFO")).toStrictEqual({
                eventTypes: [" padded ", "order-approved"],
                workflows: [{ className: "OrderPipelineWorkflow", exportName: "orderPipeline", name: "order-pipeline" }],
            });
            expect(output).toContain('    [" padded ", () => import("../events.js").then((module) => module.spaced)],');
            expect(output).toContain('    ["order-approved", () => import("../orders/events.js").then((module) => module.orderApproved)],');
            expect(output).toContain("protected override async workflowEvent(type: string)");
        });

        it("emits no event registry when an app with workflows declares no events", () => {
            expect.assertions(3);

            const output = emitShard({
                schema: { tables: [], vectorIndexes: [] },
                workflows: [{ className: "OrderPipelineWorkflow", exportName: "orderPipeline", name: "order-pipeline", steps: [] }],
            });

            expect(output).not.toContain("LUNORA_WORKFLOW_EVENTS");
            expect(output).not.toContain("workflowEvent(");
            expect(emittedJsonData(output, "LUNORA_WORKFLOWS_INFO")).not.toHaveProperty("eventTypes");
        });

        it("omits the workflows metadata constant and override when none are declared", () => {
            expect.assertions(3);

            const output = emitShard({ schema: { tables: [], vectorIndexes: [] } });

            expect(output).not.toContain("LUNORA_WORKFLOWS_INFO");
            expect(output).not.toContain("workflowsMetadata()");
            // Its `@lunora/do` type import is gated too, so a workflow-free shard never names it.
            expect(output).not.toContain("WorkflowsResult");
        });
    });

    describe("emitShard — global backend wiring", () => {
        const globalSchema = (globalBackend: "d1" | "hyperdrive"): SchemaIR => {
            return {
                tables: [
                    {
                        globalBackend,
                        indexes: [],
                        name: "settings",
                        rankIndexes: [],
                        relations: [],
                        searchIndexes: [],
                        shape: { key: { kind: "string" } },
                        shardMode: "global",
                        vectorIndexes: [],
                    },
                ],
                vectorIndexes: [],
            };
        };

        it("a d1 global table wires globalDb to config.d1 and emits the d1 config field", () => {
            expect.assertions(3);

            const output = emitShard({ schema: globalSchema("d1") });

            expect(output).toContain("config.d1?.(env, globalRequest) ?? globalDbStub");
            expect(output).toContain("d1?: (env: Record<string, unknown>");
            expect(output).not.toContain("config.hyperdriveGlobal");
        });

        it("a hyperdrive global table wires globalDb to config.hyperdriveGlobal and emits the hyperdriveGlobal config field", () => {
            expect.assertions(3);

            const output = emitShard({ schema: globalSchema("hyperdrive") });

            expect(output).toContain("config.hyperdriveGlobal?.(env, globalRequest) ?? globalDbStub");
            expect(output).toContain("hyperdriveGlobal?: (env: Record<string, unknown>");
            expect(output).not.toContain("config.d1?.(env");
        });

        const settingsShape: ShapeIR = { args: {}, exportName: "allSettings", filePath: "shapes", table: "settings" };

        it("emits the global-shape poll override when a project has shapes AND a `.global()` table", () => {
            expect.assertions(3);

            const output = emitShard({ schema: globalSchema("d1"), shapes: [settingsShape] });

            // resolveShape flags a `.global()`-table shape so the base serves it via the poll path.
            expect(output).toContain('const isGlobal = (schema as unknown as SchemaLike).tables[shape.table]?.shardMode?.kind === "global"');
            // The DO reads the global membership by draining the global backend's findMany.
            expect(output).toContain("protected override async readGlobalShapeRows");
            expect(output).toContain(
                "await globalDb.findMany(resolved.table, { cursor, ...(resolved.effectiveWhere === undefined ? {} : { where: resolved.effectiveWhere }) })",
            );
        });

        it("does not emit readGlobalShapeRows when the project has shapes but no `.global()` table", () => {
            expect.assertions(1);

            const output = emitShard({
                schema: {
                    tables: [
                        { indexes: [], name: "messages", rankIndexes: [], relations: [], searchIndexes: [], shape: {}, shardMode: "root", vectorIndexes: [] },
                    ],
                    vectorIndexes: [],
                },
                shapes: [{ args: {}, exportName: "msgs", filePath: "shapes", table: "messages" }],
            });

            expect(output).not.toContain("protected override async readGlobalShapeRows");
        });
    });

    describe("emitShard — table columns", () => {
        /** The emitted `LUNORA_TABLE_COLUMNS` entries of `table`, keyed by column name. */
        const columnsOf = (output: string, table: string): Map<string, Record<string, unknown>> => {
            const columns = (emittedJsonData(output, "LUNORA_TABLE_COLUMNS") as Record<string, Record<string, unknown>[]>)[table] ?? [];

            return new Map(columns.map((column) => [String(column["name"]), column]));
        };

        it("prepends system fields (_id, _creationTime) to every table", () => {
            expect.assertions(4);

            const schema: SchemaIR = {
                tables: [
                    {
                        indexes: [],
                        name: "posts",
                        rankIndexes: [],
                        relations: [],
                        searchIndexes: [],
                        shape: { title: { kind: "string" } },
                        shardMode: "root",
                        vectorIndexes: [],
                    },
                ],
                vectorIndexes: [],
            };

            const columns = columnsOf(emitShard({ schema }), "posts");

            expect([...columns.keys()].slice(0, 2)).toStrictEqual(["_id", "_creationTime"]);
            expect(columns.get("_id")).toHaveProperty("pk", true);
            expect(columns.get("_creationTime")).toHaveProperty("type", "number");
            expect(columns.has("title")).toBe(true);
        });

        it("emits a scalar column with its IR kind as type", () => {
            expect.assertions(2);

            const schema: SchemaIR = {
                tables: [
                    {
                        indexes: [],
                        name: "posts",
                        rankIndexes: [],
                        relations: [],
                        searchIndexes: [],
                        shape: { title: { kind: "string" } },
                        shardMode: "root",
                        vectorIndexes: [],
                    },
                ],
                vectorIndexes: [],
            };

            const columns = columnsOf(emitShard({ schema }), "posts");

            expect(columns.has("title")).toBe(true);
            expect(columns.get("title")).toHaveProperty("type", "string");
        });

        it("unwraps v.optional(...) to the inner kind and marks optional: true", () => {
            expect.assertions(3);

            const schema: SchemaIR = {
                tables: [
                    {
                        indexes: [],
                        name: "profiles",
                        rankIndexes: [],
                        relations: [],
                        searchIndexes: [],
                        shape: { bio: { kind: "optional", inner: { kind: "string" } } },
                        shardMode: "root",
                        vectorIndexes: [],
                    },
                ],
                vectorIndexes: [],
            };

            const columns = columnsOf(emitShard({ schema }), "profiles");

            expect(columns.has("bio")).toBe(true);
            expect(columns.get("bio")).toHaveProperty("optional", true);
            expect(columns.get("bio")).toHaveProperty("type", "string");
        });

        it("marks a defaulted column optional", () => {
            expect.assertions(2);

            const schema: SchemaIR = {
                tables: [
                    {
                        indexes: [],
                        name: "posts",
                        rankIndexes: [],
                        relations: [],
                        searchIndexes: [],
                        shape: { views: { kind: "number", column: { hasDefault: true, notNull: true } } },
                        shardMode: "root",
                        vectorIndexes: [],
                    },
                ],
                vectorIndexes: [],
            };

            const columns = columnsOf(emitShard({ schema }), "posts");

            expect(columns.get("views")).toHaveProperty("optional", true);
            expect(columns.get("views")).toHaveProperty("type", "number");
        });

        it("records the FK target table for v.id('ref')", () => {
            expect.assertions(2);

            const schema: SchemaIR = {
                tables: [
                    {
                        indexes: [],
                        name: "posts",
                        rankIndexes: [],
                        relations: [],
                        searchIndexes: [],
                        shape: { author: { kind: "id", tableName: "users" } },
                        shardMode: "root",
                        vectorIndexes: [],
                    },
                ],
                vectorIndexes: [],
            };

            const columns = columnsOf(emitShard({ schema }), "posts");

            expect(columns.get("author")).toHaveProperty("ref", "users");
            expect(columns.get("author")).toHaveProperty("type", "id");
        });

        it("carries each foreign key's declared onDelete onto its column", () => {
            expect.assertions(3);

            const schema: SchemaIR = {
                tables: [
                    {
                        indexes: [],
                        name: "posts",
                        rankIndexes: [],
                        relations: [
                            { field: "authorId", kind: "one", name: "author", onDelete: "cascade", references: "_id", table: "users" },
                            { field: "editorId", kind: "one", name: "editor", onDelete: "restrict", references: "_id", table: "users" },
                            // No declared action — the column must stay silent rather
                            // than inherit a sibling's.
                            { field: "reviewerId", kind: "one", name: "reviewer", references: "_id", table: "users" },
                        ],
                        searchIndexes: [],
                        shape: {
                            authorId: { kind: "id", tableName: "users" },
                            editorId: { kind: "id", tableName: "users" },
                            reviewerId: { kind: "id", tableName: "users" },
                        },
                        shardMode: "root",
                        vectorIndexes: [],
                    },
                ],
                vectorIndexes: [],
            };

            const columns = columnsOf(emitShard({ schema }), "posts");

            expect(columns.get("authorId")?.["onDelete"]).toBe("cascade");
            expect(columns.get("editorId")?.["onDelete"]).toBe("restrict");
            expect(columns.get("reviewerId")?.["onDelete"]).toBeUndefined();
        });

        it("flags a v.storage() column with isStorage: true", () => {
            expect.assertions(1);

            const schema: SchemaIR = {
                tables: [
                    {
                        indexes: [],
                        name: "uploads",
                        rankIndexes: [],
                        relations: [],
                        searchIndexes: [],
                        shape: { avatar: { kind: "storage" } },
                        shardMode: "root",
                        vectorIndexes: [],
                    },
                ],
                vectorIndexes: [],
            };

            expect(columnsOf(emitShard({ schema }), "uploads").get("avatar")).toHaveProperty("isStorage", true);
        });

        it("emits the LUNORA_TABLE_COLUMNS constant even for an empty schema", () => {
            expect.assertions(2);

            const output = emitShard({ schema: { tables: [], vectorIndexes: [] } });

            expect(emittedJsonData(output, "LUNORA_TABLE_COLUMNS")).toStrictEqual({});
            expect(output).toContain('onDelete?: "cascade" | "restrict" | "set null";');
        });

        it("names the members of a string-literal union so the row editor can offer them", () => {
            expect.assertions(2);

            const output = emitShard({
                schema: {
                    tables: [
                        {
                            indexes: [],
                            name: "posts",
                            rankIndexes: [],
                            relations: [],
                            searchIndexes: [],
                            shape: {
                                status: {
                                    kind: "union",
                                    members: [
                                        { kind: "literal", literalValue: '"draft"' },
                                        { kind: "literal", literalValue: '"published"' },
                                    ],
                                },
                            },
                            shardMode: "root",
                            vectorIndexes: [],
                        },
                    ],
                    vectorIndexes: [],
                },
            });

            expect(columnsOf(output, "posts").get("status")).toHaveProperty("enumValues");
            // The parsed VALUES, not the source text `parse-validator` stores — a
            // dropdown built from the latter offers `"draft"` with the quotes in it.
            expect(columnsOf(output, "posts").get("status")?.["enumValues"]).toStrictEqual(["draft", "published"]);
        });

        it("reports nullability separately from insert-optionality", () => {
            expect.assertions(4);

            const output = emitShard({
                schema: {
                    tables: [
                        {
                            indexes: [],
                            name: "posts",
                            rankIndexes: [],
                            relations: [],
                            searchIndexes: [],
                            shape: {
                                // `.nullable()` — may hold null.
                                note: { column: { notNull: false }, kind: "string" },
                                // The optional wrapper's own `.nullable()`.
                                summary: { column: { notNull: false }, inner: { kind: "string" }, kind: "optional" },
                                // `.default(...)` — omittable on INSERT, but NOT nullable.
                                slug: { column: { hasDefault: true, notNull: true }, kind: "string" },
                            },
                            shardMode: "root",
                            vectorIndexes: [],
                        },
                    ],
                    vectorIndexes: [],
                },
            });

            const columns = columnsOf(output, "posts");

            expect(columns.get("note")).toHaveProperty("nullable", true);
            expect(columns.get("summary")).toHaveProperty("nullable", true);
            // The distinction the studio's row editor needs: a defaulted column is
            // optional on insert and must NOT be offered a control that writes null.
            expect(columns.get("slug")).toHaveProperty("optional", true);
            expect(columns.get("slug")).not.toHaveProperty("nullable");
        });

        it("reports v.union(<scalar>, v.null()) as the scalar's kind and nullable, the way .nullable() is", () => {
            expect.assertions(8);

            const output = emitShard({
                schema: {
                    tables: [
                        {
                            indexes: [],
                            name: "posts",
                            rankIndexes: [],
                            relations: [],
                            searchIndexes: [],
                            shape: {
                                // Either order, and `v.literal(null)` spells the null member too.
                                score: { kind: "union", members: [{ kind: "number" }, { kind: "null" }] },
                                shown: { kind: "union", members: [{ kind: "literal", literalValue: "null" }, { kind: "boolean" }] },
                                // `v.union(v.optional(v.number()), v.null())`: the scalar sits inside an optional member,
                                // which also lets an insert omit the field, as `InsertShape` does.
                                rating: { kind: "union", members: [{ inner: { kind: "number" }, kind: "optional" }, { kind: "null" }] },
                                // The wrapper may be the field's own too; the field stays insert-optional.
                                maybe: {
                                    inner: { kind: "union", members: [{ kind: "null" }, { inner: { kind: "timestamp" }, kind: "optional" }] },
                                    kind: "optional",
                                },
                                // Not a nullable scalar: a string accepts the text a number cell would be turned from.
                                label: { kind: "union", members: [{ kind: "string" }, { kind: "null" }] },
                                // Two non-null members: the column holds more than one type.
                                mixed: { kind: "union", members: [{ kind: "number" }, { kind: "string" }] },
                            },
                            shardMode: "root",
                            vectorIndexes: [],
                        },
                    ],
                    vectorIndexes: [],
                },
            });

            const columns = columnsOf(output, "posts");

            expect(columns.get("score")).toMatchObject({ nullable: true, type: "number" });
            expect(columns.get("shown")).toMatchObject({ nullable: true, type: "boolean" });
            expect(columns.get("rating")).toMatchObject({ nullable: true, optional: true, type: "number" });
            expect(columns.get("maybe")).toMatchObject({ nullable: true, optional: true, type: "timestamp" });
            expect(columns.get("label")).toMatchObject({ type: "union" });
            expect(columns.get("label")).not.toHaveProperty("nullable");
            expect(columns.get("mixed")).toMatchObject({ type: "union" });
            expect(columns.get("mixed")).not.toHaveProperty("nullable");
        });

        it("names the bucket a v.storage(bucket) column's keys live in", () => {
            expect.assertions(2);

            const output = emitShard({
                schema: {
                    tables: [
                        {
                            indexes: [],
                            name: "uploads",
                            rankIndexes: [],
                            relations: [],
                            searchIndexes: [],
                            shape: { avatar: { bucket: "media", kind: "storage" }, raw: { kind: "storage" } },
                            shardMode: "root",
                            vectorIndexes: [],
                        },
                    ],
                    vectorIndexes: [],
                },
            });

            // Without this the studio resolved every storage key against the
            // deployment's default bucket, so a non-default one never previewed.
            expect(columnsOf(output, "uploads").get("avatar")).toHaveProperty("bucket", "media");
            // `v.storage()` with no argument names none, which IS the default bucket.
            expect(columnsOf(output, "uploads").get("raw")).not.toHaveProperty("bucket");
        });

        it("omits enumValues for a union with a non-literal member", () => {
            expect.assertions(1);

            const output = emitShard({
                schema: {
                    tables: [
                        {
                            indexes: [],
                            name: "posts",
                            rankIndexes: [],
                            relations: [],
                            searchIndexes: [],
                            shape: {
                                // A mixed union has legal values outside any list, so a
                                // dropdown built from it would silently forbid one.
                                status: { kind: "union", members: [{ kind: "literal", literalValue: '"draft"' }, { kind: "string" }] },
                            },
                            shardMode: "root",
                            vectorIndexes: [],
                        },
                    ],
                    vectorIndexes: [],
                },
            });

            expect(columnsOf(output, "posts").get("status")).not.toHaveProperty("enumValues");
        });
    });

    describe("emitShard", () => {
        it("wires @lunora/bindings/vectors auto-sync when the schema declares vector indexes", () => {
            expect.assertions(12);

            const schema: SchemaIR = {
                tables: [
                    {
                        indexes: [],
                        name: "docs",
                        rankIndexes: [],
                        relations: [],
                        searchIndexes: [],
                        shape: { body: { kind: "string" } },
                        shardMode: "root",
                        vectorIndexes: [{ field: "body", name: "by_body", table: "docs" }],
                    },
                ],
                vectorIndexes: [{ field: "body", name: "by_body", table: "docs" }],
            };

            const output = emitShard({ schema });

            // Vectors variant: pull the adapters + the Vectorize binding type.
            expect(output).toContain(
                'import { createContextVectors, createRowVectors, createVectorBackfillSync, createVectors, createVectorSyncHook, vectorBackfillTargets } from "@lunora/bindings/vectors"',
            );
            expect(output).toContain("VectorizeIndexLike");
            expect(output).toContain("WriteHook");

            // ctx.vectors + the auto-propagation write hook are assembled once, in
            // vectorSync(env), and buildCtx takes them from there.
            expect(output).toContain("vectors?: (env: Record<string, unknown>) => Record<string, VectorizeIndexLike>;");
            expect(output).toContain("const vectorSync = this.vectorSync(env);");
            expect(output).toContain("onWrite: createVectorSyncHook(");
            expect(output).toContain("...this.vectorSyncWriter(vectorSync),");
            expect(output).toContain("vectors,");

            // `backfillVectors`: the same hook over the rows that predate the index,
            // ordered on the after-commit chain so it never lands over a newer write.
            expect(output).toContain("protected override async runShardVectorBackfill(");
            expect(output).toContain(
                "backfillVectorIndexes(this.sql as SqlExec, vectorBackfillTargets(schema as unknown as VectorSchemaLike), vectorSync.backfill, {",
            );
            expect(output).toContain('throw new LunoraError("NOT_IMPLEMENTED", "vector backfill is unavailable');
            expect(output).toContain("ordered: async (read, work) => this.runOrderedAfterWrites(read, work),");
        });

        it("keeps Vectorize in sync through the admin writer, except for a changelog replay", () => {
            expect.assertions(4);

            const vectorTable = { field: "body", name: "by_body", table: "docs" };
            const output = emitShard({
                schema: {
                    tables: [
                        {
                            indexes: [],
                            name: "docs",
                            rankIndexes: [],
                            relations: [],
                            searchIndexes: [],
                            shape: { body: { kind: "string" } },
                            shardMode: "root",
                            vectorIndexes: [vectorTable],
                        },
                    ],
                    vectorIndexes: [vectorTable],
                },
            });
            const adminWriter = output.slice(
                output.indexOf("protected override adminWriter("),
                output.indexOf("protected override async runShardDataMigration("),
            );

            // A Studio row edit or a replayed remote-dev write syncs the index as a mutation's write does.
            expect(adminWriter).toContain("const vectorSync = options?.vectorSync === false ? undefined : this.vectorSync(env);");
            expect(adminWriter).toContain("...this.vectorSyncWriter(vectorSync),");
            // A follower replaying its owner's changelog leaves the owner's index alone, and an import is left to
            // `backfillVectors`: the changelog replay and the import are the two writers built without the sync.
            expect(output.split("const writer = this.adminWriter(undefined, undefined, { replay: args.replay === true, vectorSync: false });")).toHaveLength(3);
            // Without a vector index the writer has neither.
            expect(emitShard({ schema: { tables: [], vectorIndexes: [] } })).not.toContain("vectorSync: false");
        });

        it("routes a composed mutation's caller into its span and guards every handler ctx on a mirror", () => {
            expect.assertions(3);

            const output = emitShard({ schema: { tables: [], vectorIndexes: [] } });

            expect(output).toContain("this.runMutationTransaction(mutationCtx, work, spanCaller)");
            expect(output).toContain('this.guardRemoteSideEffects(composed, "mutation");');
            expect(output).toContain("this.guardRemoteSideEffects(ctx, contextKind);");
        });

        it("emits the bare (namespace-less) createVectorSyncHook call for an unsharded (root) vectorized table", () => {
            expect.assertions(5);

            const schema: SchemaIR = {
                tables: [
                    {
                        indexes: [],
                        name: "docs",
                        rankIndexes: [],
                        relations: [],
                        searchIndexes: [],
                        shape: { body: { kind: "string" } },
                        shardMode: "root",
                        vectorIndexes: [{ field: "body", name: "by_body", table: "docs" }],
                    },
                ],
                vectorIndexes: [{ field: "body", name: "by_body", table: "docs" }],
            };

            const output = emitShard({ schema });

            // A `root`-mode vectorized table has exactly one canonical copy — no
            // shard key to scope by — so the emit must stay byte-identical to
            // today: no `namespace`, no `ROOT_SHARD_NAME` import, no shard-key read.
            expect(output).toContain("onWrite: createVectorSyncHook({ schema: schema as unknown as VectorSchemaLike, vectors: rowVectors }),");
            // The read side (`ctx.vectors`) must stay just as bare as the write side.
            expect(output).toContain("vectors = createContextVectors(lunora, { deferAfterCommit: (work) => this.deferAfterCommit(work) });");
            expect(output).not.toContain("namespace: vectorShardKey");
            expect(output).not.toContain("ROOT_SHARD_NAME");
            // `ctx.newId()` reads the shard key to scope its ids (the only shard read a
            // root-mode shard makes); the vector wiring itself must stay shard-free.
            expect(output).not.toContain("vectorShardKey");
        });

        it("scopes the createVectorSyncHook auto-sync by the DO's shard key when the vectorized table is .shardBy()'d", () => {
            expect.assertions(7);

            const schema: SchemaIR = {
                tables: [
                    {
                        indexes: [],
                        name: "docs",
                        rankIndexes: [],
                        relations: [],
                        searchIndexes: [],
                        shape: { body: { kind: "string" } },
                        shardMode: { field: "tenantId", kind: "shardBy" },
                        vectorIndexes: [{ field: "body", name: "by_body", table: "docs" }],
                    },
                ],
                vectorIndexes: [{ field: "body", name: "by_body", table: "docs" }],
            };

            const output = emitShard({ schema });

            // Vectorize indexes are account-global: a `.shardBy()`'d vectorized
            // table MUST pass the owning DO's shard key as `namespace`, or every
            // tenant's auto-synced vectors land in one shared namespace (the
            // cross-tenant leak this plan closes). `ROOT_SHARD_NAME` maps the
            // single-DO sentinel back to `undefined` so a root-mode write on the
            // same schema (a mixed app) still stays namespace-less.
            expect(output).toContain("ROOT_SHARD_NAME, ");
            expect(output).toContain("const vectorShardKey = this.currentShardKey();");
            expect(output).toContain(
                "onWrite: createVectorSyncHook({ namespace: vectorShardKey === ROOT_SHARD_NAME ? undefined : vectorShardKey, schema: schema as unknown as VectorSchemaLike, vectors: rowVectors }),",
            );
            // The read side gets the same sentinel-mapped namespace default,
            // PLUS the set of index names it's actually valid for — the
            // cross-tenant leak this plan closes was on `ctx.vectors`, not
            // just the auto-sync write hook above, and the read facade is a
            // single flat surface over every index, so it must know exactly
            // which ones are tenant-partitioned (a root-instance call against
            // any other listed index stays namespace-less, unaffected).
            expect(output).toContain(
                'const vectors = createContextVectors(lunora, { deferAfterCommit: (work) => this.deferAfterCommit(work), namespace: vectorShardKey === ROOT_SHARD_NAME ? undefined : vectorShardKey, shardedIndexNames: ["by_body"] });',
            );
            expect(output).toContain(
                'const rowVectors = createRowVectors(lunora, { namespace: vectorShardKey === ROOT_SHARD_NAME ? undefined : vectorShardKey, shardedIndexNames: ["by_body"] });',
            );
            expect(output).toContain("vectors,");
            expect(output).toContain("...this.vectorSyncWriter(vectorSync),");
        });

        it("scopes the createVectorSyncHook auto-sync by the DO's shard key when the vectorized table is indexed via a standalone defineVectorIndex (Shape B), not inline .vectorize()", () => {
            expect.assertions(6);

            const schema: SchemaIR = {
                tables: [
                    {
                        indexes: [],
                        name: "docs",
                        rankIndexes: [],
                        relations: [],
                        searchIndexes: [],
                        shape: { body: { kind: "string" } },
                        shardMode: { field: "tenantId", kind: "shardBy" },
                        // Shape B: the table itself carries no vector indexes — a standalone
                        // `defineVectorIndex(...)` never gets hoisted onto `table.vectorIndexes`
                        // (that only happens for inline `.vectorize()`, Shape A). The index is
                        // discoverable only via the schema-level `vectorIndexes` array below,
                        // keyed back to its owner through `VectorIndexIR.table`.
                        vectorIndexes: [],
                    },
                ],
                vectorIndexes: [{ name: "by_body", table: "docs" }],
            };

            const output = emitShard({ schema });

            // Gating on `table.vectorIndexes.length > 0` alone would miss this schema
            // entirely (it's empty for `docs`) and silently skip the namespace scoping,
            // reintroducing the cross-tenant leak for standalone-indexed sharded tables.
            expect(output).toContain("ROOT_SHARD_NAME, ");
            expect(output).toContain("const vectorShardKey = this.currentShardKey();");
            expect(output).toContain(
                "onWrite: createVectorSyncHook({ namespace: vectorShardKey === ROOT_SHARD_NAME ? undefined : vectorShardKey, schema: schema as unknown as VectorSchemaLike, vectors: rowVectors }),",
            );
            expect(output).toContain(
                'const vectors = createContextVectors(lunora, { deferAfterCommit: (work) => this.deferAfterCommit(work), namespace: vectorShardKey === ROOT_SHARD_NAME ? undefined : vectorShardKey, shardedIndexNames: ["by_body"] });',
            );
            expect(output).toContain("vectors,");
            expect(output).toContain("...this.vectorSyncWriter(vectorSync),");
        });

        it("lists only the sharded table's index in shardedIndexNames for a MIXED schema (one sharded, one root-scoped vectorized table)", () => {
            expect.assertions(1);

            // A root-scoped vectorized table's index must NOT be listed —
            // `ctx.vectors` is a single flat facade over both, reachable from
            // any DO instance, so `shardedIndexNames` is what keeps a
            // root-instance call against "by_summary" (root-scoped, correctly
            // namespace-less) from being confused with a call against
            // "by_body" (sharded, namespace-scoped or throwing from root).
            const schema: SchemaIR = {
                tables: [
                    {
                        indexes: [],
                        name: "docs",
                        rankIndexes: [],
                        relations: [],
                        searchIndexes: [],
                        shape: { body: { kind: "string" } },
                        shardMode: { field: "tenantId", kind: "shardBy" },
                        vectorIndexes: [{ field: "body", name: "by_body", table: "docs" }],
                    },
                    {
                        indexes: [],
                        name: "announcements",
                        rankIndexes: [],
                        relations: [],
                        searchIndexes: [],
                        shape: { summary: { kind: "string" } },
                        shardMode: "root",
                        vectorIndexes: [{ field: "summary", name: "by_summary", table: "announcements" }],
                    },
                ],
                vectorIndexes: [
                    { field: "body", name: "by_body", table: "docs" },
                    { field: "summary", name: "by_summary", table: "announcements" },
                ],
            };

            const output = emitShard({ schema });

            expect(output).toContain(
                'const vectors = createContextVectors(lunora, { deferAfterCommit: (work) => this.deferAfterCommit(work), namespace: vectorShardKey === ROOT_SHARD_NAME ? undefined : vectorShardKey, shardedIndexNames: ["by_body"] });',
            );
        });

        it("omits @lunora/bindings/vectors entirely when the schema declares no vectors", () => {
            expect.assertions(4);

            const schema: SchemaIR = {
                tables: [
                    {
                        indexes: [],
                        name: "docs",
                        rankIndexes: [],
                        relations: [],
                        searchIndexes: [],
                        shape: { body: { kind: "string" } },
                        shardMode: "root",
                        vectorIndexes: [],
                    },
                ],
                vectorIndexes: [],
            };

            const output = emitShard({ schema });

            expect(output).not.toContain("@lunora/bindings/vectors");
            expect(output).not.toContain("createVectorSyncHook");
            expect(output).not.toContain("onWrite");
            expect(output).toContain("export const createShardDO");
        });

        it("wires ctx.ai into the ShardDO when AI is used", () => {
            expect.assertions(9);

            const schema: SchemaIR = { tables: [], vectorIndexes: [] };

            const output = emitShard({ capabilities: new Set(["ai"]), schema });

            // Pull the AI helper + binding type, expose the override config field,
            // and assemble ctx.ai (built from env.AI; createAi itself throws on use
            // when nothing backs it, so no stub is emitted).
            expect(output).toContain('import { createAi } from "@lunora/ai/create"');
            expect(output).toContain("AiBindingLike");
            expect(output).toContain("ai?: (env: Record<string, unknown>) => AiBindingLike;");
            expect(output).not.toContain("aiStub");
            // The function's own tracer + metrics record every model call's usage.
            expect(output).toContain("telemetry: { metrics, trace },");
            // Inference is action-only: ctx.ai is attached inside the isAction
            // block, never on a query/mutation ctx.
            expect(output).toMatch(/if \(isAction\) \{[\s\S]*?const ai: LunoraAi = createAi\(\{[\s\S]*?ctx\.ai = ai;\n {12}\}/u);
            expect(output).not.toMatch(/^ {16}ai,$/mu);
            // Correlation ids are threaded into the gateway metadata, reading the
            // dispatch trace under the same anchor guard the tracer uses.
            expect(output).toContain("const aiTrace = options.identity ? undefined : this.getCurrentTrace();");
            expect(output).toContain("traceId: aiTrace?.traceId");
        });

        it("omits @lunora/ai entirely when AI is not used", () => {
            expect.assertions(3);

            const schema: SchemaIR = { tables: [], vectorIndexes: [] };

            const output = emitShard({ schema });

            expect(output).not.toContain("@lunora/ai");
            expect(output).not.toContain("createAi");
            expect(output).not.toContain("aiStub");
        });

        it("wires ctx.kv into the ShardDO on EVERY ctx when KV is used", () => {
            expect.assertions(6);

            const schema: SchemaIR = { tables: [], vectorIndexes: [] };

            const output = emitShard({ capabilities: new Set(["kv"]), schema });

            expect(output).toContain('import { createKv } from "@lunora/bindings/kv"');
            expect(output).toContain("kv?: (env: Record<string, unknown>) => KVNamespaceLike;");
            expect(output).toContain("const kvStub: Kv");
            expect(output).toContain("createKv({ namespace: kvBinding as KVNamespaceLike })");
            expect(output).toContain("config.kv?.(env) ?? (env as Record<string, unknown>).KV");
            // KV rides the base ctx literal (every ctx) — not the `isAction` block.
            expect(output).toContain("\n                kv,");
        });

        it("wires ctx.analytics into the ShardDO on EVERY ctx (positional createAnalytics) when analytics is used", () => {
            expect.assertions(6);

            const schema: SchemaIR = { tables: [], vectorIndexes: [] };

            const output = emitShard({ capabilities: new Set(["analytics"]), schema });

            expect(output).toContain('import { createAnalytics } from "@lunora/bindings/analytics"');
            expect(output).toContain("analytics?: (env: Record<string, unknown>) => AnalyticsEngineDatasetLike;");
            expect(output).toContain("const analyticsStub: AnalyticsClient");
            // Positional binding arg — NOT an options object.
            expect(output).toContain("createAnalytics(analyticsBinding as AnalyticsEngineDatasetLike)");
            expect(output).toContain("config.analytics?.(env) ?? (env as Record<string, unknown>).ANALYTICS");
            expect(output).toContain("\n                analytics,");
        });

        it("wires ctx.images onto the ACTION ctx ONLY (value-level) when images is used", () => {
            expect.assertions(6);

            const schema: SchemaIR = { tables: [], vectorIndexes: [] };

            const output = emitShard({ capabilities: new Set(["images"]), schema });

            expect(output).toContain('import { createImages } from "@lunora/bindings/images"');
            expect(output).toContain("images?: (env: Record<string, unknown>) => ImagesBindingLike;");
            expect(output).toContain("const imagesStub: Images");
            expect(output).toContain("createImages({ binding: imagesBinding as ImagesBindingLike })");
            // Attached only inside the `isAction` block, never spliced into the base ctx literal.
            expect(output).toContain("ctx.images = images;");
            expect(output).toContain('const isAction = contextKind === "action";');
        });

        it("wires ctx.sql (Hyperdrive) onto the ACTION ctx ONLY via a REQUIRED config thunk when hyperdrive is used", () => {
            expect.assertions(7);

            const schema: SchemaIR = { tables: [], vectorIndexes: [] };

            const output = emitShard({ capabilities: new Set(["hyperdrive"]), schema });

            expect(output).toContain('import type { SqlClient } from "@lunora/hyperdrive";');
            expect(output).toContain("sql?: (env: Record<string, unknown>) => SqlClient;");
            expect(output).toContain("const sqlStub: SqlClient");
            // No auto-construct: the build is config-thunk-first (createHyperdrive returns connection info, not a SqlClient).
            // The configured client is wrapped in the same auto-instrumentation as `ctx.db`; the stub never is.
            expect(output).toContain(
                "const sql: SqlClient = config.sql ? this.instrumentSql(config.sql(env), logFunctionPath, traceAnchor, observability) : sqlStub;",
            );
            expect(output).not.toContain("createHyperdrive");
            expect(output).toContain("ctx.sql = sql;");
            // A query composed from an action must not see it either.
            expect(output).toContain("delete descriptors.sql;");
        });

        it("wires ctx.browser onto the ACTION ctx ONLY via a config thunk (no puppeteer import) when browser is used", () => {
            expect.assertions(6);

            const schema: SchemaIR = { tables: [], vectorIndexes: [] };

            const output = emitShard({ capabilities: new Set(["browser"]), schema });

            expect(output).toContain('import type { Browser } from "@lunora/browser";');
            expect(output).toContain("browser?: (env: Record<string, unknown>) => Browser;");
            expect(output).toContain("const browserStub: Browser");
            expect(output).toContain("const browser: Browser = config.browser ? config.browser(env) : browserStub;");
            // The generated server stays dependency-light: never imports the optional puppeteer peer.
            expect(output).not.toContain("@cloudflare/puppeteer");
            expect(output).toContain("ctx.browser = browser;");
        });

        it("stubs every member of the Browser surface, including the session ones", () => {
            expect.assertions(11);

            // The stub is a template string here, and `@lunora/codegen` does not
            // depend on `@lunora/browser`, so nothing typechecks it against the
            // real `Browser` interface. A member added there and missed here
            // means generated code stops satisfying its own declared type — the
            // defect class this test exists for. It pins the surface;
            // widen it deliberately when `Browser` grows.
            const output = emitShard({ capabilities: new Set(["browser"]), schema: { tables: [], vectorIndexes: [] } });

            for (const member of [
                "cancelCrawl",
                "connect",
                "content",
                "crawl",
                "crawlResult",
                "launch",
                "pdf",
                "quickAction",
                "scrape",
                "screenshot",
                "sessions",
            ]) {
                expect(output).toContain(`    ${member}: async () => {`);
            }
        });

        it("omits the new Cloudflare helpers entirely when none are used (no isAction gate, no stubs)", () => {
            expect.assertions(8);

            const schema: SchemaIR = { tables: [], vectorIndexes: [] };

            const output = emitShard({ schema });

            expect(output).not.toContain("@lunora/bindings/kv");
            expect(output).not.toContain("@lunora/bindings/analytics");
            expect(output).not.toContain("@lunora/bindings/images");
            expect(output).not.toContain("@lunora/hyperdrive");
            expect(output).not.toContain("@lunora/browser");
            expect(output).not.toContain("isAction");
            expect(output).not.toContain("ctx.images = images;");
            expect(output).not.toContain("kvStub");
        });

        it("never attaches ctx.sql/browser/images onto the base ctx literal (ActionCtx-only at the value level)", () => {
            expect.assertions(3);

            const schema: SchemaIR = { tables: [], vectorIndexes: [] };

            // The base ctx object literal runs the closing `};` that ends with the
            // workflows/payments fields — slice everything BEFORE the `isAction`
            // gate so we only inspect the shared (query/mutation/action) ctx body.
            const output = emitShard({ capabilities: new Set(["browser", "hyperdrive", "images"]), schema });
            const baseCtxBody = output.slice(0, output.indexOf("const isAction ="));

            // None of the three action-only helpers are spliced into the shared ctx
            // literal — they're attached only inside the `if (isAction)` block below.
            expect(baseCtxBody).not.toContain("\n                sql,");
            expect(baseCtxBody).not.toContain("\n                browser,");
            expect(baseCtxBody).not.toContain("\n                images,");
        });

        it("wires ctx.payments into the ShardDO when payments are used", () => {
            expect.assertions(12);

            const schema: SchemaIR = { tables: [], vectorIndexes: [] };

            const output = emitShard({ capabilities: new Set(["payments"]), schema });

            expect(output).toContain('import { paymentsFromContext } from "@lunora/payment"');
            expect(output).toContain("payment?: (env: Record<string, unknown>) => PaymentsFromContextOptions;");
            expect(output).toContain("const paymentStub: LunoraPayment");
            expect(output).toContain("config.payment");
            expect(output).toContain("const paymentsByContext = new WeakMap<object, LunoraPayment>();");
            expect(output).toContain("payments = config.payment");
            expect(output).toContain("paymentsByContext.set(this, payments);");

            // The money-moving facade methods are stubbed too — not left as `undefined` behind the cast.
            for (const method of ["cancelPayment", "capturePayment", "refundPayment"]) {
                expect(output).toContain(`    ${method}: () => {`);
            }

            // `provider` and `store` are data, so reading them throws the same message instead of returning `undefined`.
            for (const property of ["provider", "store"]) {
                expect(output).toContain(`    get ${property}(): never {`);
            }
        });

        it("omits @lunora/payment entirely when payments are not used", () => {
            expect.assertions(3);

            const schema: SchemaIR = { tables: [], vectorIndexes: [] };

            const output = emitShard({ schema });

            expect(output).not.toContain("@lunora/payment");
            expect(output).not.toContain("paymentsFromContext");
            expect(output).not.toContain("paymentStub");
        });

        it("adds a typed ctx.payments to the generated ActionCtx when payments are used", () => {
            expect.assertions(4);

            const withPayments = emitServer({ capabilities: new Set(["payments"]) });
            const field = 'readonly payments: import("@lunora/payment").LunoraPayment;';

            // The `payments` row's `tier: "action"`: the field rides ActionCtx only.
            expect(withPayments.split(field)).toHaveLength(2);
            expect(withPayments.slice(withPayments.indexOf("export interface ActionCtx"))).toContain(field);

            const withoutPayments = emitServer({});

            expect(withoutPayments).not.toContain("@lunora/payment");
            expect(withoutPayments).not.toContain("readonly payments:");
        });

        it("wires ctx.x402 onto the ACTION ctx ONLY (value-level) via a lazy, Secrets-Store-backed rail when the pay rail is used", () => {
            expect.assertions(6);

            const schema: SchemaIR = { tables: [], vectorIndexes: [] };

            const output = emitShard({ capabilities: new Set(["x402"]), schema });

            expect(output).toContain('import { lazyX402Pay } from "@lunora/x402/pay";');
            expect(output).toContain("x402?: (env: Record<string, unknown>) => X402PayConfig;");
            expect(output).toContain("const x402Stub: X402Pay");
            // Lazy by construction — the signer/secret cost is deferred to the first fetch,
            // and the wallet key is read through the in-scope `secrets` (Secrets Store) facade.
            expect(output).toContain("lazyX402Pay(config.x402(env), { getSecret: (name: string) => secrets.get(name) })");
            // Attached only inside the `if (isAction)` block — never spliced into the shared ctx literal.
            expect(output).toContain("ctx.x402 = x402;");
            expect(output).toContain('const isAction = contextKind === "action";');
        });

        it("never attaches ctx.x402 onto the base ctx literal, and omits the pay rail entirely when unused", () => {
            expect.assertions(5);

            const schema: SchemaIR = { tables: [], vectorIndexes: [] };

            // Slice everything BEFORE the `isAction` gate to inspect only the shared
            // (query/mutation/action) ctx body: the money-spending rail must never appear there.
            const withX402 = emitShard({ capabilities: new Set(["x402"]), schema });
            const baseCtxBody = withX402.slice(0, withX402.indexOf("const isAction ="));

            expect(baseCtxBody).not.toContain("\n                x402,");

            const withoutX402 = emitShard({ schema });

            expect(withoutX402).not.toContain("@lunora/x402/pay");
            expect(withoutX402).not.toContain("lazyX402Pay");
            expect(withoutX402).not.toContain("x402Stub");
            expect(withoutX402).not.toContain("ctx.x402 = x402;");
        });

        it("adds a typed ctx.x402 to the generated ActionCtx when the pay rail is used (and not otherwise)", () => {
            expect.assertions(4);

            const withX402 = emitServer({ capabilities: new Set(["x402"]) });

            // Typed inline and on ActionCtx ONLY — the field appears exactly once.
            expect(withX402.split('readonly x402: import("@lunora/x402/pay").X402Pay;')).toHaveLength(2);
            expect(withX402).not.toContain("import type { X402Pay }");

            const withoutX402 = emitServer({});

            expect(withoutX402).not.toContain("@lunora/x402/pay");
            expect(withoutX402).not.toContain("readonly x402:");
        });

        it("adds a typed ctx.ai to the generated ActionCtx when AI is used (and not otherwise)", () => {
            expect.assertions(4);

            const withAi = emitServer({ capabilities: new Set(["ai"]) });

            // Typed inline and on ActionCtx ONLY — the field appears exactly once.
            expect(withAi.split('readonly ai: import("@lunora/ai").LunoraAi;')).toHaveLength(2);
            expect(withAi).not.toContain("import type { LunoraAi }");

            const withoutAi = emitServer({});

            expect(withoutAi).not.toContain("@lunora/ai");
            expect(withoutAi).not.toContain("readonly ai:");
        });

        it("emits a CloudflareBindings / Env seam with an open index signature", () => {
            expect.assertions(3);

            const server = emitServer({});

            expect(server).toContain("export interface CloudflareBindings {");
            expect(server).toContain("readonly [binding: string]: unknown;");
            expect(server).toContain("export type Env = CloudflareBindings;");
        });

        it("narrows the Env seam with discovered AI / container / workflow binding names", () => {
            expect.assertions(3);

            const server = emitServer({
                containers: [
                    {
                        bindingName: "CONTAINER_TRANSCODER",
                        className: "TranscoderContainer",
                        exportName: "transcoder",
                        image: { buildContext: ".", dockerfilePath: "Dockerfile", kind: "dockerfile" },
                    },
                ],
                capabilities: new Set(["ai"]),
                workflows: [{ className: "OrdersWorkflow", exportName: "orders", name: "orders", steps: [] }],
            });

            expect(server).toContain("readonly AI?: unknown;");
            expect(server).toContain("readonly CONTAINER_TRANSCODER?: unknown;");
            expect(server).not.toContain("OrdersWorkflow?: unknown;");
        });

        it("wires ctx.kv onto EVERY ctx (a KV read is allowed in deterministic handlers)", () => {
            expect.assertions(4);

            const withKv = emitServer({ capabilities: new Set(["kv"]) });
            const queryCtx = ctxInterface(withKv, "QueryCtx");
            const mutationCtx = ctxInterface(withKv, "MutationCtx");
            const actionCtx = ctxInterface(withKv, "ActionCtx");

            expect(queryCtx).toContain('readonly kv: import("@lunora/bindings/kv").Kv;');
            expect(mutationCtx).toContain('readonly kv: import("@lunora/bindings/kv").Kv;');
            expect(actionCtx).toContain('readonly kv: import("@lunora/bindings/kv").Kv;');
            expect(emitServer({})).not.toContain("@lunora/bindings/kv");
        });

        it("wires ctx.analytics onto EVERY ctx (write-only fire-and-forget side effect)", () => {
            expect.assertions(4);

            const withAnalytics = emitServer({ capabilities: new Set(["analytics"]) });

            expect(ctxInterface(withAnalytics, "QueryCtx")).toContain('readonly analytics: import("@lunora/bindings/analytics").AnalyticsClient;');
            expect(ctxInterface(withAnalytics, "MutationCtx")).toContain('readonly analytics: import("@lunora/bindings/analytics").AnalyticsClient;');
            expect(ctxInterface(withAnalytics, "ActionCtx")).toContain('readonly analytics: import("@lunora/bindings/analytics").AnalyticsClient;');
            expect(emitServer({})).not.toContain("@lunora/bindings/analytics");
        });

        it("wires ctx.sql (Hyperdrive) onto ActionCtx ONLY — never query/mutation (determinism)", () => {
            expect.assertions(4);

            const withSql = emitServer({ capabilities: new Set(["hyperdrive"]) });

            expect(ctxInterface(withSql, "ActionCtx")).toContain('readonly sql: import("@lunora/hyperdrive").SqlClient;');
            expect(ctxInterface(withSql, "QueryCtx")).not.toContain("readonly sql:");
            expect(ctxInterface(withSql, "MutationCtx")).not.toContain("readonly sql:");
            expect(emitServer({})).not.toContain("@lunora/hyperdrive");
        });

        it("wires ctx.browser onto ActionCtx ONLY — never query/mutation (determinism)", () => {
            expect.assertions(4);

            const withBrowser = emitServer({ capabilities: new Set(["browser"]) });

            expect(ctxInterface(withBrowser, "ActionCtx")).toContain('readonly browser: import("@lunora/browser").Browser;');
            expect(ctxInterface(withBrowser, "QueryCtx")).not.toContain("readonly browser:");
            expect(ctxInterface(withBrowser, "MutationCtx")).not.toContain("readonly browser:");
            expect(emitServer({})).not.toContain("@lunora/browser");
        });

        it("wires ctx.images onto ActionCtx ONLY — never query/mutation (determinism)", () => {
            expect.assertions(4);

            const withImages = emitServer({ capabilities: new Set(["images"]) });

            expect(ctxInterface(withImages, "ActionCtx")).toContain('readonly images: import("@lunora/bindings/images").Images;');
            expect(ctxInterface(withImages, "QueryCtx")).not.toContain("readonly images:");
            expect(ctxInterface(withImages, "MutationCtx")).not.toContain("readonly images:");
            expect(emitServer({})).not.toContain("@lunora/bindings/images");
        });

        it("wires ctx.pipelines onto ActionCtx ONLY — never query/mutation", () => {
            expect.assertions(4);

            const withPipelines = emitServer({ capabilities: new Set(["pipelines"]) });

            expect(ctxInterface(withPipelines, "ActionCtx")).toContain('readonly pipelines: import("@lunora/bindings/pipelines").PipelineClient;');
            expect(ctxInterface(withPipelines, "QueryCtx")).not.toContain("readonly pipelines:");
            expect(ctxInterface(withPipelines, "MutationCtx")).not.toContain("readonly pipelines:");
            expect(emitServer({})).not.toContain("PipelineClient");
        });

        it("wires ctx.queues producers onto Mutation + Action ctx — never query — and the runtime specs into the shard", () => {
            expect.assertions(8);

            const queues = [
                { bindingName: "QUEUE_EMAIL", exportName: "emailQueue", filePath: "queues", mode: "push" as const, name: "email-queue", tuning: {} },
            ];
            const withQueues = emitServer({ queues });

            // The typed producer lands on Mutation + Action (enqueue is a side effect), never the deterministic Query ctx.
            expect(withQueues).toContain("export interface LunoraQueues");
            expect(withQueues).toContain("readonly emailQueue: QueueProducer<QueueBodyOf<typeof lunoraQueueDefinitions.emailQueue>>;");
            expect(ctxInterface(withQueues, "MutationCtx")).toContain("readonly queues: LunoraQueues;");
            expect(ctxInterface(withQueues, "ActionCtx")).toContain("readonly queues: LunoraQueues;");
            expect(ctxInterface(withQueues, "QueryCtx")).not.toContain("readonly queues:");

            // The shard resolves producers from env via the codegen-emitted specs.
            const shard = emitShard({ queues, schema: { tables: [], vectorIndexes: [] } });

            expect(shard).toContain("createQueueContext(withDeferredQueueSends(env, scheduler), LUNORA_QUEUES)");
            // A composed mutation has a transaction of its own for a send to wait for.
            expect(shard).toContain("value: queuesFor(mutationScheduler)");
            expect(shard).toContain('{ binding: "QUEUE_EMAIL", exportName: "emailQueue", name: "email-queue" }');
        });

        it("loads a declared queue or topic schema lazily for the producer, and emits nothing for one without", () => {
            expect.assertions(4);

            const queues = [
                {
                    bindingName: "QUEUE_TYPED",
                    exportName: "typed",
                    filePath: "queues",
                    hasSchema: true as const,
                    mode: "push" as const,
                    name: "typed",
                    tuning: {},
                },
                { bindingName: "QUEUE_PLAIN", exportName: "plain", filePath: "queues", mode: "push" as const, name: "plain", tuning: {} },
                { bindingName: "QUEUE_SUB", exportName: "sub", filePath: "queues", mode: "push" as const, name: "sub", topic: "signups", tuning: {} },
            ];
            const topics = [{ exportName: "signups", filePath: "queues", hasSchema: true as const }];
            const shard = emitShard({ queues, schema: { tables: [], vectorIndexes: [] }, topics });

            // A dynamic import: `lunora/queues.ts` imports `_generated/api`, so a static one would join the shard's graph.
            expect(shard).toContain('loadSchema: () => import("../queues.js").then((module) => module.typed.schema)');
            expect(shard).toContain('loadSchema: () => import("../queues.js").then((module) => module.signups.schema)');
            expect(shard).not.toContain("module.plain.schema");
            expect(shard).not.toContain("module.sub.schema");
        });

        it("wires ctx.topics to each subscription's binding and keeps subscriptions off ctx.queues", () => {
            expect.assertions(9);

            const queues = [
                { bindingName: "QUEUE_EMAIL", exportName: "emailQueue", filePath: "queues", mode: "push" as const, name: "email-queue", tuning: {} },
                { bindingName: "QUEUE_AUDIT", exportName: "audit", filePath: "queues", mode: "push" as const, name: "audit", topic: "signups", tuning: {} },
                {
                    bindingName: "QUEUE_WELCOME",
                    exportName: "welcome",
                    filePath: "queues",
                    mode: "push" as const,
                    name: "welcome",
                    topic: "signups",
                    tuning: {},
                },
            ];
            const topics = [
                { exportName: "orders", filePath: "queues" },
                { exportName: "signups", filePath: "queues" },
            ];
            const server = emitServer({ queues, topics });

            expect(server).toContain('import type { QueueProducer, TopicPublisher } from "@lunora/queue";');
            // eslint-disable-next-line no-secrets/no-secrets -- an emitted type expression, not a credential
            expect(server).toContain("readonly signups: TopicPublisher<QueueBodyOf<typeof lunoraQueueDefinitions.signups>>;");
            // A topic nobody subscribes to yet is still publishable.
            expect(server).toContain("readonly orders: TopicPublisher<");
            expect(server).not.toContain("readonly welcome: QueueProducer");
            expect(ctxInterface(server, "MutationCtx")).toContain("readonly topics: LunoraTopics;");
            expect(ctxInterface(server, "ActionCtx")).toContain("readonly topics: LunoraTopics;");
            expect(ctxInterface(server, "QueryCtx")).not.toContain("readonly topics:");

            const shard = emitShard({ queues, schema: { tables: [], vectorIndexes: [] }, topics });

            expect(shard).toContain(
                '{ exportName: "signups", subscriptions: [{ binding: "QUEUE_AUDIT", exportName: "audit" }, { binding: "QUEUE_WELCOME", exportName: "welcome" }] },',
            );
            expect(shard).not.toContain('exportName: "welcome", name: "welcome"');
        });

        it("emits ctx.topics without ctx.queues when every queue is a subscription", () => {
            expect.assertions(5);

            const queues = [
                {
                    bindingName: "QUEUE_WELCOME",
                    exportName: "welcome",
                    filePath: "queues",
                    mode: "push" as const,
                    name: "welcome",
                    topic: "signups",
                    tuning: {},
                },
            ];
            const topics = [{ exportName: "signups", filePath: "queues" }];
            const server = emitServer({ queues, topics });
            const shard = emitShard({ queues, schema: { tables: [], vectorIndexes: [] }, topics });

            expect(server).not.toContain("LunoraQueues");
            expect(server).toContain('import type { TopicPublisher } from "@lunora/queue";');
            expect(shard).toContain("createTopicContext(withDeferredQueueSends(env, scheduler), LUNORA_TOPICS)");
            // A composed mutation has a transaction of its own for a send to wait for.
            expect(shard).toContain("value: topicsFor(mutationScheduler)");
            expect(shard).not.toContain("createQueueContext");
        });

        it("gives each push consumer its own producer binding, which a last-delivery decline is re-enqueued through", () => {
            expect.assertions(2);

            const registry = emitQueues([
                { bindingName: "QUEUE_EMAIL", exportName: "emailQueue", filePath: "queues", mode: "push", name: "email-queue", tuning: {} },
                { bindingName: "QUEUE_PULLED", exportName: "pulled", filePath: "queues", mode: "pull", name: "pulled", tuning: {} },
            ]);

            expect(registry).toContain('    "email-queue": { binding: "QUEUE_EMAIL", definition: emailQueue, exportName: "emailQueue" },');
            expect(registry).not.toContain("QUEUE_PULLED");
        });

        it("routes a per-environment queue name to the queue whose producer binding it shares", () => {
            expect.assertions(3);

            const registry = emitQueues(
                [
                    { bindingName: "QUEUE_JOBS", exportName: "jobs", filePath: "queues", mode: "push", name: "jobs", tuning: {} },
                    { bindingName: "QUEUE_MAIL", exportName: "mail", filePath: "queues", mode: "push", name: "mail", tuning: {} },
                ],
                [
                    { binding: "QUEUE_JOBS", queue: "jobs" },
                    { binding: "QUEUE_JOBS", queue: "jobs-preview" },
                    // A rename onto another declared queue's name never shadows it.
                    { binding: "QUEUE_JOBS", queue: "mail" },
                    { binding: "QUEUE_OTHER", queue: "other-preview" },
                ],
            );

            expect(registry).toContain('    "jobs-preview": { binding: "QUEUE_JOBS", definition: jobs, exportName: "jobs" },');
            expect(registry).toContain('    "mail": { binding: "QUEUE_MAIL", definition: mail, exportName: "mail" },');
            expect(registry).not.toContain("other-preview");
        });

        it("reports an alias onto a declared name and one alias claimed for two queues, keeping the first route", () => {
            expect.assertions(3);

            const queues = [
                { bindingName: "QUEUE_JOBS", exportName: "jobs", filePath: "queues", mode: "push", name: "jobs", tuning: {} },
                { bindingName: "QUEUE_MAIL", exportName: "mail", filePath: "queues", mode: "push", name: "mail", tuning: {} },
            ] as const;
            const producers = [
                { binding: "QUEUE_JOBS", env: "preview", queue: "mail" },
                { binding: "QUEUE_JOBS", env: "staging", queue: "shared" },
                { binding: "QUEUE_MAIL", env: "preview", queue: "shared" },
                // The same queue under the same alias in a second scope is not a conflict.
                { binding: "QUEUE_JOBS", env: "qa", queue: "shared" },
            ];

            expect(queueAliasFindings(queues, producers).map((finding) => finding.detail)).toStrictEqual([
                'env.preview maps `QUEUE_JOBS` to "mail", the declared name of queue `mail` — batches for "mail" go to `mail`, never `jobs`.',
                '"shared" is aliased to `jobs` by env.staging and to `mail` by env.preview — batches for it go to `jobs`.',
            ]);
            expect(queueAliasFindings(queues, producers).every((finding) => finding.name === "queue_alias_conflict" && finding.level === "WARN")).toBe(true);
            expect(emitQueues(queues, producers)).toContain('    "shared": { binding: "QUEUE_JOBS", definition: jobs, exportName: "jobs" },');
        });

        it("emits the queues studio metadata constant + override when queues are declared, and omits both otherwise", () => {
            expect.assertions(5);

            const queues = [
                {
                    bindingName: "QUEUE_EMAIL",
                    exportName: "emailQueue",
                    filePath: "queues",
                    mode: "pull" as const,
                    name: "email-queue",
                    tuning: { deadLetterQueue: "email-dlq" },
                },
            ];
            const shard = emitShard({ queues, schema: { tables: [], vectorIndexes: [] } });

            expect(shard).toContain(") as QueuesResult;");
            expect(shard).toContain("protected override queuesMetadata(): QueuesResult {");
            expect(emittedJsonData(shard, "LUNORA_QUEUES_INFO")).toHaveProperty(["queues", 0, "mode"], "pull");
            expect(emittedJsonData(shard, "LUNORA_QUEUES_INFO")).toHaveProperty(["queues", 0, "deadLetterQueue"], "email-dlq");

            // A queue-free app stays byte-identical: no metadata constant/override.
            expect(emitShard({ schema: { tables: [], vectorIndexes: [] } })).not.toContain("LUNORA_QUEUES_INFO");
        });

        it("binds every table facade through the shard ctx-db (which routes `.global()` ops to D1)", () => {
            expect.assertions(11);

            const schema: SchemaIR = {
                tables: [
                    {
                        indexes: [],
                        name: "messages",
                        rankIndexes: [],
                        relations: [],
                        searchIndexes: [],
                        shape: { text: { kind: "string" } },
                        shardMode: { field: "channelId", kind: "shardBy" },
                        vectorIndexes: [],
                    },
                    {
                        indexes: [],
                        name: "users",
                        rankIndexes: [],
                        relations: [],
                        searchIndexes: [],
                        shape: { email: { kind: "string" } },
                        shardMode: "global",
                        vectorIndexes: [],
                    },
                ],
                vectorIndexes: [],
            };

            const output = emitShard({ schema });

            // The D1 config thunk + fallback stub appear only because a `.global()` table exists.
            // The request type declares the Sessions-API bookmark pair the DO actually
            // passes, so a direct `createShardDO({ d1 })` can read them under types.
            expect(output).toContain(
                "d1?: (env: Record<string, unknown>, request?: { bookmark?: string; cdc?: boolean; cdcRetentionMs?: number; identity?: Record<string, unknown> | undefined; onBookmark?: (bookmark: string | undefined) => void; onWrite?: (table: string, settledLate?: boolean) => void; shardKey?: string; userId?: string | undefined }) => DatabaseWriterLike | undefined;",
            );
            expect(output).toContain("const globalDbStub: DatabaseWriterLike");
            expect(output).toContain("const globalDb: DatabaseWriterLike = config.d1?.(env, globalRequest) ?? globalDbStub;");
            // A refresh re-run reads at the bookmark of the writes that scheduled it, and the writer
            // reports every row it stores (a trigger's included) with the bookmark that write left.
            expect(output).toContain("const bookmark = options.readBookmark ?? this.getInboundBookmark();");
            expect(output).toContain(
                "onWrite: (table: string, settledLate?: boolean) => { if (settledLate === true) { this.recordLateGlobalWrite(table); } else { this.recordGlobalWrite(table, writeBookmark, globalWriteSession); } },",
            );

            // `globalDb` is passed into the shard ctx-db so the generic
            // `ctx.db.insert("<global>", …)`/`query`/… methods route to D1 (not just
            // the property-style `ctx.db.<global>` facade).
            expect(output).toContain("\n                globalDb: createGlobalDatabaseRouter(schema as unknown as SchemaLike, { default: globalDb }),");

            // Every table — shard-local AND `.global()` — binds its facade through
            // `db` (the shard ctx-db). `createShardCtxDb` routes global ops to the
            // D1 `globalDb` internally while still firing the read-dependency /
            // change-broadcast hooks that drive live subscriptions; binding a global
            // facade straight to `globalDb` would skip those.
            expect(output).toContain('const LUNORA_TABLE_FACADES = tableFacadeDescriptors(["messages", "users"]);');
            expect(output).toContain("installTableFacades(db, LUNORA_TABLE_FACADES);");

            // Reverse cross-backend relations: the `runRelationFanoutRead` override
            // is emitted only when a `.global()` table exists (a reverse relation
            // needs a global parent). It builds the schema-aware ctx-db and delegates
            // to the canonical `@lunora/do` `serveRelationFanout` helper (a one-line
            // body — the guards + read/count dispatch live in that helper, not here).
            expect(output).toContain("protected override async runRelationFanoutRead(functionPath: string, args: Record<string, unknown>): Promise<unknown>");
            expect(output).toContain('serveRelationFanout, ShardDO as ShardDOBase } from "@lunora/do";');
            expect(output).toContain("return serveRelationFanout(schema as unknown as SchemaLike, db, functionPath, args);");
        });

        it("omits the D1 facade plumbing when no table is `.global()`", () => {
            expect.assertions(4);

            const schema: SchemaIR = {
                tables: [
                    {
                        indexes: [],
                        name: "messages",
                        rankIndexes: [],
                        relations: [],
                        searchIndexes: [],
                        shape: { text: { kind: "string" } },
                        shardMode: "root",
                        vectorIndexes: [],
                    },
                ],
                vectorIndexes: [],
            };

            const output = emitShard({ schema });

            expect(output).not.toContain("globalDbStub");
            expect(output).not.toContain("config.d1");
            expect(output).not.toContain("d1?:");
            expect(output).toContain('const LUNORA_TABLE_FACADES = tableFacadeDescriptors(["messages"]);');
        });

        it("hoists the scheduler and threads it into createShardCtxDb for triggers", () => {
            expect.assertions(3);

            const schema: SchemaIR = {
                tables: [
                    {
                        indexes: [],
                        name: "messages",
                        rankIndexes: [],
                        relations: [],
                        searchIndexes: [],
                        shape: { text: { kind: "string" } },
                        shardMode: "root",
                        vectorIndexes: [],
                    },
                ],
                vectorIndexes: [],
            };

            const output = emitShard({ schema });

            // The scheduler is resolved for this shard, typed for the ctx-db options surface.
            expect(output).toContain("SchedulerLike");
            expect(output).toContain("(config.scheduler?.(env, this.schedulerShardKey()) ?? schedulerStub) as SchedulerLike");

            // It is passed into the ORM writer (so DO triggers get ctx.scheduler) and reused on ctx via shorthand.
            // Sliced to the call's own closing `});` rather than a fixed byte window:
            // a comment added inside the options object pushed `scheduler,` past the
            // old 400-char cutoff and failed this test for a reason unrelated to what
            // it checks.
            const writerStart = output.indexOf("createShardCtxDb({");
            const databaseOptions = output.slice(writerStart, output.indexOf("});", writerStart));

            expect(databaseOptions).toContain("scheduler,");
        });
    });

    describe("emitServer", () => {
        it("re-exports the builders without importing any user function module", () => {
            expect.assertions(5);

            const output = emitServer();

            // server.ts is the file user code imports for `v`/`query`/`mutation`.
            // It must never import the user function modules — otherwise the
            // module-init cycle that crashes dev (`v` reads as undefined) returns.
            expect(output).not.toContain("import * as lunora_");
            expect(output).not.toContain("LUNORA_FUNCTIONS");
            expect(output).toContain("export const v = vBase as unknown as");
            expect(output).toContain("export const mutation = lunoraBuilders.mutation as unknown as");
            // The facade import now pulls the schema MAPS (the facade types are
            // defined here, not imported — they moved out of dataModel.ts).
            expect(output).toContain(
                'import type { DataModel, Doc, GeoIndexNamesByTable, Id as IdOfTable, IndexNamesByTable, Insert, InsertModel, RankIndexNamesByTable, Relations, SearchIndexNamesByTable, TableName } from "./dataModel.js";',
            );
        });
    });

    describe("emitFunctions", () => {
        const makeFunction = (exportName: string, overrides: Partial<FunctionIR> = {}): FunctionIR => {
            return {
                args: {},
                exportName,
                filePath: "posts",
                kind: "query",
                returnType: "unknown",
                ...overrides,
            };
        };

        it("imports ctx types from server.js as type-only (no runtime cycle)", () => {
            expect.assertions(2);

            const output = emitFunctions({ functions: [makeFunction("ping")] });

            // functions.ts imports the user modules, so its edge back to server.ts
            // must be type-only — otherwise the two form a runtime cycle again.
            expect(output).toContain('import type { ActionCtx, MutationCtx, QueryCtx } from "./server.js";');
            expect(output).toContain('import * as lunora_posts_0 from "../posts.js";');
        });

        it("renders the caller arg as optional only when the function takes none", () => {
            expect.assertions(2);

            const output = emitFunctions({ functions: [makeFunction("ping"), makeFunction("get", { args: { id: { kind: "id", tableName: "posts" } } })] });

            expect(output).toContain("ping: (args?: {}) => Promise<unknown>;");
            expect(output).toContain('get: (args: { id: Id<"posts"> }) => Promise<unknown>;');
        });

        it("threads a function's concrete return type through the caller", () => {
            expect.assertions(2);

            const output = emitFunctions({ functions: [makeFunction("count", { returnType: "number" })] });

            expect(output).toContain("count: (args?: {}) => Promise<number>;");
            expect(output).toContain('count: (args) => callRegistered(context, "posts:count", args),');
        });

        it("emits an empty caller (and no unused locals) when there are no functions", () => {
            expect.assertions(4);

            const output = emitFunctions({ functions: [] });

            // No functions ⇒ no `callRegistered` helper and the `context` parameter
            // is prefixed so it never trips noUnusedParameters in a real project.
            expect(output).toContain("export interface Caller {}");
            expect(output).toContain("export const createCaller = (_context: CallerCtx): Caller => ({});");
            expect(output).not.toContain("const callRegistered");

            // Nothing references Doc/Id, so the dataModel import is omitted entirely.
            expect(output).not.toContain("./dataModel.js");
        });
    });

    describe("timestamp/date column kinds", () => {
        const schema: SchemaIR = {
            tables: [
                {
                    indexes: [],
                    name: "events",
                    rankIndexes: [],
                    relations: [],
                    searchIndexes: [],
                    shape: { at: { kind: "timestamp" }, due: { kind: "date" } },
                    shardMode: "root",
                    vectorIndexes: [],
                },
            ],
            vectorIndexes: [],
        };

        it("renders timestamp/date as epoch-millisecond numbers in dataModel.ts", () => {
            expect.assertions(2);

            const output = emitDataModel(schema);

            expect(output).toContain("at: number;");
            expect(output).toContain("due: number;");
        });

        it("maps timestamp/date to integer drizzle columns", () => {
            expect.assertions(2);

            const { shard } = emitDrizzleSchema(schema);

            expect(shard).toContain('at: integer("at").notNull()');
            expect(shard).toContain('due: integer("due").notNull()');
        });
    });

    describe("vector index names", () => {
        const vectorSchema: SchemaIR = {
            tables: [
                {
                    indexes: [],
                    name: "docs",
                    rankIndexes: [],
                    relations: [],
                    searchIndexes: [],
                    shape: { body: { kind: "string" } },
                    shardMode: "root",
                    vectorIndexes: [],
                },
            ],
            vectorIndexes: [{ dimensions: 768, field: "body", metric: "cosine", name: "docs-body", table: "docs" }],
        };

        it("narrows ctx.vectors to the declared index names", () => {
            expect.assertions(3);

            const output = emitServer({ schema: vectorSchema });

            // A typo'd index name should be a compile error, not a runtime
            // "unknown index" throw from the binding facade.
            expect(output).toContain("readonly vectors: VectorSearch<VectorIndexName>;");
            expect(output).toContain("readonly vectors: VectorSearchReader<VectorIndexName>;");
            expect(output).toContain('import type { VectorIndexName } from "./dataModel.js";');
        });

        it("leaves ctx.vectors alone when the schema declares no vector index", () => {
            expect.assertions(1);

            const output = emitServer({ schema: { tables: [], vectorIndexes: [] } });

            expect(output).not.toContain("VectorSearch<VectorIndexName>");
        });
    });

    describe("search indexes on `.global()` tables", () => {
        const globalSearchSchema: SchemaIR = {
            tables: [
                {
                    indexes: [],
                    name: "articles",
                    rankIndexes: [],
                    relations: [],
                    searchIndexes: [{ field: "body", filterFields: ["topic"], name: "by_body" }],
                    shape: { body: { kind: "string" }, topic: { kind: "string" } },
                    shardMode: "global",
                    vectorIndexes: [],
                },
            ],
            vectorIndexes: [],
        };

        it("emits the index name so `.withSearchIndex()` is callable on a global table", () => {
            expect.assertions(2);

            const output = emitDataModel(globalSearchSchema);
            const block = /export interface SearchIndexNamesByTable \{(?<body>[^}]*)\}/u.exec(output)?.groups?.["body"];

            // `.global()` tables run the same search surface as sharded ones —
            // the D1 / Hyperdrive reader implements `.withSearchIndex()`, so the
            // name union must not collapse to `never` (which would type the call
            // as uncallable). Other unions (rank/geo/vector) still say `never`
            // for this table, so the assertion reads the search block alone.
            expect(block).toContain('articles: "by_body";');
            expect(block).not.toContain("articles: never;");
        });
    });

    describe("batteries-included sandbox", () => {
        const sandboxFixtureRoot = join(here, "fixtures", "agent-sandbox");
        let sandboxWorkdir: string;

        beforeEach(() => {
            sandboxWorkdir = mkdtempSync(join(tmpdir(), "lunora-sandbox-codegen-"));
            cpSync(join(sandboxFixtureRoot, "lunora"), join(sandboxWorkdir, "lunora"), { recursive: true });
        });

        afterEach(() => {
            rmSync(sandboxWorkdir, { force: true, recursive: true });
        });

        it("auto-registers the internal sandbox:invoke dispatcher when a sandbox tool is imported", () => {
            expect.assertions(3);

            const { functions } = runCodegen({ lint: false, projectRoot: sandboxWorkdir, wranglerQueueProducers: [] }).generated;

            expect(functions).toContain('import { sandboxComponent } from "@lunora/agent/component";');
            expect(functions).toContain("const lunoraSandbox = sandboxComponent();");
            expect(functions).toContain('"sandbox:invoke": lunoraSandbox.invoke as unknown as RegisteredLunoraFunction,');
        });

        it("wires ctx.browser onto the ActionCtx because browserTool drives the headless browser", () => {
            expect.assertions(1);

            const { server } = runCodegen({ lint: false, projectRoot: sandboxWorkdir, wranglerQueueProducers: [] }).generated;

            expect(ctxInterface(server, "ActionCtx")).toContain("browser");
        });

        it("does not register the sandbox dispatcher for a project without a sandbox tool", () => {
            expect.assertions(1);

            // The `simple` fixture imports no sandbox tool — its output must stay clean.
            const { functions } = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] }).generated;

            expect(functions).not.toContain("sandbox:invoke");
        });
    });
});
