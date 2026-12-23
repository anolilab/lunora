import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { DatabaseWriterLike } from "../src/ctx-db";
import { createShardCtxDb as createShardContextDatabase, runShardMigrations, selectShapeRows } from "../src/ctx-db";
import { compactCdcDocs, readCdcCursor, trimCdcChanges } from "../src/ctx-db-cdc";
import type { SchemaLike } from "../src/schema-types";
import { buildShapeDiff, ShapeDiffUnresolvableError } from "../src/shape-diff";
import { ShapeDiffCache } from "../src/shape-diff-cache";
import messagesSchema from "./_helpers/messages-schema";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * `buildShapeDiff` is what both the per-flush poke and the resume seed run. `effectiveWhere` stands for what the
 * generated `resolveShape` produces: the shape's `where` AND-composed with its RLS read base-where and the table's
 * soft-delete scope.
 */

let harness: ReturnType<typeof createSqliteExec>;

const writerFor = (schema: SchemaLike): DatabaseWriterLike => {
    runShardMigrations(harness.sql, schema, { cdc: true });

    return createShardContextDatabase({ broadcast: () => undefined, cdc: true, clock: () => 1_700_000_000_000, schema, sql: harness.sql });
};

describe("shape diff vs the subscriber's read scope", () => {
    beforeEach(() => {
        harness = createSqliteExec();
    });

    afterEach(() => {
        harness.close();
    });

    it("a write to another tenant's row sends this subscriber no op naming that row", async () => {
        expect.assertions(1);

        const writer = writerFor(messagesSchema);

        await writer.insert("messages", { _id: "a1", authorId: "u1", channelId: "tenantA", text: "mine" }, { allowExplicitId: true });
        await writer.insert("messages", { _id: "secret-b1", authorId: "u2", channelId: "tenantB", text: "theirs" }, { allowExplicitId: true });
        await writer.insert("messages", { _id: "secret-b2", authorId: "u2", channelId: "tenantB", text: "theirs2" }, { allowExplicitId: true });

        const seed = readCdcCursor(harness.sql);

        // Tenant B edits and deletes its own rows; tenant A does nothing.
        await writer.patch("messages", "secret-b1", { text: "edited" });
        await writer.delete("messages", "secret-b2");

        const ops = buildShapeDiff(
            harness.sql,
            { effectiveWhere: { channelId: "tenantA" }, table: "messages" },
            seed,
            readCdcCursor(harness.sql),
            new ShapeDiffCache(),
        );

        // Tenant A's subscriber should learn nothing about tenant B's rows.
        expect(ops.map((op) => op.key)).toStrictEqual([]);
    });

    it("cONTROL: the subscriber's own row update ships, and a sole insert into another tenant ships nothing", async () => {
        expect.assertions(2);

        const writer = writerFor(messagesSchema);

        await writer.insert("messages", { _id: "a1", authorId: "u1", channelId: "tenantA", text: "mine" }, { allowExplicitId: true });

        const seed = readCdcCursor(harness.sql);

        await writer.patch("messages", "a1", { text: "mine-edited" });
        await writer.insert("messages", { _id: "secret-b9", authorId: "u2", channelId: "tenantB", text: "theirs" }, { allowExplicitId: true });

        const ops = buildShapeDiff(
            harness.sql,
            { effectiveWhere: { channelId: "tenantA" }, table: "messages" },
            seed,
            readCdcCursor(harness.sql),
            new ShapeDiffCache(),
        );

        expect(ops.map((op) => [op.key, op.op])).toStrictEqual([["a1", "update"]]);
        expect(ops[0]?.value).toMatchObject({ text: "mine-edited" });
    });

    it("a diff from sinceSeq 0 (a forged resume checkpoint) enumerates every other-tenant id touched in the retained log", async () => {
        expect.assertions(1);

        const writer = writerFor(messagesSchema);

        for (let index = 0; index < 5; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- sequential writes advance the changelog in order
            await writer.insert(
                "messages",
                { _id: `b${String(index)}`, authorId: "u2", channelId: "tenantB", text: `t${String(index)}` },
                { allowExplicitId: true },
            );
            // eslint-disable-next-line no-await-in-loop -- as above
            await writer.patch("messages", `b${String(index)}`, { text: `t${String(index)}-v2` });
        }

        const ops = buildShapeDiff(
            harness.sql,
            { effectiveWhere: { channelId: "tenantA" }, table: "messages" },
            0,
            readCdcCursor(harness.sql),
            new ShapeDiffCache(),
        );

        expect(ops.map((op) => op.key)).toStrictEqual([]);
    });
});

const LIVE_OWNED = { AND: [{ deletedAt: { isNull: true } }, { ownerId: "u1" }] };

/** `users` with a soft-delete marker, as `.softDelete()` declares it. */
const softDeleteSchema: SchemaLike = {
    tables: {
        notes: {
            indexes: [{ fields: ["ownerId"], name: "by_owner" }],
            shape: { body: { kind: "string" }, deletedAt: { kind: "number" }, ownerId: { kind: "string" } },
            softDeleteMode: { field: "deletedAt" },
        },
    },
};

describe("op-log shapes over a .softDelete() table", () => {
    beforeEach(() => {
        harness = createSqliteExec();
    });

    afterEach(() => {
        harness.close();
    });

    it("cONTROL: the query path hides a soft-deleted row, as the shape scope does", async () => {
        expect.assertions(2);

        const writer = writerFor(softDeleteSchema);

        await writer.insert("notes", { _id: "n1", body: "private draft", ownerId: "u1" }, { allowExplicitId: true });
        await writer.delete("notes", "n1");

        const page = await writer.findMany("notes", { where: LIVE_OWNED });

        expect(page.page).toStrictEqual([]);
        // The row is a tombstone, still physically present.
        expect(Number(harness.raw("SELECT count(*) AS n FROM notes")[0]?.["n"])).toBe(1);
    });

    it("a shape seed does not replicate a soft-deleted row (and still seeds a live one)", async () => {
        expect.assertions(1);

        const writer = writerFor(softDeleteSchema);

        await writer.insert("notes", { _id: "n1", body: "private draft", ownerId: "u1" }, { allowExplicitId: true });
        await writer.insert("notes", { _id: "n2", body: "live", ownerId: "u1" }, { allowExplicitId: true });
        await writer.delete("notes", "n1");

        expect(selectShapeRows(harness.sql, "notes", LIVE_OWNED).map((row) => row.id)).toStrictEqual(["n2"]);
    });

    it("a soft delete pokes the shape a delete, not an update carrying the deleted row's content", async () => {
        expect.assertions(1);

        const writer = writerFor(softDeleteSchema);

        await writer.insert("notes", { _id: "n1", body: "private draft", ownerId: "u1" }, { allowExplicitId: true });

        const seed = readCdcCursor(harness.sql);

        await writer.delete("notes", "n1");

        const ops = buildShapeDiff(harness.sql, { effectiveWhere: LIVE_OWNED, table: "notes" }, seed, readCdcCursor(harness.sql), new ShapeDiffCache());

        expect(
            ops.map((op) => {
                return { key: op.key, op: op.op };
            }),
        ).toStrictEqual([{ key: "n1", op: "delete" }]);
    });

    it("the poke a soft delete produces carries none of the deleted row's content", async () => {
        expect.assertions(1);

        const writer = writerFor(softDeleteSchema);

        await writer.insert("notes", { _id: "n1", body: "private draft", ownerId: "u1" }, { allowExplicitId: true });

        const seed = readCdcCursor(harness.sql);

        await writer.delete("notes", "n1");

        const ops = buildShapeDiff(harness.sql, { effectiveWhere: LIVE_OWNED, table: "notes" }, seed, readCdcCursor(harness.sql), new ShapeDiffCache());

        expect(ops[0]?.value?.["body"]).toBeUndefined();
    });
});

describe("shape diff base-state checks", () => {
    beforeEach(() => {
        harness = createSqliteExec();
    });

    afterEach(() => {
        harness.close();
    });

    it("cONTROL: a row that leaves the subscriber's set still gets its delete", async () => {
        expect.assertions(1);

        const writer = writerFor(messagesSchema);

        await writer.insert("messages", { _id: "a1", authorId: "u1", channelId: "tenantA", text: "mine" }, { allowExplicitId: true });

        const seed = readCdcCursor(harness.sql);

        await writer.patch("messages", "a1", { channelId: "tenantB" });

        const ops = buildShapeDiff(
            harness.sql,
            { effectiveWhere: { channelId: "tenantA" }, table: "messages" },
            seed,
            readCdcCursor(harness.sql),
            new ShapeDiffCache(),
        );

        expect(ops.map((op) => [op.key, op.op])).toStrictEqual([["a1", "delete"]]);
    });

    it("a row deleted after being re-inserted into another tenant within the range names no key", async () => {
        expect.assertions(1);

        const writer = writerFor(messagesSchema);

        await writer.insert("messages", { _id: "b1", authorId: "u2", channelId: "tenantB", text: "theirs" }, { allowExplicitId: true });

        const seed = readCdcCursor(harness.sql);

        await writer.delete("messages", "b1");
        await writer.insert("messages", { _id: "b1", authorId: "u2", channelId: "tenantB", text: "again" }, { allowExplicitId: true });

        const ops = buildShapeDiff(
            harness.sql,
            { effectiveWhere: { channelId: "tenantA" }, table: "messages" },
            seed,
            readCdcCursor(harness.sql),
            new ShapeDiffCache(),
        );

        expect(ops).toStrictEqual([]);
    });

    it("a payload-compacted base cannot be evaluated: the diff refuses instead of naming the key", async () => {
        expect.assertions(1);

        const writer = writerFor(messagesSchema);

        await writer.insert("messages", { _id: "b1", authorId: "u2", channelId: "tenantB", text: "theirs" }, { allowExplicitId: true });

        const seed = readCdcCursor(harness.sql);

        await writer.patch("messages", "b1", { text: "edited" });
        compactCdcDocs(harness.sql, seed, 100);

        const resolved = { effectiveWhere: { channelId: "tenantA" }, table: "messages" };
        const to = readCdcCursor(harness.sql);

        expect(() => buildShapeDiff(harness.sql, resolved, seed, to, new ShapeDiffCache())).toThrow(ShapeDiffUnresolvableError);
    });

    it("a trimmed log hides whether a key existed at the base, so the diff refuses", async () => {
        expect.assertions(2);

        const writer = writerFor(messagesSchema);

        await writer.insert("messages", { _id: "b1", authorId: "u2", channelId: "tenantB", text: "theirs" }, { allowExplicitId: true });
        await writer.insert("messages", { _id: "a1", authorId: "u1", channelId: "tenantA", text: "mine" }, { allowExplicitId: true });

        const seed = readCdcCursor(harness.sql);

        await writer.patch("messages", "b1", { text: "edited" });
        trimCdcChanges(harness.sql, seed, 100);

        const resolved = { effectiveWhere: { channelId: "tenantA" }, table: "messages" };
        const to = readCdcCursor(harness.sql);

        expect(() => buildShapeDiff(harness.sql, resolved, seed, to, new ShapeDiffCache())).toThrow(ShapeDiffUnresolvableError);

        // CONTROL: an untrimmed log proves b1 was never tenantA's, so the diff succeeds and names nothing.
        harness.close();
        harness = createSqliteExec();

        const fresh = writerFor(messagesSchema);

        await fresh.insert("messages", { _id: "b1", authorId: "u2", channelId: "tenantB", text: "theirs" }, { allowExplicitId: true });

        const freshSeed = readCdcCursor(harness.sql);

        await fresh.patch("messages", "b1", { text: "edited" });

        expect(buildShapeDiff(harness.sql, resolved, freshSeed, readCdcCursor(harness.sql), new ShapeDiffCache())).toStrictEqual([]);
    });
});
