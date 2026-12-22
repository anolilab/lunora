/** SQL keywords upper-cased by {@link formatSql}; longest-first so multi-word clauses match before their prefix. */
const SQL_KEYWORDS: ReadonlyArray<string> = [
    "ORDER BY",
    "GROUP BY",
    "LEFT JOIN",
    "RIGHT JOIN",
    "INNER JOIN",
    "OUTER JOIN",
    "CROSS JOIN",
    "EXPLAIN QUERY PLAN",
    "SELECT",
    "DISTINCT",
    "FROM",
    "WHERE",
    "HAVING",
    "LIMIT",
    "OFFSET",
    "JOIN",
    "ON",
    "AND",
    "OR",
    "AS",
    "ASC",
    "DESC",
    "WITH",
    "UNION",
    "EXPLAIN",
];

/** Clauses that begin a new line in the formatted output. */
const SQL_NEWLINE_CLAUSES: ReadonlyArray<string> = [
    "FROM",
    "WHERE",
    "ORDER BY",
    "GROUP BY",
    "HAVING",
    "LIMIT",
    "OFFSET",
    "UNION",
    "JOIN",
    "LEFT JOIN",
    "RIGHT JOIN",
    "INNER JOIN",
    "OUTER JOIN",
    "CROSS JOIN",
];

/**
 * A sentinel that brackets stashed verbatim text while {@link formatSql}
 * rewrites keywords/whitespace. NUL can't appear in user-typed SQL, so it never
 * collides with a real token (e.g. a numeric literal like `5`).
 */
const SENTINEL = String.fromCodePoint(0);

/**
 * Everything the formatter must not rewrite: string literals, quoted identifiers
 * (`"…"`, backticks, `[…]`), block comments, and line comments. A line comment
 * takes the whitespace after it along, because its newline is what ends it.
 */
const VERBATIM_RE = new RegExp(
    [
        String.raw`'(?:[^']|'')*'`,
        String.raw`"(?:[^"]|"")*"`,
        "`(?:[^`]|``)*`",
        String.raw`\[[^\]]*\]`,
        String.raw`/\*[\s\S]*?(?:\*/|$)`,
        String.raw`(--[^\n]*)\s*`,
    ].join("|"),
    "gu",
);

/** Matches a stashed-literal placeholder (NUL-index-NUL) on restore. */
const RESTORE_RE = new RegExp(`${SENTINEL}${String.raw`(\d+)`}${SENTINEL}`, "gu");

/** Pre-compiled whole-word, case-insensitive matcher per keyword (built once, not per `formatSql` call). */
const KEYWORD_PATTERNS: ReadonlyArray<{ pattern: RegExp; replacement: string }> = SQL_KEYWORDS.map((keyword) => {
    return {
        pattern: new RegExp(String.raw`\b${keyword.replaceAll(" ", String.raw`\s+`)}\b`, "giu"),
        replacement: keyword,
    };
});

/** Pre-compiled leading-whitespace matcher per newline clause (built once, not per `formatSql` call). */
const CLAUSE_PATTERNS: ReadonlyArray<{ pattern: RegExp; replacement: string }> = SQL_NEWLINE_CLAUSES.map((clause) => {
    return {
        pattern: new RegExp(String.raw`\s+${clause.replaceAll(" ", String.raw`\s+`)}\b`, "gu"),
        replacement: `\n${clause}`,
    };
});

/**
 * A small, pragmatic SQL pretty-printer for the read-only SELECT / WITH / EXPLAIN
 * the editor allows. It upper-cases known keywords (whole-word, case-insensitive),
 * collapses runs of whitespace, and breaks a new line before each major clause. It
 * is intentionally not a full SQL parser — string literals, quoted identifiers and
 * comments are preserved verbatim and only reasonable read queries are expected. Idempotent: formatting an already
 * formatted query yields the same string.
 */
const formatSql = (sql: string): string => {
    // Stash the verbatim text behind NUL-delimited placeholders so
    // keyword/whitespace rewriting never touches it.
    const literals: string[] = [];
    const withPlaceholders = sql.replaceAll(VERBATIM_RE, (match: string, lineComment: string | undefined, offset: number) => {
        if (lineComment === undefined) {
            literals.push(match);
        } else {
            // Without its newline the comment would swallow the code after it.
            literals.push(`${lineComment.trimEnd()}${offset + match.length < sql.length ? "\n" : ""}`);
        }

        return `${SENTINEL}${(literals.length - 1).toString()}${SENTINEL}`;
    });

    // Collapse all whitespace (including newlines) to single spaces, then trim.
    let out = withPlaceholders.replaceAll(/\s+/gu, " ").trim();

    // Upper-case keywords as whole words (longest-first via the source ordering).
    for (const { pattern, replacement } of KEYWORD_PATTERNS) {
        out = out.replaceAll(pattern, replacement);
    }

    // Break a new line before each major clause (but not at the very start).
    for (const { pattern, replacement } of CLAUSE_PATTERNS) {
        out = out.replaceAll(pattern, replacement);
    }

    // Restore the stashed text.
    out = out.replaceAll(RESTORE_RE, (_match, index: string) => literals[Number(index)] ?? "");

    return out;
};

export default formatSql;
