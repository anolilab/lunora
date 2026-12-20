/** What a statement of a read may begin with: a `WITH` is still held read-only by the database itself, see `LocalMirror.readOnlyQuery`. */
const READ_HEADS = new Set(["select", "values", "with"]);

const WORD = /^[A-Z]+/i;
const SPACE = /\s/;

const CLOSER: Record<string, string> = { "[": "]", '"': '"', "'": "'", "`": "`" };

/** Where a comment that starts at `index` ends, or `-1` when none starts there. An unterminated one runs to the end, as SQLite reads it. */
const commentEnd = (sql: string, index: number): number => {
    if (sql.startsWith("--", index)) {
        const end = sql.indexOf("\n", index);

        return end === -1 ? sql.length : end + 1;
    }

    if (sql.startsWith("/*", index)) {
        const end = sql.indexOf("*/", index + 2);

        return end === -1 ? sql.length : end + 2;
    }

    return -1;
};

/** Where the quoted string or name that opens at `index` ends: a doubled quote inside is an escaped one, a `[name]` has no escape. */
const quotedEnd = (sql: string, index: number): number => {
    const closer = CLOSER[sql.charAt(index)] as string;
    let cursor = index + 1;

    while (cursor < sql.length) {
        if (sql.charAt(cursor) === closer) {
            if (closer === "]" || sql.charAt(cursor + 1) !== closer) {
                return cursor + 1;
            }

            cursor += 1;
        }

        cursor += 1;
    }

    return sql.length;
};

/**
 * Refuses SQL that is not exactly one statement beginning `SELECT`, `WITH` or `VALUES`. `localQuery` is a read, but the
 * engine behind it is writable and some drivers run every statement of the string, so a read could otherwise carry a
 * `DELETE`, a `DROP`, an `ATTACH` or a `PRAGMA` after a `;`. The scan reads strings, quoted names and comments as
 * SQLite does, so a `;` or a keyword inside one is not mistaken for a statement boundary.
 */
const assertReadOnlySql = (sql: string): void => {
    let ended = false;
    let head: string | undefined;
    let index = 0;

    while (index < sql.length) {
        const comment = commentEnd(sql, index);
        const character = sql.charAt(index);

        if (comment !== -1) {
            index = comment;
        } else if (SPACE.test(character)) {
            index += 1;
        } else if (character === ";") {
            ended = true;
            index += 1;
        } else if (ended) {
            throw new Error("@lunora/replica: a local read runs one statement; found more than one");
        } else if (head === undefined) {
            head = WORD.exec(sql.slice(index))?.[0].toLowerCase() ?? "";

            if (!READ_HEADS.has(head)) {
                throw new Error("@lunora/replica: a local read is a SELECT, WITH or VALUES statement; the replica is only changed by the server's frames");
            }

            index += head.length;
        } else {
            index = character in CLOSER ? quotedEnd(sql, index) : index + 1;
        }
    }

    if (head === undefined) {
        throw new Error("@lunora/replica: a local read needs a statement");
    }
};

export { assertReadOnlySql };
