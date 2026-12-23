import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DatabaseWriterLike, SchemaLike } from "../src/ctx-db";
import { createShardCtxDb as createShardContextDatabase, readCdcCursor, runShardMigrations } from "../src/ctx-db";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * `.dropStalePatches()` — a patch whose fields moved since the caller's CDC
 * baseline is dropped whole rather than clobbering the newer value.
 *
 * Driven through a real SQLite engine and the real changelog, because the whole
 * mechanism IS the changelog: the baseline is a `__cdc_log` post-image, and a
 * test that faked the log would be asserting against its own idea of one.
 */

/** `documents` opts in; `notes` is the identical table that does not, as the control. */
const schema: SchemaLike = {
    tables: {
        documents: {
            dropStalePatchesMode: true,
            indexes: [],
            shape: { body: { kind: "string" }, title: { kind: "string" }, views: { kind: "number" } },
        },
        notes: {
            indexes: [],
            shape: { body: { kind: "string" }, title: { kind: "string" }, views: { kind: "number" } },
        },
    },
};

let harness: ReturnType<typeof createSqliteExec>;

interface Harness {
    /** The cursor a caller reading right now would hold. */
    cursor: () => number;
    dropped: { fields: string[]; id: string; table: string }[];
    /** The caller's baseline, mutable so a test can compose a write "in the past". */
    setBaseline: (seq: number | undefined) => void;
    writer: DatabaseWriterLike;
}

const setup = (): Harness => {
    runShardMigrations(harness.sql, schema, { cdc: true });

    let baseline: number | undefined;
    const dropped: Harness["dropped"] = [];

    const writer = createShardContextDatabase({
        baselineSeq: () => baseline,
        broadcast: () => undefined,
        cdc: true,
        clock: () => 1_700_000_000_000,
        onStalePatchDropped: (event) => dropped.push(event),
        schema,
        sql: harness.sql,
    });

    return {
        cursor: () => readCdcCursor(harness.sql),
        dropped,
        setBaseline: (seq) => {
            baseline = seq;
        },
        writer,
    };
};

describe("ctx-db .dropStalePatches()", () => {
    beforeEach(() => {
        harness = createSqliteExec();
    });

    afterEach(() => {
        harness.close();
    });

    it("drops a patch whose field moved after the caller's baseline", async () => {
        expect.assertions(3);

        const { cursor, dropped, setBaseline, writer } = setup();
        const id = await writer.insert("documents", { body: "b", title: "original", views: 0 });

        // The caller read the row here.
        const baseline = cursor();

        // Someone else edits the same field in between.
        await writer.patch("documents", id, { title: "theirs" });

        // The caller's write lands late, still carrying its own baseline.
        setBaseline(baseline);
        await writer.patch("documents", id, { title: "mine" });

        const titleRow = await writer.get("documents", id);

        expect(titleRow?.["title"]).toBe("theirs");
        expect(dropped).toHaveLength(1);
        expect(dropped[0]).toEqual({ fields: ["title"], id, table: "documents" });
    });

    it("drops a trigger's stale patch of the row the firing patch just wrote, which stays as the call left it", async () => {
        expect.assertions(3);

        runShardMigrations(harness.sql, schema, { cdc: true });

        let baseline: number | undefined;
        const dropped: Harness["dropped"] = [];
        const updates: { id: string; title: unknown }[] = [];
        const { documents } = schema.tables;
        const writer = createShardContextDatabase({
            baselineSeq: () => baseline,
            broadcast: (delta) => {
                if (delta.op === "update") {
                    updates.push({ id: delta.key, title: delta.row?.["title"] });
                }
            },
            cdc: true,
            clock: () => 1_700_000_000_000,
            onStalePatchDropped: (event) => dropped.push(event),
            schema: {
                tables: {
                    ...schema.tables,
                    documents: {
                        ...documents!,
                        triggerMap: {
                            // Writes the field the firing patch just moved past the caller's baseline: stale.
                            echo: {
                                handler: async (context, event) => {
                                    await context.db.patch("documents", event.id, { title: "trigger" });
                                },
                                op: "update",
                                timing: "after",
                            },
                        },
                    },
                },
            },
            sql: harness.sql,
        });
        const id = await writer.insert("documents", { body: "b", title: "original", views: 0 });

        baseline = readCdcCursor(harness.sql);
        await writer.patch("documents", id, { title: "mine" });

        await expect(writer.get("documents", id)).resolves.toMatchObject({ title: "mine" });
        // The trigger's patch was dropped as stale, so the only update stored is the call's own.
        expect(dropped).toStrictEqual([{ fields: ["title"], id, table: "documents" }]);
        expect(updates).toStrictEqual([{ id, title: "mine" }]);
    });

    it("reports a stale conditional patch as not applied and leaves the row alone", async () => {
        expect.assertions(3);

        const { cursor, dropped, setBaseline, writer } = setup();
        const id = await writer.insert("documents", { body: "b", title: "original", views: 0 });
        const baseline = cursor();

        await writer.patch("documents", id, { title: "theirs" });

        setBaseline(baseline);

        await expect(writer.patchIf?.("documents", id, { patch: { title: "mine" }, where: { body: "b" } })).resolves.toStrictEqual({
            applied: false,
            attempts: 1,
            doc: expect.objectContaining({ title: "theirs" }),
        });
        await expect(writer.get("documents", id)).resolves.toMatchObject({ title: "theirs" });
        expect(dropped).toHaveLength(1);
    });

    it("never drops an atomic operator for a field that moved: it is relative to the stored value", async () => {
        expect.assertions(3);

        const { cursor, dropped, setBaseline, writer } = setup();
        const id = await writer.insert("documents", { body: "b", title: "t", views: 0 });
        const baseline = cursor();

        // Another writer bumps the counter after the caller's baseline.
        await writer.patch("documents", id, { views: { increment: 1 } });

        // The caller's queued increment arrives late and must still count.
        setBaseline(baseline);
        await writer.patch("documents", id, { views: { increment: 1 } });

        const row = await writer.get("documents", id);

        expect(row?.["views"]).toBe(2);
        expect(dropped).toHaveLength(0);

        // The same holds through patchIf.
        await writer.patchIf?.("documents", id, { patch: { views: { increment: 5 } }, where: { body: "b" } });

        const afterPatchIf = await writer.get("documents", id);

        expect(afterPatchIf?.["views"]).toBe(7);
    });

    it("still drops the whole patch when a literal field beside the operator went stale", async () => {
        expect.assertions(3);

        const { cursor, dropped, setBaseline, writer } = setup();
        const id = await writer.insert("documents", { body: "b", title: "original", views: 0 });
        const baseline = cursor();

        await writer.patch("documents", id, { title: "theirs" });

        setBaseline(baseline);
        await writer.patch("documents", id, { title: "mine", views: { increment: 1 } });

        const row = await writer.get("documents", id);

        expect(row?.["title"]).toBe("theirs");
        expect(row?.["views"]).toBe(0);
        expect(dropped).toHaveLength(1);
    });

    it("applies a patch to a field nobody else touched — the point of the feature", async () => {
        expect.assertions(3);

        const { cursor, dropped, setBaseline, writer } = setup();
        const id = await writer.insert("documents", { body: "original", title: "original", views: 0 });
        const baseline = cursor();

        // A concurrent edit to a DIFFERENT field must not block this one.
        await writer.patch("documents", id, { title: "theirs" });

        setBaseline(baseline);
        await writer.patch("documents", id, { body: "mine" });

        const row = await writer.get("documents", id);

        expect(row?.["body"]).toBe("mine");
        expect(row?.["title"]).toBe("theirs");
        expect(dropped).toHaveLength(0);
    });

    it("drops the WHOLE patch when only one of its fields is stale", async () => {
        expect.assertions(3);

        const { cursor, dropped, setBaseline, writer } = setup();
        const id = await writer.insert("documents", { body: "original", title: "original", views: 0 });
        const baseline = cursor();

        await writer.patch("documents", id, { title: "theirs" });

        // `body` is fresh and `title` is stale. Applying the fresh half would
        // leave a row no mutation ever wrote — the invariant this granularity
        // exists to protect.
        setBaseline(baseline);
        await writer.patch("documents", id, { body: "mine", title: "mine" });

        const row = await writer.get("documents", id);

        expect(row?.["body"]).toBe("original");
        expect(row?.["title"]).toBe("theirs");
        expect(dropped[0]?.fields).toEqual(["body", "title"]);
    });

    it("does not treat a field written back to the value the caller already saw as a conflict", async () => {
        expect.assertions(2);

        const { cursor, dropped, setBaseline, writer } = setup();
        const id = await writer.insert("documents", { body: "b", title: "original", views: 0 });
        const baseline = cursor();

        // Someone else "changed" it to the same value. Nothing moved, so a caller
        // re-sending an unchanged field must not lose its write over it.
        await writer.patch("documents", id, { title: "original" });

        setBaseline(baseline);
        await writer.patch("documents", id, { title: "mine" });

        const titleRow = await writer.get("documents", id);

        expect(titleRow?.["title"]).toBe("mine");
        expect(dropped).toHaveLength(0);
    });

    it("leaves a table that did not opt in exactly as it was", async () => {
        expect.assertions(2);

        const { cursor, dropped, setBaseline, writer } = setup();
        const id = await writer.insert("notes", { body: "b", title: "original", views: 0 });
        const baseline = cursor();

        await writer.patch("notes", id, { title: "theirs" });

        setBaseline(baseline);
        await writer.patch("notes", id, { title: "mine" });

        const titleRow = await writer.get("notes", id);

        expect(titleRow?.["title"]).toBe("mine");
        expect(dropped).toHaveLength(0);
    });

    it("fails open when the caller sends no baseline", async () => {
        expect.assertions(2);

        const { dropped, setBaseline, writer } = setup();
        const id = await writer.insert("documents", { body: "b", title: "original", views: 0 });

        await writer.patch("documents", id, { title: "theirs" });

        // An unsubscribed client, or one older than this feature.
        setBaseline(undefined);
        await writer.patch("documents", id, { title: "mine" });

        const titleRow = await writer.get("documents", id);

        expect(titleRow?.["title"]).toBe("mine");
        expect(dropped).toHaveLength(0);
    });

    it("fails open when the changelog has no entry at or below the baseline", async () => {
        expect.assertions(2);

        const { dropped, setBaseline, writer } = setup();
        const id = await writer.insert("documents", { body: "b", title: "original", views: 0 });

        await writer.patch("documents", id, { title: "theirs" });

        // A baseline BELOW the row's own insert — what a trimmed log looks like.
        // Discarding writes because retention ran would trade a rare lost edit for
        // a common one.
        setBaseline(0);
        await writer.patch("documents", id, { title: "mine" });

        const titleRow = await writer.get("documents", id);

        expect(titleRow?.["title"]).toBe("mine");
        expect(dropped).toHaveLength(0);
    });

    it("emits no changelog entry, no broadcast and no row change for a dropped patch", async () => {
        expect.assertions(3);

        runShardMigrations(harness.sql, schema, { cdc: true });

        const broadcast = vi.fn<(delta: unknown) => void>();
        let baseline: number | undefined;
        const writer = createShardContextDatabase({
            baselineSeq: () => baseline,
            broadcast,
            cdc: true,
            clock: () => 1_700_000_000_000,
            schema,
            sql: harness.sql,
        });

        const id = await writer.insert("documents", { body: "b", title: "original", views: 0 });

        baseline = readCdcCursor(harness.sql);
        await writer.patch("documents", id, { title: "theirs" });

        const cursorBefore = readCdcCursor(harness.sql);
        const broadcasts = broadcast.mock.calls.length;

        await writer.patch("documents", id, { title: "mine" });

        // Indistinguishable from a patch that was never issued.
        expect(readCdcCursor(harness.sql)).toBe(cursorBefore);
        expect(broadcast).toHaveBeenCalledTimes(broadcasts);

        const titleRow = await writer.get("documents", id);

        expect(titleRow?.["title"]).toBe("theirs");
    });

    it("compares bigint and Date fields without throwing", async () => {
        expect.assertions(2);

        const wide: SchemaLike = {
            tables: {
                documents: {
                    dropStalePatchesMode: true,
                    indexes: [],
                    shape: { at: { kind: "number" }, size: { kind: "bigint" }, title: { kind: "string" } },
                },
            },
        };

        runShardMigrations(harness.sql, wide, { cdc: true });

        let baseline: number | undefined;
        const writer = createShardContextDatabase({
            baselineSeq: () => baseline,
            broadcast: () => undefined,
            cdc: true,
            clock: () => 1_700_000_000_000,
            schema: wide,
            sql: harness.sql,
        });

        const id = await writer.insert("documents", { at: 1, size: 9_007_199_254_740_993n, title: "t" });

        baseline = readCdcCursor(harness.sql);
        await writer.patch("documents", id, { size: 42n });

        // The plain stable stringifier throws on a bigint; the comparison has to
        // use the wire-safe one or this write path dies on a perfectly ordinary row.
        await writer.patch("documents", id, { size: 7n });

        const sizeRow = await writer.get("documents", id);

        expect(sizeRow?.["size"]).toBe(42n);

        // A field that did NOT move still applies, bigint neighbours and all.
        await writer.patch("documents", id, { title: "fresh" });

        const titleRow = await writer.get("documents", id);

        expect(titleRow?.["title"]).toBe("fresh");
    });
});
