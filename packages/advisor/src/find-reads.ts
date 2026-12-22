/**
 * One `ctx.db.<table>.findMany(...)` / `findFirst(...)` / `findFirstOrThrow(...)` /
 * `findUnique(...)` read, or a facade `exists(where)` / `upsert({ target })`, which look their row
 * up with `findFirst` — the input `duplicate_index` weighs a prefix index
 * against. These reads name no index: SQLite picks one, and the store always ends
 * them in an explicit `ORDER BY` (creation order unless `orderBy` says otherwise),
 * so an index changes the read's cost, never its result. A read that pins every
 * column of a prefix index and sorts by creation time walks that index in order;
 * drop it and the longer index has to sort every match instead. Produced by the
 * codegen feeder; structurally identical to `@lunora/codegen`'s `FindReadIR`.
 */
export interface AdvisorFindRead {
    /** True when the effective order is creation order; `undefined` when `orderBy` could not be read. */
    creationOrdered?: boolean;
    /** Source file relative to the lunora dir, no extension. */
    file: string;
    /** 1-based line of the read call. */
    line: number;
    /** Fields the `where` pins by equality; `undefined` when the `where` could not be read. */
    pinned?: ReadonlyArray<string>;
    /** The read table, or `""` when it is not a string literal. */
    table: string;
}
