# Plan 695 — `rls()` and `mask()` stop building every table facade on each guarded call

**Baseline:** `origin/alpha` at `d4e57ad5d` (2026-11-29). **Status:** TODO
**Priority / effort / risk:** P1 / M / MED (security boundary). **Category:** performance. **Depends on:** none.
**Source:** performance audit 2026-11-28, see [`audit-2026-11-28-perf-findings.md`](./audit-2026-11-28-perf-findings.md).

> Executor: this file is self-contained. Read it end to end, run the drift check, then work the steps in
> order. If the cited code differs so much that a step no longer applies, or a STOP condition is met,
> stop and report; do not improvise. Repository rules are in `CLAUDE.md` at the repo root.

## 0. Headline finding

`ctx.db.<table>` entries are lazy: generated shard code installs one getter per table and the facade is
built on first read. `rls()` and `mask()` then build their guarded db with `{ ...base, ...overrides }`.
An object spread reads every own enumerable key, so it runs every getter and builds every table's facade
over `base`; the middleware then replaces each of those entries with a new lazy getter over the wrapper,
so all of that work is thrown away. Measured: +57 µs per guarded call at 60 tables; +418 µs with both
middlewares at 200 tables. Counted (60 tables, one policy table): rls only builds 60 facades on base and
0 on the wrapper; rls then mask builds 60 on base and 60 on the rls wrapper. The storage middleware has
a third spread of the same kind.

## 1. Current state (all under `packages/server/src/`)

`facade.ts`, `defineLazyFacade`:

```ts
export const defineLazyFacade = (target: FacadeWriterLike, tableName: string): void => {
    const dataProperty = (value: unknown): PropertyDescriptor => {
        return { configurable: true, enumerable: true, value, writable: true };
    };

    Object.defineProperty(target, tableName, {
        configurable: true,
        enumerable: true,
        get() {
            const bound = bindTableFacade(target, tableName);

            Object.defineProperty(target, tableName, dataProperty(bound));

            return bound;
        },
        set(this: object, value: unknown) {
            Object.defineProperty(this, tableName, dataProperty(value));
        },
    });
};
```

Note that the getter closes over `target`; it does not use `this`.

`rls/middleware.ts` (the wrapper literal, about line 1401, and the re-bind loop, about line 2004):

```ts
const wrapped: RlsDatabase = {
    ...base,
    async count(tableName, whereOrArgs) {
```

```ts
if (policyTables.size > 0) {
    for (const [tableName, entry] of Object.entries(base as unknown as Record<string, unknown>)) {
        if (isFacadeEntry(entry)) {
            defineLazyFacade(wrapped, tableName);
        }
    }
}
```

`mask/middleware.ts` has the same pair: `const wrapped: MaskDatabase = { ...base, relationWrites: …`
(about line 947) and the same loop gated on `maskedAnywhere.size > 0` (about line 1165). Both files
carry long SECURITY comments above the loop explaining why EVERY facade entry is re-bound; read them.

`storage/middleware.ts` (about line 481):

```ts
extension["db"] = { ...database, system: wrapSystemReader(system, storage.bucketName ?? "default", { assertAllowed, isAllowed }) };
```

Both middlewares later call `bindOrm(wrapped as unknown as Record<string, FacadeEntry>)`, which only
stores a reference.

## 2. Target design

Add one internal helper to `facade.ts` (do NOT export it from the package entry `src/index.ts`; it is
not public API) and use it in the three places instead of `...base` and the two loops.

`copyDatabaseEntries(wrapped, base, rebindFacades: boolean)` — pick a name that fits the file — does
exactly what the spread plus the loop do today, without reading a lazy facade getter:

1. `defineLazyFacade` registers the getter function it installs in a module-level `WeakSet`, so a
   descriptor can be recognised as a lazy facade without calling it.
2. Walk `Reflect.ownKeys(base)`; take each key's own descriptor; skip non-enumerable keys (a spread
   skips them, and the non-enumerable symbols `RLS_CHAIN_SYMBOL`, `RLS_UNWRAP_SYMBOL` and
   `RLS_RELATION_GATE_SYMBOL` must stay un-copied). Enumerable symbol keys are copied, as a spread does.
3. For a key whose descriptor's getter is in the `WeakSet` (a lazy facade that has not been read):
    - `rebindFacades` true: `defineLazyFacade(wrapped, key)`. Do this even when `wrapped` already has
      the key, because today the loop runs after the literal and overwrites it.
    - `rebindFacades` false: if `wrapped` already has the key, skip (today the literal's own key wins
      over the spread). Otherwise define on `wrapped` an enumerable, configurable getter that reads
      `base[key]` on first read and replaces itself with a data property holding that value, with the
      same `set` behaviour as `defineLazyFacade`. Register this getter in the `WeakSet` too, so a
      further wrapper treats it as a lazy facade.
4. For any other key: read the value once (`base[key]`), as a spread does.
    - If `rebindFacades` and `isFacadeEntry(value)`: `defineLazyFacade(wrapped, key)` (again
      regardless of an existing own key).
    - Otherwise, if `wrapped` already has the key, skip; else define it as an enumerable, writable,
      configurable data property.

The wrapper literals then drop `...base`, and the helper is called once after the literal with
`policyTables.size > 0` / `maskedAnywhere.size > 0` as `rebindFacades`; the storage middleware builds
`{ system: … }` and calls it with `false`. TypeScript will complain that the literal no longer has
every member of `RlsDatabase` / `MaskDatabase`: type the literal as the overrides it holds and cast
once where the helper returns the completed object, with a comment saying the helper supplies the rest.
Do not use `any`.

Why these alternatives are wrong (do not switch to one):

- Copying descriptors verbatim (`Object.defineProperties(wrapped, Object.getOwnPropertyDescriptors(base))`)
  is a data leak: the copied getter builds the facade over `base`, so the table entry bypasses the guard.
- `Object.create(base)` leaks the same way and hides the table keys from `Object.keys`.
- A `Proxy` puts a trap on every property read of the hot path.
- Non-enumerable getters break the documented contract that table keys are own and enumerable.

Keep the SECURITY comments; rewrite the sentences that mention the spread so they describe the helper.
Three comments are already stale and should be corrected in passing, only if you verify each claim in
the code: `storage/middleware.ts` says the RLS unwrap symbol is own-enumerable; `rls/middleware.ts`
(near the `RLS_CHAIN_SYMBOL` definition) mentions a spread in "the facade binder"; a fixture comment in
`__tests__/rls.test.ts` says the events re-bind is skipped.

## 3. Steps

1. Drift check: `git log --oneline -1` and confirm the three excerpts in §1 still match (line numbers
   may move). If `defineLazyFacade` no longer closes over `target`, or the loops are gone, STOP.
2. Write the tests in §4 first and watch the counting test fail on the unchanged code.
3. Add the `WeakSet` and the helper to `facade.ts`.
4. Replace the spread and loop in `rls/middleware.ts`, then `mask/middleware.ts`, then the spread in
   `storage/middleware.ts`. Run the package tests after each file.
5. Run every command in §5.

## 4. Tests (new file `packages/server/__tests__/guarded-db-lazy-entries.test.ts`)

Patterns to follow: `withPostsFacade` in `__tests__/mask.test.ts` and `withFacade` in
`__tests__/rls.test.ts`, but glue the table entries with the real `defineLazyFacade`, not by hand.

Build a fake base writer with N tables (use 6) whose methods record that the base answered. Run the
middleware for each of: `rls` only, `mask` only, `rls` then `mask`, `mask` then `rls`,
`rls([])` (gate off), storage only, and capture the `ctx.db` each handler sees.

- **Count (the saving).** After the middleware ran and before the handler reads any table, the number
  of table keys on `base`, and on every intermediate wrapper, whose own descriptor has no `get` is 0.
  After the handler reads one table, it is exactly 1 on the outermost db and still 0 below, when the
  gate is on. This is exact; do not time anything.
- **No leak (the security property).** For every key in `Object.keys(ctx.db)` that is a table, a
  `findMany` through `ctx.db[table]` is answered through the outermost wrapper: assert it by the
  observable guard effect (a policy `where` reaches the base call for an rls policy table; a masked
  column comes back redacted), for every table, in all four gated orders. Repeat through
  `ctx.orm.query[table]`. Then break the helper so one table is copied without re-binding, watch this
  test fail, and restore it; say in your report that you did.
- **Key set.** `Object.keys(ctx.db)` contains every table and every method it contains today (compare
  with the list the unchanged code produces; record that list before you change the code).
- **Identity.** `ctx.db.t === ctx.db.t`, gate on and gate off.
- **Mixed states.** Repeat the leak check with two base entries already read before the middleware
  runs (data properties) and one entry assigned by hand (the case `lazy-facade-assign.test.ts` covers).
- **Overrides win.** For each override method name of each wrapper, `wrapped[m] !== base[m]`.
- **Other accessors.** A non-facade enumerable getter on base is read once and copied as a value.
- **Symbols.** A non-enumerable symbol on base is absent from the wrapper (pattern:
  `rls-guard.test.ts`); an enumerable one is present.
- **A table named like a wrapper method** (for example `count`): the result equals what the unchanged
  code gives (record it first). Do not decide a new behaviour.

## 5. Verification

## Commands you will need

Run everything from the repo (worktree) root. `dist/` is not committed, so build the package and its workspace dependencies once before testing or type-checking.

| Purpose                       | Command                                                                                    | Expected on success |
| ----------------------------- | ------------------------------------------------------------------------------------------ | ------------------- |
| Install (fresh worktree only) | `pnpm install --frozen-lockfile`                                                           | exit 0              |
| Build package + its deps      | `pnpm --filter "@lunora/server..." run build`                                              | exit 0              |
| One test file                 | `pnpm --filter "@lunora/server" exec vitest run __tests__/guarded-db-lazy-entries.test.ts` | all pass            |
| Package tests                 | `pnpm --filter "@lunora/server" run test`                                                  | all pass            |
| Types                         | `pnpm --filter "@lunora/server" run lint:types`                                            | exit 0              |
| ESLint                        | `pnpm --filter "@lunora/server" run lint:eslint`                                           | exit 0, 0 warnings  |

Also run `pnpm --filter "@lunora/testing..." run build` and `pnpm --filter "@lunora/testing" run test`
(its `table-facade` tests read the key set), and `pnpm exec prettier --check` on the files you changed.

Done when: the new test file passes; the full `@lunora/server` and `@lunora/testing` suites pass with no
test changed except the stale fixture comment; types and ESLint are clean; no `...base` spread of a db
remains in the three files (`rg -n "\.\.\.base,|\.\.\.database," packages/server/src/rls/middleware.ts packages/server/src/mask/middleware.ts packages/server/src/storage/middleware.ts` prints nothing).

## 6. Scope

In scope: `packages/server/src/facade.ts`, `rls/middleware.ts`, `mask/middleware.ts`,
`storage/middleware.ts`, the new test file, and the one stale fixture comment.

Out of scope, do not touch: `packages/shard-engine/src/rls-guard.ts` (its `...raw` spread is over raw
methods, not facades); `packages/codegen/src/emit/shard.ts`, golden fixtures and any `_generated/`
directory (the per-dispatch accessor installation is a separate finding); `api-snapshots/`.

## 7. STOP conditions

- An existing test in `@lunora/server` or `@lunora/testing` fails and the fix would be to change the
  test's expectation about which rows or columns a guarded read returns.
- The public API changes (`defineLazyFacade`'s signature, or a new export from `src/index.ts`).
- `createShardCtxDb` (`packages/shard-engine/src/ctx-db.ts`) turns out to expose enumerable getters
  other than the table facades whose first read has a side effect.

## 8. Commit

One commit: `perf(server): keep table entries lazy under rls and mask`. Body: what was built per call
before and after, by count. No breaking-change footer: nothing public changes.

## 9. Maintenance note

A new middleware that replaces `ctx.db` must use the helper, never a spread; the counting test is the
guard. The generated per-dispatch `defineLazyFacade` calls (audit finding W2) are untouched.
