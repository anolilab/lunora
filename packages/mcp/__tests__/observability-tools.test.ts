import type { FunctionDescriptor } from "@lunora/client";
import type { LunoraAdminClient } from "@lunora/client/admin";
import { LunoraError } from "@lunora/errors";
import { ADMIN_FUNCTIONS } from "@lunora/shard-engine";
import { describe, expect, it, vi } from "vitest";

import { DEFAULT_LIMIT, MAX_LIMIT, OBSERVABILITY_TOOL_DEFINITIONS } from "../src/observability-tools";
import { callTool, toolDefinitions } from "../src/tools";

const OBSERVABILITY_NAMES = [
    "lunora_get_logs",
    "lunora_get_issues",
    "lunora_get_alerts",
    "lunora_get_advisories",
    "lunora_get_query_insights",
    "lunora_get_migration_status",
    "lunora_get_schedule_outbox",
    "lunora_get_vector_sync_queue",
];

/** A log ring entry, as `__lunora_admin__:getLogs` returns it (newest first). */
const logEntry = (index: number, level: string): Record<string, unknown> => {
    return { level, message: `line ${index.toString()}`, timestamp: 1000 + index };
};

/**
 * Mock client whose `query` answers per admin op path, so a test asserts the
 * op the tool chose rather than a positional call index.
 */
const mockClient = (
    results: Record<string, unknown> = {},
): {
    asClient: LunoraAdminClient;
    query: ReturnType<typeof vi.fn>;
} => {
    const query = vi.fn<(reference: { __lunoraRef: string }) => Promise<unknown>>(async (reference) => results[reference.__lunoraRef] ?? {});
    const listFunctions = vi.fn<() => Promise<FunctionDescriptor[]>>(async () => []);

    return { asClient: { listFunctions, query } as unknown as LunoraAdminClient, query };
};

describe("observability tool definitions", () => {
    it("declares seven tools, each read-only and carrying an outputSchema", () => {
        expect.assertions(3);

        expect(OBSERVABILITY_TOOL_DEFINITIONS.map((tool) => tool.name)).toStrictEqual(OBSERVABILITY_NAMES);
        expect(OBSERVABILITY_TOOL_DEFINITIONS.every((tool) => tool.annotations?.readOnlyHint)).toBe(true);
        // The MCP spec requires an output schema to be an object at the root.
        expect(OBSERVABILITY_TOOL_DEFINITIONS.every((tool) => tool.outputSchema?.type === "object")).toBe(true);
    });

    it("gives every tool a title and a description that says when to call it", () => {
        expect.assertions(2);

        expect(OBSERVABILITY_TOOL_DEFINITIONS.every((tool) => (tool.annotations?.title ?? "").length > 0)).toBe(true);
        expect(OBSERVABILITY_TOOL_DEFINITIONS.every((tool) => tool.description.length > 40)).toBe(true);
    });
});

describe("observability-tier gating", () => {
    it("omits the observability tools from the advertised list without the opt-in", () => {
        expect.assertions(2);

        const names = toolDefinitions().map((tool) => tool.name);

        expect(names).toStrictEqual([
            "lunora_list_functions",
            "lunora_list_tables",
            "lunora_get_function_schema",
            "lunora_explain_access",
            "lunora_run_query",
            "lunora_explain_error",
        ]);
        expect(names.some((name) => OBSERVABILITY_NAMES.includes(name))).toBe(false);
    });

    it("advertises them once opted in, without disturbing the write tier", () => {
        expect.assertions(2);

        expect(toolDefinitions({ allowObservability: true }).map((tool) => tool.name)).toStrictEqual([
            "lunora_list_functions",
            "lunora_list_tables",
            "lunora_get_function_schema",
            "lunora_explain_access",
            "lunora_run_query",
            "lunora_explain_error",
            ...OBSERVABILITY_NAMES,
        ]);
        expect(toolDefinitions({ allowObservability: true, allowWrites: true }).map((tool) => tool.name)).toStrictEqual([
            "lunora_list_functions",
            "lunora_list_tables",
            "lunora_get_function_schema",
            "lunora_explain_access",
            "lunora_run_query",
            "lunora_explain_error",
            ...OBSERVABILITY_NAMES,
            "lunora_run_mutation",
            "lunora_run_action",
        ]);
    });

    it("keeps the observability tier independent of the write tier", () => {
        expect.assertions(1);

        // `--allow-writes` must not smuggle in the privileged reads.
        expect(toolDefinitions({ allowWrites: true }).map((tool) => tool.name)).toStrictEqual([
            "lunora_list_functions",
            "lunora_list_tables",
            "lunora_get_function_schema",
            "lunora_explain_access",
            "lunora_run_query",
            "lunora_explain_error",
            "lunora_run_mutation",
            "lunora_run_action",
        ]);
    });

    it.each(OBSERVABILITY_NAMES)("refuses %s at dispatch without the opt-in, without touching the client", async (name) => {
        expect.assertions(3);

        const mock = mockClient();
        const result = await callTool(mock.asClient, name, {});

        expect(result.isError).toBe(true);
        expect(result.content[0]!.text).toContain("LUNORA_MCP_ALLOW_OBSERVABILITY");
        expect(mock.query).not.toHaveBeenCalled();
    });

    it("refuses at dispatch even when writes are enabled but observability is not", async () => {
        expect.assertions(2);

        const mock = mockClient();
        const result = await callTool(mock.asClient, "lunora_get_logs", {}, { allowWrites: true });

        expect(result.isError).toBe(true);
        expect(mock.query).not.toHaveBeenCalled();
    });
});

describe("lunora_get_logs", () => {
    it("reads the getLogs admin op and returns the newest entries", async () => {
        expect.assertions(4);

        const entries = [logEntry(1, "error"), logEntry(2, "info"), logEntry(3, "warn")];
        const mock = mockClient({ [ADMIN_FUNCTIONS.getLogs]: { entries } });
        const result = await callTool(mock.asClient, "lunora_get_logs", { limit: 2 }, { allowObservability: true });

        expect(mock.query).toHaveBeenCalledWith({ __lunoraRef: ADMIN_FUNCTIONS.getLogs }, {}, {});
        expect(result.isError).toBeUndefined();
        expect(result.structuredContent).toStrictEqual({ dropped: 0, entries: [entries[0], entries[1]], total: 3 });
        // The text block stays, for a client on a pre-2025-06-18 revision.
        expect(JSON.parse(result.content[0]!.text)).toStrictEqual(result.structuredContent);
    });

    it("filters by level before limiting, and reports the pre-limit total", async () => {
        expect.assertions(2);

        const entries = [logEntry(1, "info"), logEntry(2, "error"), logEntry(3, "error")];
        const mock = mockClient({ [ADMIN_FUNCTIONS.getLogs]: { entries } });
        const result = await callTool(mock.asClient, "lunora_get_logs", { level: "error", limit: 1 }, { allowObservability: true });

        expect(result.structuredContent).toStrictEqual({ dropped: 0, entries: [entries[1]], total: 2 });
        expect((result.structuredContent as { entries: unknown[] }).entries).toHaveLength(1);
    });

    it("forwards the ring's dropped counter so a saturated ring is not read as the whole picture", async () => {
        expect.assertions(2);

        const entries = [logEntry(1, "info"), logEntry(2, "info")];
        const mock = mockClient({ [ADMIN_FUNCTIONS.getLogs]: { dropped: 49_998, entries } });
        const result = await callTool(mock.asClient, "lunora_get_logs", {}, { allowObservability: true });

        // Without this the tool reports `total: 2` for a shard that logged
        // 50,000 lines, and the model reports it as complete.
        expect(result.structuredContent).toStrictEqual({ dropped: 49_998, entries, total: 2 });
        expect(JSON.parse(result.content[0]!.text)).toStrictEqual(result.structuredContent);
    });

    it("ignores an unrecognized level rather than filtering everything out", async () => {
        expect.assertions(1);

        const entries = [logEntry(1, "info")];
        const mock = mockClient({ [ADMIN_FUNCTIONS.getLogs]: { entries } });
        const result = await callTool(mock.asClient, "lunora_get_logs", { level: "LOUD" }, { allowObservability: true });

        expect(result.structuredContent).toStrictEqual({ dropped: 0, entries, total: 1 });
    });

    it("forwards a shardKey, since these reads are per-shard", async () => {
        expect.assertions(1);

        const mock = mockClient({ [ADMIN_FUNCTIONS.getLogs]: { entries: [] } });

        await callTool(mock.asClient, "lunora_get_logs", { shardKey: "room-1" }, { allowObservability: true });

        expect(mock.query).toHaveBeenCalledWith({ __lunoraRef: ADMIN_FUNCTIONS.getLogs }, {}, { shardKey: "room-1" });
    });

    it("survives a deployment that answers with no entries array", async () => {
        expect.assertions(2);

        const mock = mockClient({ [ADMIN_FUNCTIONS.getLogs]: {} });
        const result = await callTool(mock.asClient, "lunora_get_logs", {}, { allowObservability: true });

        expect(result.isError).toBeUndefined();
        expect(result.structuredContent).toStrictEqual({ dropped: 0, entries: [], total: 0 });
    });

    it("maps a bigint / bytes leaf so structuredContent survives the transport's JSON.stringify", async () => {
        expect.assertions(3);

        // `LunoraAdminClient` decodes every response, so a `v.int64()` field logged
        // into `fields` reaches the tool as a real bigint. Left unmapped it
        // would throw when the transport serializes `structuredContent`.
        const entries = [{ fields: { blob: new Uint8Array([1, 2, 3]), id: 9_007_199_254_740_993n }, level: "info", message: "m", timestamp: 1 }];
        const mock = mockClient({ [ADMIN_FUNCTIONS.getLogs]: { entries } });
        const result = await callTool(mock.asClient, "lunora_get_logs", {}, { allowObservability: true });

        expect(result.isError).toBeUndefined();
        expect(() => JSON.stringify(result.structuredContent)).not.toThrow();
        expect(result.structuredContent).toStrictEqual({
            dropped: 0,
            entries: [{ fields: { blob: "AQID", id: "9007199254740993" }, level: "info", message: "m", timestamp: 1 }],
            total: 1,
        });
    });
});

describe("limit clamping", () => {
    const manyEntries = Array.from({ length: MAX_LIMIT + 25 }, (_, index) => logEntry(index, "info"));

    it("defaults a missing limit", async () => {
        expect.assertions(1);

        const mock = mockClient({ [ADMIN_FUNCTIONS.getLogs]: { entries: manyEntries } });
        const result = await callTool(mock.asClient, "lunora_get_logs", {}, { allowObservability: true });

        expect((result.structuredContent as { entries: unknown[] }).entries).toHaveLength(DEFAULT_LIMIT);
    });

    it("clamps a limit above the ceiling", async () => {
        expect.assertions(1);

        const mock = mockClient({ [ADMIN_FUNCTIONS.getLogs]: { entries: manyEntries } });
        const result = await callTool(mock.asClient, "lunora_get_logs", { limit: 100_000 }, { allowObservability: true });

        expect((result.structuredContent as { entries: unknown[] }).entries).toHaveLength(MAX_LIMIT);
    });

    it("clamps a zero/negative limit up to one", async () => {
        expect.assertions(2);

        const mock = mockClient({ [ADMIN_FUNCTIONS.getIssues]: { issues: [] } });

        await callTool(mock.asClient, "lunora_get_issues", { limit: 0 }, { allowObservability: true });
        await callTool(mock.asClient, "lunora_get_issues", { limit: -5 }, { allowObservability: true });

        expect(mock.query).toHaveBeenNthCalledWith(1, { __lunoraRef: ADMIN_FUNCTIONS.getIssues }, { limit: 1 }, {});
        expect(mock.query).toHaveBeenNthCalledWith(2, { __lunoraRef: ADMIN_FUNCTIONS.getIssues }, { limit: 1 }, {});
    });

    it("falls back to the default for a non-numeric limit", async () => {
        expect.assertions(1);

        const mock = mockClient({ [ADMIN_FUNCTIONS.getIssues]: { issues: [] } });

        await callTool(mock.asClient, "lunora_get_issues", { limit: "lots" }, { allowObservability: true });

        expect(mock.query).toHaveBeenCalledWith({ __lunoraRef: ADMIN_FUNCTIONS.getIssues }, { limit: DEFAULT_LIMIT }, {});
    });
});

describe("lunora_get_issues", () => {
    it("pushes limit/status/functionPathPrefix down to the RPC so grouping sees the right rows", async () => {
        expect.assertions(2);

        const issues = [{ count: 3, hash: "abc", title: "boom" }];
        const mock = mockClient({ [ADMIN_FUNCTIONS.getIssues]: { issues } });
        const result = await callTool(
            mock.asClient,
            "lunora_get_issues",
            { functionPathPrefix: "messages:", limit: 10, status: "open" },
            { allowObservability: true },
        );

        expect(mock.query).toHaveBeenCalledWith({ __lunoraRef: ADMIN_FUNCTIONS.getIssues }, { functionPathPrefix: "messages:", limit: 10, status: "open" }, {});
        expect(result.structuredContent).toStrictEqual({ issues });
    });

    it("drops an unrecognized status instead of forwarding it", async () => {
        expect.assertions(1);

        const mock = mockClient({ [ADMIN_FUNCTIONS.getIssues]: { issues: [] } });

        await callTool(mock.asClient, "lunora_get_issues", { status: "on-fire" }, { allowObservability: true });

        expect(mock.query).toHaveBeenCalledWith({ __lunoraRef: ADMIN_FUNCTIONS.getIssues }, { limit: DEFAULT_LIMIT }, {});
    });
});

describe("the remaining reads", () => {
    it("lunora_get_advisories limits and reports the total", async () => {
        expect.assertions(2);

        const advisories = [{ id: "a" }, { id: "b" }, { id: "c" }];
        const mock = mockClient({ [ADMIN_FUNCTIONS.getAdvisories]: { advisories } });
        const result = await callTool(mock.asClient, "lunora_get_advisories", { limit: 2 }, { allowObservability: true });

        expect(mock.query).toHaveBeenCalledWith({ __lunoraRef: ADMIN_FUNCTIONS.getAdvisories }, {}, {});
        expect(result.structuredContent).toStrictEqual({ advisories: [{ id: "a" }, { id: "b" }], total: 3 });
    });

    it("lunora_get_advisories passes an accepted finding's suppression through with its reason, file and line", async () => {
        expect.assertions(1);

        const suppressed = { file: "lunora/posts.ts", line: 4, reason: "posts are append-only" };
        const advisories = [{ id: "a", name: "unindexed_foreign_key", suppressed }];
        const mock = mockClient({ [ADMIN_FUNCTIONS.getAdvisories]: { advisories } });
        const result = await callTool(mock.asClient, "lunora_get_advisories", {}, { allowObservability: true });

        expect(result.structuredContent).toStrictEqual({ advisories, total: 1 });
    });

    it("lunora_get_query_insights forwards a known range and passes the series through", async () => {
        expect.assertions(2);

        const insights = { buckets: [{ bucketMs: 1 }], capped: true, entries: [{ sql: "select 1" }], trackedStatements: 42 };
        const mock = mockClient({ [ADMIN_FUNCTIONS.getQueryInsights]: insights });
        const result = await callTool(mock.asClient, "lunora_get_query_insights", { range: "1h" }, { allowObservability: true });

        expect(mock.query).toHaveBeenCalledWith({ __lunoraRef: ADMIN_FUNCTIONS.getQueryInsights }, { range: "1h" }, {});
        expect(result.structuredContent).toStrictEqual({
            buckets: insights.buckets,
            capped: true,
            entries: insights.entries,
            total: 1,
            trackedStatements: 42,
        });
    });

    it("lunora_get_query_insights drops an unknown range so the RPC applies its own default", async () => {
        expect.assertions(1);

        const mock = mockClient({ [ADMIN_FUNCTIONS.getQueryInsights]: { buckets: [], entries: [] } });

        await callTool(mock.asClient, "lunora_get_query_insights", { range: "forever" }, { allowObservability: true });

        expect(mock.query).toHaveBeenCalledWith({ __lunoraRef: ADMIN_FUNCTIONS.getQueryInsights }, {}, {});
    });

    it("lunora_get_migration_status returns every migration, untruncated", async () => {
        expect.assertions(2);

        const migrations = Array.from({ length: DEFAULT_LIMIT + 10 }, (_, index) => {
            return { applied: index % 2 === 0, id: index.toString() };
        });
        const mock = mockClient({ [ADMIN_FUNCTIONS.migrationStatus]: { migrations } });
        const result = await callTool(mock.asClient, "lunora_get_migration_status", {}, { allowObservability: true });

        expect(mock.query).toHaveBeenCalledWith({ __lunoraRef: ADMIN_FUNCTIONS.migrationStatus }, {}, {});
        // Truncating this list would hide exactly the pending migration asked about.
        expect((result.structuredContent as { migrations: unknown[] }).migrations).toHaveLength(migrations.length);
    });

    it("lunora_get_alerts returns the rules, the incidents and the deliveries, narrowed by status and limit", async () => {
        expect.assertions(3);

        const states = [
            { firedCount: 2, ruleName: "error-spike", status: "firing", subject: "*" },
            { firedCount: 1, ruleName: "new-errors", status: "resolved", subject: "deadbeefcafe0001" },
            { firedCount: 3, ruleName: "slow-list", status: "firing", subject: "posts:list" },
        ];
        const deliveries = [
            { attempts: 1, seq: 2 },
            { attempts: 8, seq: 1, state: "parked" },
        ];
        const mock = mockClient({ [ADMIN_FUNCTIONS.getAlerts]: { deliveries, rules: [{ name: "error-spike" }], states } });
        const all = await callTool(mock.asClient, "lunora_get_alerts", { shardKey: "org-1" }, { allowObservability: true });
        const firing = await callTool(mock.asClient, "lunora_get_alerts", { limit: 1, status: "firing" }, { allowObservability: true });

        expect(mock.query).toHaveBeenCalledWith({ __lunoraRef: ADMIN_FUNCTIONS.getAlerts }, {}, { shardKey: "org-1" });
        expect(all.structuredContent).toStrictEqual({ deliveries, incidents: states, rules: [{ name: "error-spike" }], total: 3 });
        // The status filter narrows the incidents to two, `limit` cuts them to one, and the total still says how many matched.
        expect(firing.structuredContent).toMatchObject({ deliveries: [deliveries[0]], incidents: [states[0]], total: 2 });
    });

    it("lunora_get_alerts can narrow to the incidents of rules that were removed", async () => {
        expect.assertions(1);

        const states = [
            { firedCount: 2, ruleName: "error-spike", status: "removed", subject: "*" },
            { firedCount: 3, ruleName: "slow-list", status: "firing", subject: "posts:list" },
        ];
        const mock = mockClient({ [ADMIN_FUNCTIONS.getAlerts]: { deliveries: [], rules: [], states } });
        const removed = await callTool(mock.asClient, "lunora_get_alerts", { status: "removed" }, { allowObservability: true });

        expect(removed.structuredContent).toMatchObject({ incidents: [states[0]], total: 1 });
    });

    it("lunora_get_schedule_outbox forwards the limit and shard to the outbox read", async () => {
        expect.assertions(2);

        const entries = [{ attempts: 9, forever: true, id: "job-1", parked: false, target: "billing:sync" }];
        const mock = mockClient({ [ADMIN_FUNCTIONS.getScheduleOutbox]: { entries } });
        const result = await callTool(mock.asClient, "lunora_get_schedule_outbox", { limit: 5, shardKey: "org-1" }, { allowObservability: true });

        expect(mock.query).toHaveBeenCalledWith({ __lunoraRef: ADMIN_FUNCTIONS.getScheduleOutbox }, { limit: 5 }, { shardKey: "org-1" });
        expect(result.structuredContent).toStrictEqual({ entries });
    });

    it("lunora_get_schedule_outbox pages with the cursor the previous read returned", async () => {
        expect.assertions(2);

        const mock = mockClient({ [ADMIN_FUNCTIONS.getScheduleOutbox]: { entries: [], nextCursor: "1:200:job-9" } });
        const result = await callTool(mock.asClient, "lunora_get_schedule_outbox", { cursor: "0:100:job-1" }, { allowObservability: true });

        expect(mock.query).toHaveBeenCalledWith({ __lunoraRef: ADMIN_FUNCTIONS.getScheduleOutbox }, expect.objectContaining({ cursor: "0:100:job-1" }), {});
        expect(result.structuredContent).toStrictEqual({ entries: [], nextCursor: "1:200:job-9" });
    });

    it("lunora_get_vector_sync_queue forwards the page and shard to the queue read", async () => {
        expect.assertions(2);

        const page = { entries: [{ attempts: 8, error: "unreachable", id: "p1", parked: true, table: "posts" }], nextCursor: "next" };
        const mock = mockClient({ [ADMIN_FUNCTIONS.getVectorSyncQueue]: page });
        const result = await callTool(
            mock.asClient,
            "lunora_get_vector_sync_queue",
            { cursor: "this", limit: 5, shardKey: "org-1" },
            { allowObservability: true },
        );

        expect(mock.query).toHaveBeenCalledWith({ __lunoraRef: ADMIN_FUNCTIONS.getVectorSyncQueue }, { cursor: "this", limit: 5 }, { shardKey: "org-1" });
        expect(result.structuredContent).toStrictEqual(page);
    });

    it("refuses a shardKey of the wrong type instead of reading the default shard", async () => {
        expect.assertions(3);

        const mock = mockClient();
        const results = await Promise.all(
            OBSERVABILITY_TOOL_DEFINITIONS.map(async (tool) => callTool(mock.asClient, tool.name, { shardKey: 42 }, { allowObservability: true })),
        );

        expect(results.every((result) => result.isError === true)).toBe(true);
        expect(results.every((result) => result.content[0]!.text.includes("shardKey"))).toBe(true);
        expect(mock.query).not.toHaveBeenCalled();
    });

    it("surfaces a failed admin read as an error result rather than rejecting", async () => {
        expect.assertions(2);

        const mock = mockClient();

        mock.query.mockRejectedValueOnce(new LunoraError("ADMIN_FORBIDDEN", "the admin token was rejected"));

        const result = await callTool(mock.asClient, "lunora_get_logs", {}, { allowObservability: true });

        expect(result.isError).toBe(true);
        expect(result.structuredContent).toStrictEqual({ code: "ADMIN_FORBIDDEN", message: "the admin token was rejected" });
    });
});
