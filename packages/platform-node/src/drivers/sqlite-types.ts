/**
 * The SQLite connection this package runs on, as both runtime drivers provide it.
 *
 * The shape is the subset of `better-sqlite3` the host uses, so on Node the driver is that package itself and costs nothing.
 * `./sqlite.bun` gives `bun:sqlite` the same behaviour. Which one a process loads is decided by the `#sqlite` import condition
 * when the module resolves (or the app is bundled), never by a check at run time.
 */

/** What a write reports. */
interface SqliteRunResult {
    changes: number;
    lastInsertRowid: bigint | number;
}

/** A compiled statement. A missing row reads as `undefined`, and a BLOB as a `Buffer`, on both runtimes. */
interface SqliteStatement<BindParameters extends unknown[] = unknown[], Row = unknown> {
    all: (...parameters: BindParameters) => Row[];
    /** The result columns, in order. Throws on a statement that returns no data. */
    columns: () => { name: string }[];
    get: (...parameters: BindParameters) => Row | undefined;
    iterate: (...parameters: BindParameters) => IterableIterator<Row>;
    /** Switch the rows between objects and positional arrays, which keep columns that share a name apart. */
    raw: (toggle?: boolean) => unknown;
    /** Whether the statement returns data: a `SELECT`, or a write with `RETURNING`. */
    readonly reader: boolean;
    /** Whether the statement leaves the database unchanged. */
    readonly readonly: boolean;
    run: (...parameters: BindParameters) => SqliteRunResult;
    /** The SQL the statement was compiled from. */
    readonly source: string;
}

/** A function run inside a transaction. `immediate` takes the write lock at the start instead of at the first write. */
interface SqliteTransaction<Arguments extends unknown[], Result> {
    (...parameters: Arguments): Result;
    immediate: (...parameters: Arguments) => Result;
}

/** What `prepare` returns. The conditional is outermost, as in `better-sqlite3`'s own types, or its connection would not be assignable here. */
type PreparedStatement<BindParameters extends Record<string, unknown> | unknown[], Row> = BindParameters extends unknown[]
    ? SqliteStatement<BindParameters, Row>
    : SqliteStatement<[BindParameters], Row>;

/** One open connection. */
interface SqliteDatabase {
    /** Close the connection. Throws while a statement is being iterated. */
    close: () => unknown;
    /** Run every statement in `source`, returning no rows. */
    exec: (source: string) => unknown;
    /** Define an SQL function on this connection. */
    function: (name: string, implementation: (...parameters: never[]) => unknown) => unknown;
    readonly inTransaction: boolean;
    /** The path the connection was opened with. */
    readonly name: string;
    readonly open: boolean;
    pragma: (source: string, options?: { simple?: boolean }) => unknown;
    prepare: <BindParameters extends Record<string, unknown> | unknown[] = unknown[], Row = unknown>(source: string) => PreparedStatement<BindParameters, Row>;
    transaction: <Arguments extends unknown[], Result>(work: (...parameters: Arguments) => Result) => SqliteTransaction<Arguments, Result>;
}

interface SqliteOpenOptions {
    fileMustExist?: boolean;
    readonly?: boolean;
    /** How long a statement waits for another connection's lock before it fails with `SQLITE_BUSY`, in milliseconds. 5000 by default. */
    timeout?: number;
}

/** Opens `path` (`:memory:` for a private in-memory database), creating the file unless `fileMustExist`. */
type SqliteDatabaseConstructor = new (path: string, options?: SqliteOpenOptions) => SqliteDatabase;

export type { PreparedStatement, SqliteDatabase, SqliteDatabaseConstructor, SqliteOpenOptions, SqliteRunResult, SqliteStatement, SqliteTransaction };
