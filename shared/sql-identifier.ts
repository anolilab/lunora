/**
 * `foldIdentifier` — an identifier as SQLite compares it: ASCII letters folded to lower case, everything else untouched.
 * Not `toLowerCase()`, which also folds non-ASCII letters (`Ä` and `ä`) that SQLite keeps distinct. Applies to table,
 * column and index names alike, so a name from a catalog read, a declaration or a migration file is comparable to another
 * only through this fold.
 *
 * Like the other `shared/` helpers this is deliberately **not** a package: consumers import it by relative path and the
 * bundler inlines it. Keep it genuinely zero-dependency. A consumer that sets `rootDir` in its `tsconfig.json` must drop it
 * (a set `rootDir` raises TS6059 for this out-of-package file under `tsc --noEmit`).
 */
const foldIdentifier = (name: string): string => name.replaceAll(/[A-Z]+/gu, (run) => run.toLowerCase());

export { foldIdentifier };
