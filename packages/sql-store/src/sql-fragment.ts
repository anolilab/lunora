/**
 * A SQL fragment as the root entry's declarations see it: a drizzle `SQL`, typed by the one public member
 * the store reads structurally, so no root-reachable declaration imports `drizzle-orm`. That import alone
 * loads about 407 declaration files into the TypeScript program of every app with a `.global()` table.
 *
 * A value of this type is always a drizzle `SQL` built by a dialect or by the store core. Code that hands
 * one back to drizzle narrows it with `asSql` from `@lunora/sql-store/dialect`.
 */
export interface SqlFragment {
    readonly queryChunks: ReadonlyArray<unknown>;
}
