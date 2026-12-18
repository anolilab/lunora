/**
 * The pieces of recovering from a lost race while applying better-auth's schema.
 *
 * Two runs diffing the same fresh database both plan the same DDL, and the second to execute fails
 * on the first object the first already created. Re-diffing is not a safe recovery: the fresh plan
 * only covers what is still missing, so an index the failed plan would have created on a table the
 * other run already made is silently lost (better-auth 1.7 diffs only declared composite indexes on
 * existing tables). Replaying the failed plan itself, with `IF NOT EXISTS`, is complete and safe to
 * repeat.
 */

/**
 * What `compileMigrations()` joins its statements with (`migrations.map(...).join(";\n\n") + ";"`
 * in better-auth's `get-migration`). Pinned by `better-auth-internal-contract.behaviour.test.ts`:
 * if it changes, the replay would otherwise run the whole plan as one statement.
 */
const STATEMENT_SEPARATOR = ";\n\n";

const ALREADY_EXISTS = /already exists|duplicate column name/i;

/** The start of a statement `makeStatementIdempotent` rewrites. */
const CREATE_STATEMENT = /^(create (?:unique )?(?:table|index)) (?=")/i;

/** True when the error (or any `cause` in its chain) reports a table, index or column that already exists. */
const isAlreadyExists = (error: unknown): boolean => {
    let current = error;

    for (let depth = 0; depth < 5 && current instanceof Error; depth += 1) {
        if (ALREADY_EXISTS.test(current.message)) {
            return true;
        }

        current = current.cause;
    }

    return false;
};

/**
 * Split a compiled plan into its statements. Separators inside quoted text are not boundaries: a
 * static string default may contain one, and cutting it would leave two invalid fragments. A doubled
 * quote (`''`) closes and reopens the quote, so it needs no special case.
 */
const splitStatements = (sql: string): string[] => {
    const statements: string[] = [];
    let start = 0;
    let quote: string | undefined;

    for (let index = 0; index < sql.length; index += 1) {
        const character = sql.charAt(index);

        if (quote !== undefined) {
            if (character === quote) {
                quote = undefined;
            }
        } else if (character === "'" || character === '"' || character === "`") {
            quote = character;
        } else if (sql.startsWith(STATEMENT_SEPARATOR, index)) {
            statements.push(sql.slice(start, index));
            index += STATEMENT_SEPARATOR.length - 1;
            start = index + 1;
        }
    }

    statements.push(sql.slice(start));

    return statements;
};

/**
 * Make a `CREATE TABLE` / `CREATE [UNIQUE] INDEX` statement idempotent. Only the start of the
 * statement is rewritten, so text inside a default value is never touched.
 *
 * Only double-quoted identifiers are rewritten (SQLite/D1 and Postgres style): MySQL has no
 * `CREATE INDEX IF NOT EXISTS`, so its backtick-quoted output is left alone. Kysely's SQL Server
 * compiler also double-quotes, and SQL Server has no `IF NOT EXISTS` form, so compile for it
 * with `compileMigrations()` directly; Lunora does not target it.
 *
 * An existing object with the same name satisfies the statement as it is: its definition is not
 * compared with the one the plan describes.
 */
const makeStatementIdempotent = (statement: string): string => statement.replace(CREATE_STATEMENT, "$1 if not exists ");

/** Make every statement of a compiled plan idempotent. */
const makeIdempotent = (sql: string): string =>
    splitStatements(sql)
        .map((statement) => makeStatementIdempotent(statement))
        .join(STATEMENT_SEPARATOR);

/** A SQLite handle that runs raw SQL: `node:sqlite`, `better-sqlite3`, or a D1 binding. */
interface ExecHandle {
    exec: (sql: string) => unknown;
}

const isExecHandle = (value: unknown): value is ExecHandle =>
    typeof value === "object" && value !== null && typeof (value as { exec?: unknown }).exec === "function";

/**
 * Re-apply a compiled plan statement by statement with `IF NOT EXISTS`, skipping a statement that
 * reports its object is already there: another run, or an earlier statement of this very plan, got
 * there first. Any other failure is rethrown.
 */
const replayIdempotently = async (run: (statement: string) => Promise<void>, compiled: string): Promise<void> => {
    for (const statement of splitStatements(compiled).map((part) => makeStatementIdempotent(part))) {
        try {
            // eslint-disable-next-line no-await-in-loop -- DDL order matters (tables before their indexes)
            await run(statement);
        } catch (error) {
            if (!isAlreadyExists(error)) {
                throw error;
            }
        }
    }
};

export { isAlreadyExists, isExecHandle, makeIdempotent, replayIdempotently, splitStatements, STATEMENT_SEPARATOR };
export type { ExecHandle };
