import { foldIdentifier } from "../../../shared/sql-identifier";
import type { SqlCursor, SqlExec } from "./ctx-db";
import { WRAPPED_SQL } from "./do-sql";

const CREATE_RE = /^\s*CREATE\s+(?:UNIQUE\s+|VIRTUAL\s+)?(TABLE|INDEX)\s+IF\s+NOT\s+EXISTS\s+"((?:[^"]|"")+)"/iu;
const DROP_RE = /^\s*DROP\s+(TABLE|INDEX)\s+(?:IF\s+EXISTS\s+)?"((?:[^"]|"")+)"/iu;
const RESHAPE_RE = /^\s*(?:ALTER|DROP)\b/iu;

/** What a database held when `sqlite_master` was read, by folded name. */
interface HeldObjects {
    /** Each index with the table it is on. */
    indexes: Map<string, string>;
    tables: Set<string>;
}

const nameOf = (quoted: string): string => foldIdentifier(quoted.replaceAll('""', '"'));

const emptyCursor = <Row>(): SqlCursor<Row> => {
    const rows: Row[] = [];

    return {
        one: () => {
            throw new Error("the statement returned no row");
        },
        [Symbol.iterator]: () => rows[Symbol.iterator](),
        toArray: () => rows,
    };
};

/** Take what `statement`, a `DROP` or an `ALTER`, removes out of `held`: everything, when that is not known. */
const forget = (held: HeldObjects, statement: string): void => {
    const [, kind, quoted] = DROP_RE.exec(statement) ?? [];

    if (kind === undefined || quoted === undefined) {
        held.tables.clear();
        held.indexes.clear();

        return;
    }

    const name = nameOf(quoted);

    if (kind.toUpperCase() === "INDEX") {
        held.indexes.delete(name);

        return;
    }

    held.tables.delete(name);

    // SQLite drops a table's indexes with it.
    for (const [index, table] of held.indexes) {
        if (table === name) {
            held.indexes.delete(index);
        }
    }
};

/**
 * `sql` without the `CREATE … IF NOT EXISTS` of a table or index that `held` lists. SQLite does nothing for one either, but
 * it prepares it first, and a shard ran one for every table and index of its schema each time it woke. `held` is kept right
 * as statements drop things.
 */
const skipHeldDdl = (sql: SqlExec, held: HeldObjects): SqlExec => {
    const exec = <Row = Record<string, unknown>>(query: string, ...params: unknown[]): SqlCursor<Row> => {
        const [, kind, quoted] = CREATE_RE.exec(query) ?? [];

        if (kind !== undefined && quoted !== undefined) {
            const objects = kind.toUpperCase() === "TABLE" ? held.tables : held.indexes;

            if (objects.has(nameOf(quoted))) {
                return emptyCursor<Row>();
            }
        } else if (RESHAPE_RE.test(query)) {
            forget(held, query);
        }

        return sql.exec<Row>(query, ...params);
    };

    return { exec, [WRAPPED_SQL]: sql } as SqlExec;
};

export default skipHeldDdl;
