import { v } from "@lunora/values";
import { beforeEach, describe, expect, it } from "vitest";

import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "../src/ctx-db";
import type { RemoteWrite, RemoteWriteOwnerView, StoredUpdate } from "../src/remote-writes";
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
    storedUpdateOf,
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

    it("keeps an update's changed and removed columns", () => {
        expect.assertions(1);

        const writes = [{ id: "p1", op: "update", set: { title: "b" }, table: "posts", unset: ["memo"] }];

        expect(parseRemoteWriteSet({ ...valid, writes }).writes).toStrictEqual(writes);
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
        ];

        expect(parseRemoteWriteSet({ ...valid, writes }).writes).toStrictEqual(writes);
    });

    it.each([
        [{ ...valid, baseSeq: -1 }, /baseSeq/u],
        [{ ...valid, writes: [] }, /non-empty/u],
        [{ ...valid, tables: [1] }, /tables/u],
        [{ ...valid, epoch: "" }, /epoch/u],
        [{ ...valid, writes: [{ op: "wipeShard", table: "posts" }] }, /unknown op/u],
        [{ ...valid, writes: [{ id: "p1", op: "update", set: "x", table: "posts" }] }, /set/u],
        [{ ...valid, writes: [{ id: "p1", op: "update", set: {}, table: "posts", unset: [1] }] }, /unset/u],
        // Updates ship as the columns they stored, so neither a patch nor a whole-row replace is an op a set carries.
        [{ ...valid, writes: [{ id: "p1", op: "patch", patch: {}, table: "posts" }] }, /unknown op "patch"/u],
        [{ ...valid, writes: [{ doc: {}, id: "p1", op: "replace", table: "posts" }] }, /unknown op "replace"/u],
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
            { id: uuid, op: "update", set: { title: "c" }, table: "posts", unset: ["memo"] },
            { hard: true, id: "k57abc", op: "delete", table: "posts" },
            { docs: [{ _id: "u1" }], limit: 5000, op: "insertManyUnsafe", table: "posts" },
        ]);

        expect(calls).toStrictEqual([
            ["insert", "posts", { _id: uuid, title: "a" }, { allowExplicitId: true, checkForeignKeys: true }],
            ["insert", "posts", { _id: "k57abc", title: "b" }, { allowExplicitId: true, checkForeignKeys: true }],
            // The columns the mirror's update stored, merged over the deployed row with no hook or server default rerun.
            ["replace", "posts", uuid, { title: "c" }, { asStored: { unset: ["memo"] } }],
            ["delete", "posts", "k57abc", { hard: true }],
            // The cap the local call raised: without it a batch over the default limit fails deployed-side.
            ["insertManyUnsafe", "posts", [{ _id: "u1" }], { allowExplicitId: true, limit: 5000 }],
        ]);
    });

    it("refuses an op the deployed writer does not have", async () => {
        expect.assertions(1);

        const { writer } = fakeWriter({ deleteAll: undefined });

        await expect(replayRemoteWrites(writer, [{ op: "deleteAll", table: "posts" }])).rejects.toMatchObject({ code: "NOT_IMPLEMENTED" });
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
                return { updated: [], writes };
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
        const held: { refused?: Error; updated: StoredUpdate[]; writes: RemoteWrite[] } = { updated: [], writes: [] };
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

        const held: { refused?: Error; updated: StoredUpdate[]; writes: RemoteWrite[] } = { updated: [], writes: [] };
        const mirror = createShardContextDatabase({
            broadcast: (delta, write) => {
                const update = storedUpdateOf(delta, write);

                if (update !== undefined) {
                    held.updated.push(update);
                }
            },
            inTransaction: () => true,
            schema: ordered,
            sql: harness.sql,
        });
        const database = recordRemoteWrites(mirror, {
            ...capture([]),
            capture: () => held,
            rowChanges: () => applicationRowChanges(harness.sql),
        });

        // The first write of the mutation allocates the commit sequence, then its INSERT conflicts.
        await expect(database.insert("events", { _id: "e1", name: "again" }, { allowExplicitId: true })).rejects.toThrow(/unique/u);

        await database.patch("events", "e1", { name: "fallback" });

        expect(held.refused).toBeUndefined();
        expect(held.writes).toStrictEqual([{ id: "e1", op: "update", set: { name: "fallback" }, table: "events" }]);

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

/** A non-idempotent transform: parsing its stored output again would append a second "!". */
const exclaimed = {
    "~standard": {
        validate: (value: unknown) => (typeof value === "string" ? { value: `${value}!` } : { issues: [{ message: "expected a string" }] }),
        vendor: "test",
        version: 1 as const,
    },
};

/** A mirror shard's writer, with the inserts and updates its broadcast hook reported. */
interface MirrorShard {
    inserted: Map<string, Map<string, Record<string, unknown>>>;
    updated: StoredUpdate[];
    writer: DatabaseWriterLike;
}

/** The handler-facing writer of a mirror shard, recording into `writes`. */
const recording = (mirror: MirrorShard, writes: RemoteWrite[]): DatabaseWriterLike =>
    recordRemoteWrites(mirror.writer, {
        capture: () => {
            return { inserted: mirror.inserted, updated: mirror.updated, writes };
        },
        globalTables: new Set<string>(),
        memoryTables: new Set<string>(),
        refuse: (reason: string) => new Error(reason),
        rowChanges: () => 0,
    });

describe("a mirror's update replayed through a deployed writer", () => {
    let stamped: number;
    const schema = {
        tables: {
            customers: { indexes: [], shape: { name: v.string() } },
            orders: {
                indexes: [],
                shape: {
                    code: v.optional(v.from(exclaimed)),
                    customerId: v.id("customers"),
                    memo: v.optional(v.string()),
                    note: v.string(),
                    ownerId: v.string().serverDefault(({ auth }) => auth.userId ?? "anon"),
                    // A factory that answers differently each call, as a clock-based update hook does.
                    revision: v.number().$onUpdateFn(() => {
                        stamped += 1;

                        return stamped;
                    }),
                    views: v.number(),
                },
            },
        },
    } as unknown as SchemaLike;

    beforeEach(() => {
        stamped = 0;
    });

    /** An after-update trigger that bumps `views` once per update that left it alone, as a derived counter would. */
    const withViewTrigger = (base: SchemaLike): SchemaLike => {
        const orders = base.tables["orders"] as NonNullable<SchemaLike["tables"][string]>;

        return {
            tables: {
                ...base.tables,
                orders: {
                    ...orders,
                    triggerMap: {
                        views: {
                            handler: async (
                                context: { db: DatabaseWriterLike },
                                event: { doc: Record<string, unknown>; id: string; previous?: Record<string, unknown> },
                            ) => {
                                if (event.doc["views"] === event.previous?.["views"]) {
                                    await context.db.patch("orders", event.id, { views: (event.doc["views"] as number) + 1 });
                                }
                            },
                            op: "update",
                            timing: "after",
                        },
                    },
                },
            },
        } as unknown as SchemaLike;
    };

    /**
     * An invoices table, and an after-insert trigger on orders that inserts an invoice and stores its id on the order,
     * as a derived row a handler never writes itself.
     */
    const withInvoiceTrigger = (base: SchemaLike): SchemaLike => {
        const orders = base.tables["orders"] as NonNullable<SchemaLike["tables"][string]>;

        return {
            tables: {
                ...base.tables,
                invoices: { indexes: [], shape: { orderId: v.string() } },
                orders: {
                    ...orders,
                    shape: { ...orders.shape, invoiceId: v.optional(v.id("invoices")) },
                    triggerMap: {
                        invoice: {
                            handler: async (context: { db: DatabaseWriterLike }, event: { id: string }) => {
                                const invoiceId = await context.db.insert("invoices", { orderId: event.id });

                                await context.db.patch("orders", event.id, { invoiceId });
                            },
                            op: "insert",
                            timing: "after",
                        },
                    },
                },
            },
        } as unknown as SchemaLike;
    };

    /**
     * A shard writer over its own SQLite holding customer "c1" (and "c2" when asked) and orders "o1" / "o2" that
     * user "alice" created, with every update it stores outside a trigger reported to `updated` and every row an
     * insert stores to `inserted`, as the shard's broadcast hook reports them.
     */
    const shard = async (options: { customers?: string[]; schema?: SchemaLike; userId: string }) => {
        const harness = createSqliteExec();
        const shardSchema = options.schema ?? schema;
        const inserted = new Map<string, Map<string, Record<string, unknown>>>();
        const updated: StoredUpdate[] = [];

        runShardMigrations(harness.sql, shardSchema);

        const writerFor = (userId: string) =>
            createShardContextDatabase({
                auth: { identity: null, userId },
                broadcast: (delta, write) => {
                    const update = storedUpdateOf(delta, write);

                    if (update !== undefined) {
                        updated.push(update);
                    }

                    if (delta.op === "insert" && delta.row !== undefined) {
                        const rows = inserted.get(delta.table) ?? new Map<string, Record<string, unknown>>();

                        rows.set(delta.key, structuredClone(delta.row));
                        inserted.set(delta.table, rows);
                    }
                },
                clock: () => 1000,
                schema: shardSchema,
                sql: harness.sql,
            });
        const seed = writerFor("alice");

        for (const id of options.customers ?? ["c1"]) {
            // eslint-disable-next-line no-await-in-loop -- seeding in order
            await seed.insert("customers", { _id: id, name: id }, { allowExplicitId: true });
        }

        for (const id of ["o1", "o2"]) {
            // eslint-disable-next-line no-await-in-loop -- seeding in order
            await seed.insert("orders", { _id: id, customerId: "c1", note: "new", views: 0 }, { allowExplicitId: true });
        }

        inserted.clear();
        updated.length = 0;

        return { close: harness.close, inserted, updated, writer: writerFor(options.userId) };
    };

    it("stores the $onUpdateFn value the handler read back and returned, not one the deployed shard computes again", async () => {
        expect.assertions(3);

        const mirror = await shard({ userId: "bob" });
        const deployed = await shard({ userId: "bob" });
        const writes: RemoteWrite[] = [];
        const database = recording(mirror, writes);

        await database.patch("orders", "o1", { note: "paid" });

        // What a handler returns to its caller or copies into another write.
        const read = await database.get("orders", "o1");
        const returned = read?.["revision"];

        await replayRemoteWrites(deployed.writer, writes);

        const stored = await deployed.writer.get("orders", "o1");

        expect(returned).toBe(1);
        expect(stored).toMatchObject({ note: "paid", revision: returned });
        // The owner the insert stamped stays: the update left the server-default column alone.
        expect(stored?.["ownerId"]).toBe("alice");

        mirror.close();
        deployed.close();
    });

    it("replays a patchWhere across several rows as the rows the mirror stored", async () => {
        expect.assertions(2);

        const mirror = await shard({ userId: "bob" });
        const deployed = await shard({ userId: "bob" });
        const writes: RemoteWrite[] = [];

        await recording(mirror, writes).patchWhere?.("orders", { patch: { note: "shipped" }, where: { customerId: "c1" } });
        await replayRemoteWrites(deployed.writer, writes);

        const rows = async (writer: DatabaseWriterLike) => Promise.all(["o1", "o2"].map(async (id) => writer.get("orders", id)));

        expect(writes.map((write) => [write.op, (write as { id: string }).id])).toStrictEqual([
            ["update", "o1"],
            ["update", "o2"],
        ]);
        await expect(rows(deployed.writer)).resolves.toStrictEqual(await rows(mirror.writer));

        mirror.close();
        deployed.close();
    });

    it("ships only the handler's own updates when an after trigger updates the rows again", async () => {
        expect.assertions(2);

        const triggered = withViewTrigger(schema);
        const mirror = await shard({ schema: triggered, userId: "bob" });
        const deployed = await shard({ schema: triggered, userId: "bob" });
        const writes: RemoteWrite[] = [];

        await recording(mirror, writes).patchMany?.("orders", [
            { id: "o1", patch: { note: "a" } },
            { id: "o2", patch: { note: "b" } },
        ]);
        await replayRemoteWrites(deployed.writer, writes);

        // The trigger's own update runs its hook again deployed-side, so `revision` is left out.
        const rows = async (writer: DatabaseWriterLike) =>
            Promise.all(
                ["o1", "o2"].map(async (id) => {
                    const row = await writer.get("orders", id);

                    return { note: row?.["note"], views: row?.["views"] };
                }),
            );

        // The deployed trigger bumps each row once, as the mirror's did.
        await expect(rows(mirror.writer)).resolves.toStrictEqual([
            { note: "a", views: 1 },
            { note: "b", views: 1 },
        ]);
        await expect(rows(deployed.writer)).resolves.toStrictEqual(await rows(mirror.writer));

        mirror.close();
        deployed.close();
    });

    it("ships only the columns a handler's update changed, not a column an earlier trigger set on the row", async () => {
        expect.assertions(4);

        const invoiced = withInvoiceTrigger(schema);
        const mirror = await shard({ schema: invoiced, userId: "bob" });
        const deployed = await shard({ schema: invoiced, userId: "bob" });
        const writes: RemoteWrite[] = [];
        const database = recording(mirror, writes);

        // The trigger stores an invoice the mirror minted an id for, which the deployed shard mints afresh.
        const id = await database.insert("orders", { customerId: "c1", note: "new", views: 0 });

        await database.patch("orders", id, { note: "paid" });

        // The update hook's value ships with the handler's column; the trigger's `invoiceId` does not.
        const { revision } = (await mirror.writer.get("orders", id)) ?? {};

        expect(triggerInsertedIdIn({ inserted: mirror.inserted, updated: mirror.updated, writes }, id)).toBeUndefined();

        expect(writes[1]).toStrictEqual({ id, op: "update", set: { note: "paid", revision }, table: "orders" });

        await replayRemoteWrites(deployed.writer, writes);

        const order = await deployed.writer.get("orders", id);

        // The deployed trigger's own invoice, not the mirror's.
        expect(order).toMatchObject({ note: "paid", revision });
        await expect(deployed.writer.get("invoices", order?.["invoiceId"] as string)).resolves.toMatchObject({ orderId: id });

        mirror.close();
        deployed.close();
    });

    it("ships an update hook's value equal to the one an earlier trigger stored, which the deployed trigger restamps", async () => {
        expect.assertions(3);

        let now = 100;
        const invoiced = withInvoiceTrigger(schema);
        const orders = invoiced.tables["orders"] as NonNullable<SchemaLike["tables"][string]>;
        const stampedSchema = {
            tables: {
                ...invoiced.tables,
                orders: {
                    ...orders,
                    shape: {
                        ...orders.shape,
                        touchedAt: v
                            .number()
                            .$defaultFn(() => now)
                            .$onUpdateFn(() => now),
                    },
                },
            },
        } as unknown as SchemaLike;
        const mirror = await shard({ schema: stampedSchema, userId: "bob" });
        const deployed = await shard({ schema: stampedSchema, userId: "bob" });
        const writes: RemoteWrite[] = [];
        const database = recording(mirror, writes);

        // The insert's trigger patches the order, and its hook stores the time the handler's own patch stamps again.
        const id = await database.insert("orders", { customerId: "c1", note: "new", views: 0 });

        await database.patch("orders", id, { note: "paid" });

        expect(writes[1]).toMatchObject({ set: { note: "paid", touchedAt: 100 } });

        // The deployed trigger runs later, so its hook stamps another time.
        now = 200;
        await replayRemoteWrites(deployed.writer, writes);

        await expect(mirror.writer.get("orders", id)).resolves.toMatchObject({ touchedAt: 100 });
        await expect(deployed.writer.get("orders", id)).resolves.toMatchObject({ touchedAt: 100 });

        mirror.close();
        deployed.close();
    });

    /** Orders whose before-update trigger bumps `stats.count` in place, through a nested object its shallow copy shares. */
    const counted = {
        tables: {
            ...schema.tables,
            orders: {
                ...schema.tables["orders"],
                shape: { ...schema.tables["orders"]?.shape, stats: v.optional(v.object({ count: v.number() })) },
                triggerMap: {
                    count: {
                        // Changes the row through a nested object the trigger's shallow copy shares with it.
                        handler: async (_context: unknown, event: { doc: { stats?: { count: number } } }) => {
                            const { stats } = event.doc;

                            if (stats !== undefined) {
                                stats.count += 1;
                            }
                        },
                        op: "update",
                        timing: "before",
                    },
                },
            },
        },
    } as unknown as SchemaLike;

    it("stores a nested value a before trigger changed in place once, as the mirror stored it", async () => {
        expect.assertions(2);

        const mirror = await shard({ schema: counted, userId: "bob" });
        const deployed = await shard({ schema: counted, userId: "bob" });
        const writes: RemoteWrite[] = [];

        await recording(mirror, writes).patch("orders", "o1", { stats: { count: 10 } });
        await replayRemoteWrites(deployed.writer, writes);

        await expect(mirror.writer.get("orders", "o1")).resolves.toMatchObject({ stats: { count: 11 } });
        await expect(deployed.writer.get("orders", "o1")).resolves.toStrictEqual(await mirror.writer.get("orders", "o1"));

        mirror.close();
        deployed.close();
    });

    it("ships a nested value a before trigger changed in place on a column the handler's patch left alone", async () => {
        expect.assertions(2);

        const mirror = await shard({ schema: counted, userId: "bob" });
        const deployed = await shard({ schema: counted, userId: "bob" });
        const writes: RemoteWrite[] = [];

        // Both shards hold `stats.count` 11 before the handler runs.
        await mirror.writer.patch("orders", "o1", { stats: { count: 10 } });
        await deployed.writer.patch("orders", "o1", { stats: { count: 10 } });
        mirror.updated.length = 0;

        await recording(mirror, writes).patch("orders", "o1", { note: "paid" });
        await replayRemoteWrites(deployed.writer, writes);

        await expect(mirror.writer.get("orders", "o1")).resolves.toMatchObject({ note: "paid", stats: { count: 12 } });
        await expect(deployed.writer.get("orders", "o1")).resolves.toStrictEqual(await mirror.writer.get("orders", "o1"));

        mirror.close();
        deployed.close();
    });

    it("removes a column a handler's replace left out, as the mirror's replace did", async () => {
        expect.assertions(2);

        const mirror = await shard({ userId: "bob" });
        const deployed = await shard({ userId: "bob" });
        const writes: RemoteWrite[] = [];
        const database = recording(mirror, writes);

        await database.patch("orders", "o1", { memo: "x" });
        await database.replace("orders", "o1", { customerId: "c1", note: "redone", views: 0 });
        await replayRemoteWrites(deployed.writer, writes);

        expect(writes[1]).toMatchObject({ op: "update", unset: expect.arrayContaining(["memo"]) });
        await expect(deployed.writer.get("orders", "o1")).resolves.toStrictEqual(await mirror.writer.get("orders", "o1"));

        mirror.close();
        deployed.close();
    });

    it("removes a column the handler cleared that only the deployed row holds", async () => {
        expect.assertions(2);

        const mirror = await shard({ userId: "bob" });
        const deployed = await shard({ userId: "bob" });
        const writes: RemoteWrite[] = [];

        // Stands in for a deployed trigger that set the column where the mirror's run of it did not.
        await deployed.writer.patch("orders", "o1", { memo: "from a trigger" });
        await recording(mirror, writes).patch("orders", "o1", { memo: null });
        await replayRemoteWrites(deployed.writer, writes);

        expect(writes[0]).toMatchObject({ op: "update", unset: ["memo"] });
        expect(Object.hasOwn((await deployed.writer.get("orders", "o1")) ?? {}, "memo")).toBe(false);

        mirror.close();
        deployed.close();
    });

    it("refuses an update whose new parent the deployed shard does not hold", async () => {
        expect.assertions(2);

        const mirror = await shard({ customers: ["c1", "c2"], userId: "bob" });
        const deployed = await shard({ userId: "bob" });
        const writes: RemoteWrite[] = [];

        await recording(mirror, writes).patch("orders", "o1", { customerId: "c2" });

        await expect(replayRemoteWrites(deployed.writer, writes)).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
        await expect(deployed.writer.get("orders", "o1")).resolves.toMatchObject({ customerId: "c1" });

        mirror.close();
        deployed.close();
    });

    it("stores a transform column's output once, and removes an optional field the mirror's patch set to null", async () => {
        expect.assertions(3);

        const mirror = await shard({ userId: "bob" });
        const deployed = await shard({ userId: "bob" });
        const writes: RemoteWrite[] = [];

        const database = recording(mirror, writes);

        await database.patch("orders", "o1", { memo: "kept" });
        await database.patch("orders", "o1", { code: "x", memo: null });
        await replayRemoteWrites(deployed.writer, writes);

        expect(writes[1]).toMatchObject({ op: "update", unset: ["memo"] });
        await expect(mirror.writer.get("orders", "o1")).resolves.toMatchObject({ code: "x!" });
        await expect(deployed.writer.get("orders", "o1")).resolves.toStrictEqual(await mirror.writer.get("orders", "o1"));

        mirror.close();
        deployed.close();
    });
});

describe("a mirror's soft delete replayed through a deployed writer", () => {
    /** The time both the marker and the update hook read; the mirror and the deployed shard run at different ones. */
    let now: number;
    const schema = {
        tables: {
            audits: { indexes: [], shape: { projectId: v.string() } },
            projects: {
                indexes: [],
                shape: {
                    deletedAt: v.optional(v.number()),
                    name: v.string(),
                    owner: v.string(),
                    updatedAt: v.number().$onUpdateFn(() => now),
                },
                softDeleteMode: { field: "deletedAt" },
                triggerMap: {
                    audit: {
                        handler: async (context: { db: DatabaseWriterLike }, event: { id: string }) => {
                            await context.db.insert("audits", { projectId: event.id });
                        },
                        op: "delete",
                        timing: "after",
                    },
                },
            },
            tasks: {
                indexes: [{ fields: ["projectId"], name: "by_project" }],
                relationMap: { project: { field: "projectId", kind: "one", onDelete: "cascade", references: "_id", table: "projects" } },
                shape: { deletedAt: v.optional(v.number()), projectId: v.string(), updatedAt: v.number().$onUpdateFn(() => now) },
                softDeleteMode: { field: "deletedAt" },
            },
        },
    } as unknown as SchemaLike;

    /** A shard writer over its own SQLite holding projects "p1" / "p2" of owner "a", "p3" of "b", and task "t1" of "p1". */
    const shard = async () => {
        const harness = createSqliteExec();
        const inserted = new Map<string, Map<string, Record<string, unknown>>>();
        const updated: StoredUpdate[] = [];

        runShardMigrations(harness.sql, schema);

        const writer = createShardContextDatabase({
            auth: { identity: null, userId: "alice" },
            broadcast: (delta, write) => {
                const update = storedUpdateOf(delta, write);

                if (update !== undefined) {
                    updated.push(update);
                }

                if (delta.op === "insert" && delta.row !== undefined) {
                    const rows = inserted.get(delta.table) ?? new Map<string, Record<string, unknown>>();

                    rows.set(delta.key, structuredClone(delta.row));
                    inserted.set(delta.table, rows);
                }
            },
            clock: () => now,
            schema,
            sql: harness.sql,
        });

        for (const [id, projectOwner] of [
            ["p1", "a"],
            ["p2", "a"],
            ["p3", "b"],
        ]) {
            // eslint-disable-next-line no-await-in-loop -- seeding in order
            await writer.insert("projects", { _id: id, name: id, owner: projectOwner, updatedAt: 1 }, { allowExplicitId: true });
        }

        await writer.insert("tasks", { _id: "t1", projectId: "p1", updatedAt: 1 }, { allowExplicitId: true });

        inserted.clear();
        updated.length = 0;

        return { close: harness.close, inserted, updated, writer };
    };

    const stamps = async (writer: DatabaseWriterLike, table: string, ids: string[]) =>
        Promise.all(
            ids.map(async (id) => {
                const row = await writer.get(table, id);

                return { deletedAt: row?.["deletedAt"], updatedAt: row?.["updatedAt"] };
            }),
        );

    beforeEach(() => {
        now = 1000;
    });

    it("stores the marker and $onUpdateFn value the mirror stored, not ones the deployed clock computes", async () => {
        expect.assertions(3);

        const mirror = await shard();
        const deployed = await shard();
        const writes: RemoteWrite[] = [];

        await recording(mirror, writes).delete("projects", "p2");

        // The deployed shard replays later, on a clock of its own.
        now = 2000;
        await replayRemoteWrites(deployed.writer, writes);

        expect(writes).toStrictEqual([{ id: "p2", op: "delete", set: { deletedAt: 1000, updatedAt: 1000 }, table: "projects" }]);
        await expect(stamps(mirror.writer, "projects", ["p2"])).resolves.toStrictEqual([{ deletedAt: 1000, updatedAt: 1000 }]);
        await expect(stamps(deployed.writer, "projects", ["p2"])).resolves.toStrictEqual(await stamps(mirror.writer, "projects", ["p2"]));

        mirror.close();
        deployed.close();
    });

    it("ships a deleteWhere as one stored delete per row it soft-deleted", async () => {
        expect.assertions(2);

        const mirror = await shard();
        const deployed = await shard();
        const writes: RemoteWrite[] = [];

        await recording(mirror, writes).deleteWhere?.("projects", { owner: "a" });
        now = 2000;
        await replayRemoteWrites(deployed.writer, writes);

        expect(writes.map((write) => [write.op, (write as { id: string }).id])).toStrictEqual([
            ["delete", "p1"],
            ["delete", "p2"],
        ]);
        await expect(stamps(deployed.writer, "projects", ["p1", "p2", "p3"])).resolves.toStrictEqual(
            await stamps(mirror.writer, "projects", ["p1", "p2", "p3"]),
        );

        mirror.close();
        deployed.close();
    });

    it("runs the delete trigger and the onDelete cascade again deployed-side, the cascaded row stamping its own time", async () => {
        expect.assertions(4);

        const mirror = await shard();
        const deployed = await shard();
        const writes: RemoteWrite[] = [];

        await recording(mirror, writes).delete("projects", "p1");
        now = 2000;
        await replayRemoteWrites(deployed.writer, writes);

        const audits = async (writer: DatabaseWriterLike) => {
            const { page } = await writer.findMany("audits", {});

            return page.map((row) => row["projectId"]);
        };

        // The cascade is derived, so the set carries only the handler's own delete.
        expect(writes.map((write) => [write.op, (write as { id: string }).id])).toStrictEqual([["delete", "p1"]]);
        await expect(audits(deployed.writer)).resolves.toStrictEqual(["p1"]);
        await expect(stamps(deployed.writer, "projects", ["p1"])).resolves.toStrictEqual([{ deletedAt: 1000, updatedAt: 1000 }]);
        await expect(stamps(deployed.writer, "tasks", ["t1"])).resolves.toStrictEqual([{ deletedAt: 2000, updatedAt: 2000 }]);

        mirror.close();
        deployed.close();
    });

    it("ships a hard delete, and a soft delete of a row deleted already, as the call", async () => {
        expect.assertions(1);

        const mirror = await shard();
        const writes: RemoteWrite[] = [];
        const database = recording(mirror, writes);

        await database.delete("projects", "p1", { hard: true });
        await mirror.writer.delete("projects", "p2");
        mirror.updated.length = 0;
        await database.delete("projects", "p2");

        expect(writes).toStrictEqual([
            { hard: true, id: "p1", op: "delete", table: "projects" },
            { id: "p2", op: "delete", table: "projects" },
        ]);

        mirror.close();
    });

    it("refuses a stored image on a hard delete, on a table without soft delete, without its marker, or with a column a soft delete does not write", async () => {
        expect.assertions(4);

        const deployed = await shard();

        expect(() =>
            parseRemoteWriteSet({ baseSeq: 0, epoch: "e1", tables: [], writes: [{ hard: true, id: "p1", op: "delete", set: {}, table: "projects" }] }),
        ).toThrow(/hard delete carries no `set`/u);

        await deployed.writer.insert("audits", { _id: "a1", projectId: "p1" }, { allowExplicitId: true });

        await expect(deployed.writer.delete("audits", "a1", { asStored: { set: { deletedAt: 5 } } })).rejects.toThrow(/is not a soft delete/u);
        await expect(deployed.writer.delete("projects", "p1", { asStored: { set: { updatedAt: 5 } } })).rejects.toThrow(/no "deletedAt" marker/u);
        await expect(deployed.writer.delete("projects", "p1", { asStored: { set: { deletedAt: 5, name: "x" } } })).rejects.toThrow(/holds "name"/u);

        deployed.close();
    });

    it("refuses a stored marker or update-hook value its column's validator rejects, and stores nothing", async () => {
        expect.assertions(4);

        const deployed = await shard();

        await expect(deployed.writer.delete("projects", "p1", { asStored: { set: { deletedAt: "yesterday" } } })).rejects.toMatchObject({
            code: "VALIDATION_ERROR",
        });
        await expect(deployed.writer.delete("projects", "p1", { asStored: { set: { deletedAt: 5, updatedAt: "now" } } })).rejects.toMatchObject({
            code: "VALIDATION_ERROR",
        });
        // Refused before the delete trigger and the cascade ran.
        await expect(stamps(deployed.writer, "tasks", ["t1"])).resolves.toStrictEqual([{ deletedAt: undefined, updatedAt: 1 }]);
        await expect(deployed.writer.findMany("audits", {})).resolves.toMatchObject({ page: [] });

        deployed.close();
    });
});

describe("storedUpdateOf", () => {
    it("ships and removes an own __proto__ column like any other", () => {
        expect.assertions(3);

        const previous = JSON.parse('{"_id":"o1","__proto__":"old","note":"a"}') as Record<string, unknown>;
        const changed = storedUpdateOf(
            { key: "o1", op: "update", row: JSON.parse('{"_id":"o1","__proto__":"new","note":"a"}') as Record<string, unknown>, table: "orders" },
            { previous, derived: false, written: [] },
        );
        const removed = storedUpdateOf(
            { key: "o1", op: "update", row: { _id: "o1", note: "b" }, table: "orders" },
            { previous, derived: false, written: ["note"] },
        );

        expect(Object.getOwnPropertyDescriptor(changed?.set ?? {}, "__proto__")?.value).toBe("new");
        expect(Object.getPrototypeOf(changed?.set)).toBe(Object.prototype);
        expect(removed?.unset).toStrictEqual(["__proto__"]);
    });
});

describe("recordRemoteWrites", () => {
    const hooks = (writes: RemoteWrite[] | undefined, globalTables: string[] = [], memoryTables: string[] = []) => {
        return {
            capture: () => (writes === undefined ? undefined : { updated: [], writes }),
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

    it("ships each update as one write per row it stored, and nothing for a call that stored none", async () => {
        expect.assertions(1);

        const updated: StoredUpdate[] = [];
        const writes: RemoteWrite[] = [];
        // The writer reports each row it stores, as the shard's broadcast hook does: a stale patch and a failed
        // condition store nothing, and a patchMany naming a row twice stores it twice.
        const store = (table: string, id: string, n: unknown): void => {
            if (id !== "stale") {
                updated.push({ id, op: "update", set: { n }, table });
            }
        };
        const { writer } = fakeWriter({
            patch: async (table: string, id: string, patch: { n: unknown }) => {
                store(table, id, patch.n);
            },
            patchIf: async (table: string, id: string, args: { patch: { n: unknown } }) => {
                if (id === "hit") {
                    store(table, id, args.patch.n);
                }

                return { applied: id === "hit" };
            },
            patchMany: async (table: string, patches: { id: string; patch: { n: unknown } }[]) => {
                for (const entry of patches) {
                    store(table, entry.id, entry.patch.n);
                }
            },
            patchWhere: async (table: string, args: { patch: { n: unknown } }) => {
                store(table, "w1", args.patch.n);
                store(table, "w2", args.patch.n);

                return { patched: 2 };
            },
            replace: async (table: string, id: string, document: { n: unknown }) => {
                store(table, id, document.n);
            },
            restore: async (table: string, id: string) => {
                store(table, id, "restored");
            },
        });
        const database = recordRemoteWrites(writer, {
            ...hooks(writes),
            capture: () => {
                return { updated, writes };
            },
        });

        await database.patch("posts", "stale", { n: 1 });
        await database.patch("posts", "fresh", { n: 2 });
        await database.patchIf?.("posts", "miss", { patch: { n: 3 }, where: {} });
        await database.patchIf?.("posts", "hit", { patch: { n: 4 }, where: {} });
        await database.patchMany?.("posts", [
            { id: "x", patch: { n: 5 } },
            { id: "x", patch: { n: 6 } },
        ]);
        await database.patchWhere?.("posts", { patch: { n: 7 }, where: { done: false } });
        await database.replace("posts", "r1", { n: 8 });
        await database.restore?.("posts", "d1");

        const update = (id: string, n: unknown): RemoteWrite => {
            return { id, op: "update", set: { n }, table: "posts" };
        };

        expect(writes).toStrictEqual([
            update("fresh", 2),
            update("hit", 4),
            update("x", 5),
            update("x", 6),
            update("w1", 7),
            update("w2", 7),
            update("r1", 8),
            update("d1", "restored"),
        ]);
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
                return { inserted, updated: [], writes };
            },
        });

        await database.insert("posts", { n: "42" });

        expect(writes).toStrictEqual([{ doc: { _creationTime: 100, _id: "k57abc", n: 42 }, id: "k57abc", op: "insert", table: "posts" }]);
    });

    it("refuses a by-id write to a row a trigger inserted, which the deployed replay mints another id for", async () => {
        expect.assertions(4);

        const writes: RemoteWrite[] = [];
        const capture: {
            inserted: Map<string, Map<string, Record<string, unknown>>>;
            refused?: Error;
            updated: StoredUpdate[];
            writes: RemoteWrite[];
        } = {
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
            updated: [],
            writes,
        };
        const { calls, writer } = fakeWriter({
            patch: async (table: string, id: string) => {
                capture.updated.push({ id, op: "update", set: { title: "b" }, table });
            },
        });
        const database = recordRemoteWrites(writer, { ...hooks(writes), capture: () => capture });

        await database.insert("posts", { title: "a" });
        await database.patch("posts", "minted-1", { title: "b" });

        await expect(database.patch("posts", "t1", { seen: true })).rejects.toThrow(/row "t1", which a trigger inserted/u);
        // A handler that catches it still cannot commit the set without that write.
        expect(capture.refused?.message).toMatch(/patch of "posts"/u);
        // The patch of the trigger's row never reached the writer.
        expect([calls.map((call) => call[0]), capture.updated.map((update) => update.id)]).toStrictEqual([["insert"], ["minted-1"]]);
        expect(writes.map((write) => write.op)).toStrictEqual(["insert", "update"]);
    });

    it("finds a trigger-inserted id in the result or a write, and ignores the rows the set ships", () => {
        expect.assertions(6);

        const capture = {
            // The handler's own insert (`p1`) and the audit row its trigger inserted (`t1`).
            inserted: new Map([
                ["audit", new Map([["t1", {}]])],
                ["posts", new Map([["p1", {}]])],
            ]),
            updated: [],
            writes: [{ doc: {}, id: "p1", op: "insert", table: "posts" }] as RemoteWrite[],
        };

        expect(triggerInsertedIdIn(capture, { auditId: "t1", postId: "p1" })).toStrictEqual({ id: "t1", table: "audit" });
        expect(triggerInsertedIdIn(capture, ["p1"])).toBeUndefined();
        expect(
            triggerInsertedIdIn({ ...capture, writes: [...capture.writes, { id: "p1", op: "update", set: { auditId: "t1" }, table: "posts" }] }, "ok"),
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

        const capture = { inserted: new Map([["audit", new Map([["t1", {}]])]]), updated: [], writes: [] as RemoteWrite[] };
        const cyclic = new Map<unknown, unknown>([["self", undefined]]);

        cyclic.set("self", cyclic);

        expect(triggerInsertedIdIn(capture, new Set(["t1"]))).toStrictEqual({ id: "t1", table: "audit" });
        expect(triggerInsertedIdIn(capture, new Map([["t1", true]]))).toStrictEqual({ id: "t1", table: "audit" });
        expect(triggerInsertedIdIn(capture, new Map([["k", "t1"]]))).toStrictEqual({ id: "t1", table: "audit" });
        expect(triggerInsertedIdIn(capture, cyclic)).toBeUndefined();
    });

    it("refuses a write that starts while another is in flight, as the set replays them in the order they finished", async () => {
        expect.assertions(3);

        const capture: { refused?: Error; updated: StoredUpdate[]; writes: RemoteWrite[] } = { updated: [], writes: [] };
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
        await database.deleteMany?.("posts", ["b", "c"]);
        await database.get("posts", "a");

        expect(writes).toStrictEqual([
            { doc: { title: "a" }, id: "minted-1", op: "insert", table: "posts" },
            // The duplicate `insertMany` skipped (its null id) is not replayed.
            { doc: { n: 1 }, id: "m1", op: "insert", table: "posts" },
            { doc: { n: 3 }, id: "m3", op: "insert", table: "posts" },
            { docs: [{ _id: "u0", n: 4 }], limit: 5000, op: "insertManyUnsafe", table: "posts" },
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

        const capture: { refused?: Error; updated: StoredUpdate[]; writes: RemoteWrite[] } = { updated: [], writes: [] };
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
        const capture: { refused?: Error; updated: StoredUpdate[]; writes: RemoteWrite[] } = { updated: [], writes: [] };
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
        const database = recordRemoteWrites(writer, hooks(writes, [], ["presence"]));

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
