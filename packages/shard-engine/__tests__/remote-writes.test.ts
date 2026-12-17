import { v } from "@lunora/values";
import { beforeEach, describe, expect, it } from "vitest";

import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "../src/ctx-db";
import type { RemoteWrite, RemoteWriteOwnerView } from "../src/remote-writes";
import {
    applicationRowChanges,
    parseRemoteWriteSet,
    recordRemoteWrites,
    refuseRemoteSideEffects,
    refuseRemoteWrites,
    REMOTE_WRITE_SIDE_EFFECTS,
    remoteWriteConflictError,
    remoteWriteRefusals,
    replayRemoteWrites,
    triggerInsertedIdIn,
    validateRemoteWriteSet,
} from "../src/remote-writes";
import { RLS_UNWRAP_SYMBOL } from "../src/rls-guard";
import type { DatabaseWriterLike, SchemaLike } from "../src/schema-types";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * Plan 798 phase 2: a `lunora dev --allow-remote-writes` mutation's logical writes are recorded on the mirror,
 * validated against the deployed changelog and replayed through the deployed writer.
 */

const owner = (overrides: Partial<{ cursor: number; epoch: string; floor: number | undefined; touched: string[] }> = {}): RemoteWriteOwnerView => {
    const { cursor = 10, epoch = "e1", floor = 1, touched = [] } = overrides;

    return {
        cursor: () => cursor,
        epoch: () => epoch,
        keyFloor: () => floor,
        touches: (_sinceSeq, tables) => touched.some((table) => tables.has(table)),
    };
};

/** A writer double that records every call it gets, as the deployed writer would receive them. */
const fakeWriter = (overrides: Partial<Record<string, unknown>> = {}): { calls: unknown[][]; writer: DatabaseWriterLike } => {
    const calls: unknown[][] = [];
    const method =
        (name: string, answer: (...args: unknown[]) => unknown = () => undefined) =>
        async (...args: unknown[]): Promise<unknown> => {
            calls.push([name, ...args]);

            return answer(...args);
        };
    const writer = {
        delete: method("delete"),
        deleteAll: method("deleteAll"),
        deleteMany: method("deleteMany"),
        deleteWhere: method("deleteWhere"),
        get: method("get", () => null),
        insert: method("insert", () => "minted-1"),
        insertMany: method("insertMany", () => ["m1", null, "m3"]),
        insertManyUnsafe: method("insertManyUnsafe", (_table, docs) => (docs as unknown[]).map((_, index) => `u${String(index)}`)),
        patch: method("patch"),
        patchIf: method("patchIf", (_table, id) => {
            return { applied: id === "hit" };
        }),
        patchMany: method("patchMany"),
        patchWhere: method("patchWhere"),
        replace: method("replace"),
        restore: method("restore"),
        wipeShard: method("wipeShard"),
        ...overrides,
    } as unknown as DatabaseWriterLike;

    return { calls, writer };
};

describe("validateRemoteWriteSet", () => {
    const set = { baseSeq: 5, epoch: "e1", tables: ["posts"] };

    it("accepts a set nothing it read or wrote has changed since", () => {
        expect.assertions(2);
        expect(validateRemoteWriteSet(owner({ touched: ["comments"] }), set)).toBeUndefined();
        // The floor sits right after the position: every entry since is still retained.
        expect(validateRemoteWriteSet(owner({ floor: 6 }), set)).toBeUndefined();
    });

    it("refuses a set whose tables changed since its position", () => {
        expect.assertions(1);
        expect(validateRemoteWriteSet(owner({ touched: ["posts"] }), set)).toBe("changed");
    });

    it("refuses a position the changelog was compacted past", () => {
        expect.assertions(1);
        expect(validateRemoteWriteSet(owner({ floor: 7 }), set)).toBe("below-floor");
    });

    it("refuses another epoch, and a position the deployed shard never reached", () => {
        expect.assertions(2);
        expect(validateRemoteWriteSet(owner({ epoch: "e2" }), set)).toBe("forked");
        expect(validateRemoteWriteSet(owner({ cursor: 4 }), set)).toBe("forked");
    });

    it("answers a conflict as a retryable 409 carrying the deployed cursor", () => {
        expect.assertions(3);

        const error = remoteWriteConflictError("changed", 12);

        expect(error.code).toBe("REMOTE_WRITE_CONFLICT");
        expect(error.status).toBe(409);
        expect(error.data).toStrictEqual({ conflict: "changed", cursor: 12 });
    });
});

describe("parseRemoteWriteSet", () => {
    const valid = { baseSeq: 2, epoch: "e1", tables: ["posts"], writes: [{ doc: { title: "a" }, id: "p1", op: "insert", table: "posts" }] };

    it("keeps a well-formed set and only the identity fields it knows", () => {
        expect.assertions(1);
        expect(parseRemoteWriteSet({ ...valid, identity: { extra: 1, userId: "u1" } })).toStrictEqual({ ...valid, identity: { userId: "u1" } });
    });

    it("keeps the cap a bulk insert raised", () => {
        expect.assertions(1);

        const writes = [{ docs: [{ _id: "u1" }], limit: 5000, op: "insertManyUnsafe", table: "posts" }];

        expect(parseRemoteWriteSet({ ...valid, writes }).writes).toStrictEqual(writes);
    });

    it("keeps every limit the local writer accepts, Infinity and 0 included", () => {
        expect.assertions(1);

        const writes = [
            { docs: [{ _id: "u1" }], limit: Number.POSITIVE_INFINITY, op: "insertManyUnsafe", table: "posts" },
            { limit: 0, op: "deleteWhere", table: "posts", where: {} },
            { limit: 0, op: "patchWhere", patch: { done: true }, table: "posts", where: {} },
        ];

        expect(parseRemoteWriteSet({ ...valid, writes }).writes).toStrictEqual(writes);
    });

    it.each([
        [{ ...valid, baseSeq: -1 }, /baseSeq/u],
        [{ ...valid, writes: [] }, /non-empty/u],
        [{ ...valid, tables: [1] }, /tables/u],
        [{ ...valid, epoch: "" }, /epoch/u],
        [{ ...valid, writes: [{ op: "wipeShard", table: "posts" }] }, /unknown op/u],
        [{ ...valid, writes: [{ id: "p1", op: "patch", patch: "x", table: "posts" }] }, /patch/u],
        [{ ...valid, writes: [{ limit: -1, op: "deleteWhere", table: "posts", where: {} }] }, /limit/u],
        [{ ...valid, writes: [{ limit: 1.5, op: "deleteWhere", table: "posts", where: {} }] }, /limit/u],
    ])("refuses a malformed set: %o", (args, message) => {
        expect.assertions(2);

        let caught: unknown;

        try {
            parseRemoteWriteSet(args);
        } catch (error) {
            caught = error;
        }

        expect((caught as { code?: string }).code).toBe("BAD_REQUEST");
        expect((caught as Error).message).toMatch(message);
    });
});

describe("replayRemoteWrites", () => {
    it("replays in order, keeping each insert's id as a trusted explicit id that still checks its references", async () => {
        expect.assertions(1);

        const uuid = "0f8fad5b-d9cb-469f-a165-70867728950e";
        const { calls, writer } = fakeWriter();

        await replayRemoteWrites(writer, [
            { doc: { title: "a" }, id: uuid, op: "insert", table: "posts" },
            { doc: { title: "b" }, id: "k57abc", op: "insert", table: "posts" },
            { id: uuid, op: "patch", patch: { title: "c" }, table: "posts" },
            { hard: true, id: "k57abc", op: "delete", table: "posts" },
            { limit: 2, op: "patchWhere", patch: { done: true }, table: "todos", where: { done: false } },
            { docs: [{ _id: "u1" }], limit: 5000, op: "insertManyUnsafe", table: "posts" },
        ]);

        expect(calls).toStrictEqual([
            ["insert", "posts", { _id: uuid, title: "a" }, { allowExplicitId: true, checkForeignKeys: true }],
            ["insert", "posts", { _id: "k57abc", title: "b" }, { allowExplicitId: true, checkForeignKeys: true }],
            ["patch", "posts", uuid, { title: "c" }],
            ["delete", "posts", "k57abc", { hard: true }],
            ["patchWhere", "todos", { patch: { done: true }, where: { done: false } }, { limit: 2 }],
            // The cap the local call raised: without it a batch over the default limit fails deployed-side.
            ["insertManyUnsafe", "posts", [{ _id: "u1" }], { allowExplicitId: true, limit: 5000 }],
        ]);
    });

    it("refuses an op the deployed writer does not have", async () => {
        expect.assertions(1);

        const { writer } = fakeWriter({ restore: undefined });

        await expect(replayRemoteWrites(writer, [{ id: "p1", op: "restore", table: "posts" }])).rejects.toMatchObject({ code: "NOT_IMPLEMENTED" });
    });
});

describe("a mirror's insert replayed through a deployed writer", () => {
    let minted: number;
    const schema = {
        tables: {
            customers: { indexes: [], shape: { name: v.string() } },
            orders: {
                indexes: [],
                // A factory that answers differently each call, as a random or time-based default does.
                shape: {
                    customerId: v.id("customers"),
                    token: v.string().$defaultFn(() => {
                        minted += 1;

                        return `token-${String(minted)}`;
                    }),
                },
            },
        },
    } as unknown as SchemaLike;

    beforeEach(() => {
        minted = 0;
    });

    /** A shard writer over its own SQLite, holding customer "c1" unless `withCustomer` is false. */
    const shard = async (now: number, withCustomer = true, reads: string[] = [], foreignKeyReads: string[] = []) => {
        const harness = createSqliteExec();

        runShardMigrations(harness.sql, schema);

        const writer = createShardContextDatabase({
            clock: () => now,
            onForeignKeyRead: (table) => foreignKeyReads.push(table),
            onRead: (table) => reads.push(table),
            schema,
            sql: harness.sql,
        });

        if (withCustomer) {
            await writer.insert("customers", { _id: "c1", name: "ada" }, { allowExplicitId: true });
        }

        return { close: harness.close, writer };
    };

    const capture = (writes: RemoteWrite[]) => {
        return {
            capture: () => {
                return { dropped: [], writes };
            },
            globalTables: new Set<string>(),
            memoryTables: new Set<string>(),
            refuse: (reason: string) => new Error(reason),
            rowChanges: () => 0,
        };
    };

    it("lets a handler catch a write that failed before it wrote, as SQLite's change count tells", async () => {
        expect.assertions(2);

        const harness = createSqliteExec();

        runShardMigrations(harness.sql, schema);

        const writer = createShardContextDatabase({ schema, sql: harness.sql });
        const held = { dropped: [], writes: [] as RemoteWrite[] } as { dropped: never[]; refused?: Error; writes: RemoteWrite[] };
        const database = recordRemoteWrites(writer, {
            ...capture([]),
            capture: () => held,
            rowChanges: () => Number(harness.sql.exec("SELECT total_changes() AS n").one()["n"]),
        });

        await database.insert("customers", { _id: "c1", name: "ada" }, { allowExplicitId: true });

        // The same id again: the unique conflict raises before any row changes.
        await expect(database.insert("customers", { _id: "c1", name: "bob" }, { allowExplicitId: true })).rejects.toThrow(/unique/u);

        expect(held.refused).toBeUndefined();

        harness.close();
    });

    it("lets a handler catch a unique conflict on a .commitOrdered() table, whose counter bump stores no row", async () => {
        expect.assertions(3);

        const harness = createSqliteExec();
        const ordered = { tables: { events: { commitOrderedMode: true, indexes: [], shape: { name: v.string() } } } } as unknown as SchemaLike;

        runShardMigrations(harness.sql, ordered);
        // An earlier mutation's row, so the capture's first write conflicts with it.
        await createShardContextDatabase({ inTransaction: () => true, schema: ordered, sql: harness.sql }).insert(
            "events",
            { _id: "e1", name: "first" },
            { allowExplicitId: true },
        );

        const held = { dropped: [], writes: [] as RemoteWrite[] } as { dropped: never[]; refused?: Error; writes: RemoteWrite[] };
        const database = recordRemoteWrites(createShardContextDatabase({ inTransaction: () => true, schema: ordered, sql: harness.sql }), {
            ...capture([]),
            capture: () => held,
            rowChanges: () => applicationRowChanges(harness.sql),
        });

        // The first write of the mutation allocates the commit sequence, then its INSERT conflicts.
        await expect(database.insert("events", { _id: "e1", name: "again" }, { allowExplicitId: true })).rejects.toThrow(/unique/u);

        await database.patch("events", "e1", { name: "fallback" });

        expect(held.refused).toBeUndefined();
        expect(held.writes).toStrictEqual([{ id: "e1", op: "patch", patch: { name: "fallback" }, table: "events" }]);

        harness.close();
    });

    it("stores the row the mirror stored, its $defaultFn value and _creationTime included", async () => {
        expect.assertions(3);

        const mirror = await shard(1000);
        const deployed = await shard(2000);
        const writes: RemoteWrite[] = [];
        // The id the mirror mints is a UUID, which the handler may already have handed to its client.
        const id = await recordRemoteWrites(mirror.writer, capture(writes)).insert("orders", { customerId: "c1" });

        await replayRemoteWrites(deployed.writer, writes);

        const stored = await mirror.writer.get("orders", id);

        expect(stored).toMatchObject({ _creationTime: 1000, token: "token-1" });
        await expect(deployed.writer.get("orders", id)).resolves.toStrictEqual(stored);
        expect(minted).toBe(1);

        mirror.close();
        deployed.close();
    });

    it("refuses an insert whose parent the deployed shard does not hold", async () => {
        expect.assertions(2);

        const mirror = await shard(1000);
        const deployed = await shard(2000, false);
        const writes: RemoteWrite[] = [];
        const id = await recordRemoteWrites(mirror.writer, capture(writes)).insert("orders", { customerId: "c1" });

        await expect(replayRemoteWrites(deployed.writer, writes)).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
        await expect(deployed.writer.get("orders", id)).resolves.toBeNull();

        mirror.close();
        deployed.close();
    });

    it("reports the parent's table as read, so a set conflicts when the parent changes under it", async () => {
        expect.assertions(1);

        const foreignKeyReads: string[] = [];
        const mirror = await shard(1000, true, [], foreignKeyReads);

        await mirror.writer.insert("orders", { customerId: "c1" });

        expect(foreignKeyReads).toContain("customers");

        mirror.close();
    });

    it("keeps the parent out of onRead, so a reactor or live query does not re-run on the parent's writes", async () => {
        expect.assertions(1);

        const reads: string[] = [];
        const mirror = await shard(1000, true, reads);

        await mirror.writer.insert("orders", { customerId: "c1" });

        expect(reads).not.toContain("customers");

        mirror.close();
    });
});

describe("recordRemoteWrites", () => {
    const hooks = (
        writes: RemoteWrite[] | undefined,
        globalTables: string[] = [],
        dropped: { id: string; table: string }[] = [],
        memoryTables: string[] = [],
    ) => {
        return {
            capture: () => (writes === undefined ? undefined : { dropped, writes }),
            globalTables: new Set(globalTables),
            memoryTables: new Set(memoryTables),
            refuse: (reason: string) => new Error(`refused: ${reason}`),
            rowChanges: () => 0,
        };
    };

    it("ships the rows the mirror stored for every insert, which the trusted replay keeps as stored", async () => {
        expect.assertions(1);

        const uuid = "0f8fad5b-d9cb-469f-a165-70867728950e";
        const writes: RemoteWrite[] = [];
        // The mirror stored `v.from` output (a number) where the handler passed a string.
        const stored = (id: string): Record<string, unknown> => {
            return { _commitSeq: 9, _creationTime: 100, _id: id, n: 42 };
        };
        const { writer } = fakeWriter({
            get: async (_table: string, id: string) => stored(id),
            insert: async (_table: string, _document: unknown, options?: { clientId?: string }) => options?.clientId ?? "k57abc",
        });
        const database = recordRemoteWrites(writer, hooks(writes));

        await database.insertManyUnsafe?.("posts", [{ n: "42" }]);
        await database.insert("posts", { n: "42" });
        await database.insert("posts", { n: "42" }, { clientId: uuid });

        expect(writes).toStrictEqual([
            { docs: [{ _creationTime: 100, _id: "u0", n: 42 }], op: "insertManyUnsafe", table: "posts" },
            { doc: { _creationTime: 100, _id: "k57abc", n: 42 }, id: "k57abc", op: "insert", table: "posts" },
            { doc: { _creationTime: 100, _id: uuid, n: 42 }, id: uuid, op: "insert", table: "posts" },
        ]);
    });

    it("leaves out the patches .dropStalePatches() dropped on the mirror", async () => {
        expect.assertions(1);

        const writes: RemoteWrite[] = [];
        const dropped: { id: string; table: string }[] = [];
        const drop = (table: string, id: string): void => {
            if (id === "stale" || id === "stale-2") {
                dropped.push({ id, table });
            }
        };
        const { writer } = fakeWriter({
            patch: async (table: string, id: string) => {
                drop(table, id);
            },
            patchMany: async (table: string, patches: { id: string }[]) => {
                for (const entry of patches) {
                    drop(table, entry.id);
                }

                return { patched: patches.length };
            },
            patchWhere: async (table: string, _args: unknown, options?: { limit?: number }) => {
                drop(table, "stale");

                return { patched: options?.limit === 1 ? 1 : 3 };
            },
        });
        const database = recordRemoteWrites(writer, hooks(writes, [], dropped));

        await database.patch("posts", "stale", { n: 1 });
        await database.patch("posts", "fresh", { n: 2 });
        await database.patchMany?.("posts", [
            { id: "stale-2", patch: { n: 3 } },
            { id: "fresh", patch: { n: 4 } },
        ]);
        await database.patchWhere?.("posts", { patch: { n: 5 }, where: { done: false } }, { limit: 3 });
        // Its one matched row was the stale one: nothing applied.
        await database.patchWhere?.("posts", { patch: { n: 6 }, where: { done: false } }, { limit: 1 });

        expect(writes).toStrictEqual([
            { id: "fresh", op: "patch", patch: { n: 2 }, table: "posts" },
            { id: "fresh", op: "patch", patch: { n: 4 }, table: "posts" },
            { limit: 2, op: "patchWhere", patch: { n: 5 }, table: "posts", where: { AND: [{ done: false }, { _id: { notIn: ["stale"] } }] } },
        ]);
    });

    it("refuses a patchMany that names a dropped row twice, as the drop cannot say which entry it was", async () => {
        expect.assertions(3);

        const capture: { dropped: { id: string; table: string }[]; refused?: Error; writes: RemoteWrite[] } = { dropped: [], writes: [] };
        const { writer } = fakeWriter({
            // The status patch is stale; the increment never is, so it applies on the mirror.
            patchMany: async (table: string, patches: { id: string; patch: Record<string, unknown> }[]) => {
                for (const entry of patches) {
                    if ("status" in entry.patch) {
                        capture.dropped.push({ id: entry.id, table });
                    }
                }
            },
        });
        const database = recordRemoteWrites(writer, { ...hooks([]), capture: () => capture });

        await expect(
            database.patchMany?.("posts", [
                { id: "x", patch: { status: "done" } },
                { id: "x", patch: { count: { increment: 1 } } },
            ]),
        ).rejects.toThrow(/patched row "x" more than once/u);
        expect(capture.refused?.message).toMatch(/patchMany on "posts"/u);
        expect(capture.writes).toStrictEqual([]);
    });

    it("leaves out a restore whose marker patch .dropStalePatches() dropped on the mirror", async () => {
        expect.assertions(1);

        const writes: RemoteWrite[] = [];
        const dropped: { id: string; table: string }[] = [];
        const { writer } = fakeWriter({
            // The writer restores through a patch of the marker, which reports its drop as any patch does.
            restore: async (table: string, id: string) => {
                if (id === "stale") {
                    dropped.push({ id, table });
                }
            },
        });
        const database = recordRemoteWrites(writer, hooks(writes, [], dropped));

        await database.restore?.("posts", "stale");
        await database.restore?.("posts", "fresh");

        expect(writes).toStrictEqual([{ id: "fresh", op: "restore", table: "posts" }]);
    });

    it("ships a trusted-id insert as stored before its after-triggers ran, which the deployed replay runs again", async () => {
        expect.assertions(1);

        const writes: RemoteWrite[] = [];
        const inserted = new Map<string, Map<string, Record<string, unknown>>>();
        const { writer } = fakeWriter({
            // An `after` trigger bumped the stored row once the shard's broadcast had noted its first image.
            get: async () => {
                return { _creationTime: 100, _id: "k57abc", n: 42, views: 1 };
            },
            insert: async () => {
                inserted.set("posts", new Map([["k57abc", { _commitSeq: 9, _creationTime: 100, _id: "k57abc", n: 42 }]]));

                return "k57abc";
            },
        });
        const database = recordRemoteWrites(writer, {
            ...hooks(writes),
            capture: () => {
                return { dropped: [], inserted, writes };
            },
        });

        await database.insert("posts", { n: "42" });

        expect(writes).toStrictEqual([{ doc: { _creationTime: 100, _id: "k57abc", n: 42 }, id: "k57abc", op: "insert", table: "posts" }]);
    });

    it("refuses a by-id write to a row a trigger inserted, which the deployed replay mints another id for", async () => {
        expect.assertions(4);

        const writes: RemoteWrite[] = [];
        const capture: {
            dropped: { id: string; table: string }[];
            inserted: Map<string, Map<string, Record<string, unknown>>>;
            refused?: Error;
            writes: RemoteWrite[];
        } = {
            dropped: [],
            // The handler's own insert (`minted-1`) and the audit row its trigger inserted (`t1`).
            inserted: new Map([
                [
                    "posts",
                    new Map([
                        ["minted-1", {}],
                        ["t1", {}],
                    ]),
                ],
            ]),
            writes,
        };
        const { calls, writer } = fakeWriter();
        const database = recordRemoteWrites(writer, { ...hooks(writes), capture: () => capture });

        await database.insert("posts", { title: "a" });
        await database.patch("posts", "minted-1", { title: "b" });

        await expect(database.patch("posts", "t1", { seen: true })).rejects.toThrow(/row "t1", which a trigger inserted/u);
        // A handler that catches it still cannot commit the set without that write.
        expect(capture.refused?.message).toMatch(/patch of "posts"/u);
        expect(calls.map((call) => call[0])).toStrictEqual(["insert", "patch"]);
        expect(writes.map((write) => write.op)).toStrictEqual(["insert", "patch"]);
    });

    it("finds a trigger-inserted id in the result or a write, and ignores the rows the set ships", () => {
        expect.assertions(6);

        const capture = {
            dropped: [],
            // The handler's own insert (`p1`) and the audit row its trigger inserted (`t1`).
            inserted: new Map([
                ["audit", new Map([["t1", {}]])],
                ["posts", new Map([["p1", {}]])],
            ]),
            writes: [{ doc: {}, id: "p1", op: "insert", table: "posts" }] as RemoteWrite[],
        };

        expect(triggerInsertedIdIn(capture, { auditId: "t1", postId: "p1" })).toStrictEqual({ id: "t1", table: "audit" });
        expect(triggerInsertedIdIn(capture, ["p1"])).toBeUndefined();
        expect(
            triggerInsertedIdIn({ ...capture, writes: [...capture.writes, { id: "p1", op: "patch", patch: { auditId: "t1" }, table: "posts" }] }, "ok"),
        ).toStrictEqual({
            id: "t1",
            table: "audit",
        });
        expect(triggerInsertedIdIn({ ...capture, inserted: new Map() }, "t1")).toBeUndefined();
        // A predicate or a stored reference names the local id just as a by-id target does.
        expect(
            triggerInsertedIdIn({ ...capture, writes: [...capture.writes, { op: "deleteWhere", table: "audit", where: { _id: "t1" } }] }, "ok"),
        ).toStrictEqual({ id: "t1", table: "audit" });
        expect(triggerInsertedIdIn({ ...capture, writes: [{ doc: { auditIds: ["t1"] }, id: "p1", op: "insert", table: "posts" }] }, "ok")).toStrictEqual({
            id: "t1",
            table: "audit",
        });
    });

    it("finds a trigger-inserted id among a Set's members and a Map's keys and values", () => {
        expect.assertions(4);

        const capture = { dropped: [], inserted: new Map([["audit", new Map([["t1", {}]])]]), writes: [] as RemoteWrite[] };
        const cyclic = new Map<unknown, unknown>([["self", undefined]]);

        cyclic.set("self", cyclic);

        expect(triggerInsertedIdIn(capture, new Set(["t1"]))).toStrictEqual({ id: "t1", table: "audit" });
        expect(triggerInsertedIdIn(capture, new Map([["t1", true]]))).toStrictEqual({ id: "t1", table: "audit" });
        expect(triggerInsertedIdIn(capture, new Map([["k", "t1"]]))).toStrictEqual({ id: "t1", table: "audit" });
        expect(triggerInsertedIdIn(capture, cyclic)).toBeUndefined();
    });

    it("refuses a write that starts while another is in flight, as the set replays them in the order they finished", async () => {
        expect.assertions(3);

        const capture: { dropped: { id: string; table: string }[]; refused?: Error; writes: RemoteWrite[] } = { dropped: [], writes: [] };
        let release: () => void = () => {};
        const stored = new Promise<void>((resolve) => {
            release = resolve;
        });
        const { calls, writer } = fakeWriter({
            // The first patch has stored its row and awaits an `after` trigger when the second one starts.
            patch: async (_table: string, _id: string, patch: { n: number }) => {
                calls.push(["patch", patch.n]);

                if (patch.n === 1) {
                    await stored;
                }
            },
        });
        const database = recordRemoteWrites(writer, { ...hooks([]), capture: () => capture });

        const first = database.patch("posts", "p1", { n: 1 });

        await expect(database.patch("posts", "p1", { n: 2 })).rejects.toThrow(/started while another ctx\.db write of this mutation was still running/u);

        release();
        await first;

        expect(capture.refused?.message).toMatch(/patch on "posts" started while/u);
        expect(calls).toStrictEqual([["patch", 1]]);
    });

    it("records each logical write with the id the mirror minted, and expands the bulk calls", async () => {
        expect.assertions(2);

        const writes: RemoteWrite[] = [];
        const { writer } = fakeWriter();
        const database = recordRemoteWrites(writer, hooks(writes));

        await expect(database.insert("posts", { title: "a" })).resolves.toBe("minted-1");

        await database.insertMany?.("posts", [{ n: 1 }, { n: 2 }, { n: 3 }]);
        await database.insertManyUnsafe?.("posts", [{ n: 4 }], { limit: 5000 });
        await database.patchIf?.("posts", "hit", { patch: { n: 5 }, when: {} } as never);
        await database.patchIf?.("posts", "miss", { patch: { n: 6 }, when: {} } as never);
        await database.patchMany?.("posts", [{ id: "a", patch: { n: 7 } }]);
        await database.deleteMany?.("posts", ["b", "c"]);
        await database.get("posts", "a");

        expect(writes).toStrictEqual([
            { doc: { title: "a" }, id: "minted-1", op: "insert", table: "posts" },
            // The duplicate `insertMany` skipped (its null id) is not replayed.
            { doc: { n: 1 }, id: "m1", op: "insert", table: "posts" },
            { doc: { n: 3 }, id: "m3", op: "insert", table: "posts" },
            { docs: [{ _id: "u0", n: 4 }], limit: 5000, op: "insertManyUnsafe", table: "posts" },
            { id: "hit", op: "patch", patch: { n: 5 }, table: "posts" },
            { id: "a", op: "patch", patch: { n: 7 }, table: "posts" },
            { id: "b", op: "delete", table: "posts" },
            { id: "c", op: "delete", table: "posts" },
        ]);
    });

    it("records each document as it was when written, not as the handler later left the object", async () => {
        expect.assertions(1);

        const writes: RemoteWrite[] = [];
        const database = recordRemoteWrites(fakeWriter().writer, hooks(writes));
        const row = { n: 0 };

        for (const n of [1, 2]) {
            row.n = n;
            // eslint-disable-next-line no-await-in-loop -- the handler shape under test reuses one object across writes
            await database.insert("posts", row);
        }

        expect(writes.map((write) => (write as { doc: unknown }).doc)).toStrictEqual([{ n: 1 }, { n: 2 }]);
    });

    it("marks the capture refused when a bulk call fails part-way, even if the handler catches it", async () => {
        expect.assertions(4);

        const capture: { dropped: { id: string; table: string }[]; refused?: Error; writes: RemoteWrite[] } = { dropped: [], writes: [] };
        const { writer } = fakeWriter({
            insert: async () => {
                throw new Error("duplicate key");
            },
            insertManyUnsafe: async () => {
                throw new Error("chunk 2 failed");
            },
        });
        const database = recordRemoteWrites(writer, { ...hooks([]), capture: () => capture });

        await expect(database.insert("posts", {})).rejects.toThrow("duplicate key");

        // A single write that throws landed nothing, so a handler may catch it and go on.
        expect(capture.refused).toBeUndefined();

        await expect(database.insertManyUnsafe?.("posts", [{}, {}])).rejects.toThrow("chunk 2 failed");

        expect(capture.refused?.message).toMatch(/insertManyUnsafe on "posts" failed part-way/u);
    });

    it("marks the capture refused when a single write throws after it wrote, even if the handler catches it", async () => {
        expect.assertions(2);

        let changes = 0;
        const capture: { dropped: { id: string; table: string }[]; refused?: Error; writes: RemoteWrite[] } = { dropped: [], writes: [] };
        const { writer } = fakeWriter({
            // The row is stored, then an `after` trigger throws.
            patch: async () => {
                changes += 1;

                throw new Error("after trigger failed");
            },
        });
        const database = recordRemoteWrites(writer, { ...hooks([]), capture: () => capture, rowChanges: () => changes });

        await expect(database.patch("posts", "p1", { n: 1 })).rejects.toThrow("after trigger failed");

        expect(capture.refused?.message).toMatch(/patch on "posts" failed after it had written/u);
    });

    it("refuses a write with no capture open before it reaches the mirror", async () => {
        expect.assertions(2);

        const { calls, writer } = fakeWriter();

        await expect(recordRemoteWrites(writer, hooks(undefined)).insert("posts", {})).rejects.toThrow("refused: a ctx.db insert outside a mutation");
        expect(calls).toHaveLength(0);
    });

    it("refuses wipeShard and a .global() table even inside a capture", async () => {
        expect.assertions(3);

        const writes: RemoteWrite[] = [];
        const { calls, writer } = fakeWriter();
        const database = recordRemoteWrites(writer, hooks(writes, ["settings"])) as DatabaseWriterLike & { wipeShard: () => Promise<void> };

        await expect(database.wipeShard()).rejects.toThrow(/wipeShard/u);
        await expect(database.patch("settings", "s1", { on: true })).rejects.toThrow(/\.global\(\) table/u);
        expect([calls, writes]).toStrictEqual([[], []]);
    });

    it("refuses a .memory() table, whose deployed commit never comes back to the mirror", async () => {
        expect.assertions(2);

        const writes: RemoteWrite[] = [];
        const { calls, writer } = fakeWriter();
        const database = recordRemoteWrites(writer, hooks(writes, [], [], ["presence"]));

        await expect(database.insert("presence", { user: "u1" })).rejects.toThrow(/"presence" is a \.memory\(\) table/u);
        expect([calls, writes]).toStrictEqual([[], []]);
    });

    it("records through the RLS middleware's unwrapped writer too, wrapping it once", async () => {
        expect.assertions(2);

        const writes: RemoteWrite[] = [];
        const inner = fakeWriter().writer;
        const outer: Record<symbol, unknown> = { ...fakeWriter().writer, [RLS_UNWRAP_SYMBOL]: inner };
        const database = recordRemoteWrites(outer, hooks(writes));
        const unwrapped = database[RLS_UNWRAP_SYMBOL] as DatabaseWriterLike;

        await unwrapped.delete("posts", "p1");

        expect(writes).toStrictEqual([{ id: "p1", op: "delete", table: "posts" }]);
        expect(database[RLS_UNWRAP_SYMBOL]).toBe(unwrapped);
    });
});

describe("refuseRemoteWrites", () => {
    it("refuses every write on the wrapped writer and passes reads through", async () => {
        expect.assertions(2);

        const { calls, writer } = fakeWriter();
        const database = refuseRemoteWrites(writer, (reason) => new Error(`refused: ${reason}`));

        await expect(database.patch("orgs", "o1", { name: "x" })).rejects.toThrow('refused: a .global() patch on "orgs"');

        await database.get("orgs", "o1");

        expect(calls.map((call) => call[0])).toStrictEqual(["get"]);
    });
});

describe("parseRemoteWriteSet replay key", () => {
    const base = { baseSeq: 1, epoch: "e1", tables: ["posts"], writes: [{ id: "p1", op: "delete", table: "posts" }] };

    it("keeps a replay key with the result the local run answered", () => {
        expect.assertions(2);

        expect(parseRemoteWriteSet({ ...base, replay: { mutationId: "m-1", namespace: "user-1", result: { id: "p1" } } }).replay).toStrictEqual({
            mutationId: "m-1",
            namespace: "user-1",
            result: { id: "p1" },
        });
        expect(() => parseRemoteWriteSet({ ...base, replay: { mutationId: "", namespace: "user-1" } })).toThrow("replay.mutationId");
    });
});

describe("parseRemoteWriteSet probe", () => {
    it("takes an empty set only with a replay key", () => {
        expect.assertions(2);

        const probe = { baseSeq: 1, epoch: "e1", replay: { mutationId: "m-1", namespace: "user-1" }, tables: [], writes: [] };

        expect(parseRemoteWriteSet(probe).writes).toStrictEqual([]);
        expect(() => parseRemoteWriteSet({ ...probe, replay: undefined })).toThrow(/non-empty/u);
    });
});

describe("refuseRemoteSideEffects", () => {
    const refuse = (call: string): Error => new Error(`refused ${call}`);

    it("refuses the listed calls at any depth and passes the rest through", async () => {
        expect.assertions(6);

        const stored: string[] = [];
        const bucket = { store: async (key: string) => stored.push(key) };
        const storage = Object.freeze({
            bucket: () => bucket,
            deleteAfterCommit: (key: string) => key,
            getUrl: (key: string) => `https://cdn/${key}`,
            store: async (key: string) => stored.push(key),
        });
        const ctx: Record<string, unknown> = {
            kv: { get: async () => "v", put: async () => undefined },
            queues: { emails: { send: async () => undefined } },
            storage,
        };

        refuseRemoteSideEffects(ctx, remoteWriteRefusals(ctx), refuse);

        const view = ctx as {
            kv: { get: () => Promise<string>; put: () => Promise<void> };
            queues: { emails: { send: () => Promise<void> } };
            storage: typeof storage;
        };

        expect(() => view.storage.store("a")).toThrow("refused ctx.storage.store");
        expect(() => view.storage.bucket().store("b")).toThrow("refused ctx.storage.bucket().store");
        expect([view.storage.getUrl("c"), view.storage.deleteAfterCommit("d")]).toStrictEqual(["https://cdn/c", "d"]);
        expect(() => view.queues.emails.send()).toThrow("refused ctx.queues.emails.send");
        expect(() => view.kv.put()).toThrow("refused ctx.kv.put");
        await expect(view.kv.get()).resolves.toBe("v");
    });

    it("refuses through a getter field, reading it on the receiver", () => {
        expect.assertions(2);

        const ctx: Record<string, unknown> = Object.defineProperty({ provider: "stripe" }, "payments", {
            configurable: true,
            enumerable: true,
            get(this: { provider: string }) {
                return { createCheckout: () => "charged", provider: this.provider };
            },
        });

        refuseRemoteSideEffects(ctx, { payments: new Set(["createCheckout"]) }, refuse);

        const payments = ctx["payments"] as { createCheckout: () => string; provider: string };

        expect(() => payments.createCheckout()).toThrow("refused ctx.payments.createCheckout");
        expect(payments.provider).toBe("stripe");
    });

    it("leaves an absent surface alone", () => {
        expect.assertions(1);

        const ctx: Record<string, unknown> = {};

        refuseRemoteSideEffects(ctx, REMOTE_WRITE_SIDE_EFFECTS, refuse);

        expect(ctx).toStrictEqual({});
    });
});

describe("remoteWriteRefusals", () => {
    it("refuses the scheduler calls the outbox does not buffer, and passes the ones it does", async () => {
        expect.assertions(3);

        const reached: string[] = [];
        const ctx: Record<string, unknown> = {
            scheduler: {
                cancel: async () => reached.push("cancel"),
                runAfter: async () => reached.push("runAfter"),
            },
        };

        refuseRemoteSideEffects(ctx, remoteWriteRefusals(ctx), (call) => new Error(`refused ${call}`));

        const scheduler = ctx["scheduler"] as { cancel: () => Promise<number>; runAfter: () => Promise<number> };

        expect(() => scheduler.cancel()).toThrow("refused ctx.scheduler.cancel");
        await expect(scheduler.runAfter()).resolves.toBe(1);
        expect(reached).toStrictEqual(["runAfter"]);
    });

    it("refuses every surface it does not know to be safe, and only the writes of kv, scheduler and storage", () => {
        expect.assertions(1);

        const ctx = { db: {}, events: {}, flags: {}, kv: {}, payments: {}, pipelines: {}, queues: {}, scheduler: {}, services: {}, storage: {}, x402: {} };

        expect(remoteWriteRefusals(ctx)).toStrictEqual({
            kv: REMOTE_WRITE_SIDE_EFFECTS["kv"],
            payments: "every call",
            pipelines: "every call",
            queues: "every call",
            scheduler: REMOTE_WRITE_SIDE_EFFECTS["scheduler"],
            services: "every call",
            storage: REMOTE_WRITE_SIDE_EFFECTS["storage"],
            x402: "every call",
        });
    });
});
