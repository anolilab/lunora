import type { SchemaLike } from "@lunora/shard-engine";
import { applyCdcChanges } from "@lunora/shard-engine";
import { describe, expect, it } from "vitest";

import { createSqlCtxDb, readSqlCdcChanges } from "../src/ctx-db";
import type { SqlCtxExec } from "../src/sql-exec";
import { createSqliteBatchHarness, createSqliteHarness, makeSqliteDialect } from "./_helpers/sqlite";

const dialect = makeSqliteDialect();

const schema = {
    tables: {
        users: {
            indexes: [],
            shape: {
                deletedAt: { _meta: { column: { notNull: false } }, kind: "number" },
                email: { _meta: { column: { notNull: true } }, kind: "string" },
            },
            shardMode: { kind: "global" },
            softDeleteMode: { field: "deletedAt" },
        },
    },
} as unknown as SchemaLike;

const open = (exec: SqlCtxExec) => createSqlCtxDb({ cdc: true, clock: () => 1, dialect, exec, schema });

describe.each([
    ["statement by statement", createSqliteHarness],
    ["batched", createSqliteBatchHarness],
])("replaying a global changelog with a hard delete on a .softDelete() table (%s)", (_route, makeHarness) => {
    it("removes the live row and the already soft-deleted one", async () => {
        expect.assertions(3);

        const source = makeHarness();
        const target = makeHarness();

        try {
            const origin = open(source.exec);

            await origin.insert("users", { _id: "live", email: "live@example.com" }, { allowExplicitId: true });
            await origin.insert("users", { _id: "marked", email: "marked@example.com" }, { allowExplicitId: true });
            await origin.delete("users", "marked");
            await origin.delete("users", "live", { hard: true });
            await origin.delete("users", "marked", { hard: true });

            const { changes } = await readSqlCdcChanges(source.exec, {}, dialect);
            const replica = open(target.exec);

            await applyCdcChanges(replica, changes, schema);

            expect(changes.map((change) => `${change.op}:${change.id}`)).toStrictEqual([
                "insert:live",
                "insert:marked",
                "update:marked",
                "delete:live",
                "delete:marked",
            ]);
            await expect(replica.get("users", "live")).resolves.toBeNull();
            await expect(replica.get("users", "marked")).resolves.toBeNull();
        } finally {
            source.close();
            target.close();
        }
    });
});
