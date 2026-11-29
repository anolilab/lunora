# Plan 698 — Derive a schema's relation facts once, not on every dispatch

**Baseline:** `origin/alpha` at `fa088ca47` (2026-11-29). **Status:** TODO
**Priority / effort / risk:** P1 / S–M / LOW–MED. **Category:** performance. **Depends on:** none.
**Source:** performance audit 2026-11-28, see [`audit-2026-11-28-perf-findings.md`](./audit-2026-11-28-perf-findings.md).

> Executor: this file is self-contained. Read it end to end, run the drift check, then work the steps in
> order. If the cited code differs so much that a step no longer applies, or a STOP condition is met,
> stop and report; do not improvise. Repository rules are in `CLAUDE.md` at the repo root.

## 0. Headline finding

Every dispatch and every live-query re-run builds a fresh database writer with `createShardCtxDb`, and
each call re-derives four facts that depend only on the schema: the foreign-key edge list, the checked
foreign keys per table, the tables a delete must re-read, and the soft-delete fields; plus the
relation-write map. Measured on Node 24 against the built package (median of 5 runs of 20,000 calls;
synthetic schema, 4–5 columns per table, one foreign key and one index each):

| Tables | `createShardCtxDb` per call | of which schema derivations (CPU profile: about 67%) |
| ------ | --------------------------- | ---------------------------------------------------- |
| 8      | 2.76 µs                     | about 1.9 µs                                         |
| 60     | 39.9 µs                     | about 27 µs                                          |
| 200    | 146 µs                      | about 98 µs                                          |

On workerd, building the request context was measured at 15–20% of the time spent inside the Durable
Object per dispatch.

## 1. Current state (`packages/shard-engine/src`)

`ctx-db.ts`, inside `createShardCtxDb`:

```ts
/**
 * The schema's foreign-key edge set, derived once per writer rather than per
 * `related()` call: a dispatch builds a fresh writer, and the walk is
 * already the expensive part.
 */
const relationEdges = deriveRelationEdges(schema);
…
const checkedForeignKeys = new Map<string, RelationEdge[]>();

for (const edge of relationEdges) {
    const sameShard = (table: string): boolean => (schema.tables[table]?.shardMode?.kind ?? "root") === "root";

    if (!edge.array && sameShard(edge.sourceTable) && sameShard(edge.targetTable)) {
        checkedForeignKeys.set(edge.sourceTable, [...(checkedForeignKeys.get(edge.sourceTable) ?? []), edge]);
    }
}
…
const relationWrites = describeRelationWrites(schema, options.inTransaction);
const deleteRereadTables = deriveDeleteRereadTables(schema);
const softDeleteFields = deriveSoftDeleteFields(schema);
```

`deriveDeleteRereadTables` and `deriveSoftDeleteFields` are in the same file; `deriveRelationEdges` is
in `relation-graph.ts`. These values are used throughout the writer and some are published on it
(`relationEdges`, `relationWrites`) and passed to `guardWriter`.

`relation-writes.ts`, `describeRelationWrites(schema, inTransaction?)`: builds a
`Record<table, Record<relation, RelationWriteInfo>>`. Everything in it depends only on the schema except
one member of a many-to-many ("through") entry:

```ts
refusalNow: () => (inTransaction?.() === true ? undefined : NOT_IN_TRANSACTION),
```

which closes over the per-dispatch `inTransaction`.

## 2. Target design

1. In `ctx-db.ts`, a module-level `WeakMap<SchemaLike, SchemaDerivations>` and one function
   `schemaDerivations(schema)` that computes on first use and returns the cached object after:
   `relationEdges`, `checkedForeignKeys`, `deleteRereadTables`, `softDeleteFields`, and the
   schema-only relation-write map (see 2). `createShardCtxDb` reads from it.
2. Relation writes: cache `describeRelationWrites(schema)` (no `inTransaction`) per schema, plus the
   list of tables that have at least one "through" relation. Per writer: when that list is empty, use
   the cached map as it is; otherwise build the writer's map by reusing the cached per-table records
   and replacing only the tables on the list with a shallow copy whose through entries carry this
   writer's `refusalNow`. Do this in one small function next to `describeRelationWrites`; keep
   `describeRelationWrites`'s exported signature and result unchanged for other callers
   (`rg -n "describeRelationWrites" packages`).
3. Shared values must not be mutated by any writer. Type them read-only (`ReadonlyArray`,
   `ReadonlyMap`, `ReadonlySet`, `Readonly<Record<…>>`) so the compiler proves it inside shard-engine,
   and `Object.freeze` the arrays and plain records (edge list, each per-table edge array, the cached
   relation-write records). If making a type read-only forces a change in another package's code that
   MUTATES one of these values, STOP: that is a consumer relying on a private copy. Widening a
   parameter type to its read-only form in another package is fine.
4. Rewrite the comment above `relationEdges` (it says "derived once per writer").

Not in this plan: the per-table `defineLazyFacade` calls in generated code (they need a change to the
telemetry proxy and an owner decision), and anything in `packages/codegen`.

## 3. Steps

1. Drift check: confirm §1. Then answer by reading, before changing anything:
    - Is the same schema object passed on every dispatch? (Generated code passes a module-level import:
      confirm in `examples/team-chat/lunora/_generated/shard.ts`, search `createShardCtxDb(`.)
    - Does anything mutate a schema object after a writer was built from it?
      `rg -n "schema\.tables\[[^\]]+\]\s*=|Object\.assign\(schema|delete schema\." packages/*/src packages/*/__tests__`.
      A test that mutates a schema between two writers and expects the second to see it is a STOP
      unless the fix is to make that test build a new schema object (say which and why it is equivalent).
    - Do the four derivation functions read anything besides their `schema` argument? If one reads
      options, env or module state, it cannot be cached per schema: STOP for that one and say so.
2. Write the counting tests (§4), watch them fail.
3. Implement 1–4 of §2.
4. Run §5.

## 4. Tests (new file `packages/shard-engine/__tests__/ctx-db-schema-derivations.test.ts`)

Find how existing ctx-db tests build a writer (`rg -ln "createShardCtxDb\(" packages/shard-engine/__tests__ | head`)
and follow one of them. No timing.

- **Derived once.** Wrap a schema's `tables` in a `Proxy` (or define counting getters) so reads of a
  table's `relationMap`/`shape` are counted; build three writers from the same schema object; the
  count after the second and third writer equals the count after the first. It must fail on the
  unchanged code.
- **Per schema, not global.** Two schema objects with different relations in one process: each writer's
  published `relationEdges` and `relationWrites` describe its own schema; the same schema object gives
  the identical `relationEdges` array on two writers.
- **Frozen.** Pushing to a writer's `relationEdges` throws (strict mode), and a second writer is
  unaffected.
- **`refusalNow` is per writer.** One schema with a many-to-many relation, two writers with different
  `inTransaction` answers: each writer's through entry reports its own state, including after the
  answer of one changes. This must fail if the cached map's closure is shared.
- **No through relation:** the writer's `relationWrites` is the cached object (identity), so nothing is
  copied per dispatch.
- Behaviour pins already exist for foreign-key checks, cascade deletes and soft deletes; they must stay
  green unchanged.

## 5. Verification

## Commands you will need

Run everything from the repo (worktree) root. `dist/` is not committed, so build the package and its workspace dependencies once before testing or type-checking.

| Purpose                       | Command                                                                                            | Expected on success |
| ----------------------------- | -------------------------------------------------------------------------------------------------- | ------------------- |
| Install (fresh worktree only) | `pnpm install --frozen-lockfile`                                                                   | exit 0              |
| Build package + its deps      | `pnpm --filter "@lunora/shard-engine..." run build`                                                | exit 0              |
| One test file                 | `pnpm --filter "@lunora/shard-engine" exec vitest run __tests__/ctx-db-schema-derivations.test.ts` | all pass            |
| Package tests                 | `pnpm --filter "@lunora/shard-engine" run test`                                                    | all pass            |
| Types                         | `pnpm --filter "@lunora/shard-engine" run lint:types`                                              | exit 0              |
| ESLint                        | `pnpm --filter "@lunora/shard-engine" run lint:eslint`                                             | exit 0, 0 warnings  |

- `pnpm --filter "@lunora/server..." run build && pnpm --filter "@lunora/server" run test` and
  `pnpm --filter "@lunora/do..." run build && pnpm --filter "@lunora/do" run test` (they consume the
  writer), with `lint:types` for both.
- `pnpm exec prettier --check` on changed files.
- If an exported type changed, say so in the report; the reviewer runs `api:check` and the workerd suites.

Done when: new tests pass and were seen red; the three packages' suites, types and ESLint are clean with
no existing test changed (apart from a schema-mutating test fixed under step 1, reported).

## 6. Scope

In scope: `packages/shard-engine/src/ctx-db.ts`, `relation-writes.ts`, `relation-graph.ts` (types only),
the new test file; read-only type widening elsewhere if the compiler asks for it.

Out of scope: `packages/codegen`, generated files, `packages/server/src/facade.ts`,
`packages/observability`, `api-snapshots/` (never by hand).

## 7. STOP conditions

Those in step 1 and in §2.3; and any existing test that fails because a consumer mutated a value that
is now shared.

## 8. Commit

`perf(shard-engine): derive a schema's relation facts once`. Body: what was derived per dispatch and is
now derived per schema; note any exported type that became read-only (if one did, add a
`BREAKING CHANGE:` footer naming it).

## 9. Maintenance note

A new per-schema fact belongs in `schemaDerivations`; anything that depends on the request (identity,
transaction state, options) must stay per writer, as `refusalNow` shows.
