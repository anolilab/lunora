import { LunoraError } from "@lunora/errors";
import type { SchemaLike, ValidatorLike } from "@lunora/shard-engine";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import applyGlobalRenames from "../src/declared-renames";
import type { SqlCtxExec } from "../src/sql-exec";
import { makeSqliteDialect } from "./_helpers/sqlite";

/**
 * Index and column handling of a declared rename on Postgres and MySQL, against a scripted catalog: the two engines hold
 * their indexes under names the SQLite harness cannot show, and a CI run has no server of either.
 */
const column = (kind: string, extra: Record<string, unknown> = {}): ValidatorLike => {
    return { _meta: { column: { notNull: true, ...extra } }, kind };
};

const renamedTable = {
    tables: {
        memos: {
            indexes: [{ fields: ["text"], name: "by_text" }],
            renamedFromTable: "notes",
            shape: { text: column("string") },
            shardMode: { kind: "global" },
        },
    },
} as unknown as SchemaLike;

const columnRenamedFrom = (field: string, source: string): SchemaLike =>
    ({
        tables: { notes: { indexes: [], shape: { [field]: column("string", { renamedFrom: source }) }, shardMode: { kind: "global" } } },
    }) as unknown as SchemaLike;

const caseRenamedColumn = {
    tables: { notes: { indexes: [], shape: { title: column("string", { renamedFrom: "Title" }) }, shardMode: { kind: "global" } } },
} as unknown as SchemaLike;

interface FakeTable {
    columns: string[];
    indexes: string[];
    rows?: number;
}

/** Postgres cuts an identifier to 63 bytes wherever it is written, in the DDL and in a lookup alike. */
const postgresName = (name: string): string => name.slice(0, 63);

/** Both catalog reads of a table's columns: the list of them, and `isOneMysqlColumn`'s "one stored column the engine matches to both bound names". */
const answerColumns = (
    stored: string[],
    query: string,
    [, wanted = "", other = ""]: string[],
    same: (left: string, right: string) => boolean,
): Record<string, unknown>[] => {
    if (!query.includes("column_name = ")) {
        return stored.map((entry) => {
            return { name: entry };
        });
    }

    return stored.some((entry) => same(entry, wanted) && same(entry, other)) ? [{ present: 1 }] : [];
};

/** An in-memory catalog that answers the probes a rename pass makes and applies the statements it issues. */
const catalog = (name: "mysql" | "postgres", tables: Record<string, FakeTable>, failOn?: (statement: string) => boolean, withTransaction = false) => {
    const held = new Map(Object.entries(tables));
    const statements: string[] = [];
    const transactional: string[] = [];
    let inTransaction = false;
    const insensitive = name === "mysql";
    const spell = (identifier: string): string => (name === "postgres" ? postgresName(identifier) : identifier);
    const same = (left: string, right: string): boolean => (insensitive ? left.toLowerCase() === right.toLowerCase() : spell(left) === spell(right));
    const find = (tableName: string): FakeTable | undefined => held.get(tableName);

    const dialect = {
        ...makeSqliteDialect(name),
        tableExists: (table: string) => sql`SELECT 1 AS present FROM tables_probe WHERE name = ${table}`,
    };

    const exec: SqlCtxExec = {
        all: async (query, parameters) => {
            const [first] = parameters as string[];

            if (query.includes("tables_probe")) {
                return held.has(first ?? "") ? [{ present: 1 }] : [];
            }

            // `indexState`: the table and the index name are the two parameters, and the engine matches the name.
            if (query.includes("information_schema.statistics") || query.includes("FROM pg_index")) {
                const wanted = parameters[1] as string;

                return find(first ?? "")?.indexes.some((index) => same(index, wanted)) === true ? [{ indisvalid: true, present: 1 }] : [];
            }

            if (/SELECT 1 AS present FROM [`"].+?[`"] LIMIT 1/u.test(query)) {
                const probed = /FROM [`"](.+?)[`"] LIMIT 1/u.exec(query)?.[1] ?? "";

                return (find(probed)?.rows ?? 0) > 0 ? [{ present: 1 }] : [];
            }

            if (query.includes("information_schema.columns")) {
                return answerColumns(find(first ?? "")?.columns ?? [], query, parameters as string[], same);
            }

            // A column probe: `SELECT "t"."col" FROM "table" AS "t" LIMIT 0`, case-insensitive on MySQL as the engine is.
            const probed = /FROM [`"](.+?)[`"] AS/u.exec(query)?.[1];
            const wanted = /[`"]t[`"]\.[`"](.+?)[`"]/u.exec(query)?.[1];

            if (probed !== undefined && wanted !== undefined) {
                if (find(probed)?.columns.some((entry) => same(entry, wanted)) !== true) {
                    throw new Error(`Unknown column '${wanted}' in 'field list'`);
                }

                return [];
            }

            throw new Error(`unscripted read: ${query}`);
        },
        run: async (query) => {
            if (failOn?.(query) === true) {
                throw new Error("connection lost");
            }

            statements.push(query);

            if (inTransaction) {
                transactional.push(query);
            }

            const dropped = /DROP TABLE (?:IF EXISTS )?[`"](.+?)[`"]/u.exec(query);
            const table = /ALTER TABLE [`"](.+?)[`"] RENAME TO [`"](.+?)[`"]/u.exec(query);
            const index =
                /ALTER INDEX IF EXISTS [`"](.+?)[`"] RENAME TO [`"](.+?)[`"]/u.exec(query) ?? /RENAME INDEX [`"](.+?)[`"] TO [`"](.+?)[`"]/u.exec(query);
            const renamedColumn = /ALTER TABLE [`"](.+?)[`"] RENAME COLUMN [`"](.+?)[`"] TO [`"](.+?)[`"]/u.exec(query);

            if (dropped?.[1] !== undefined) {
                held.delete(dropped[1]);
            } else if (table?.[1] !== undefined && table[2] !== undefined) {
                held.set(table[2], held.get(table[1]) as FakeTable);
                held.delete(table[1]);
            } else if (index?.[1] !== undefined && index[2] !== undefined) {
                for (const entry of held.values()) {
                    entry.indexes = entry.indexes.map((current) => (same(current, index[1] as string) ? spell(index[2] as string) : current));
                }
            } else if (renamedColumn?.[1] !== undefined) {
                const target = find(renamedColumn[1]);

                if (target !== undefined) {
                    target.columns = target.columns.map((current) => (current === renamedColumn[2] ? (renamedColumn[3] as string) : current));
                }
            }
        },
    };

    // Rolls the catalog back when `work` throws, as a transactional-DDL engine does.
    const transaction: SqlCtxExec["transaction"] = async (work) => {
        const snapshot = [...held].map(([key, value]) => [key, structuredClone(value)] as const);

        inTransaction = true;

        try {
            return await work(exec);
        } catch (error) {
            held.clear();

            for (const [key, value] of snapshot) {
                held.set(key, value);
            }

            throw error;
        } finally {
            inTransaction = false;
        }
    };

    if (withTransaction) {
        exec.transaction = transaction;
    }

    return { dialect, exec, find, statements, transactional };
};

const indexRenames = (statements: string[]): string[] => statements.filter((statement) => /RENAME (?:INDEX|TO)/u.test(statement) && /INDEX/u.test(statement));

describe.each([["postgres"], ["mysql"]] as const)("a declared table rename on %s", (engine) => {
    it("renames the old-named indexes of a table that is already under its new name", async () => {
        expect.assertions(2);

        // What a pass that died between the `ALTER TABLE` and the index renames leaves.
        const { dialect, exec, find, statements } = catalog(engine, { memos: { columns: ["text"], indexes: ["notes__by_creation", "notes_by_text"] } });

        await applyGlobalRenames(exec, renamedTable, dialect);

        expect(find("memos")?.indexes.toSorted()).toStrictEqual(["memos__by_creation", "memos_by_text"]);
        expect(indexRenames(statements)).toHaveLength(2);
    });

    it("renames only the index a failed pass left behind, and leaves a finished one alone", async () => {
        expect.assertions(2);

        const { dialect, exec, find, statements } = catalog(engine, { memos: { columns: ["text"], indexes: ["memos__by_creation", "notes_by_text"] } });

        await applyGlobalRenames(exec, renamedTable, dialect);

        expect(find("memos")?.indexes.toSorted()).toStrictEqual(["memos__by_creation", "memos_by_text"]);
        expect(indexRenames(statements)).toHaveLength(1);
    });

    it("renames nothing when every index already carries its new name", async () => {
        expect.assertions(1);

        const { dialect, exec, statements } = catalog(engine, { memos: { columns: ["text"], indexes: ["memos__by_creation", "memos_by_text"] } });

        await applyGlobalRenames(exec, renamedTable, dialect);

        expect(statements).toHaveLength(0);
    });
});

describe("a declared table rename on postgres that fails between the table and an index", () => {
    it("finishes on the next pass", async () => {
        expect.assertions(3);

        let failing = true;
        const { dialect, exec, find } = catalog(
            "postgres",
            { notes: { columns: ["text"], indexes: ["notes__by_creation", "notes_by_text"] } },
            (statement) => failing && statement.includes("ALTER INDEX") && statement.includes("notes_by_text"),
        );

        await expect(applyGlobalRenames(exec, renamedTable, dialect)).rejects.toThrow(/connection lost/u);
        expect(find("memos")?.indexes).toContain("notes_by_text");

        failing = false;
        await applyGlobalRenames(exec, renamedTable, dialect);

        expect(find("memos")?.indexes.toSorted()).toStrictEqual(["memos__by_creation", "memos_by_text"]);
    });
});

describe("a declared column rename that changes only case", () => {
    it("renames a MySQL column whose name differs from its source only by case, instead of refusing it as a conflict with itself", async () => {
        expect.assertions(2);

        const { dialect, exec, find, statements } = catalog("mysql", { notes: { columns: ["Title"], indexes: [] } });

        await applyGlobalRenames(exec, caseRenamedColumn, dialect);

        expect(find("notes")?.columns).toStrictEqual(["title"]);
        expect(statements).toHaveLength(1);
    });

    it("rewrites the retained changelog entries of a MySQL case-only rename, before the column moves", async () => {
        expect.assertions(2);

        const { dialect, exec, statements } = catalog("mysql", { __cdc_log: { columns: [], indexes: [] }, notes: { columns: ["Title"], indexes: [] } });
        const reading = exec.all;
        let served = false;

        // The one batch of entries the rewrite reads: an old key it has to move, then none.
        exec.all = async (query, parameters) => {
            if (query.includes("doc LIKE")) {
                const rows = served ? [] : [{ doc: '{"Title":"x"}', seq: 1 }];

                served = true;

                return rows;
            }

            return reading(query, parameters);
        };

        await applyGlobalRenames(exec, caseRenamedColumn, dialect);

        expect(statements.map((statement) => (statement.startsWith("UPDATE") ? "update" : "alter"))).toStrictEqual(["update", "alter"]);
        expect(statements[0]).toContain("`doc` =");
    });

    // MySQL folds a column name by its catalog collation, which is case-insensitive and accent-sensitive: `Ä` and `ä`
    // are one name, `a` and `ä` are two. A fold of ASCII letters only read the first pair as a conflict with itself.
    it.each([
        ["Ärger", "ärger"],
        ["École", "école"],
        ["ärger", "Ärger"],
    ])("renames the MySQL column %s to %s in place instead of refusing it as a conflict with itself", async (source, target) => {
        expect.assertions(3);

        const { dialect, exec, find, statements } = catalog("mysql", { notes: { columns: [source], indexes: [] } });
        const schema = columnRenamedFrom(target, source);

        await applyGlobalRenames(exec, schema, dialect);

        expect(find("notes")?.columns).toStrictEqual([target]);
        expect(statements).toHaveLength(1);

        await applyGlobalRenames(exec, schema, dialect);

        expect(statements).toHaveLength(1);
    });

    it("renames a MySQL column to a name that differs by more than case as a rename between two names", async () => {
        expect.assertions(2);

        const { dialect, exec, find, statements } = catalog("mysql", { notes: { columns: ["arger"], indexes: [] } });

        await applyGlobalRenames(exec, columnRenamedFrom("ärger", "arger"), dialect);

        expect(find("notes")?.columns).toStrictEqual(["ärger"]);
        expect(statements).toHaveLength(1);
    });

    it("refuses a MySQL rename onto a different column that only differs from the new name by case", async () => {
        expect.assertions(2);

        const { dialect, exec, find, statements } = catalog("mysql", { notes: { columns: ["name", "TITLE"], indexes: [] } });

        await expect(applyGlobalRenames(exec, columnRenamedFrom("title", "name"), dialect)).rejects.toThrow(/holds both "name" and "title"/u);
        expect([find("notes")?.columns, statements]).toStrictEqual([["name", "TITLE"], []]);
    });

    it("does nothing once the column carries the new spelling", async () => {
        expect.assertions(1);

        const { dialect, exec, statements } = catalog("mysql", { notes: { columns: ["title"], indexes: [] } });

        await applyGlobalRenames(exec, caseRenamedColumn, dialect);

        expect(statements).toHaveLength(0);
    });
});

const longIndex = "by_a_name_long_enough_that_the_table_prefix_pushes_it_past_sixty_three";

const longNamed = {
    tables: {
        memos: {
            indexes: [{ fields: ["text"], name: longIndex }],
            renamedFromTable: "notes",
            shape: { text: column("string") },
            shardMode: { kind: "global" },
        },
    },
} as unknown as SchemaLike;

describe.each([["postgres"], ["mysql"]] as const)("a declared column rename racing another isolate on %s", (engine) => {
    it("reads a rename that lands between its two probes as done, not as a table holding both columns", async () => {
        expect.assertions(3);

        const { dialect, exec, find, statements } = catalog(engine, { notes: { columns: ["body"], indexes: [] } });
        let raced = false;
        const racing: SqlCtxExec = {
            ...exec,
            all: async (query, parameters) => {
                const rows = await exec.all(query, parameters);

                // The first column probe is the one that finds the old name; the other isolate renames right after it.
                const due = !raced && /[`"]t[`"]\.[`"]body[`"]/u.test(query);

                raced ||= due;
                (find("notes") as FakeTable).columns = raced ? ["text"] : ["body"];

                return rows;
            },
        };

        await expect(applyGlobalRenames(racing, columnRenamedFrom("text", "body"), dialect)).resolves.toBeUndefined();
        expect(raced).toBe(true);
        expect(statements).toHaveLength(0);
    });
});

describe("a declared table rename whose index names are longer than Postgres keeps", () => {
    it("finds the old index under the name the catalog truncated it to, and renames it", async () => {
        expect.assertions(2);

        const { dialect, exec, find, statements } = catalog("postgres", {
            memos: { columns: ["text"], indexes: ["memos__by_creation", postgresName(`notes_${longIndex}`)] },
        });

        await applyGlobalRenames(exec, longNamed, dialect);

        expect(indexRenames(statements)).toHaveLength(1);
        expect(find("memos")?.indexes).toContain(postgresName(`memos_${longIndex}`));
    });
});

describe("a declared table rename on mysql whose catalog spells an index with other case", () => {
    it("renames the index the engine matches by collation", async () => {
        expect.assertions(1);

        const { dialect, exec, statements } = catalog("mysql", { memos: { columns: ["text"], indexes: ["memos__by_creation", "Notes_by_text"] } });

        await applyGlobalRenames(exec, renamedTable, dialect);

        expect(indexRenames(statements)).toHaveLength(1);
    });
});

describe("a declared table rename that replaces an empty table on postgres", () => {
    it("drops it and renames the populated one in a single transaction", async () => {
        expect.assertions(3);

        const { dialect, exec, find, transactional } = catalog(
            "postgres",
            { memos: { columns: ["text"], indexes: [], rows: 0 }, notes: { columns: ["text"], indexes: [], rows: 1 } },
            undefined,
            true,
        );

        await applyGlobalRenames(exec, renamedTable, dialect);

        // The lock comes first, so the emptiness read inside the transaction cannot be overtaken by an insert.
        expect(transactional.map((statement) => statement.replaceAll(/\s+/gu, " "))).toStrictEqual([
            'LOCK TABLE "memos" IN ACCESS EXCLUSIVE MODE',
            'DROP TABLE IF EXISTS "memos"',
            'ALTER TABLE "notes" RENAME TO "memos"',
        ]);
        expect(find("notes")).toBeUndefined();
        expect(find("memos")?.rows).toBe(1);
    });

    it("keeps a row the other release inserted into the empty table after it was probed, and refuses", async () => {
        expect.assertions(4);

        const { dialect, exec, find, statements } = catalog(
            "postgres",
            { memos: { columns: ["text"], indexes: [], rows: 0 }, notes: { columns: ["text"], indexes: [], rows: 1 } },
            undefined,
            true,
        );
        const opening = exec.transaction as NonNullable<SqlCtxExec["transaction"]>;

        // The probe has answered "empty"; the insert lands before the transaction takes its lock.
        exec.transaction = async (work) => {
            (find("memos") as FakeTable).rows = 1;

            return opening(work);
        };

        await expect(applyGlobalRenames(exec, renamedTable, dialect)).rejects.toThrow(/"memos" gained rows after it was found empty/u);
        expect(statements.some((statement) => statement.startsWith("DROP"))).toBe(false);
        expect(find("memos")?.rows).toBe(1);
        expect(find("notes")?.rows).toBe(1);
    });

    it("refuses to drop the emptied old table when a row reached it after the probe", async () => {
        expect.assertions(3);

        const { dialect, exec, find, statements } = catalog(
            "postgres",
            { memos: { columns: ["text"], indexes: [], rows: 1 }, notes: { columns: ["text"], indexes: [], rows: 0 } },
            undefined,
            true,
        );
        const opening = exec.transaction as NonNullable<SqlCtxExec["transaction"]>;

        exec.transaction = async (work) => {
            (find("notes") as FakeTable).rows = 1;

            return opening(work);
        };

        await expect(applyGlobalRenames(exec, renamedTable, dialect)).rejects.toThrow(/"notes" gained rows after it was found empty/u);
        expect(statements.some((statement) => statement.startsWith("DROP"))).toBe(false);
        expect(find("notes")?.rows).toBe(1);
    });

    it("takes the drop back when the rename fails, and reports that nothing changed", async () => {
        expect.assertions(3);

        const { dialect, exec, find } = catalog(
            "postgres",
            { memos: { columns: ["text"], indexes: [], rows: 0 }, notes: { columns: ["text"], indexes: [], rows: 1 } },
            (statement) => statement.includes('ALTER TABLE "notes" RENAME TO'),
            true,
        );

        await expect(applyGlobalRenames(exec, renamedTable, dialect)).rejects.toThrow(
            /could not be replaced by "notes" \(connection lost\)\. Nothing was changed/u,
        );
        expect(find("memos")).toBeDefined();
        expect(find("notes")?.rows).toBe(1);
    });
});

describe("a declared table rename that replaces an empty table on mysql", () => {
    const tables = (): Record<string, FakeTable> => {
        return { memos: { columns: ["text"], indexes: [], rows: 0 }, notes: { columns: ["text"], indexes: [], rows: 1 } };
    };

    it("locks the empty table, checks it, drops it and unlocks before the rename, which a locked connection could not run", async () => {
        expect.assertions(3);

        const { dialect, exec, find, statements } = catalog("mysql", tables(), undefined, true);

        await applyGlobalRenames(exec, renamedTable, dialect);

        expect(statements.map((statement) => statement.replaceAll(/\s+/gu, " "))).toStrictEqual([
            "LOCK TABLES `memos` WRITE",
            "DROP TABLE IF EXISTS `memos`",
            "UNLOCK TABLES",
            "ALTER TABLE `notes` RENAME TO `memos`",
        ]);
        expect(find("notes")).toBeUndefined();
        expect(find("memos")?.rows).toBe(1);
    });

    it("keeps a row inserted after the probe, releases the lock, and refuses", async () => {
        expect.assertions(4);

        const { dialect, exec, find, statements } = catalog("mysql", tables(), undefined, true);
        const opening = exec.transaction as NonNullable<SqlCtxExec["transaction"]>;

        exec.transaction = async (work) => {
            (find("memos") as FakeTable).rows = 1;

            return opening(work);
        };

        await expect(applyGlobalRenames(exec, renamedTable, dialect)).rejects.toThrow(/"memos" gained rows after it was found empty/u);
        expect(statements.some((statement) => statement.startsWith("DROP"))).toBe(false);
        // A pooled connection that kept its lock would stall every later statement on that table.
        expect(statements.at(-1)).toBe("UNLOCK TABLES");
        expect(find("memos")?.rows).toBe(1);
    });

    it("falls back to looking again before the drop when the account may not lock tables, instead of refusing", async () => {
        expect.assertions(3);

        const { dialect, exec, find, statements } = catalog("mysql", tables(), (statement) => statement.startsWith("LOCK TABLES"), true);

        await applyGlobalRenames(exec, renamedTable, dialect);

        expect(statements.map((statement) => statement.replaceAll(/\s+/gu, " "))).toStrictEqual([
            "DROP TABLE IF EXISTS `memos`",
            "ALTER TABLE `notes` RENAME TO `memos`",
        ]);
        expect(find("notes")).toBeUndefined();
        expect(find("memos")?.rows).toBe(1);
    });

    it("looks once more right before the drop when the connection cannot hold a transaction", async () => {
        expect.assertions(3);

        const { dialect, exec, find, statements } = catalog("mysql", tables());
        const reading = exec.all;
        let probes = 0;

        exec.transaction = () => Promise.reject(new LunoraError("GLOBAL_TRANSACTION_UNSUPPORTED", "a single connection"));
        // The second emptiness read is the one right before the drop: the late insert lands between the two.
        exec.all = async (query, parameters) => {
            if (query.includes("FROM `memos` LIMIT 1")) {
                probes += 1;

                if (probes === 1) {
                    const rows = await reading(query, parameters);

                    (find("memos") as FakeTable).rows = 1;

                    return rows;
                }
            }

            return reading(query, parameters);
        };

        await expect(applyGlobalRenames(exec, renamedTable, dialect)).rejects.toThrow(/"memos" gained rows after it was found empty/u);
        expect(statements).toHaveLength(0);
        expect(find("memos")?.rows).toBe(1);
    });
});
