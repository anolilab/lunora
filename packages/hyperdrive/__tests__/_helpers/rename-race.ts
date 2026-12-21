import type { SchemaLike, ValidatorLike } from "@lunora/shard-engine";
import type { SqlDialect, SqlExec } from "@lunora/sql-store";
import { runSqlGlobalTableMigrations } from "@lunora/sql-store";
import { expect } from "vitest";

/**
 * A declared table rename finds one of its two tables empty, then an isolate of the release that still writes to it inserts a
 * row before the pass drops it. The drop has to look again at the moment it happens and refuse, or the row is discarded with
 * the table.
 */
const STARTUP_TIMEOUT = 180_000;
const TEST_TIMEOUT = 30_000;

const text = (renamedFrom?: string): ValidatorLike => {
    return { _meta: { column: { notNull: true, ...(renamedFrom === undefined ? {} : { renamedFrom }) } }, kind: "string" };
};

const schemaOf = (table: string, shape: Record<string, ValidatorLike>, extra: Record<string, unknown> = {}): SchemaLike =>
    ({ tables: { [table]: { indexes: [], shape, shardMode: { kind: "global" }, ...extra } } }) as unknown as SchemaLike;

const oldRelease = schemaOf("notes", { body: text(), score: text() });
/** The other release's name for the table, which it provisions empty. */
const newNameOnly = schemaOf("memos", { score: text(), text: text() });
const renamed = schemaOf("memos", { score: text(), text: text("body") }, { renamedFromTable: "notes" });

interface Target {
    close: () => Promise<void>;
    /** From a second connection: try to take a write-compatible lock on `memos` without waiting; the error code when refused. */
    contend?: () => Promise<string | undefined>;
    dialect: SqlDialect;
    exec: SqlExec;
    query: (statement: string) => Promise<Record<string, unknown>[]>;
    /** Quote an identifier the engine's way. */
    quote: (identifier: string) => string;
}

const tablesOf = async (target: Target): Promise<string[]> => {
    const schema = target.dialect.name === "postgres" ? "current_schema()" : "DATABASE()";
    const rows = await target.query(`SELECT table_name AS name FROM information_schema.tables WHERE table_schema = ${schema}`);

    return rows.map((row) => String(row["name"]));
};

const resetTables = async (target: Target): Promise<void> => {
    for (const name of await tablesOf(target)) {
        // eslint-disable-next-line no-await-in-loop -- DDL on one connection, one table at a time.
        await target.query(`DROP TABLE IF EXISTS ${target.quote(name)}`);
    }
};

const insertRow = async (target: Target, table: string, id: string, columns: Record<string, string>): Promise<void> => {
    const names = ["id", "_creationTime", ...Object.keys(columns)].map((name) => target.quote(name)).join(", ");
    const values = [`'${id}'`, "1", ...Object.values(columns).map((value) => `'${value}'`)].join(", ");

    await target.query(`INSERT INTO ${target.quote(table)} (${names}) VALUES (${values})`);
};

const idsOf = async (target: Target, table: string): Promise<string[]> => {
    const rows = await target.query(`SELECT id FROM ${target.quote(table)}`);

    return rows.map((row) => String(row["id"]));
};

/** A server that could not be provisioned is a string: the reason the cases skip. */
type Provisioned = Target | string;

const provisioned = (held: Provisioned | undefined): Target => {
    if (held === undefined || typeof held === "string") {
        throw new Error("the engine was not provisioned");
    }

    return held;
};

/** The exec, with `onProbe` run once, right after the first emptiness read of `table` has answered "empty". */
const racingExec = (target: Target, table: string, onProbe: () => Promise<void>): SqlExec => {
    let fired = false;
    const probe = `FROM ${target.quote(table)} LIMIT 1`;

    return {
        ...target.exec,
        all: async (query, parameters) => {
            const rows = await target.exec.all(query, parameters);

            const due = !fired && query.includes(probe);

            fired ||= due;
            await (due ? onProbe() : undefined);

            return rows;
        },
    };
};

// The cases make their own assertions; a test that runs one counts them plus the one on the call.
/** The empty side stays empty: the pass drops it and the rows move over. */
const carriesRowsOver = async (target: Target): Promise<void> => {
    const { dialect, exec } = target;

    await runSqlGlobalTableMigrations(exec, oldRelease, dialect);
    await insertRow(target, "notes", "n1", { body: "kept", score: "1" });
    await runSqlGlobalTableMigrations(exec, newNameOnly, dialect);
    await runSqlGlobalTableMigrations(exec, renamed, dialect);

    await expect(idsOf(target, "memos")).resolves.toStrictEqual(["n1"]);
    await expect(tablesOf(target)).resolves.not.toContain("notes");
};

/** The other release inserts into the empty new table between the emptiness read and the drop. */
const refusesWhenNewTableGainsRows = async (target: Target): Promise<void> => {
    const { dialect, exec } = target;

    await runSqlGlobalTableMigrations(exec, oldRelease, dialect);
    await insertRow(target, "notes", "n1", { body: "kept", score: "1" });
    await runSqlGlobalTableMigrations(exec, newNameOnly, dialect);

    const racing = racingExec(target, "memos", async () => insertRow(target, "memos", "late", { score: "2", text: "late" }));

    await expect(runSqlGlobalTableMigrations(racing, renamed, dialect)).rejects.toThrow(/"memos" gained rows after it was found empty/u);
    await expect(idsOf(target, "memos")).resolves.toStrictEqual(["late"]);
    await expect(idsOf(target, "notes")).resolves.toStrictEqual(["n1"]);
    // Nothing stays locked behind the refusal: the table takes a write at once.
    await expect(insertRow(target, "memos", "after", { score: "3", text: "after" })).resolves.toBeUndefined();
};

/** The other release inserts into the emptied old table between the emptiness read and the drop. */
const refusesWhenOldTableGainsRows = async (target: Target): Promise<void> => {
    const { dialect, exec } = target;

    await runSqlGlobalTableMigrations(exec, oldRelease, dialect);
    await runSqlGlobalTableMigrations(exec, newNameOnly, dialect);
    await insertRow(target, "memos", "m1", { score: "1", text: "kept" });

    const racing = racingExec(target, "notes", async () => insertRow(target, "notes", "late", { body: "late", score: "2" }));

    await expect(runSqlGlobalTableMigrations(racing, renamed, dialect)).rejects.toThrow(/"notes" gained rows after it was found empty/u);
    await expect(idsOf(target, "notes")).resolves.toStrictEqual(["late"]);
};

export type { Provisioned, Target };
export {
    carriesRowsOver,
    idsOf,
    insertRow,
    newNameOnly,
    oldRelease,
    provisioned,
    refusesWhenNewTableGainsRows,
    refusesWhenOldTableGainsRows,
    renamed,
    resetTables,
    STARTUP_TIMEOUT,
    TEST_TIMEOUT,
};
