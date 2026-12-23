import type { SchemaLike, ValidatorLike } from "@lunora/shard-engine";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createSqlCtxDb } from "../src/ctx-db";
import { createSqliteHarness, makeSqliteDialect } from "./_helpers/sqlite";

const column = (kind: string): ValidatorLike => {
    return { _meta: { column: { notNull: true } }, kind };
};

const schema = {
    tables: {
        notes: {
            indexes: [],
            shape: { score: column("number"), tag: column("string"), title: column("string") },
            shardMode: { kind: "global" },
        },
    },
} as unknown as SchemaLike;

describe("createSqlCtxDb — min/max over a string column", () => {
    let harness: ReturnType<typeof createSqliteHarness>;
    let writer: ReturnType<typeof createSqlCtxDb>;

    beforeEach(async () => {
        harness = createSqliteHarness();
        writer = createSqlCtxDb({ clock: () => 7, dialect: makeSqliteDialect(), exec: harness.exec, schema });

        await writer.insert("notes", { score: 1, tag: "x", title: "alpha" });
        await writer.insert("notes", { score: 2, tag: "x", title: "beta" });
        await writer.insert("notes", { score: 4, tag: "y", title: "gamma" });
    });

    afterEach(() => {
        harness.close();
    });

    it("returns the extreme string rather than NaN", async () => {
        expect.hasAssertions();

        await expect(writer.aggregate("notes", { field: "title", op: "min" })).resolves.toBe("alpha");
        await expect(writer.aggregate("notes", { field: "title", op: "max" })).resolves.toBe("gamma");
    });

    it("honours a where clause", async () => {
        expect.hasAssertions();

        await expect(writer.aggregate("notes", { field: "title", op: "max", where: { tag: "x" } })).resolves.toBe("beta");
    });

    it("returns null when no row matches", async () => {
        expect.hasAssertions();

        await expect(writer.aggregate("notes", { field: "title", op: "max", where: { tag: "none" } })).resolves.toBeNull();
    });

    it("returns the extreme string per group", async () => {
        expect.hasAssertions();

        const groups = await writer.groupBy("notes", { agg: { field: "title", op: "max" }, by: ["tag"] });

        expect(groups.map((group) => [group.key["tag"], group.value]).toSorted((a, b) => String(a[0]).localeCompare(String(b[0])))).toStrictEqual([
            ["x", "beta"],
            ["y", "gamma"],
        ]);
    });

    it("keeps numeric reductions numeric", async () => {
        expect.hasAssertions();

        await expect(writer.aggregate("notes", { field: "score", op: "max" })).resolves.toBe(4);
        await expect(writer.aggregate("notes", { field: "score", op: "min" })).resolves.toBe(1);
        await expect(writer.aggregate("notes", { field: "score", op: "sum" })).resolves.toBe(7);
        await expect(writer.aggregate("notes", { op: "count" })).resolves.toBe(3);

        const groups = await writer.groupBy("notes", { agg: { field: "score", op: "sum" }, by: ["tag"] });

        expect(groups.map((group) => [group.key["tag"], group.value]).toSorted((a, b) => String(a[0]).localeCompare(String(b[0])))).toStrictEqual([
            ["x", 3],
            ["y", 4],
        ]);
    });
});
