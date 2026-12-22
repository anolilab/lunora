import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { runAdvisor, scoreAdvisor } from "@lunora/advisor";
import { Project } from "ts-morph";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { formatAdvisories, lintSchema, toAdvisorContext } from "../src/advisor";
import { errorAdvisoryNames } from "../src/blocking";
import discoverSchema from "../src/discover/schema";
import { runCodegen } from "../src/index";
import type { FindReadIR, QueryReadIR } from "../src/ir";
import emittedAdvisories from "./emitted-advisories";

/** Build a `SchemaIR` from in-memory schema source (no disk). */
const irFrom = (schemaSource: string) => {
    const project = new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: true });
    const schemaPath = "/virtual/lunora/schema.ts";

    project.createSourceFile(schemaPath, schemaSource);

    return discoverSchema(project, schemaPath);
};

const UNINDEXED = `
    import { defineSchema, defineTable, v } from "@lunora/server";

    export const schema = defineSchema({
        users: defineTable({ name: v.string() }),
        posts: defineTable({ authorId: v.id("users"), title: v.string() }).relations((r) => ({
            author: r.one("users", { field: "authorId" }),
        })),
    });
`;

const INDEXED = `
    import { defineSchema, defineTable, v } from "@lunora/server";

    export const schema = defineSchema({
        users: defineTable({ name: v.string() }),
        posts: defineTable({ authorId: v.id("users"), title: v.string() })
            .index("byAuthorId", ["authorId"])
            .relations((r) => ({ author: r.one("users", { field: "authorId" }) })),
    });
`;

describe("lintSchema (codegen → advisor)", () => {
    it("flags an unindexed `one`-relation FK from the discovered IR", () => {
        expect.assertions(3);

        const findings = lintSchema({ schema: irFrom(UNINDEXED) });

        expect(findings).toHaveLength(1);
        expect(findings[0]?.name).toBe("unindexed_foreign_key");
        expect(findings[0]?.metadata).toMatchObject({ fkColumn: "authorId", table: "posts" });
    });

    it("passes once the FK column leads an index", () => {
        expect.assertions(1);

        expect(lintSchema({ schema: irFrom(INDEXED) })).toHaveLength(0);
    });

    it("treats omitted reads as unknown, so a prefix index that may be read in order is kept", () => {
        expect.assertions(4);

        const schema = irFrom(`
            import { defineSchema, defineTable, v } from "@lunora/server";

            export const schema = defineSchema({
                feedback: defineTable({ status: v.string(), upvoteCount: v.number() })
                    .index("by_status", ["status"])
                    .index("by_status_upvotes", ["status", "upvoteCount"]),
            });
        `);
        const names = (queries?: QueryReadIR[], findReads?: FindReadIR[]) => lintSchema({ findReads, queries, schema }).map((finding) => finding.name);

        expect(names()).not.toContain("duplicate_index");
        expect(names([])).not.toContain("duplicate_index");
        expect(names([], [])).toContain("duplicate_index");
        // `findMany({ where: { status } })` walks `by_status` in creation order.
        expect(names([], [{ creationOrdered: true, file: "feedback", line: 1, pinned: ["status"], table: "feedback" }])).not.toContain("duplicate_index");
    });

    /**
     * The `commitOrdered` flag has to survive the IR → advisor hop, or
     * `commit_ordered_hard_delete` silently never fires: an absent flag is read
     * as "not opted in", so the lint would pass on every table forever with
     * nothing anywhere reporting that the feeder dropped it.
     */
    it("carries `.commitOrdered()` through to the advisor and flags the missing tombstone", () => {
        expect.assertions(2);

        const findings = lintSchema({
            schema: irFrom(`
                import { defineSchema, defineTable, v } from "@lunora/server";

                export const schema = defineSchema({
                    orders: defineTable({ status: v.string() }).commitOrdered(),
                });
            `),
        });

        expect(findings.map((finding) => finding.name)).toContain("commit_ordered_hard_delete");
        expect(findings.find((finding) => finding.name === "commit_ordered_hard_delete")?.metadata).toMatchObject({ table: "orders" });
    });

    it("stops flagging once the commit-ordered table also soft-deletes", () => {
        expect.assertions(1);

        const findings = lintSchema({
            schema: irFrom(`
                import { defineSchema, defineTable, v } from "@lunora/server";

                export const schema = defineSchema({
                    orders: defineTable({ status: v.string() }).commitOrdered().softDelete(),
                });
            `),
        });

        expect(findings.map((finding) => finding.name)).not.toContain("commit_ordered_hard_delete");
    });
});

describe("formatAdvisories", () => {
    it("returns an empty string when there are no findings", () => {
        expect.assertions(1);

        expect(formatAdvisories([])).toBe("");
    });

    it("renders a summary header plus one line per finding", () => {
        expect.assertions(2);

        const out = formatAdvisories(lintSchema({ schema: irFrom(UNINDEXED) }));

        expect(out).toContain("@lunora/codegen: 1 schema advisor finding");
        expect(out).toContain("[INFO] unindexed_foreign_key:");
    });
});

describe("runCodegen lint integration", () => {
    let workdir: string;

    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-advisor-"));
        mkdirSync(join(workdir, "lunora"), { recursive: true });
        writeFileSync(join(workdir, "lunora", "schema.ts"), UNINDEXED, "utf8");
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    it("returns advisories in the result (codegen does not print them)", () => {
        expect.assertions(2);

        const names = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).advisories.map((advisory) => advisory.name);

        // The FK lint fires on the schema; the write feeder also flags `posts`
        // (no `ctx.db.insert("posts", …)` in the fixture functions).
        expect(names).toContain("unindexed_foreign_key");
        expect(names).toContain("table_without_insert");
    });

    it("respects `lint: false` — no findings", () => {
        expect.assertions(1);

        expect(runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] }).advisories).toHaveLength(0);
    });

    it("still computes advisories on a dry run", () => {
        expect.assertions(1);

        expect(runCodegen({ dryRun: true, projectRoot: workdir, wranglerQueueProducers: [] }).advisories.map((advisory) => advisory.name)).toContain(
            "unindexed_foreign_key",
        );
    });

    it("flags a filter-without-index read discovered in a function body", () => {
        expect.assertions(2);

        // A query function that filters `posts` without narrowing by an index.
        writeFileSync(
            join(workdir, "lunora", "posts.ts"),
            `import { query } from "@lunora/server";\nexport const list = query({ args: {}, handler: (ctx) => ctx.db.query("posts").filter((row) => row.published).collect() });\n`,
            "utf8",
        );

        const names = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).advisories.map((advisory) => advisory.name);

        expect(names).toContain("filter_without_index");
        expect(names).toContain("unindexed_foreign_key");
    });

    it("flags a masked table whose indexes a mask() indexFields override does not declare, from the discovered mask() call", () => {
        expect.assertions(2);

        writeFileSync(
            join(workdir, "lunora", "schema.ts"),
            `
            import { defineSchema, defineTable, v } from "@lunora/server";

            export const schema = defineSchema({
                logs: defineTable({ message: v.string() }),
                users: defineTable({ dept: v.string(), ssn: v.string() }).index("by_dept", ["dept"]).index("by_ssn", ["ssn"]),
            });
        `,
            "utf8",
        );
        writeFileSync(
            join(workdir, "lunora", "masked.ts"),
            `
            import { indexFieldsFromSchema, mask, query } from "@lunora/server";
            import { schema } from "./schema";

            export const noMap = query.use(mask({ users: { ssn: "redact" } })).query(async ({ ctx }) => ctx.db.findMany("users"));
            export const partialMap = query
                .use(mask({ users: { ssn: "redact" } }, { indexFields: { users: { index: { by_dept: ["dept"] } } } }))
                .query(async ({ ctx }) => ctx.db.findMany("users"));
            export const fullMap = query
                .use(mask({ users: { ssn: "redact" } }, { indexFields: indexFieldsFromSchema(schema) }))
                .query(async ({ ctx }) => ctx.db.findMany("users"));
            export const noIndexes = query.use(mask({ logs: { message: "redact" } })).query(async ({ ctx }) => ctx.db.findMany("logs"));
        `,
            "utf8",
        );

        const findings = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).advisories.filter(
            (advisory) => advisory.name === "mask_index_fields_undeclared",
        );

        expect(findings.map((finding) => String(finding.metadata?.exportName)).toSorted((x, y) => x.localeCompare(y))).toStrictEqual(["partialMap"]);
        expect(findings.map((finding) => String(finding.metadata?.undeclaredIndexes)).toSorted((x, y) => x.localeCompare(y))).toStrictEqual(["by_ssn"]);
    });

    it.each([
        [
            "a batch loop reaches a function that re-enqueues to the same queue",
            "for (const message of batch.messages) {",
            "await message.run(internal.mail.requeue, { to: message.body.to });",
            true,
        ],
        [
            "the re-enqueue sits behind an if",
            "for (const message of batch.messages) {",
            'if (message.body.to !== "") { await message.run(internal.mail.requeue, { to: message.body.to }); }',
            false,
        ],
    ])("flags a queue cycle only when nothing stops it (%s)", (_label, loopOpen, hop, flagged) => {
        expect.assertions(1);

        // `emailQueue` runs `mail.requeue` for each message it receives; `requeue` sends back to `emailQueue`.
        writeFileSync(
            join(workdir, "lunora", "queues.ts"),
            `import { defineQueue } from "@lunora/queue";
import { internal } from "./_generated/api.js";

export const emailQueue = defineQueue<{ to: string }>({
    handler: async (ctx, batch) => {
        ${loopOpen}
            ${hop}
            message.ack();
        }
    },
});
`,
            "utf8",
        );
        writeFileSync(
            join(workdir, "lunora", "mail.ts"),
            `import { internalMutation } from "./_generated/server.js";

export const requeue = internalMutation.mutation(async ({ ctx }) => {
    await ctx.queues.emailQueue.send({ to: "a@example.com" });
});
`,
            "utf8",
        );

        const findings = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).advisories.filter(
            (advisory) => advisory.name === "queue_dispatch_cycle",
        );

        expect(findings.map((finding) => finding.cacheKey)).toStrictEqual(flagged ? ["queue_dispatch_cycle:mail:requeue,queue:emailQueue"] : []);
    });

    it("flags a count on a table with no aggregate index, and not one an inline aggregate index covers", () => {
        expect.assertions(2);

        writeFileSync(
            join(workdir, "lunora", "schema.ts"),
            `import { defineSchema, defineTable, v } from "@lunora/server";

export default defineSchema({
    jobs: defineTable({ state: v.string() }).aggregateIndex("byState", { by: ["state"] }),
    posts: defineTable({ title: v.string() }),
});
`,
            "utf8",
        );
        writeFileSync(
            join(workdir, "lunora", "tally.ts"),
            `import { internalMutation } from "./_generated/server.js";

export const tally = internalMutation.mutation(async ({ ctx }) => {
    await ctx.db.jobs.count({ state: "open" });
    await ctx.db.posts.count();
});
`,
            "utf8",
        );

        const findings = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).advisories.filter(
            (advisory) => advisory.name === "count_without_index",
        );

        // `jobs` is counter-backed by its inline aggregate index; `posts` is a COUNT(*) scan on line 5.
        expect(findings.map((finding) => finding.cacheKey)).toStrictEqual(["count_without_index:tally:5:posts"]);
        expect(findings[0]?.level).toBe("WARN");
    });

    it("clears a count whose where leads with an indexed field, and flags the uncovered and bare counts", () => {
        expect.assertions(1);

        writeFileSync(
            join(workdir, "lunora", "schema.ts"),
            `import { defineSchema, defineTable, v } from "@lunora/server";

export default defineSchema({
    posts: defineTable({ status: v.string(), title: v.string() }).index("by_status", ["status"]),
});
`,
            "utf8",
        );
        writeFileSync(
            join(workdir, "lunora", "tally.ts"),
            `import { internalMutation } from "./_generated/server.js";

export const tally = internalMutation.mutation(async ({ ctx }) => {
    await ctx.db.posts.count({ status: "open" });
    await ctx.db.posts.count({ title: "x" });
    await ctx.db.count("posts", { status: "open", title: "x" });
    await ctx.db.posts.count();
});
`,
            "utf8",
        );

        const findings = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).advisories.filter(
            (advisory) => advisory.name === "count_without_index",
        );

        // Line 4 is a range scan over `by_status`, and so is line 6, whose where leads with `status`.
        // Line 5 tests only `title`, which no index leads with, and line 7 is a bare count.
        expect(findings.map((finding) => finding.cacheKey)).toStrictEqual(["count_without_index:tally:5:posts", "count_without_index:tally:7:posts"]);
    });

    it("flags a container whose sleepAfter outlasts an hour, read from the declaration", () => {
        expect.assertions(2);

        writeFileSync(
            join(workdir, "lunora", "containers.ts"),
            `import { defineContainer } from "@lunora/container";\nexport const transcoder = defineContainer({ image: { registry: "docker.io/acme/transcoder:1" }, sleepAfter: "2h" });\nexport const resizer = defineContainer({ image: { registry: "docker.io/acme/resizer:1" }, sleepAfter: "2h", hardTimeout: "30m" });\n`,
            "utf8",
        );

        const findings = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).advisories.filter(
            (advisory) => advisory.name === "container_long_sleep_after",
        );

        // `resizer` is capped by its 30 minute hardTimeout, so only `transcoder` is flagged.
        expect(findings.map((finding) => finding.cacheKey)).toStrictEqual(["container_long_sleep_after:transcoder"]);
        expect(findings[0]?.level).toBe("WARN");
    });

    it("emits the advisories into the generated shard for the getAdvisories RPC", () => {
        expect.assertions(3);

        const { shard } = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).generated;

        // The generated subclass overrides `advisories()` with the baked list,
        // so the DO's `getAdvisories` admin RPC can serve them to the studio.
        expect(shard).toContain("const LUNORA_ADVISORY_ROWS = ");
        expect(shard).toContain("protected override advisories(): AdvisoryFinding[]");
        expect((emittedAdvisories(shard) as { name: string }[]).map((advisory) => advisory.name)).toContain("unindexed_foreign_key");
    });

    it("replaces an earlier roster with the disabled marker under `lint: false`", () => {
        expect.assertions(3);

        runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

        const sidecar = join(workdir, "lunora", "_generated", "advisor-procedures.json");
        const written = readFileSync(sidecar, "utf8");

        expect(written).toContain('"procedures"');

        // A roster kept from the earlier run would no longer match this run's (empty) advisories.
        runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

        expect(JSON.parse(readFileSync(sidecar, "utf8"))).toStrictEqual({ analysis: "disabled", procedures: [] });

        runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

        expect(readFileSync(sidecar, "utf8")).toBe(written);
    });

    it("emits an empty advisory list under `lint: false`", () => {
        expect.assertions(1);

        expect(emittedAdvisories(runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] }).generated.shard)).toStrictEqual([]);
    });

    it("flags replication shapes targeting an unknown table and a `.global()` table (full discover → lint path)", () => {
        expect.assertions(4);

        // A schema with a sharded `messages` (poke-live) and a global `users` (D1 tier).
        writeFileSync(
            join(workdir, "lunora", "schema.ts"),
            `import { defineSchema, defineTable, v } from "@lunora/server";
export const schema = defineSchema({
    messages: defineTable({ text: v.string() }).shardBy("text"),
    users: defineTable({ email: v.string() }).global(),
});
`,
            "utf8",
        );
        // One shape over the global table (poll-tier WARN) and one over a typo'd table (unknown ERROR).
        writeFileSync(
            join(workdir, "lunora", "shapes.ts"),
            `import { defineShape } from "@lunora/server";
export const allUsers = defineShape({ table: "users", where: () => ({}) });
export const ghost = defineShape({ table: "mesages", where: () => ({}) });
`,
            "utf8",
        );

        const findings = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).advisories;
        const byName = (name: string) => findings.filter((finding) => finding.name === name);

        expect(byName("shape_targets_global_table")).toHaveLength(1);
        expect(byName("shape_targets_global_table")[0]?.metadata).toMatchObject({ exportName: "allUsers", table: "users" });
        expect(byName("shape_unknown_table")).toHaveLength(1);
        expect(byName("shape_unknown_table")[0]?.metadata).toMatchObject({ exportName: "ghost", table: "mesages" });
    });

    describe("advisor.minSeverity in lunora.config", () => {
        /** One INFO (the fixture's unindexed FK), one WARN and one ERROR (the two shapes). */
        const seedAllLevels = (config?: string): void => {
            writeFileSync(
                join(workdir, "lunora", "shapes.ts"),
                `import { defineShape } from "@lunora/server";
export const allUsers = defineShape({ table: "users", where: () => ({}) });
export const ghost = defineShape({ table: "mesages", where: () => ({}) });
`,
                "utf8",
            );
            writeFileSync(
                join(workdir, "lunora", "schema.ts"),
                `import { defineSchema, defineTable, v } from "@lunora/server";
export const schema = defineSchema({
    users: defineTable({ email: v.string() }).global(),
    posts: defineTable({ authorId: v.id("users") }),
});
`,
                "utf8",
            );

            if (config !== undefined) {
                writeFileSync(join(workdir, "lunora.config.ts"), config, "utf8");
            }
        };

        const levels = (findings: ReadonlyArray<{ level: string }>): Record<string, number> => {
            const counts: Record<string, number> = {};

            for (const { level } of findings) {
                counts[level] = (counts[level] ?? 0) + 1;
            }

            return counts;
        };

        it('drops INFO from the result and the generated shard with "warn", and keeps every ERROR', () => {
            expect.assertions(4);

            seedAllLevels();

            const unfiltered = runCodegen({ dryRun: true, projectRoot: workdir, wranglerQueueProducers: [] }).advisories;

            writeFileSync(join(workdir, "lunora.config.ts"), `export default { advisor: { minSeverity: "warn" } };\n`, "utf8");

            const { advisories, generated } = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });
            const emitted = emittedAdvisories(generated.shard) as { level: string; name: string }[];

            expect(levels(unfiltered)["INFO"]).toBeGreaterThan(0);
            // COUNTS: every WARN and ERROR survives, no INFO does, in both channels.
            expect(levels(advisories)).toStrictEqual({ ERROR: levels(unfiltered)["ERROR"], WARN: levels(unfiltered)["WARN"] });
            expect(levels(emitted)).toStrictEqual(levels(advisories));
            expect(advisories.map((advisory) => advisory.name)).toContain("shape_unknown_table");
        });

        it('keeps only ERRORs with "error", so the codegen gate still fires', () => {
            expect.assertions(2);

            seedAllLevels(`const advisor = { minSeverity: "error" } as const;\nexport default { advisor };\n`);

            const { advisories } = runCodegen({ dryRun: true, projectRoot: workdir, wranglerQueueProducers: [] });

            expect(Object.keys(levels(advisories))).toStrictEqual(["ERROR"]);
            expect(errorAdvisoryNames(advisories)).toContain("shape_unknown_table");
        });

        it.each([
            ["an unknown level", `export default { advisor: { minSeverity: "loud" } };\n`, '"loud"'],
            ["a computed value", `const level = ["warn"][0];\nexport default { advisor: { minSeverity: level } };\n`, "not a string literal"],
            // Each of these can make the effective floor differ from any literal
            // the parser could read, and a wrong floor hides findings.
            ["a top-level spread", `const base = {};\nexport default { ...base, advisor: { minSeverity: "error" } };\n`, "not a string literal"],
            [
                "a spread after the literal",
                `const overrides = {};\nexport default { advisor: { minSeverity: "error", ...overrides } };\n`,
                "not a string literal",
            ],
            ["a computed key", `const key = "minSeverity";\nexport default { advisor: { [key]: "error" } };\n`, "not a string literal"],
        ])("reports %s and filters nothing", (_label, config, detail) => {
            expect.assertions(3);

            seedAllLevels();

            const unfiltered = runCodegen({ dryRun: true, projectRoot: workdir, wranglerQueueProducers: [] }).advisories;

            writeFileSync(join(workdir, "lunora.config.ts"), config, "utf8");

            const { advisories } = runCodegen({ dryRun: true, projectRoot: workdir, wranglerQueueProducers: [] });
            const invalid = advisories.filter((advisory) => advisory.name === "advisor_min_severity_invalid");

            // A spread also makes `accept` unreadable, which reports its own warning; only the floor's is asserted here.
            expect(advisories.filter((advisory) => advisory.name !== "advisor_accept_invalid")).toHaveLength(unfiltered.length + 1);
            expect(invalid).toHaveLength(1);
            expect(invalid[0]?.detail).toContain(detail);
        });

        // `advisor.accept` demotes a reviewed finding to INFO, matched exactly by rule, file and export.
        it("demotes the one ERROR an accept entry names to INFO, with its reason, and lets the gate pass", () => {
            expect.assertions(4);

            seedAllLevels();

            const before = runCodegen({ dryRun: true, projectRoot: workdir, wranglerQueueProducers: [] }).advisories;

            writeFileSync(
                join(workdir, "lunora.config.ts"),
                `export default { advisor: { accept: [{ rule: "shape_unknown_table", file: "lunora/shapes.ts", exportName: "ghost", level: "error", reason: "reviewed fixture" }] } };\n`,
                "utf8",
            );

            const { advisories } = runCodegen({ dryRun: true, projectRoot: workdir, wranglerQueueProducers: [] });
            const accepted = advisories.find((advisory) => advisory.name === "shape_unknown_table");

            expect(levels(advisories)["ERROR"] ?? 0).toBe((levels(before)["ERROR"] ?? 0) - 1);
            expect(accepted?.level).toBe("INFO");
            expect(accepted?.detail).toContain("Accepted: reviewed fixture.");
            expect(advisories.filter((advisory) => advisory.name === "advisor_accept_unused")).toHaveLength(0);
        });

        it("reads an entry's table and matches it against the table the finding names", () => {
            expect.assertions(2);

            seedAllLevels();

            const accept = (table: string): string =>
                `{ rule: "shape_unknown_table", file: "lunora/shapes.ts", exportName: "ghost", level: "error", reason: "reviewed fixture", table: "${table}" }`;

            writeFileSync(join(workdir, "lunora.config.ts"), `export default { advisor: { accept: [${accept("mesages")}, ${accept("users")}] } };\n`, "utf8");

            const { advisories } = runCodegen({ dryRun: true, projectRoot: workdir, wranglerQueueProducers: [] });

            expect(advisories.find((advisory) => advisory.name === "shape_unknown_table")?.level).toBe("INFO");
            expect(advisories.filter((advisory) => advisory.name === "advisor_accept_unused").map((advisory) => advisory.metadata["table"])).toStrictEqual([
                "users",
            ]);
        });

        it("warns about an accept entry that matches no finding and leaves every ERROR in place", () => {
            expect.assertions(3);

            seedAllLevels();

            const before = runCodegen({ dryRun: true, projectRoot: workdir, wranglerQueueProducers: [] }).advisories;

            // The right rule and file, but the wrong export: the ghost shape is still an ERROR.
            writeFileSync(
                join(workdir, "lunora.config.ts"),
                `export default { advisor: { accept: [{ rule: "shape_unknown_table", file: "lunora/shapes.ts", exportName: "nobody", level: "error", reason: "wrong export" }] } };\n`,
                "utf8",
            );

            const { advisories } = runCodegen({ dryRun: true, projectRoot: workdir, wranglerQueueProducers: [] });

            expect(levels(advisories)["ERROR"]).toBe(levels(before)["ERROR"]);
            expect(errorAdvisoryNames(advisories)).toContain("shape_unknown_table");
            expect(advisories.filter((advisory) => advisory.name === "advisor_accept_unused")).toHaveLength(1);
        });

        it.each([
            ["an empty reason", `{ rule: "shape_unknown_table", file: "lunora/shapes.ts", exportName: "ghost", level: "error", reason: "" }`],
            ["a computed reason", `{ rule: "shape_unknown_table", file: "lunora/shapes.ts", exportName: "ghost", level: "error", reason: ["x"].join("") }`],
            ["a blank table", `{ rule: "shape_unknown_table", file: "lunora/shapes.ts", exportName: "ghost", level: "error", reason: "r", table: " " }`],
            ["a spread entry", `{ ...base }`],
        ])("ignores the whole list for %s and keeps every ERROR", (_label, entry) => {
            expect.assertions(3);

            seedAllLevels();

            const before = runCodegen({ dryRun: true, projectRoot: workdir, wranglerQueueProducers: [] }).advisories;

            writeFileSync(join(workdir, "lunora.config.ts"), `const base = {};\nexport default { advisor: { accept: [${entry}] } };\n`, "utf8");

            const { advisories } = runCodegen({ dryRun: true, projectRoot: workdir, wranglerQueueProducers: [] });

            expect(levels(advisories)["ERROR"]).toBe(levels(before)["ERROR"]);
            expect(advisories.filter((advisory) => advisory.name === "advisor_accept_invalid")).toHaveLength(1);
            expect(advisories.filter((advisory) => advisory.name === "advisor_accept_unused")).toHaveLength(0);
        });

        // An entry without a `level` means an ERROR, so an existing acceptance keeps its meaning after the level was added.
        it("accepts an ERROR for an entry without a level", () => {
            expect.assertions(2);

            seedAllLevels();

            writeFileSync(
                join(workdir, "lunora.config.ts"),
                `export default { advisor: { accept: [{ rule: "shape_unknown_table", file: "lunora/shapes.ts", exportName: "ghost", reason: "reviewed fixture" }] } };\n`,
                "utf8",
            );

            const { advisories } = runCodegen({ dryRun: true, projectRoot: workdir, wranglerQueueProducers: [] });

            expect(advisories.find((advisory) => advisory.name === "shape_unknown_table")?.level).toBe("INFO");
            expect(advisories.filter((advisory) => advisory.name === "advisor_accept_unused")).toHaveLength(0);
        });

        // A level outside the three spellings is refused at validation, so a typo never silently drops every acceptance.
        it("stops codegen on a level that is not error, warn or info", () => {
            expect.assertions(1);

            writeFileSync(
                join(workdir, "lunora.config.ts"),
                `export default { advisor: { accept: [{ rule: "shape_unknown_table", file: "lunora/shapes.ts", exportName: "ghost", level: "ERROR", reason: "x" }] } };\n`,
                "utf8",
            );

            expect(() => runCodegen({ dryRun: true, projectRoot: workdir, wranglerQueueProducers: [] })).toThrow(/must be one of/u);
        });

        // The parse refuses it before the advisor runs, so a misspelt key never reads as an entry that matched nothing.
        it("stops codegen on an unknown key in an entry", () => {
            expect.assertions(1);

            writeFileSync(
                join(workdir, "lunora.config.ts"),
                `export default { advisor: { accept: [{ rule: "shape_unknown_table", file: "lunora/shapes.ts", exportName: "ghost", level: "error", reason: "x", note: "y" }] } };\n`,
                "utf8",
            );

            expect(() => runCodegen({ dryRun: true, projectRoot: workdir, wranglerQueueProducers: [] })).toThrow(/unknown key `advisor\.accept\[0\]\.note`/u);
        });

        // A floor of "error" must not hide what the accept list did: the demoted finding and the stale warning both stay.
        it('keeps an accepted finding and a stale-accept warning when minSeverity is "error"', () => {
            expect.assertions(3);

            seedAllLevels();

            writeFileSync(
                join(workdir, "lunora.config.ts"),
                `export default { advisor: { minSeverity: "error", accept: [{ rule: "shape_unknown_table", file: "lunora/shapes.ts", exportName: "ghost", level: "error", reason: "reviewed fixture" }, { rule: "shape_unknown_table", file: "lunora/shapes.ts", exportName: "nobody", level: "error", reason: "stale" }] } };\n`,
                "utf8",
            );

            const { advisories } = runCodegen({ dryRun: true, projectRoot: workdir, wranglerQueueProducers: [] });

            expect(advisories.find((advisory) => advisory.name === "shape_unknown_table")?.level).toBe("INFO");
            expect(advisories.filter((advisory) => advisory.name === "advisor_accept_unused")).toHaveLength(1);
            expect(levels(advisories)["ERROR"] ?? 0).toBe(0);
        });

        // An unreadable minSeverity disables only the floor; a valid accept list still demotes its ERROR.
        it("still applies a valid accept list when minSeverity is not a literal", () => {
            expect.assertions(2);

            seedAllLevels();

            const before = runCodegen({ dryRun: true, projectRoot: workdir, wranglerQueueProducers: [] }).advisories;

            writeFileSync(
                join(workdir, "lunora.config.ts"),
                `const level = ["warn"][0];\nexport default { advisor: { minSeverity: level, accept: [{ rule: "shape_unknown_table", file: "lunora/shapes.ts", exportName: "ghost", level: "error", reason: "reviewed fixture" }] } };\n`,
                "utf8",
            );

            const { advisories } = runCodegen({ dryRun: true, projectRoot: workdir, wranglerQueueProducers: [] });

            expect(levels(advisories)["ERROR"] ?? 0).toBe((levels(before)["ERROR"] ?? 0) - 1);
            expect(advisories.map((advisory) => advisory.name)).toContain("advisor_min_severity_invalid");
        });
    });

    it("reads observability facts off real handler bodies", () => {
        expect.assertions(4);

        writeFileSync(
            join(workdir, "lunora", "ops.ts"),
            `import { action, mutation } from "@lunora/server";
export const quiet = mutation({ args: {}, handler: async (ctx) => { throw new Error("boom"); } });
export const loud = mutation({ args: {}, handler: async (ctx) => { ctx.log.info("did it"); } });
export const risky = action({ args: {}, handler: async (ctx) => { await ctx.fetch("https://example.com"); } });
export const careful = action({ args: {}, handler: async (ctx) => { try { await ctx.fetch("https://example.com"); } catch { /* degraded */ } } });
`,
            "utf8",
        );

        const names = new Set(
            runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).advisories.map(
                (advisory) => `${advisory.name}:${String(advisory.metadata.exportName)}`,
            ),
        );

        expect(names).toContain("error_without_catalog:quiet");
        expect(names).toContain("procedure_without_structured_event:quiet");
        expect(names).not.toContain("procedure_without_structured_event:loud");
        // `risky` has no catch; `careful` does.
        expect([...names].filter((name) => name.startsWith("action_without_error_handling:"))).toStrictEqual(["action_without_error_handling:risky"]);
    });

    it.each([
        ["prose mentioning the directive", "// Do NOT add lunora-advisor-exempt to this one."],
        ["a longer token", "// TODO(LUN-9): lunora-advisor-exempt-later once the audit lands"],
    ])("does not exempt on %s", (_label, comment) => {
        expect.assertions(1);

        writeFileSync(
            join(workdir, "lunora", "prose.ts"),
            `import { mutation } from "@lunora/server";\n${comment}\nexport const handler = mutation({ args: {}, handler: async () => {} });\n`,
            "utf8",
        );

        const rows = runCodegen({ dryRun: true, projectRoot: workdir, wranglerQueueProducers: [] }).advisorContext?.procedureProtections ?? [];

        // A false positive here silences the procedure in compareToBaseline forever.
        expect(rows.find((row) => row.exportName === "handler")?.exempt).toBe(false);
    });

    it("reads a source-level exemption directive above an export", () => {
        expect.assertions(3);

        writeFileSync(
            join(workdir, "lunora", "legacy.ts"),
            `import { mutation } from "@lunora/server";
// lunora-advisor-exempt -- legacy endpoint, removed in Q3
export const legacy = mutation({ args: {}, handler: async (ctx) => { throw new Error("boom"); } });
export const current = mutation({ args: {}, handler: async (ctx) => { throw new Error("boom"); } });
`,
            "utf8",
        );

        const context = runCodegen({ dryRun: true, projectRoot: workdir, wranglerQueueProducers: [] }).advisorContext;
        const rows = context?.procedureProtections ?? [];
        const exempted = rows.find((row) => row.exportName === "legacy");

        expect(exempted?.exempt).toBe(true);
        expect(exempted?.exemptReason).toBe("legacy endpoint, removed in Q3");
        // The directive is per-export, not per-file.
        expect(rows.find((row) => row.exportName === "current")?.exempt).toBe(false);
    });

    it('flags a `.public()` table with a PII column under `.rls("required")` (full discover → lint path)', () => {
        expect.assertions(2);

        writeFileSync(
            join(workdir, "lunora", "schema.ts"),
            `import { defineSchema, defineTable, v } from "@lunora/server";
export const schema = defineSchema({
    accounts: defineTable({ email: v.string() }).public(),
}).rls("required");
`,
            "utf8",
        );

        const findings = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).advisories;
        const finding = findings.find((advisory) => advisory.name === "public_table_rls_optout_confusion");

        expect(finding).toBeDefined();
        expect(finding?.metadata).toMatchObject({ columns: ["email"], table: "accounts" });
    });

    it("flags `.extend()` enabling allowUnauthenticatedShardAccess on an RLS-gapped schema (full discover → lint path)", () => {
        expect.assertions(2);

        // The fixture schema (UNINDEXED) never calls `.rls("required")`, so it already has an RLS gap.
        writeFileSync(
            join(workdir, "lunora", "server.ts"),
            `import { defineApp } from "@lunora/runtime";
export const app = defineApp().extend(() => ({ allowUnauthenticatedShardAccess: true })).build();
`,
            "utf8",
        );

        const findings = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] }).advisories;
        const finding = findings.find((advisory) => advisory.name === "allow_unauthenticated_shard_access_enabled");

        expect(finding).toBeDefined();
        expect(finding?.metadata).toMatchObject({ callee: "extend", file: "server" });
    });
});

describe("toAdvisorContext (codegen → advisor coverage map)", () => {
    const STAMP = "2026-07-30T00:00:00.000Z";

    /** The documented two-line call site: one context, feeding both the lint run and the score. */
    const mapOf = (source: string) => {
        const context = toAdvisorContext({ schema: irFrom(source) });

        return scoreAdvisor(context.procedureProtections ?? [], runAdvisor(context, { source: "static" }), { generatedAt: STAMP });
    };

    it("scores the same evidence lintSchema lints, penalising the unindexed schema", () => {
        expect.assertions(3);

        const unindexed = mapOf(UNINDEXED);
        const indexed = mapOf(INDEXED);

        // The FK finding names no procedure, so it lands in the project bucket.
        expect(unindexed.project.checks.some((check) => check.name === "unindexed_foreign_key")).toBe(true);
        expect(unindexed.score).toBeLessThan(indexed.score);
        expect(indexed.grade).toBe("excellent");
    });

    it("attributes a filter-without-index read to the procedure that performs it", () => {
        expect.assertions(3);

        const schemaSource = `
            import { defineSchema, defineTable, v } from "@lunora/server";
            export const schema = defineSchema({ posts: defineTable({ published: v.boolean() }) });
        `;
        const project = new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: true });

        project.createSourceFile("/virtual/lunora/schema.ts", schemaSource);

        // The read sits inside the exported `list` query, so the finding belongs on
        // that procedure's row rather than in the catch-all project bucket.
        const reads: QueryReadIR[] = [{ file: "posts", hasFilter: true, hasIndex: false, line: 2, scope: { kind: "export", name: "list" }, table: "posts" }];
        const procedures = [
            {
                analyzableBody: true,
                callsMail: false,
                emitsEvent: false,
                exempt: false,
                exemptReason: "",
                exportName: "list",
                handlesErrors: false,
                reachesOutbound: false,
                runsAiGeneration: false,
                throwsBareError: false,
                fanOut: false,
                file: "posts",
                kind: "query" as const,
                unboundedAiGeneration: false,
                usesAuthorize: false,
                usesCaptcha: false,
                usesEmailGate: false,
                usesInsertManyUnsafe: false,
                usesMask: false,
                usesRateLimit: false,
                usesRls: false,
                visibility: "public" as const,
                writesUserTable: false,
            },
        ];

        const context = toAdvisorContext({ procedureProtections: procedures, queries: reads, schema: discoverSchema(project, "/virtual/lunora/schema.ts") });
        const map = scoreAdvisor(context.procedureProtections ?? [], runAdvisor(context, { source: "static" }), { generatedAt: STAMP });
        const row = map.procedures.find((entry) => entry.id === "posts#list");

        expect(row?.checks.map((check) => check.name)).toContain("filter_without_index");
        expect(map.project.checks.map((check) => check.name)).not.toContain("filter_without_index");
        expect(row?.coverage).not.toBe("clean");
    });

    it("normalizes the feeder options into evidence the lints can read", () => {
        expect.assertions(2);

        const context = toAdvisorContext({ procedureProtections: [], queries: [], schema: irFrom(UNINDEXED) });

        expect(context.schema.tables.map((table) => table.name)).toStrictEqual(["users", "posts"]);
        expect(runAdvisor(context, { source: "static" }).map((finding) => finding.name)).toContain("unindexed_foreign_key");
    });
});
