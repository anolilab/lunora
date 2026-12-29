/**
 * The Bun driver: `bun:sqlite` behind the connection contract the host was written against, so shard files, locking and rows
 * behave as they do on Node. What differs underneath, and is hidden here and in `./sqlite-statement.bun`:
 *
 * - A new connection waits for no lock, checks no foreign key and keeps the WAL file on close. `better-sqlite3` waits 5 s, enforces
 * foreign keys and removes the WAL, and the host relies on the first: two processes on one file otherwise fail with `database is
 * locked` at once. On macOS each checkpoint also forces the drive to flush its cache, which no Node build does.
 * - `close()` leaves the file open until every statement on it is finalized.
 * - A missing row is `null`, and a BLOB a plain `Uint8Array`.
 * - Only the first statement of a multi-statement string is prepared, and the rest silently dropped.
 *
 * Two differences stay. A double-quoted name that resolves to nothing is a string literal, as on the Workers runtime. A whole
 * number binds as an INTEGER rather than a REAL, which a column with a numeric type stores the same either way.
 */
import { existsSync } from "node:fs";
import { dirname } from "node:path";

import type { Statement } from "bun:sqlite";
import { constants, Database as BunSqlite } from "bun:sqlite";

import type { BunConnection } from "./sqlite-statement.bun";
import { BunStatement, firstStatement } from "./sqlite-statement.bun";
import type { PreparedStatement, SqliteDatabase, SqliteOpenOptions, SqliteTransaction } from "./sqlite-types";

/** `better-sqlite3`'s default wait for another connection's lock. */
const LOCK_TIMEOUT_MS = 5000;

/** Dead statement references are swept once the list has grown to this many, then to twice what survived. */
const SWEEP_FLOOR = 256;

class Database implements SqliteDatabase {
    public readonly name: string;

    readonly #connection: BunConnection;

    readonly #database: BunSqlite;

    /** Every statement compiled here that is still alive, so `close` can finalize it. Weak, so an evicted one can be collected. */
    #statements: WeakRef<Statement>[] = [];

    /** Statements that are part-way: being iterated, or calling an SQL function of the caller's. Nothing else runs code during one. */
    #executing = 0;

    #open = true;

    #sweepAt = SWEEP_FLOOR;

    readonly #control = new Map<string, Statement>();

    public constructor(path: string, options: SqliteOpenOptions = {}) {
        const file = path.trim();

        // SQLite's own answer, "unable to open database file", names neither the cause nor the fix.
        if (file !== "" && file !== ":memory:" && !existsSync(dirname(file))) {
            throw new TypeError("Cannot open database because the directory does not exist");
        }

        this.#database = new BunSqlite(file, { create: options.fileMustExist !== true && options.readonly !== true, readwrite: true, strict: true });
        this.#database.exec(
            `PRAGMA busy_timeout = ${String(options.timeout ?? LOCK_TIMEOUT_MS)}; PRAGMA foreign_keys = ON; PRAGMA cache_size = -16000; PRAGMA checkpoint_fullfsync = OFF;`,
        );

        // Not the `readonly` open flag: on macOS that cannot open a WAL database nobody else has open, whose -shm file is gone.
        if (options.readonly === true) {
            this.#database.exec("PRAGMA query_only = ON");
        }

        this.name = path;
        this.#database.fileControl(constants.SQLITE_FCNTL_PERSIST_WAL, 0);
        this.#connection = {
            assertOpen: () => {
                this.#assertOpen();
            },
            compile: (source) => this.#compile(source),
            startIterating: () => {
                this.#executing += 1;

                return () => {
                    this.#executing -= 1;
                };
            },
        };
    }

    public get inTransaction(): boolean {
        return this.#open && this.#database.inTransaction;
    }

    public get open(): boolean {
        return this.#open;
    }

    public close(): this {
        if (!this.#open) {
            return this;
        }

        if (this.#executing > 0) {
            throw new TypeError("This database connection is busy executing a query");
        }

        for (const reference of this.#statements) {
            reference.deref()?.finalize();
        }

        this.#statements = [];
        this.#control.clear();
        this.#database.close(true);
        // Last, so a close that fails can be tried again.
        this.#open = false;

        return this;
    }

    public exec(source: string): this {
        this.#assertOpen();
        this.#database.exec(source);

        return this;
    }

    public function(name: string, implementation: (...parameters: never[]) => unknown): this {
        this.#assertOpen();

        const counted = (...parameters: never[]): unknown => {
            this.#executing += 1;

            try {
                return implementation(...parameters);
            } finally {
                this.#executing -= 1;
            }
        };

        // SQLite is told how many arguments the function takes from its `length`.
        this.#database.function(name, Object.defineProperty(counted, "length", { value: implementation.length }));

        return this;
    }

    public pragma(source: string, options: { simple?: boolean } = {}): unknown {
        const statement = this.prepare<unknown[], Record<string, unknown>>(`PRAGMA ${source}`);

        if (!statement.reader) {
            statement.run();

            return [];
        }

        const rows = statement.all();

        return options.simple === true ? Object.values(rows[0] ?? {})[0] : rows;
    }

    public prepare<BindParameters extends Record<string, unknown> | unknown[] = unknown[], Row = unknown>(
        source: string,
    ): PreparedStatement<BindParameters, Row> {
        this.#assertOpen();

        if (firstStatement(source).more) {
            throw new RangeError("The supplied SQL string contains more than one statement");
        }

        const statement: unknown = new BunStatement<Row>(this.#connection, source);

        // Any binds at all fit the statement; TypeScript cannot say so while `BindParameters` is open.
        return statement as PreparedStatement<BindParameters, Row>;
    }

    /** Own `BEGIN`/`COMMIT` rather than `bun:sqlite`'s `transaction`, whose control statements outlive `close` and hold the file open. */
    public transaction<Arguments extends unknown[], Result>(work: (...parameters: Arguments) => Result): SqliteTransaction<Arguments, Result> {
        const variant =
            (begin: string) =>
            (...parameters: Arguments): Result => {
                const nested = this.inTransaction;

                this.#runControl(nested ? "SAVEPOINT _lunora_transaction" : begin);

                try {
                    const result = work(...parameters);

                    if (typeof (result as { then?: unknown } | null | undefined)?.then === "function") {
                        throw new TypeError("Transaction function cannot return a promise");
                    }

                    this.#runControl(nested ? "RELEASE _lunora_transaction" : "COMMIT");

                    return result;
                } catch (error) {
                    // SQLite ends the transaction itself on some failures (a full disk), and there is nothing to roll back then.
                    if (this.inTransaction) {
                        this.#runControl(nested ? "ROLLBACK TO _lunora_transaction" : "ROLLBACK");

                        if (nested) {
                            this.#runControl("RELEASE _lunora_transaction");
                        }
                    }

                    throw error;
                }
            };

        return Object.assign(variant("BEGIN"), { immediate: variant("BEGIN IMMEDIATE") });
    }

    #assertOpen(): void {
        if (!this.#open) {
            throw new TypeError("The database connection is not open");
        }
    }

    #compile(source: string): Statement {
        const statement = this.#database.prepare(source);

        if (this.#statements.length >= this.#sweepAt) {
            this.#statements = this.#statements.filter((reference) => reference.deref() !== undefined);
            this.#sweepAt = Math.max(SWEEP_FLOOR, this.#statements.length * 2);
        }

        this.#statements.push(new WeakRef(statement));

        return statement;
    }

    #runControl(source: string): void {
        this.#assertOpen();

        let statement = this.#control.get(source);

        if (statement === undefined) {
            statement = this.#compile(source);
            this.#control.set(source, statement);
        }

        statement.run();
    }
}

export default Database;
