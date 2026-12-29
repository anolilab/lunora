/**
 * Canonical SQLite JSON-path object-label quoter — the JSON-path twin of
 * `shared/quote-identifier.ts`, and needed for the same reason: two modules of
 * the DO store splice a field name into a `json_extract` path, and byte-identical
 * copies of the escape rule are exactly what drifts.
 *
 * SQLite reads a bare `.label` up to the next `.` or `[`, so a field named `a.b`
 * in `$.a.b` resolves as the *nested* key `b` under `a` — a different value, or
 * none, with nothing raised. `$."a.b"` addresses the real key. Inside the quoted
 * form SQLite applies JSON string escapes, so `\` and `"` must BOTH be escaped
 * (`\\` / `\"`); an unescaped `\` silently yields NULL, and the `""` doubling
 * that quotes a SQL identifier is not a JSON-path escape at all.
 *
 * Quoting is applied only when the bare form would misparse. That is not
 * cosmetic: these paths are the expression text of the DO store's `CREATE INDEX`
 * statements, and SQLite matches an expression index to a query by comparing that
 * text, so quoting unconditionally would leave every index already on disk
 * silently unused. The bare shape is the identifier shape `@lunora/codegen`'s
 * `parseValidatorObject` (`FIELD_NAME_RE` in `parse-validator.ts`) enforces on
 * every schema-declared field.
 *
 * Callers embedding the result in a SQL *string literal* still owe it the `'`
 * doubling on top; callers binding it as a parameter do not.
 *
 * Like `shared/quote-identifier.ts` this is deliberately **not** a package —
 * consumers import it by relative path and the bundler inlines it. Keep it
 * genuinely zero-dependency.
 */
const BARE_JSON_PATH_LABEL = /^[A-Za-z_$][\w$]*$/u;

export const jsonPathSegment = (field: string): string =>
    BARE_JSON_PATH_LABEL.test(field) ? field : `"${field.replaceAll("\\", String.raw`\\`).replaceAll('"', String.raw`\"`)}"`;
