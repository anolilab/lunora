import type { Statement } from "bun:sqlite";

import { maskSqlNonCode } from "../../../../shared/sql-mask";
import type { SqliteRunResult, SqliteStatement } from "./sqlite-types";

/** How the one statement whose body holds semicolons of its own begins. */
const CREATE_TRIGGER = /^\s*create\s+(?:temp(?:orary)?\s+)?trigger\b/iu;

/** Where a trigger ends, as SQLite's own `sqlite3_complete` has it. The `END` of a `CASE` never follows a semicolon. */
const TRIGGER_END = /;\s*end\s*;/iu;

const SEMICOLON = /;/u;

/** Anything but the semicolons and whitespace that may trail a statement. */
const MORE_SQL = /[^\s;]/u;

/** What ends a comment or a quote that `source` leaves open, after nothing for one that leaves none. */
const CLOSERS = ["", "*/", "'", '"', "`", "]"];

/** `source` with its literals and comments masked. SQLite reads an open one to the end of the input, so it is closed there. */
const maskToEnd = (source: string): string => {
    for (const closer of CLOSERS) {
        const code = maskSqlNonCode(source + closer);

        if (code !== undefined) {
            return code;
        }
    }

    return source;
};

/**
 * Where the first statement in `source` ends, and whether another follows it. SQLite reports the end itself, but `bun:sqlite`
 * does not pass it on.
 */
const firstStatement = (source: string): { end: number; more: boolean } => {
    if (!source.includes(";")) {
        return { end: source.length, more: false };
    }

    const code = maskToEnd(source);
    const terminator = (CREATE_TRIGGER.test(code) ? TRIGGER_END : SEMICOLON).exec(code);
    const past = terminator === null ? source.length + 1 : terminator.index + terminator[0].length;

    return { end: past - 1, more: MORE_SQL.test(code.slice(past)) };
};

/** Turn the BLOB columns of `row` into `Buffer`s over the same memory. */
const withBuffers = (row: Record<string, unknown> | unknown[]): void => {
    const cells = row as Record<string, unknown>;

    // eslint-disable-next-line guard-for-in, no-restricted-syntax -- a row SQLite just built has only its columns, and this runs for every row read
    for (const column in cells) {
        const value = cells[column];

        if (value instanceof Uint8Array) {
            cells[column] = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
        }
    }
};

/** Integer-like names are enumerated before the others, so a row object cannot give such columns back in order. */
const INTEGER_NAME = /^\d+$/u;

/** What a statement needs of the connection it belongs to. */
interface BunConnection {
    assertOpen: () => void;
    compile: (source: string) => Statement;
    /** Keep the connection from closing until the returned function is called. */
    startIterating: () => () => void;
}

/**
 * Rows as arrays, one at a time. `bun:sqlite` iterates row objects only, which lose a column whose name repeats and reorder one
 * named like an integer, so such a query is read through a CTE that names its columns by position.
 */
const positionalRows = function* (connection: BunConnection, source: string, statement: Statement, parameters: unknown[]): Generator<unknown[]> {
    const names = statement.columnNames;

    if (new Set(names).size === names.length && !names.some((name) => INTEGER_NAME.test(name))) {
        for (const row of statement.iterate(...parameters)) {
            yield names.map((name) => (row as Record<string, unknown>)[name]);
        }

        return;
    }

    const columns = names.map((_name, index) => `c${String(index)}`);
    const query = source.slice(0, firstStatement(source).end);
    let renamed: Statement;

    try {
        renamed = connection.compile(`WITH _lunora_rows(${columns.join(", ")}) AS (\n${query}\n) SELECT * FROM _lunora_rows`);
    } catch {
        // Not a query a CTE can hold: an EXPLAIN or a PRAGMA, whose results are small enough to read at once.
        yield* statement.values(...parameters);

        return;
    }

    try {
        for (const row of renamed.iterate(...parameters)) {
            yield columns.map((column) => (row as Record<string, unknown>)[column]);
        }
    } finally {
        renamed.finalize();
    }
};

/** The rows `read` starts, which keep the connection from closing until they are read to the end or let go. */
const iterateRows = function* (connection: BunConnection, read: () => Iterable<unknown>): Generator {
    connection.assertOpen();

    const stopIterating = connection.startIterating();

    try {
        for (const row of read()) {
            withBuffers(row as Record<string, unknown>);

            yield row;
        }
    } finally {
        stopIterating();
    }
};

/** A `bun:sqlite` statement with `better-sqlite3`'s behaviour; see `./sqlite.bun` for what that covers. */
class BunStatement<Row> implements SqliteStatement<unknown[], Row> {
    public readonly reader: boolean;

    public readonly readonly: boolean;

    public readonly source: string;

    readonly #connection: BunConnection;

    readonly #statement: Statement;

    #positional = false;

    public constructor(connection: BunConnection, source: string) {
        this.#connection = connection;
        this.source = source;
        this.#statement = connection.compile(source);
        // Read once: they never change for a statement, and asking a finalized one throws.
        this.reader = this.#statement.reader;
        this.readonly = this.#statement.readonly;
    }

    public all(...parameters: unknown[]): Row[] {
        this.#connection.assertOpen();

        if (this.#positional) {
            return [...this.iterate(...parameters)];
        }

        // `EXPLAIN` of a write is a reader too, and `all` leaves one unfinished: every later COMMIT on the connection then fails
        // with "SQL statements in progress". Iterating to the end resets it.
        const rows = (this.reader && !this.readonly ? [...this.#statement.iterate(...parameters)] : this.#statement.all(...parameters)) as Record<
            string,
            unknown
        >[];

        for (const row of rows) {
            withBuffers(row);
        }

        return rows as Row[];
    }

    public columns(): { name: string }[] {
        this.#connection.assertOpen();

        if (!this.reader) {
            throw new TypeError("The columns() method is only for statements that return data");
        }

        return this.#statement.columnNames.map((name) => {
            return { name };
        });
    }

    public get(...parameters: unknown[]): Row | undefined {
        this.#connection.assertOpen();

        if (this.#positional) {
            const [first] = this.iterate(...parameters);

            return first;
        }

        const row = this.#statement.get(...parameters) as Record<string, unknown> | null;

        if (row === null) {
            return undefined;
        }

        withBuffers(row);

        return row as Row;
    }

    public iterate(...parameters: unknown[]): IterableIterator<Row> {
        return iterateRows(this.#connection, () =>
            this.#positional ? positionalRows(this.#connection, this.source, this.#statement, parameters) : this.#statement.iterate(...parameters),
        ) as IterableIterator<Row>;
    }

    public raw(toggle = true): this {
        this.#positional = toggle;

        return this;
    }

    public run(...parameters: unknown[]): SqliteRunResult {
        this.#connection.assertOpen();

        return this.#statement.run(...parameters);
    }
}

export type { BunConnection };
export { BunStatement, firstStatement };
