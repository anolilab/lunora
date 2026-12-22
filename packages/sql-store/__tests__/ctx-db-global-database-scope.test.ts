import type { SchemaLike, ValidatorLike } from "@lunora/shard-engine";
import { afterEach, describe, expect, it } from "vitest";

import { createSqlCtxDb } from "../src/ctx-db";
import { createSqliteBatchHarness, makeSqliteDialect } from "./_helpers/sqlite";

/**
 * Provisioning is remembered per `provisionScope` (the database binding) so the DDL sweep runs once per isolate. A scope
 * serves ONE database: the memo is keyed by the database too, so two writers that hand the same scope to different
 * databases each provision their own tables instead of the second skipping its sweep and failing on a missing table.
 * The batch harness has D1's `batch`, the path D1 provisions through.
 */
const column = (kind: string): ValidatorLike => {
    return { _meta: { column: { notNull: true } }, kind };
};

const schema: SchemaLike = {
    tables: {
        audit_log: {
            indexes: [{ fields: ["action"], name: "by_action" }],
            shape: { action: column("string") },
            shardMode: { database: "audit", kind: "global" },
        },
        users: { indexes: [], shape: { name: column("string") }, shardMode: { kind: "global" } },
    },
};

const dialect = makeSqliteDialect();
const harnesses: ReturnType<typeof createSqliteBatchHarness>[] = [];

const harness = (): ReturnType<typeof createSqliteBatchHarness> => {
    const created = createSqliteBatchHarness();

    harnesses.push(created);

    return created;
};

const tablesOf = (target: ReturnType<typeof createSqliteBatchHarness>): string[] =>
    target.database
        .prepare(String.raw`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\_\_%' ESCAPE '\' ORDER BY name`)
        .all()
        .map((row) => String(row["name"]));

describe("provisioning memo", () => {
    afterEach(() => {
        for (const created of harnesses.splice(0)) {
            created.close();
        }
    });

    it("provisions each database's own tables when two databases are handed one scope", async () => {
        expect.assertions(2);

        const primary = harness();
        const audit = harness();
        const scope = {};
        const primaryWriter = createSqlCtxDb({ dialect, exec: primary.exec, provisionScope: scope, schema });
        const auditWriter = createSqlCtxDb({ database: "audit", dialect, exec: audit.exec, provisionScope: scope, schema });

        await primaryWriter.insert("users", { name: "ada" });
        await auditWriter.insert("audit_log", { action: "login" });

        expect(tablesOf(primary)).toStrictEqual(["users"]);
        expect(tablesOf(audit)).toStrictEqual(["audit_log"]);
    });

    it("remembers a scope's provisioning, so a caller that resets storage mid-run hands each run a scope of its own", async () => {
        expect.assertions(2);

        const store = harness();
        const scope = {};
        const first = createSqlCtxDb({ database: "audit", dialect, exec: store.exec, provisionScope: scope, schema });

        await first.insert("audit_log", { action: "login" });
        store.database.prepare(`DROP TABLE "audit_log"`).run();

        // The same scope still holds the finished sweep: the table is not recreated, which is what the memo is for.
        const sameScope = createSqlCtxDb({ database: "audit", dialect, exec: store.exec, provisionScope: scope, schema });
        const freshScope = createSqlCtxDb({ database: "audit", dialect, exec: store.exec, provisionScope: {}, schema });

        await expect(sameScope.insert("audit_log", { action: "login" })).rejects.toThrow(/no such table/u);
        await expect(freshScope.insert("audit_log", { action: "login" })).resolves.toBeTypeOf("string");
    });
});
