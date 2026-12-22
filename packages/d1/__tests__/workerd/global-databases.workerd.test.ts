/**
 * Two D1 bindings behind two `.global()` databases, on a real D1.
 *
 * `node:sqlite` cannot settle this: separation between databases rests on binding identity (the provisioning memo and
 * sweep are keyed by the binding), on D1's own catalog, and on the batched provisioning path that only an exec with
 * `batch` takes. Each database must hold its own tables and companions and nothing of the other's, a by-id read through
 * the wrong writer must answer absent without creating anything, a relation into the sibling database must read through
 * that database's writer, and two names on one binding must be refused.
 *
 * `DB` and `DB_AUDIT` are bound to different database ids in `wrangler.jsonc`. Every table here is prefixed `wdb_`,
 * because D1 storage is shared across the file.
 */
import type { ColumnMetaLike, SchemaLike, ValidatorLike } from "@lunora/shard-engine";
import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";

import type { D1Exec } from "../../src/d1-ctx-db";
import { createD1CtxDb } from "../../src/d1-ctx-db";
import { assertDistinctGlobalBindings, createCrossDatabaseReader } from "../../src/global-databases";

const col = (kind: string, column: Partial<ColumnMetaLike> = {}): ValidatorLike => {
    return { _meta: { column: { notNull: true, ...column } }, kind };
};

const schema: SchemaLike = {
    tables: {
        wdb_audit_log: {
            indexes: [{ fields: ["action"], name: "by_action" }],
            shape: { action: col("string") },
            shardMode: { database: "audit", kind: "global" },
        },
        wdb_users: {
            indexes: [{ fields: ["name"], name: "by_name" }],
            relationMap: { trail: { field: "trailId", kind: "one", references: "_id", table: "wdb_audit_log" } },
            shape: { name: col("string"), trailId: col("string", { notNull: false }) },
            shardMode: { kind: "global" },
        },
    },
};

/** The generated app's exec shape, with `batch` so the batched provisioning path is the one taken. */
const execOf = (database: D1Database): D1Exec => {
    return {
        all: async (query, parameters) => {
            const result = await database
                .prepare(query)
                .bind(...parameters)
                .all();

            return result.results;
        },
        batch: async (statements) => {
            await database.batch(statements.map(({ params, sql }) => database.prepare(sql).bind(...params)));
        },
        run: async (query, parameters) => {
            await database
                .prepare(query)
                .bind(...parameters)
                .run();
        },
    };
};

const ownTables = async (database: D1Database): Promise<string[]> => {
    const { results } = await database
        .prepare(String.raw`SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'wdb\_%' ESCAPE '\' ORDER BY name`)
        .all<{ name: string }>();

    return results.map((row) => row.name);
};

const ledgerTables = async (database: D1Database): Promise<string[]> => {
    const present = await database.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = '__lunora_framework_indexes'`).all();

    if (present.results.length === 0) {
        return [];
    }

    const { results } = await database
        .prepare(String.raw`SELECT DISTINCT table_name FROM __lunora_framework_indexes WHERE table_name LIKE 'wdb\_%' ESCAPE '\' ORDER BY table_name`)
        .all<{ table_name: string }>();

    return results.map((row) => row.table_name);
};

const dropAll = async (): Promise<void> => {
    for (const database of [env.DB, env.DB_AUDIT]) {
        // eslint-disable-next-line no-await-in-loop -- one database at a time keeps the order of the drops readable
        for (const name of await ownTables(database)) {
            // eslint-disable-next-line no-await-in-loop -- see above
            await database.prepare(`DROP TABLE IF EXISTS "${name}"`).run();
        }

        // eslint-disable-next-line no-await-in-loop -- see above
        await database
            .prepare(String.raw`DELETE FROM __lunora_framework_indexes WHERE table_name LIKE 'wdb\_%' ESCAPE '\'`)
            .run()
            .catch(() => undefined);
    }
};

/**
 * `beforeEach` resets both databases, so every writer gets a scope of its own: provisioning is remembered per scope, and
 * a scope that outlived the reset would skip the sweep that recreates the tables. A real app's scope is its binding,
 * which lives as long as the isolate and is never reset under it.
 */
const writers = () => {
    const audit = createD1CtxDb({ database: "audit", exec: execOf(env.DB_AUDIT), provisionScope: {}, schema });
    const primary = createD1CtxDb({
        crossDatabaseReader: createCrossDatabaseReader(schema, (name) => (name === "audit" ? audit : undefined)),
        database: "default",
        exec: execOf(env.DB),
        provisionScope: {},
        schema,
    });

    return { audit, primary };
};

describe("two D1 bindings behind two global databases", () => {
    beforeEach(dropAll);

    it("keeps each database's tables, indexes and ledger to its own", async () => {
        expect.assertions(4);

        const { audit, primary } = writers();

        await primary.insert("wdb_users", { name: "ada" });
        await audit.insert("wdb_audit_log", { action: "login" });

        await expect(ownTables(env.DB)).resolves.toStrictEqual(["wdb_users"]);
        await expect(ownTables(env.DB_AUDIT)).resolves.toStrictEqual(["wdb_audit_log"]);
        await expect(ledgerTables(env.DB)).resolves.toStrictEqual(["wdb_users"]);
        await expect(ledgerTables(env.DB_AUDIT)).resolves.toStrictEqual(["wdb_audit_log"]);
    });

    it("answers a by-id read through the wrong writer as absent, and creates nothing", async () => {
        expect.assertions(3);

        const { audit, primary } = writers();
        const id = await audit.insert("wdb_audit_log", { action: "login" });

        await expect(primary.get("wdb_audit_log", id)).resolves.toBeNull();
        await expect(ownTables(env.DB)).resolves.toStrictEqual([]);
        await expect(audit.get("wdb_audit_log", id)).resolves.toMatchObject({ action: "login" });
    });

    it("loads a relation into the sibling database through its own writer", async () => {
        expect.assertions(2);

        const { audit, primary } = writers();
        const trailId = await audit.insert("wdb_audit_log", { action: "login" });

        await primary.insert("wdb_users", { name: "ada", trailId });

        const { page } = await primary.findMany("wdb_users", { with: { trail: true } });

        expect(page[0]).toMatchObject({ name: "ada", trail: { action: "login" } });
        await expect(ownTables(env.DB)).resolves.toStrictEqual(["wdb_users"]);
    });

    it("refuses two databases that resolve to one binding", () => {
        expect.assertions(2);

        expect(() => {
            assertDistinctGlobalBindings({ audit: env.DB, default: env.DB });
        }).toThrow(expect.objectContaining({ code: "MISCONFIGURED" }));
        expect(() => {
            assertDistinctGlobalBindings({ audit: env.DB_AUDIT, default: env.DB });
        }).not.toThrow();
    });
});
