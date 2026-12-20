import { maskSqlNonCode } from "../../../shared/sql-mask";

/** What a statement of a read may begin with: a `WITH` is still held read-only by the database itself, see `LocalMirror.readOnlyQuery`. */
const READ_HEADS = new Set(["select", "values", "with"]);

const WORD = /^[A-Z]+/i;
const NON_SPACE = /\S/;

/**
 * Refuses SQL that is not exactly one statement beginning `SELECT`, `WITH` or `VALUES`. `localQuery` is a read, but the
 * engine behind it is writable and some drivers run every statement of the string, so a read could otherwise carry a
 * `DELETE`, a `DROP`, an `ATTACH` or a `PRAGMA` after a `;`. The statement boundaries are found on the repo's SQL
 * boundary mask, so a `;` inside a string, a quoted name or a comment is not mistaken for one; the leading word is read
 * from the SQL itself, because the mask turns a quote right after it (`SELECT'a'`) into letters.
 */
const assertReadOnlySql = (sql: string): void => {
    // SQLite reads a block comment that never closes as running to the end, so it closes here; any other unterminated
    // quote is a syntax error the engine refuses too, and refusing it here keeps a stray quote from hiding a `;`.
    const masked = maskSqlNonCode(sql) ?? maskSqlNonCode(`${sql}*/`);

    if (masked === undefined) {
        throw new Error("@lunora/replica: a local read has an unterminated string or quoted name");
    }

    const segments = masked.split(";");
    const first = segments.findIndex((segment) => segment.trim() !== "");

    if (first === -1) {
        throw new Error("@lunora/replica: a local read needs a statement");
    }

    if (first > 0) {
        throw new Error("@lunora/replica: a local read runs one statement; found more than one");
    }

    const head = WORD.exec(sql.slice((segments[first] as string).search(NON_SPACE)))?.[0].toLowerCase() ?? "";

    if (!READ_HEADS.has(head)) {
        throw new Error("@lunora/replica: a local read is a SELECT, WITH or VALUES statement; the replica is only changed by the server's frames");
    }

    // Only a trailing `;` (and whitespace or comments after it) may follow the statement.
    if (segments.slice(first + 1).some((segment) => segment.trim() !== "")) {
        throw new Error("@lunora/replica: a local read runs one statement; found more than one");
    }
};

export { assertReadOnlySql };
