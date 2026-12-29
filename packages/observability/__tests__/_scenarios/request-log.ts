import { LunoraError } from "@lunora/errors";
import { afterEach, describe, expect, it, vi } from "vitest";

import { upsertIssueState } from "../../src/issue-state";
import type { AppendRequestLogEntry, RequestLogWriteOptions } from "../../src/request-log";
import {
    appendRequestLogRows,
    buildRequestLogRow,
    emitLogEvent,
    emitRequestLogEvent,
    ensureRequestLogTable,
    readErrorIssues,
    readRequestLog,
    redactArgs,
    renderLogMessage,
    REQUEST_LOG_RETENTION,
    REQUEST_LOG_TABLE,
} from "../../src/request-log";
import freshHandleOver from "../_helpers/fresh-handle";
import type { SqlHarness } from "../_helpers/sql-harness";

/** The harness factory of the project running this scenario — see {@link runRequestLogScenarios}. */
let createHarness: () => SqlHarness;

/**
 * 32-hex trace ids, built by `repeat` rather than written as literals: a real
 * trace id is high-entropy, and a literal one trips the repo's `no-secrets`
 * lint. The tests only need the right shape and length.
 */
const TRACE_ID = "ab".repeat(16);
const OTHER_TRACE_ID = "cd".repeat(16);

/** One minimal `ok` entry, overridable per case. */
const entry = (overrides: Partial<AppendRequestLogEntry> = {}): AppendRequestLogEntry => {
    return {
        durationMs: 5,
        functionPath: "messages:list",
        outcome: "ok",
        ts: 1000,
        ...overrides,
    };
};

/** Build each entry's row and append them, the way the Durable Object's batch writes. */
const appendEntries = (sql: SqlHarness["sql"], entries: ReadonlyArray<AppendRequestLogEntry>, options: RequestLogWriteOptions = {}): void => {
    appendRequestLogRows(
        sql,
        entries.map((item) => buildRequestLogRow(item, options.captureRaw)),
        options,
    );
};

/**
 * The `request-log` suite, over whichever SQLite the caller's harness opens:
 * `node:sqlite` from `../request-log.test.ts`, a Durable Object's `state.storage.sql`
 * from `../workerd/request-log.workerd.test.ts`.
 */
const runRequestLogScenarios = (factory: () => SqlHarness): void => {
    createHarness = factory;

    describe("request-log module", () => {
        it("creates the reserved table and round-trips one entry", () => {
            expect.assertions(7);

            const database = createHarness();

            try {
                appendEntries(database.sql, [entry({ shardKey: "room-9", tablesRead: ["messages"], userId: "u1" })]);

                const rows = readRequestLog(database.sql);

                expect(rows).toHaveLength(1);
                expect(rows[0]).toMatchObject({
                    durationMs: 5,
                    functionPath: "messages:list",
                    outcome: "ok",
                    seq: 1,
                    shardKey: "room-9",
                    subscriptionsReRun: 0,
                    userId: "u1",
                });
                expect(rows[0]!.tablesRead).toStrictEqual(["messages"]);
                expect(rows[0]!.tablesWritten).toStrictEqual([]);
                expect(rows[0]!.errorMessage).toBeUndefined();
                expect(rows[0]!.cacheHit).toBeUndefined();

                // The reserved table carries the `__lunora` prefix so the data browser hides it.
                expect(REQUEST_LOG_TABLE.startsWith("__lunora")).toBe(true);
            } finally {
                database.close();
            }
        });

        it("masks sensitive args (by key + pattern) while preserving benign values and shape", () => {
            expect.assertions(4);

            const database = createHarness();

            try {
                appendEntries(database.sql, [entry({ redactedArgs: { message: "hello world", password: "hunter2", nested: { token: "abc-123" } } })]);

                const [row] = readRequestLog(database.sql);
                const args = row!.redactedArgs as Record<string, unknown>;

                // Structure/keys survive so the studio can still correlate.
                expect(Object.keys(args).toSorted((a, b) => a.localeCompare(b))).toEqual(["message", "nested", "password"]);
                // Benign values stay readable (richer than a blunt type-tag stamp).
                expect(args.message).toBe("hello world");
                // Sensitive keys/values are masked — the raw secrets never land in the column.
                expect(args.password).not.toBe("hunter2");
                expect(JSON.stringify(args)).not.toContain("abc-123");
            } finally {
                database.close();
            }
        });

        it("stores the same redaction for a repeated identity/args, raw only under captureRaw, and never shares one across look-alike values", () => {
            expect.assertions(5);

            const database = createHarness();

            try {
                const identity = { email: "alice@example.com", roles: ["admin"] };
                const args = { channelId: "c1", password: "hunter2" };
                const large = { note: "n".repeat(5000), password: "hunter2" };
                // The same JSON text, `{}`, for two values the redactor treats differently.
                const lookAlikes = [{}, { password: undefined }];
                /** What the column holds for `value`: its redaction, as JSON text read back. */
                const stored = (value: unknown): unknown => {
                    const text = JSON.stringify(redactArgs(value));

                    return JSON.parse(text) as unknown;
                };

                appendEntries(database.sql, [entry({ identity, redactedArgs: args })]);
                appendEntries(database.sql, [entry({ identity: { ...identity }, redactedArgs: { ...args } })]);
                appendEntries(database.sql, [entry({ redactedArgs: args })], { captureRaw: true });
                // Past the memo's size cap: redacted on the uncached path, the same way.
                appendEntries(database.sql, [entry({ redactedArgs: large })]);

                for (const lookAlike of lookAlikes) {
                    appendEntries(database.sql, [entry({ redactedArgs: lookAlike })]);
                }

                const rows = readRequestLog(database.sql).toSorted((a, b) => a.seq - b.seq);
                const expected = { identity: stored(identity), redactedArgs: stored(args) };

                expect(
                    rows.slice(0, 2).map((row) => {
                        return { identity: row.identity, redactedArgs: row.redactedArgs };
                    }),
                ).toStrictEqual([expected, expected]);
                expect(rows[2]!.redactedArgs).toStrictEqual(args);
                expect(rows[3]!.redactedArgs).toStrictEqual(stored(large));
                expect(rows[4]!.redactedArgs).toStrictEqual(stored(lookAlikes[0]));
                expect(rows[5]!.redactedArgs).toStrictEqual(stored(lookAlikes[1]));
            } finally {
                database.close();
            }
        });

        it("round-trips the dispatch's trace id, leaving it undefined when there was none", () => {
            expect.assertions(2);

            const database = createHarness();

            try {
                appendEntries(database.sql, [entry({ traceId: TRACE_ID })]);
                appendEntries(database.sql, [entry({ functionPath: "cron:sweep" })]);

                const rows = readRequestLog(database.sql);

                // Newest first, so the trace-less cron row leads.
                expect(rows[0]!.traceId).toBeUndefined();
                expect(rows[1]!.traceId).toBe(TRACE_ID);
            } finally {
                database.close();
            }
        });

        it("round-trips the deploy attribution, leaving it undefined when the binding is absent", () => {
            expect.assertions(4);

            const database = createHarness();

            try {
                appendEntries(database.sql, [entry({ deploymentId: "dep-abc123", versionTag: "v42" })]);
                appendEntries(database.sql, [entry({ functionPath: "cron:sweep" })]);

                const rows = readRequestLog(database.sql);

                // Newest first, so the un-attributed cron row leads.
                expect(rows[0]!.deploymentId).toBeUndefined();
                expect(rows[0]!.versionTag).toBeUndefined();
                expect(rows[1]!.deploymentId).toBe("dep-abc123");
                expect(rows[1]!.versionTag).toBe("v42");
            } finally {
                database.close();
            }
        });

        it("round-trips a --remote-data dispatch's data source, absent on a local row", () => {
            expect.assertions(2);

            const database = createHarness();

            try {
                appendEntries(database.sql, [entry({ dataSource: { changelogSeq: 41, environment: "staging" } })]);
                appendEntries(database.sql, [entry({ functionPath: "local:read" })]);

                const rows = readRequestLog(database.sql);

                expect(rows[0]).not.toHaveProperty("dataSource");
                expect(rows[1]!.dataSource).toStrictEqual({ changelogSeq: 41, environment: "staging" });
            } finally {
                database.close();
            }
        });

        it("keeps the trace id intact on a row whose args were redacted", () => {
            expect.assertions(2);

            const database = createHarness();

            try {
                appendEntries(database.sql, [entry({ redactedArgs: { password: "hunter2" }, traceId: TRACE_ID })]);

                const [row] = readRequestLog(database.sql);

                // The masked arg proves redaction ran on THIS row, so the intact id
                // below is a real exemption and not just an unredacted code path. The
                // guard is against widening redaction to the whole entry: a masked
                // correlation key joins to nothing, which is its entire purpose.
                expect((row!.redactedArgs as Record<string, unknown>).password).not.toBe("hunter2");
                expect(row!.traceId).toBe(TRACE_ID);
            } finally {
                database.close();
            }
        });

        it("adds trace_id to a shard whose table predates the column, without losing its rows", () => {
            expect.assertions(4);

            const database = createHarness();

            try {
                // The pre-column schema, verbatim: a shard that logged before this
                // change has exactly this table and must gain the column on the next
                // ensure — the guarded ALTER path, which a fresh CREATE never exercises.
                database.raw(
                    `CREATE TABLE "${REQUEST_LOG_TABLE}" (
                    seq INTEGER PRIMARY KEY AUTOINCREMENT,
                    ts REAL NOT NULL,
                    function_path TEXT NOT NULL,
                    shard_key TEXT,
                    user_id TEXT,
                    identity TEXT,
                    args TEXT,
                    outcome TEXT NOT NULL,
                    error_message TEXT,
                    error_fingerprint TEXT,
                    duration_ms REAL NOT NULL,
                    tables_read TEXT NOT NULL DEFAULT '[]',
                    tables_written TEXT NOT NULL DEFAULT '[]',
                    cache_hit INTEGER,
                    subscriptions_rerun INTEGER NOT NULL DEFAULT 0
                )`,
                );
                database.raw(`INSERT INTO "${REQUEST_LOG_TABLE}" (ts, function_path, outcome, duration_ms) VALUES (?, ?, ?, ?)`, 900, "legacy:call", "ok", 3);

                ensureRequestLogTable(database.sql);
                appendEntries(database.sql, [entry({ traceId: OTHER_TRACE_ID })]);

                const rows = readRequestLog(database.sql);

                expect(rows).toHaveLength(2);
                expect(rows[0]!.traceId).toBe(OTHER_TRACE_ID);
                // The pre-existing row survives and simply has no trace id — the key
                // is omitted rather than set to `undefined`, so assert both.
                expect(rows[1]!.functionPath).toBe("legacy:call");
                expect(rows[1]!.traceId).toBeUndefined();
            } finally {
                database.close();
            }
        });

        it("records error outcome with the failure message", () => {
            expect.assertions(2);

            const database = createHarness();

            try {
                appendEntries(database.sql, [entry({ errorMessage: "boom", outcome: "error" })]);

                const [row] = readRequestLog(database.sql);

                expect(row!.outcome).toBe("error");
                expect(row!.errorMessage).toBe("boom");
            } finally {
                database.close();
            }
        });

        it("stores and reads back cache hit/miss and written tables", () => {
            expect.assertions(3);

            const database = createHarness();

            try {
                appendEntries(database.sql, [entry({ cacheHit: true, functionPath: "messages:get" })]);
                appendEntries(database.sql, [entry({ cacheHit: false, functionPath: "messages:send", outcome: "ok", tablesWritten: ["messages"] })]);

                const rows = readRequestLog(database.sql);

                expect(rows.find((r) => r.functionPath === "messages:get")!.cacheHit).toBe(true);

                const sent = rows.find((r) => r.functionPath === "messages:send")!;

                expect(sent.cacheHit).toBe(false);
                expect(sent.tablesWritten).toStrictEqual(["messages"]);
            } finally {
                database.close();
            }
        });

        it("trims to the retention cap, newest entries surviving", () => {
            expect.assertions(3);

            const database = createHarness();

            try {
                const total = REQUEST_LOG_RETENTION + 25;

                for (let index = 0; index < total; index += 1) {
                    appendEntries(database.sql, [entry({ functionPath: `fn:${String(index)}`, ts: 1000 + index })]);
                }

                const rows = readRequestLog(database.sql, { limit: REQUEST_LOG_RETENTION + 100 });

                // Bounded at the retention cap...
                expect(rows).toHaveLength(REQUEST_LOG_RETENTION);
                // ...with the very newest dispatch first...
                expect(rows[0]!.functionPath).toBe(`fn:${String(total - 1)}`);
                // ...and the 25 oldest dropped (seq <= 25 are gone).
                expect(rows.at(-1)!.seq).toBe(26);
            } finally {
                database.close();
            }
        });

        it("trims on every append, even within one minute", () => {
            expect.assertions(3);

            const database = createHarness();

            try {
                for (let index = 0; index < 3; index += 1) {
                    appendEntries(database.sql, [entry({ functionPath: `fn:${String(index)}`, ts: 1000 + index })], { retention: 1 });

                    expect(readRequestLog(database.sql, { limit: 100 }).map((row) => row.functionPath)).toStrictEqual([`fn:${String(index)}`]);
                }
            } finally {
                database.close();
            }
        });

        it("filters by function-path prefix, userId, shardKey, outcome and table-touched", () => {
            expect.assertions(6);

            const database = createHarness();

            try {
                appendEntries(database.sql, [entry({ functionPath: "messages:list", shardKey: "room-9", tablesRead: ["messages"], userId: "u1" })]);
                appendEntries(database.sql, [
                    entry({
                        errorMessage: "nope",
                        functionPath: "messages:send",
                        outcome: "error",
                        shardKey: "room-9",
                        tablesWritten: ["messages"],
                        userId: "u2",
                    }),
                ]);
                appendEntries(database.sql, [entry({ functionPath: "posts:list", shardKey: "room-1", tablesRead: ["posts"], userId: "u1" })]);

                // Prefix correlation.
                expect(
                    readRequestLog(database.sql, { functionPathPrefix: "messages:" })
                        .map((r) => r.functionPath)
                        .toSorted((a, b) => a.localeCompare(b)),
                ).toStrictEqual(["messages:list", "messages:send"]);
                // Exact userId.
                expect(readRequestLog(database.sql, { userId: "u1" })).toHaveLength(2);
                // Exact shardKey.
                expect(readRequestLog(database.sql, { shardKey: "room-9" })).toHaveLength(2);
                // Outcome.
                expect(readRequestLog(database.sql, { outcome: "error" }).map((r) => r.functionPath)).toStrictEqual(["messages:send"]);
                // Table touched (read OR written).
                expect(
                    readRequestLog(database.sql, { tableTouched: "messages" })
                        .map((r) => r.functionPath)
                        .toSorted((a, b) => a.localeCompare(b)),
                ).toStrictEqual(["messages:list", "messages:send"]);
                // A prefixy table name must not collide with an unrelated longer name.
                expect(readRequestLog(database.sql, { tableTouched: "post" })).toHaveLength(0);
            } finally {
                database.close();
            }
        });

        it("ensureRequestLogTable + read on a never-logged shard return an empty list", () => {
            expect.assertions(1);

            const database = createHarness();

            try {
                ensureRequestLogTable(database.sql);

                expect(readRequestLog(database.sql)).toStrictEqual([]);
            } finally {
                database.close();
            }
        });

        it("redactArgs passes null/undefined through, redacts nested secrets, and honours captureRaw", () => {
            expect.assertions(4);

            // A JSON null/undefined is a valid leaf and must pass through unchanged.
            expect(redactArgs(JSON.parse("null") as unknown)).toBeNull();
            expect(redactArgs(undefined)).toBeUndefined();

            // Nested sensitive values are masked recursively.
            expect(JSON.stringify(redactArgs({ deep: { nested: { password: "hunter2" } } }))).not.toContain("hunter2");

            // captureRaw (dev) returns the value untouched.
            expect(redactArgs({ password: "hunter2" }, true)).toStrictEqual({ password: "hunter2" });
        });

        it("masks every common credential key spelling, not only the exact names", () => {
            expect.assertions(2);

            const args = {
                accessToken: "at-1",
                api_key: "ak-1",
                clientSecret: "cs-1",
                cookie: "session=abc",
                newPassword: "np-1",
                passwordConfirmation: "pc-1",
                privateKey: "pk-1",
                refreshToken: "rt-1",
                stripeSecretKey: "sk-1",
            };

            expect(redactArgs(args)).toStrictEqual({
                accessToken: "<REDACTED>",
                api_key: "<REDACTED>",
                clientSecret: "<REDACTED>",
                cookie: "<REDACTED>",
                newPassword: "<REDACTED>",
                passwordConfirmation: "<REDACTED>",
                privateKey: "<REDACTED>",
                refreshToken: "<REDACTED>",
                stripeSecretKey: "<REDACTED>",
            });
            // A credential key holding an object is masked whole — the walk does not
            // descend into a matched value, so leaving it would leak what it nests.
            expect(redactArgs({ credentials: { apiKey: "k", user: "u" } })).toStrictEqual({ credentials: "<REDACTED>" });
        });

        it("keeps numeric and boolean values under credential-looking keys", () => {
            expect.assertions(1);

            // Token usage counters are what an AI app reads most; no secret is a number.
            expect(redactArgs({ hasToken: true, maxTokens: 1024, tokenCount: 42 })).toStrictEqual({ hasToken: true, maxTokens: 1024, tokenCount: 42 });
        });

        it("masks name=value credentials inside a plain string, keeping the name", () => {
            expect.assertions(4);

            expect(redactArgs("token=abc123")).toBe("token=<REDACTED>");
            expect(redactArgs("password=hunter2")).toBe("password=<REDACTED>");
            // The name is kept whole even when the fragment sits mid-name (`new_password`).
            expect(redactArgs("failed: new_password=hunter2 api_key=zz9 user=alice")).toBe(
                // eslint-disable-next-line no-secrets/no-secrets -- the redacted output under test, not a secret
                "failed: new_password=<REDACTED> api_key=<REDACTED> user=alice",
            );
            expect(redactArgs("GET /callback?code=1&access_token=abc&x=1")).not.toContain("abc");
        });
    });

    describe("buildRequestLogRow + appendRequestLogRows (batched append)", () => {
        /** A mixed burst: identity and secret-bearing args, an error with a fingerprinted message, per-entry timestamps. */
        const burst = (): AppendRequestLogEntry[] => [
            entry({
                functionPath: "a:one",
                identity: { email: "alice@example.com", roles: ["admin"] },
                redactedArgs: { password: "hunter2" },
                ts: 1000,
                userId: "u1",
            }),
            entry({ cacheHit: true, functionPath: "b:two", shardKey: "room-9", tablesRead: ["messages"], tablesWritten: ["posts", "messages"], ts: 1500 }),
            entry({ errorMessage: "user alice@example.com not found", functionPath: "c:three", outcome: "error", traceId: TRACE_ID, ts: 2000 }),
            entry({ deploymentId: "dep-1", durationMs: 42, functionPath: "d:four", subscriptionsReRun: 3, ts: 2500, versionTag: "v1" }),
        ];

        const allColumns = (database: SqlHarness): Record<string, unknown>[] => database.raw(`SELECT * FROM "${REQUEST_LOG_TABLE}" ORDER BY seq`);

        it("writes every column, redaction and fingerprint exactly as one-entry batches would, each row keeping its own ts", () => {
            expect.assertions(4);

            // One harness, not two: under workerd every harness in a test is the same
            // Durable Object's storage. Dropping the table between the halves also drops
            // its AUTOINCREMENT counter, so `seq` restarts at 1, and the fresh handle
            // re-creates the table its ensure-memo already saw on `database.sql`.
            const database = createHarness();

            try {
                for (const item of burst()) {
                    appendEntries(database.sql, [item]);
                }

                const singleRows = allColumns(database);

                database.raw(`DROP TABLE "${REQUEST_LOG_TABLE}"`);
                appendEntries(freshHandleOver(database), burst());

                const batchedRows = allColumns(database);

                expect(batchedRows).toHaveLength(4);
                expect(batchedRows).toStrictEqual(singleRows);
                expect(batchedRows.map((row) => Number(row["ts"]))).toStrictEqual([1000, 1500, 2000, 2500]);
                expect(JSON.stringify(batchedRows)).not.toContain("hunter2");
            } finally {
                database.close();
            }
        });

        it("writes a batch as one statement on this SQLite, not row by row", () => {
            expect.assertions(2);

            const database = createHarness();
            let inserts = 0;
            const counting: SqlHarness["sql"] = {
                exec: <Row = Record<string, unknown>>(query: string, ...params: unknown[]) => {
                    if (query.startsWith("INSERT")) {
                        inserts += 1;
                    }

                    return database.sql.exec<Row>(query, ...params);
                },
            };

            try {
                appendEntries(counting, burst());

                // A batch this SQLite could not run would still land, one slower insert per row.
                expect(inserts).toBe(1);
                expect(allColumns(database)).toHaveLength(4);
            } finally {
                database.close();
            }
        });

        it("stores malformed text as a one-entry batch would, so an exact user filter still finds the row", () => {
            expect.assertions(2);

            const database = createHarness();
            const userId = "user-\uD800";

            try {
                appendEntries(database.sql, [entry({ functionPath: "a:alone", userId })]);
                appendEntries(database.sql, [entry({ functionPath: "b:batched", userId }), entry({ functionPath: "c:batched", userId: "u2" })]);

                const [alone, batched] = database.raw(`SELECT hex(user_id) AS bytes FROM "${REQUEST_LOG_TABLE}" ORDER BY seq`);

                expect(batched).toStrictEqual(alone);
                expect(readRequestLog(database.sql, { userId }).map((row) => row.functionPath)).toStrictEqual(["b:batched", "a:alone"]);
            } finally {
                database.close();
            }
        });

        it("captures raw under captureRaw on the batched path too", () => {
            expect.assertions(1);

            const database = createHarness();

            try {
                appendEntries(database.sql, [entry({ redactedArgs: { password: "hunter2" } })], { captureRaw: true });

                expect(readRequestLog(database.sql)[0]!.redactedArgs).toStrictEqual({ password: "hunter2" });
            } finally {
                database.close();
            }
        });

        it("holds the retention bound after every batch of a burst inside one trim window", () => {
            expect.assertions(2);

            const database = createHarness();

            try {
                let maxRows = 0;

                // 5,000 rows on one fixed clock value: a once-per-minute trim would let all of them pile up.
                for (let batch = 0; batch < 625; batch += 1) {
                    appendEntries(
                        database.sql,
                        Array.from({ length: 8 }, (_, index) => entry({ functionPath: `fn:${String(batch * 8 + index)}`, ts: 1000 })),
                    );

                    maxRows = Math.max(maxRows, Number(database.raw(`SELECT COUNT(*) AS n FROM "${REQUEST_LOG_TABLE}"`)[0]!["n"]));
                }

                expect(maxRows).toBeLessThanOrEqual(REQUEST_LOG_RETENTION);
                expect(readRequestLog(database.sql, { limit: 1 })[0]!.functionPath).toBe("fn:4999");
            } finally {
                database.close();
            }
        });

        it("still writes the rows after a failing insert, error row included, trims, and rethrows", () => {
            expect.assertions(2);

            const database = createHarness();
            let inserts = 0;
            const flaky: SqlHarness["sql"] = {
                exec: <Row = Record<string, unknown>>(query: string, ...params: unknown[]) => {
                    if (query.trimStart().startsWith("INSERT")) {
                        inserts += 1;

                        // The batch statement, then the third row of the one-by-one fallback.
                        if (inserts === 1 || inserts === 4) {
                            throw new Error("disk full");
                        }
                    }

                    return database.sql.exec<Row>(query, ...params);
                },
            };

            try {
                expect(() => {
                    appendEntries(
                        flaky,
                        [
                            entry({ functionPath: "a:one" }),
                            entry({ functionPath: "b:two" }),
                            entry({ functionPath: "c:lost" }),
                            entry({ errorMessage: "boom", functionPath: "d:error", outcome: "error" }),
                        ],
                        { retention: 2 },
                    );
                }).toThrow("disk full");

                expect(readRequestLog(database.sql, { limit: 100 }).map((row) => row.functionPath)).toStrictEqual(["d:error", "b:two"]);
            } finally {
                database.close();
            }
        });

        it("keeps the rows when the trim fails, rethrows, and trims back on the next append", () => {
            expect.assertions(3);

            const database = createHarness();
            let trimFails = true;
            const flaky: SqlHarness["sql"] = {
                exec: <Row = Record<string, unknown>>(query: string, ...params: unknown[]) => {
                    if (trimFails && query.trimStart().startsWith("DELETE")) {
                        throw new Error("trim failed");
                    }

                    return database.sql.exec<Row>(query, ...params);
                },
            };

            try {
                expect(() => {
                    appendEntries(flaky, [entry({ functionPath: "a:one" }), entry({ functionPath: "b:two" }), entry({ functionPath: "c:three" })], {
                        retention: 2,
                    });
                }).toThrow("trim failed");

                // Inserted, but over `retention` until a trim succeeds.
                expect(readRequestLog(database.sql, { limit: 100 })).toHaveLength(3);

                trimFails = false;
                appendEntries(flaky, [entry({ functionPath: "d:four" })], { retention: 2 });

                expect(readRequestLog(database.sql, { limit: 100 }).map((row) => row.functionPath)).toStrictEqual(["d:four", "c:three"]);
            } finally {
                database.close();
            }
        });

        it("builds a row of primitives, so mutating the entry after the build cannot reach the stored row", () => {
            expect.assertions(3);

            const database = createHarness();

            try {
                const item = entry({
                    identity: { plan: "free" },
                    redactedArgs: { filter: { plan: "free" } },
                    tablesRead: ["messages"],
                    tablesWritten: ["posts"],
                });
                const row = buildRequestLogRow(item);

                item.identity!["plan"] = "enterprise";
                (item.redactedArgs as { filter: { plan: string } }).filter.plan = "enterprise";
                item.tablesRead!.push("secrets");
                item.tablesWritten!.push("secrets");

                appendRequestLogRows(database.sql, [row]);

                const [stored] = readRequestLog(database.sql);

                expect(stored?.identity).toStrictEqual({ plan: "free" });
                expect(stored?.redactedArgs).toStrictEqual({ filter: { plan: "free" } });
                expect([stored?.tablesRead, stored?.tablesWritten]).toStrictEqual([["messages"], ["posts"]]);
            } finally {
                database.close();
            }
        });

        it("stops at a SHARD_UNAVAILABLE refusal, skips the trim, and reports where, so a retry writes each row once", () => {
            expect.assertions(5);

            const database = createHarness();
            let refuseNext = false;
            let trims = 0;
            const refusing: SqlHarness["sql"] = {
                exec: <Row = Record<string, unknown>>(query: string, ...params: unknown[]) => {
                    const statement = query.trimStart();

                    if (refuseNext && statement.startsWith("INSERT")) {
                        refuseNext = false;

                        throw new LunoraError("SHARD_UNAVAILABLE", "shard busy");
                    }

                    if (statement.startsWith("DELETE")) {
                        trims += 1;
                    }

                    return database.sql.exec<Row>(query, ...params);
                },
            };

            try {
                const rows = ["a:1", "b:2", "c:3", "d:4"].map((functionPath) => buildRequestLogRow(entry({ functionPath })));

                appendRequestLogRows(refusing, rows.slice(0, 2));
                refuseNext = true;

                const consumed = appendRequestLogRows(refusing, rows.slice(2));

                expect(consumed).toBe(0);
                expect(trims).toBe(1);

                expect(appendRequestLogRows(refusing, rows.slice(2))).toBe(2);
                expect(trims).toBe(2);
                expect(readRequestLog(database.sql, { limit: 100 }).map((row) => row.functionPath)).toStrictEqual(["d:4", "c:3", "b:2", "a:1"]);
            } finally {
                database.close();
            }
        });

        it("honours a retention override and writes nothing for an empty batch", () => {
            expect.assertions(2);

            const database = createHarness();

            try {
                appendEntries(database.sql, [entry({ functionPath: "fn:0" }), entry({ functionPath: "fn:1" }), entry({ functionPath: "fn:2" })], {
                    retention: 2,
                });

                expect(readRequestLog(database.sql, { limit: 100 }).map((row) => row.functionPath)).toStrictEqual(["fn:2", "fn:1"]);

                appendEntries(database.sql, [], { retention: 2 });

                expect(readRequestLog(database.sql, { limit: 100 })).toHaveLength(2);
            } finally {
                database.close();
            }
        });
    });

    describe("readRequestLog tolerates a malformed identity/args JSON blob", () => {
        it("omits identity when its column holds invalid JSON, while keeping every other field intact", () => {
            expect.assertions(4);

            const database = createHarness();

            try {
                appendEntries(database.sql, [entry({ functionPath: "messages:list", identity: { email: "alice@example.com" }, userId: "u1" })]);

                // appendRequestLogRows always writes valid JSON, so corrupt the column
                // directly to reproduce a row that got malformed some other way.
                database.raw(`UPDATE "${REQUEST_LOG_TABLE}" SET identity = ? WHERE function_path = ?`, "{not valid json", "messages:list");

                const [row] = readRequestLog(database.sql);

                expect(row!.identity).toBeUndefined();
                expect(row!.functionPath).toBe("messages:list");
                expect(row!.userId).toBe("u1");
                expect(row!.outcome).toBe("ok");
            } finally {
                database.close();
            }
        });

        it("omits redactedArgs when its column holds invalid JSON, while keeping every other field intact", () => {
            expect.assertions(4);

            const database = createHarness();

            try {
                appendEntries(database.sql, [entry({ functionPath: "messages:send", redactedArgs: { message: "hi" }, userId: "u2" })]);

                database.raw(`UPDATE "${REQUEST_LOG_TABLE}" SET args = ? WHERE function_path = ?`, "{not valid json", "messages:send");

                const [row] = readRequestLog(database.sql);

                expect(row!.redactedArgs).toBeUndefined();
                expect(row!.functionPath).toBe("messages:send");
                expect(row!.userId).toBe("u2");
                expect(row!.outcome).toBe("ok");
            } finally {
                database.close();
            }
        });

        it("a read spanning one malformed and two well-formed rows returns all three entries", () => {
            expect.assertions(4);

            const database = createHarness();

            try {
                appendEntries(database.sql, [entry({ functionPath: "a:one", identity: { email: "a@example.com" }, ts: 1000 })]);
                appendEntries(database.sql, [entry({ functionPath: "b:two", identity: { email: "b@example.com" }, ts: 2000 })]);
                appendEntries(database.sql, [entry({ functionPath: "c:three", identity: { email: "c@example.com" }, ts: 3000 })]);

                database.raw(`UPDATE "${REQUEST_LOG_TABLE}" SET identity = ? WHERE function_path = ?`, "{not valid json", "b:two");

                const rows = readRequestLog(database.sql);

                // One bad row must not blank the read.
                expect(rows).toHaveLength(3);
                expect(rows.find((r) => r.functionPath === "a:one")!.identity).toBeDefined();
                expect(rows.find((r) => r.functionPath === "b:two")!.identity).toBeUndefined();
                expect(rows.find((r) => r.functionPath === "c:three")!.identity).toBeDefined();
            } finally {
                database.close();
            }
        });
    });

    describe("readErrorIssues (grouped Issues over the bounded readout)", () => {
        it("folds error rows sharing a fingerprint into one Issue with count + first/last seen", () => {
            expect.assertions(7);

            const database = createHarness();

            try {
                // Same function + same normalized bucket ("user <n> not found") → one Issue.
                appendEntries(database.sql, [entry({ errorMessage: "User 12345 not found", functionPath: "messages:list", outcome: "error", ts: 1000 })]);
                appendEntries(database.sql, [entry({ errorMessage: "User 67890 not found", functionPath: "messages:list", outcome: "error", ts: 2000 })]);

                const issues = readErrorIssues(database.sql);

                expect(issues).toHaveLength(1);
                expect(issues[0]!.count).toBe(2);
                expect(issues[0]!.culprit).toBe("messages:list");
                expect(issues[0]!.firstSeen).toBe(1000);
                expect(issues[0]!.lastSeen).toBe(2000);
                // The newest folded row seeds the representative sample — redacted like
                // the durable row: `@visulima/redact`'s standardRules masks a bare
                // 5-digit run as `<DL>`, same as the stored `error_message`.
                expect(issues[0]!.sampleMessage).toBe("User <DL> not found");
                expect(issues[0]!.sampleMessage).not.toContain("67890");
            } finally {
                database.close();
            }
        });

        it("keeps three different-length numeric IDs in one Issue via the write-time fingerprint, despite length-sensitive redaction", () => {
            expect.assertions(4);

            const database = createHarness();

            try {
                // Pre-redaction, `messageBucketFor` normalizes ANY digit run to `<n>`,
                // so all three collapse to one bucket today (verified directly against
                // `fingerprintError`: all three raw messages hash identically). But
                // `@visulima/redact`'s `standardRules` is length-sensitive — a bare
                // digit run redacts to `<DL>` at 5-6 digits and `<BANKACC>` at 10, and
                // is left alone at 1 digit — so if grouping recomputed the hash from
                // the (redacted) stored message instead of using the write-time
                // fingerprint, this Issue would split into three. It must not.
                appendEntries(database.sql, [entry({ errorMessage: "User 5 not found", functionPath: "messages:list", outcome: "error", ts: 1000 })]);
                appendEntries(database.sql, [entry({ errorMessage: "User 55555 not found", functionPath: "messages:list", outcome: "error", ts: 2000 })]);
                appendEntries(database.sql, [entry({ errorMessage: "User 5555555555 not found", functionPath: "messages:list", outcome: "error", ts: 3000 })]);

                const issues = readErrorIssues(database.sql);

                expect(issues).toHaveLength(1);
                expect(issues[0]!.count).toBe(3);
                // The representative sample (newest row) is redacted, like the stored row.
                expect(issues[0]!.sampleMessage).toBe("User <BANKACC> not found");
                expect(issues[0]!.sampleMessage).not.toMatch(/\d/);
            } finally {
                database.close();
            }
        });

        it("takes the representative sample from the newest `ts`, not the newest `seq`", () => {
            expect.assertions(4);

            const database = createHarness();

            try {
                // `seq` is insert order, but `ts` is caller-supplied on a container
                // lifecycle row — so an out-of-order / clock-skewed push can write an
                // OLDER-`ts` row at a HIGHER `seq`. Here the second append is the older
                // occurrence, so the sample must still come from the first (newer `ts`).
                appendEntries(database.sql, [entry({ errorMessage: "boom at 9000", functionPath: "container:transcoder", outcome: "error", ts: 9000 })]);
                appendEntries(database.sql, [entry({ errorMessage: "boom at 1000", functionPath: "container:transcoder", outcome: "error", ts: 1000 })]);

                const issues = readErrorIssues(database.sql);

                expect(issues).toHaveLength(1);
                expect(issues[0]!.firstSeen).toBe(1000);
                expect(issues[0]!.lastSeen).toBe(9000);
                // Must describe the same occurrence `lastSeen` points at.
                expect(issues[0]!.sampleMessage).toBe("boom at 9000");
            } finally {
                database.close();
            }
        });

        it("collapses a bot sweep into one Issue and never folds an ok row", () => {
            expect.assertions(3);

            const database = createHarness();

            try {
                appendEntries(database.sql, [
                    entry({ errorMessage: "no route for GET /wp-admin/install.php", functionPath: "http:router", outcome: "error", ts: 1 }),
                ]);
                appendEntries(database.sql, [entry({ errorMessage: "no route for GET /.env", functionPath: "http:router", outcome: "error", ts: 2 })]);
                // An `ok` dispatch must never surface as an Issue.
                appendEntries(database.sql, [entry({ functionPath: "http:router", outcome: "ok", ts: 3 })]);

                const issues = readErrorIssues(database.sql);

                expect(issues).toHaveLength(1);
                expect(issues[0]!.count).toBe(2);
                expect(issues[0]!.hash).toMatch(/^[0-9a-f]{16}$/);
            } finally {
                database.close();
            }
        });

        it("keeps distinct functions in separate Issues, most-recently-active first", () => {
            expect.assertions(3);

            const database = createHarness();

            try {
                appendEntries(database.sql, [entry({ errorMessage: "boom", functionPath: "a:b", outcome: "error", ts: 1000 })]);
                appendEntries(database.sql, [entry({ errorMessage: "boom", functionPath: "c:d", outcome: "error", ts: 2000 })]);

                const issues = readErrorIssues(database.sql);

                expect(issues).toHaveLength(2);
                // Same message under a different function → a different hash.
                expect(issues[0]!.hash).not.toBe(issues[1]!.hash);
                // Ordered by lastSeen desc: c:d (ts 2000) before a:b (ts 1000).
                expect(issues.map((issue) => issue.culprit)).toEqual(["c:d", "a:b"]);
            } finally {
                database.close();
            }
        });

        it("folds container crash rows beside Worker errors", () => {
            expect.assertions(2);

            const database = createHarness();

            try {
                appendEntries(database.sql, [entry({ errorMessage: "exited with code 137", functionPath: "container:transcoder", outcome: "error", ts: 1 })]);
                appendEntries(database.sql, [entry({ errorMessage: "exited with code 137", functionPath: "container:transcoder", outcome: "error", ts: 2 })]);

                const issues = readErrorIssues(database.sql);

                expect(issues).toHaveLength(1);
                expect(issues[0]!.culprit).toBe("container:transcoder");
            } finally {
                database.close();
            }
        });

        it("honours the functionPathPrefix filter", () => {
            expect.assertions(1);

            const database = createHarness();

            try {
                appendEntries(database.sql, [entry({ errorMessage: "boom", functionPath: "messages:list", outcome: "error", ts: 1 })]);
                appendEntries(database.sql, [entry({ errorMessage: "boom", functionPath: "posts:list", outcome: "error", ts: 2 })]);

                const issues = readErrorIssues(database.sql, { functionPathPrefix: "messages:" });

                expect(issues.map((issue) => issue.culprit)).toEqual(["messages:list"]);
            } finally {
                database.close();
            }
        });

        it("defaults an untriaged Issue to status open with no assignee or severity", () => {
            expect.assertions(3);

            const database = createHarness();

            try {
                appendEntries(database.sql, [entry({ errorMessage: "boom", functionPath: "a:b", outcome: "error", ts: 1 })]);

                const [issue] = readErrorIssues(database.sql);

                expect(issue!.status).toBe("open");
                expect(issue!.assignee).toBeUndefined();
                expect(issue!.severity).toBeUndefined();
            } finally {
                database.close();
            }
        });

        it("folds persisted triage state (status, assignee, severity) into the Issue", () => {
            expect.assertions(3);

            const database = createHarness();

            try {
                appendEntries(database.sql, [entry({ errorMessage: "boom", functionPath: "a:b", outcome: "error", ts: 1000 })]);
                const [before] = readErrorIssues(database.sql);
                // Resolve at a time AFTER the last occurrence, so it stays resolved.
                upsertIssueState(database.sql, before!.hash, { assignee: "alice", severity: "high", status: "resolved" }, 5000, "alice");

                const [after] = readErrorIssues(database.sql);

                expect(after!.status).toBe("resolved");
                expect(after!.assignee).toBe("alice");
                expect(after!.severity).toBe("high");
            } finally {
                database.close();
            }
        });

        it("auto-reopens a resolved Issue that errs again after the resolution", () => {
            expect.assertions(2);

            const database = createHarness();

            try {
                appendEntries(database.sql, [entry({ errorMessage: "boom", functionPath: "a:b", outcome: "error", ts: 1000 })]);
                const [issue] = readErrorIssues(database.sql);
                // Resolve at ts 2000...
                upsertIssueState(database.sql, issue!.hash, { status: "resolved" }, 2000);
                // ...then a NEW occurrence lands at ts 3000 (a regression).
                appendEntries(database.sql, [entry({ errorMessage: "boom", functionPath: "a:b", outcome: "error", ts: 3000 })]);

                const [reopened] = readErrorIssues(database.sql);

                expect(reopened!.status).toBe("open");
                // The persisted state row still says resolved; the reopen is derived, not written.
                expect(reopened!.stateUpdatedAt).toBe(2000);
            } finally {
                database.close();
            }
        });

        it("keeps an ignored Issue sticky even when it errs again", () => {
            expect.assertions(1);

            const database = createHarness();

            try {
                appendEntries(database.sql, [entry({ errorMessage: "boom", functionPath: "a:b", outcome: "error", ts: 1000 })]);
                const [issue] = readErrorIssues(database.sql);
                upsertIssueState(database.sql, issue!.hash, { status: "ignored" }, 2000);
                appendEntries(database.sql, [entry({ errorMessage: "boom", functionPath: "a:b", outcome: "error", ts: 3000 })]);

                const [still] = readErrorIssues(database.sql);

                expect(still!.status).toBe("ignored");
            } finally {
                database.close();
            }
        });

        it("filters by triage status after the fold (auto-reopen included)", () => {
            expect.assertions(2);

            const database = createHarness();

            try {
                appendEntries(database.sql, [entry({ errorMessage: "boom", functionPath: "a:b", outcome: "error", ts: 1000 })]);
                appendEntries(database.sql, [entry({ errorMessage: "boom", functionPath: "c:d", outcome: "error", ts: 1000 })]);
                const issues = readErrorIssues(database.sql);
                const ab = issues.find((issue) => issue.culprit === "a:b")!;
                const cd = issues.find((issue) => issue.culprit === "c:d")!;
                upsertIssueState(database.sql, ab.hash, { status: "resolved" }, 5000);
                upsertIssueState(database.sql, cd.hash, { status: "ignored" }, 5000);

                expect(readErrorIssues(database.sql, { status: "resolved" }).map((issue) => issue.culprit)).toEqual(["a:b"]);
                expect(readErrorIssues(database.sql, { status: "ignored" }).map((issue) => issue.culprit)).toEqual(["c:d"]);
            } finally {
                database.close();
            }
        });
    });

    describe("errorMessage redaction reaches every sink, grouping stays keyed on the raw message", () => {
        afterEach(() => {
            vi.restoreAllMocks();
        });

        it("masks a PII-bearing errorMessage at the durable row, the Logpush event, and the Issues sampleMessage alike", () => {
            expect.assertions(4);

            const database = createHarness();
            const error = vi.spyOn(console, "error").mockImplementation(() => {});

            try {
                const raw = entry({
                    errorMessage: "contact alice@example.com to resolve order 12345",
                    functionPath: "billing:charge",
                    outcome: "error",
                    ts: 1000,
                });

                appendEntries(database.sql, [raw]);
                emitRequestLogEvent(raw);

                // Sink 1: the durable `__lunora_reqlog__` row.
                const [row] = readRequestLog(database.sql);

                expect(row!.errorMessage).not.toContain("alice@example.com");

                // Sink 2: the console/Logpush event.
                const event = JSON.parse(error.mock.calls.at(0)?.at(0) as string) as Record<string, unknown>;

                expect(event.error as string).not.toContain("alice@example.com");

                // Sink 3: the Issues panel / AI-prompt sampleMessage.
                const [issue] = readErrorIssues(database.sql);

                expect(issue!.sampleMessage).not.toContain("alice@example.com");
                // Grouping still keys off the RAW pre-redaction message — a stable hash.
                expect(issue!.hash).toMatch(/^[0-9a-f]{16}$/);
            } finally {
                database.close();
            }
        });
    });

    describe("emitRequestLogEvent (PLAN3 §3.3 Logpush emit)", () => {
        afterEach(() => {
            vi.restoreAllMocks();
        });

        it("emits a lunora-attributed structured event with args + identity redacted", () => {
            expect.assertions(8);

            const log = vi.spyOn(console, "log").mockImplementation(() => {});

            emitRequestLogEvent(
                entry({
                    cacheHit: true,
                    identity: { email: "alice@example.com", roles: ["admin"] },
                    redactedArgs: { token: "s3cr3t" },
                    shardKey: "room-9",
                    tablesRead: ["messages"],
                    userId: "user-1",
                }),
            );

            expect(log).toHaveBeenCalledTimes(1);

            const event = JSON.parse(log.mock.calls.at(0)?.at(0) as string) as Record<string, unknown>;

            expect(event).toMatchObject({ function: "messages:list", outcome: "ok", shard: "room-9", source: "lunora", type: "request", userId: "user-1" });
            expect(event.cacheHit).toBe(true);
            expect(event.tablesRead).toEqual(["messages"]);
            // Sensitive arg/identity values are masked, never emitted verbatim — shape preserved.
            expect((event.args as Record<string, unknown>).token).not.toBe("s3cr3t");
            expect(Object.keys(event.identity as Record<string, unknown>).toSorted((a, b) => a.localeCompare(b))).toEqual(["email", "roles"]);
            expect(JSON.stringify(event)).not.toContain("s3cr3t");
            expect(JSON.stringify(event)).not.toContain("alice@example.com");
        });

        it("carries the trace id so a SIEM can join the event to the collector's spans", () => {
            expect.assertions(1);

            const log = vi.spyOn(console, "log").mockImplementation(() => {});

            emitRequestLogEvent(entry({ traceId: TRACE_ID }));

            const event = JSON.parse(log.mock.calls.at(0)?.at(0) as string) as Record<string, unknown>;

            expect(event.traceId).toBe(TRACE_ID);
        });

        it("carries the cloudflare ray id so the event can be found in Cloudflare Traces", () => {
            expect.assertions(2);

            const log = vi.spyOn(console, "log").mockImplementation(() => {});

            emitRequestLogEvent(entry({ rayId: "8f2a1b3c4d5e6f70" }));
            emitRequestLogEvent(entry({}));

            const withRay = JSON.parse(log.mock.calls.at(0)?.at(0) as string) as Record<string, unknown>;
            const withoutRay = JSON.parse(log.mock.calls.at(1)?.at(0) as string) as Record<string, unknown>;

            expect(withRay.rayId).toBe("8f2a1b3c4d5e6f70");
            // Absent off the edge — and `JSON.stringify` drops the undefined key.
            expect(withoutRay).not.toHaveProperty("rayId");
        });

        it("carries a --remote-data dispatch's data source on the event", () => {
            expect.assertions(1);

            const log = vi.spyOn(console, "log").mockImplementation(() => {});

            emitRequestLogEvent(entry({ dataSource: { changelogSeq: 7, environment: "staging" } }));

            const event = JSON.parse(log.mock.calls.at(0)?.at(0) as string) as Record<string, unknown>;

            expect(event.dataSource).toStrictEqual({ changelogSeq: 7, environment: "staging" });
        });

        it("carries the deploy attribution so 'did this start with a deploy?' is a group-by", () => {
            expect.assertions(2);

            const log = vi.spyOn(console, "log").mockImplementation(() => {});

            emitRequestLogEvent(entry({ deploymentId: "dep-abc123", versionTag: "v42" }));

            const event = JSON.parse(log.mock.calls.at(0)?.at(0) as string) as Record<string, unknown>;

            expect(event.deploymentId).toBe("dep-abc123");
            expect(event.versionTag).toBe("v42");
        });

        it("omits the deploy fields when the version_metadata binding is not declared", () => {
            expect.assertions(2);

            const log = vi.spyOn(console, "log").mockImplementation(() => {});

            emitRequestLogEvent(entry({}));

            const event = JSON.parse(log.mock.calls.at(0)?.at(0) as string) as Record<string, unknown>;

            expect(event).not.toHaveProperty("deploymentId");
            expect(event).not.toHaveProperty("versionTag");
        });

        it("captureRaw emits un-redacted args/identity (the dev escape hatch)", () => {
            expect.assertions(2);

            const log = vi.spyOn(console, "log").mockImplementation(() => {});

            emitRequestLogEvent(entry({ identity: { email: "alice@example.com" }, redactedArgs: { token: "s3cr3t" } }), { captureRaw: true });

            const event = JSON.parse(log.mock.calls.at(0)?.at(0) as string) as Record<string, unknown>;

            expect(event.args).toEqual({ token: "s3cr3t" });
            expect(event.identity).toEqual({ email: "alice@example.com" });
        });

        it("routes an error outcome to console.error and carries the message", () => {
            expect.assertions(3);

            const error = vi.spyOn(console, "error").mockImplementation(() => {});
            const log = vi.spyOn(console, "log").mockImplementation(() => {});

            emitRequestLogEvent(entry({ errorMessage: "boom", outcome: "error" }));

            expect(log).not.toHaveBeenCalled();
            expect(error).toHaveBeenCalledTimes(1);

            expect(JSON.parse(error.mock.calls.at(0)?.at(0) as string)).toMatchObject({ error: "boom", outcome: "error" });
        });
    });

    describe("renderLogMessage", () => {
        it("passes strings through verbatim and JSON-serialises other values, space-joined", () => {
            expect.assertions(1);

            expect(renderLogMessage(["loaded", 3, { id: "x" }, true])).toBe('loaded 3 {"id":"x"} true');
        });

        it("renders an Error as `Name: message`, not the `{}` JSON.stringify gives it", () => {
            expect.assertions(1);

            expect(renderLogMessage(["failed", new TypeError("db down")])).toBe("failed TypeError: db down");
        });

        it("falls back to String() for an unserialisable (circular) value rather than throwing", () => {
            expect.assertions(1);

            const circular: Record<string, unknown> = {};
            circular.self = circular;

            expect(() => renderLogMessage([circular])).not.toThrow();
        });
    });

    describe("emitLogEvent (ctx.log → console)", () => {
        afterEach(() => {
            vi.restoreAllMocks();
        });

        it("emits the rendered message but NOT the raw args (no secret leak into Workers Logs)", () => {
            expect.assertions(3);

            const log = vi.spyOn(console, "log").mockImplementation(() => {});

            emitLogEvent({
                args: ["hello", { token: "s3cr3t" }],
                functionPath: "messages:list",
                level: "info",
                message: 'hello {"token":"s3cr3t"}',
                shardKey: "room-9",
                ts: 1000,
                userId: "user-1",
            });

            expect(log).toHaveBeenCalledTimes(1);

            const line = log.mock.calls.at(0)?.at(0) as string;
            const event = JSON.parse(line) as Record<string, unknown>;

            expect(event).toMatchObject({
                function: "messages:list",
                level: "info",
                // The rendered message goes through the same credential masking as
                // `fields`: the console line is what Workers Logs / Logpush keep.
                message: 'hello {"token":"<REDACTED>"}',
                shard: "room-9",
                source: "lunora",
                type: "log",
                userId: "user-1",
            });
            // The structured `args` array is deliberately omitted from the console event;
            // it stays on the opt-in `onLog` sink.
            expect(event.args).toBeUndefined();
        });

        it("routes error to console.error and warn to console.warn", () => {
            expect.assertions(2);

            const error = vi.spyOn(console, "error").mockImplementation(() => {});
            const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

            emitLogEvent({ args: [], functionPath: "a:b", level: "error", message: "boom", ts: 1 });
            emitLogEvent({ args: [], functionPath: "a:b", level: "warn", message: "careful", ts: 2 });

            expect(error).toHaveBeenCalledTimes(1);
            expect(warn).toHaveBeenCalledTimes(1);
        });

        it("masks a PII-bearing structured fields bag on the console line", () => {
            expect.assertions(3);

            const log = vi.spyOn(console, "log").mockImplementation(() => {});

            emitLogEvent({
                args: ["charged", { email: "a@b.com", token: "abc-123" }],
                fields: { email: "a@b.com", token: "abc-123" },
                functionPath: "pay:charge",
                level: "info",
                message: "charged",
                ts: 1000,
            });

            const event = JSON.parse(log.mock.calls.at(0)?.at(0) as string) as Record<string, unknown>;
            const fields = event.fields as Record<string, unknown>;

            expect(fields.email).not.toBe("a@b.com");
            expect(fields.token).not.toBe("abc-123");
            // Keys survive — only the values are masked, matching args/identity/error.
            expect(Object.keys(fields).toSorted((a, b) => a.localeCompare(b))).toEqual(["email", "token"]);
        });

        it("captureRaw (via options) emits an un-redacted fields bag", () => {
            expect.assertions(1);

            const log = vi.spyOn(console, "log").mockImplementation(() => {});

            emitLogEvent(
                { args: [], fields: { email: "a@b.com" }, functionPath: "pay:charge", level: "info", message: "charged", ts: 1000 },
                { captureRaw: true },
            );

            const event = JSON.parse(log.mock.calls.at(0)?.at(0) as string) as Record<string, unknown>;

            expect(event.fields).toEqual({ email: "a@b.com" });
        });
    });

    describe("sinceSeq forward paging", () => {
        it("returns a contiguous run from the cursor so advancing it never skips a row", () => {
            expect.assertions(3);

            const database = createHarness();

            try {
                for (let index = 0; index < 10; index += 1) {
                    appendEntries(database.sql, [entry({ ts: 1000 + index })]);
                }

                // A limit smaller than the backlog pages forward from the cursor; it must not drop the middle.
                const page = readRequestLog(database.sql, { limit: 3, sinceSeq: 1 });

                expect(page.map((row) => row.seq)).toStrictEqual([2, 3, 4]);

                const next = readRequestLog(database.sql, { limit: 3, sinceSeq: page.at(-1)!.seq });

                expect(next.map((row) => row.seq)).toStrictEqual([5, 6, 7]);

                // The un-cursored read is a "show me the tail" query and stays
                // newest-first — that is what the studio's Logs tab renders.
                expect(readRequestLog(database.sql, { limit: 3 }).map((row) => row.seq)).toStrictEqual([10, 9, 8]);
            } finally {
                database.close();
            }
        });
    });

    describe("ensureRequestLogTable per-handle memoization", () => {
        it("issues no CREATE TABLE and no ALTER TABLE on a second append against the same handle", () => {
            expect.assertions(2);

            const database = createHarness();

            try {
                // Warm the handle.
                appendEntries(database.sql, [entry()]);

                const original = database.sql.exec.bind(database.sql);
                const seen: string[] = [];

                vi.spyOn(database.sql, "exec").mockImplementation((query: string, ...parameters: unknown[]) => {
                    seen.push(query);

                    return (original as (q: string, ...p: unknown[]) => ReturnType<typeof original>)(query, ...parameters);
                });

                appendEntries(database.sql, [entry()]);

                // DDL must not re-run per dispatch: an ALTER of an existing column throws and is swallowed.
                expect(seen.some((query) => query.includes("CREATE TABLE"))).toBe(false);
                expect(seen.some((query) => query.includes("ALTER TABLE"))).toBe(false);
            } finally {
                vi.restoreAllMocks();
                database.close();
            }
        });

        it("re-ensures on a fresh post-hibernation handle over the same storage", () => {
            expect.assertions(1);

            const database = createHarness();

            try {
                appendEntries(database.sql, [entry()]);

                // A new isolate's handle has a cold WeakSet; the memo must not be
                // global, or a genuinely new handle would skip a needed CREATE.
                const fresh = freshHandleOver(database);

                appendEntries(fresh, [entry()]);

                expect(readRequestLog(fresh)).toHaveLength(2);
            } finally {
                database.close();
            }
        });
    });
};

export default runRequestLogScenarios;
