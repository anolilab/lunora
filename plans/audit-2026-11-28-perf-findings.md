# Performance audit 2026-11-28 — findings

Audited at `origin/alpha` `83a99449e`. Five areas, each by a read-only auditor that had to prove a finding
with a count, a profile or a timing. Timings come from Node 24 on one shared machine and are indicative;
counts and ratios are exact. Nothing was measured on workerd. celld was out of scope by owner decision.
"M" = measured, "E" = estimated. The plan column names the plan that covers a row; "—" is backlog.

## CLI and config

| #   | Finding                                                                                                  | Evidence                                                                              | Cost                                                                                                   | Effort | Plan                                                                                 |
| --- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------ | ------------------------------------------------------------------------------------ |
| C1  | Every run probes `pnpm`/`bun`/`yarn`/`npm --version` when there is no lock file and no launching manager | `packages/cli/src/cli.ts` (end of `runCli`), `packages/config/src/package-manager.ts` | M: `--help` 925 ms vs 234 ms; `dev` start 1,549 ms incl. exit                                          | S      | shipped, #1755                                                                       |
| C2  | Light commands import the `@lunora/config` root barrel, which loads codegen, ts-morph and advisor        | `commands/{view,logs,link,env,rules,prepare}/handler.ts`, `util/tui-prompts.tsx`      | M: `view` 631 modules, 445 ms, 65 MB heap; root barrel 279 ms / 54.6 MB vs `config/cli` 49 ms / 7.5 MB | S–M    | partly shipped, #1772 and #1779: `link`, `logs`, `env`, `prepare` still load codegen |
| C3  | `dev status/stop/logs` load the deploy and migrate graph through a static `provisionBindings` import     | `commands/dev/handler.ts`                                                             | M: `dev status` 1,182 modules, 570 ms, 266 MB RSS                                                      | S      | shipped, #1772                                                                       |
| C4  | `lunora codegen` runs a second full binding inference for the export-gap warning                         | `commands/codegen/handler.ts`                                                         | M: 322 ms of 4.0 s on a 1,000-procedure app                                                            | M      | shipped, #1782                                                                       |
| C5  | The binding scan resolves every bare import without a resolution cache                                   | `config/src/replica-export-graph.ts`                                                  | M: 213 package.json reads, 1,216 stats per run on 201 files                                            | S      | shipped, #1782                                                                       |
| C6  | A second `lunora dev` scans bindings before saying a server is already running                           | `commands/dev/handler.ts`                                                             | M: 480 ms                                                                                              | S      | shipped, #1772                                                                       |
| C7  | `--help` floor: `@visulima/fs` barrel and all 8 SDK generators load for metadata                         | `config/cli`, `commands/sdk/index.ts`                                                 | M: 106 ms over bare node, about 30 ms removable (E)                                                    | S      | shipped, #1779 (the `@visulima/fs` barrel stays)                                     |

## Codegen and bundler plugins

| #   | Finding                                                                                                    | Evidence                                                                                        | Cost                                                                              | Effort | Plan           |
| --- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------ | -------------- |
| G1  | The fixpoint runs two extra inference passes because union members render in a checker-dependent order     | `codegen/src/run-codegen.ts` (convergence check), `discover/functions/unwrap-handler-return.ts` | M: 0.9–1.4 s of a 2.1–2.7 s edited save, and of every cold run, on a 126-file app | M      | shipped, #1759 |
| G2  | The re-export check recomputes `getExportedDeclarations()` per export name                                 | `codegen/src/discover/unregistered-procedures.ts`                                               | M: 246 ms vs 0.87 ms on a 277-export barrel, every run                            | S      | shipped, #1754 |
| G3  | Any codegen throw in watch mode drops the project, so the fixing save is a cold start                      | `vite/src/codegen-plugin.ts`, `rspack/src/plugin.ts`                                            | M: 7–8 s vs 2–3 s                                                                 | S–M    | shipped, #1762 |
| G4  | Generated modules are invalidated and the worker gets a full reload even when `_generated/` did not change | `vite/src/codegen-plugin.ts`                                                                    | E: second worker evaluation per save                                              | S      | shipped, #1777 |
| G5  | Each refresh reads and hashes every tsconfig source and re-resolves every import                           | `codegen/src/codegen-project.ts`                                                                | M: about 50 ms of a 210 ms refresh                                                | S      | shipped, #1754 |
| G6  | The codegen bench resolves nothing (all returns `unknown`) and has no edited-save case                     | `codegen/__bench__/run-codegen.bench.ts`                                                        | M: bench 559 ms vs about 7 s real                                                 | S      | shipped, #1781 |

## Worker request path

| #   | Finding                                                                                            | Evidence                                                                                | Cost                                                                | Effort | Plan           |
| --- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ------ | -------------- |
| W1  | `rls()` and `mask()` spread the db, which runs every lazy table facade getter on each guarded call | `server/src/rls/middleware.ts`, `server/src/mask/middleware.ts`, `server/src/facade.ts` | M: +57 µs per call at 60 tables, +418 µs with both at 200           | M      | shipped, #1761 |
| W2  | `ctx.db` installs one accessor per table on every dispatch and subscription re-run                 | `codegen/src/emit/shard.ts`                                                             | M: 11.9 µs at 60 tables, 39.4 µs at 200                             | M      | shipped, #1770 |
| W3  | Every successful dispatch writes a request-log row; retention prunes once a minute                 | `do/src/shard-do.ts`, `observability/src/request-log.ts`                                | M: 5.5–9 µs per insert, 102,000 rows in a burst vs 1,000 documented | S–M    | shipped, #1758 |
| W4  | `/_lunora/rpc-batch` parses and re-serialises every shard result                                   | `runtime/src/create-worker.ts`                                                          | M: about 2.2 µs per KB; 7.5–8 ms for 3.6 MB                         | M      | —              |
| W5  | Each middleware `next({ ctx })` copies the whole context                                           | `server/src/builder/extend-context.ts`                                                  | M: 13.7 µs for 3 steps at 20 keys                                   | M      | —              |

## Durable Object and data layer

| #   | Finding                                                                                       | Evidence                                                                      | Cost                                                                         | Effort | Plan                                                                               |
| --- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------ | ---------------------------------------------------------------------------------- |
| D1  | After a hibernation wake the first write re-runs every live query and re-sends full snapshots | `do/src/socket-table-index.ts`, `do/src/shard-do.ts` (`refreshSubscriptions`) | M: 500 runs / 6.0 MB vs 100 runs / 3 KB warm (100 sockets × 5 subscriptions) | M      | runs shipped, #1763; a re-run subscription still gets a full snapshot after a wake |
| D2  | Bulk writes to `.global()` tables go to D1 row by row; deletes read the cascade tree twice    | `shard-engine/src/ctx-db.ts`, `sql-store/src/ctx-db.ts`                       | M: 1–2 trips per inserted row, 3–4 per deleted row                           | M–L    | —                                                                                  |

## Node host

| #   | Finding                                                                                                           | Evidence                                                       | Cost                                                                       | Effort | Plan           |
| --- | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------- | ------ | -------------- |
| N1  | Shards are never closed                                                                                           | `platform-node/src/node-shard-registry.ts`                     | M: 2,000 shards = +435 MB RSS, 6,000 fds, kept after idle                  | M      | PR #1774       |
| N2  | The server socket end has no `bufferedAmount`, so engine backpressure is off; `maxPayload` is the 100 MiB default | `platform-node/src/node-socket-pair.ts`, `node-http-server.ts` | M: +301 MB RSS from one stalled client                                     | S      | shipped, #1757 |
| N3  | One timer per pending scheduled job; overdue jobs all fire at once                                                | `platform-node/src/node-scheduler-host.ts`                     | M: 100k jobs = 210 ms blocked start, +50.6 MB; 5,000 concurrent dispatches | M      | shipped, #1769 |
| N4  | A queue delivers one batch per poll; the pending count scans every due row                                        | `platform-node/src/node-queue-host.ts`, `node-mail-host.ts`    | E: 10 mails/s ceiling; M: count 20.9 ms at 1M rows                         | S      | shipped, #1757 |
| N5  | `ShardKvStore.list` scans and deserialises the whole table and ignores `limit`                                    | `platform-node/src/node-kv-store.ts`, `node-shard-state.ts`    | M: 45.5 ms at 100k keys vs 0.026 ms as a range                             | S      | shipped, #1757 |
| N6  | R2 `list` reads and sorts the whole directory per page                                                            | `platform-node/src/node-r2-bucket.ts`                          | M: 14.6 ms per page at 20k objects, 772 ms full walk                       | M      | —              |
| N7  | Shard reads are refused with 503 while a mutation's transaction awaits I/O (investigate)                          | `platform-node/src/node-shard-host.ts`                         | not measured                                                               | M      | shipped, #1784 |
| N8  | Workflow host `terminated` set never shrinks; optional hosts load eagerly                                         | `platform-node/src/node-workflow-host.ts`                      | M: 498 modules, 110–200 ms import                                          | S      | —              |
| N9  | `dead` scheduler rows are never swept on Node                                                                     | `platform-node/src/node-scheduler-host.ts`                     | not measured                                                               | S      | —              |

## Found while fixing (no plan yet)

- **The engine waits for a stalled socket and then sends anyway.** `awaitWsDrain` (`shard-engine/src/subscription-delivery.ts`) polls up to about 2 s and then sends, so between its 1 MiB threshold and a host's ceiling a stalled client costs one of the 8 fan-out workers up to 2 s per send, on every host. The Node host now disconnects a client above 16 MiB unsent (#1757); the engine behaviour is unchanged.
- **No flush before a graceful Node shutdown.** The Node host calls nothing on a shard instance before closing its database and cannot reach the instance (`node-durable-object.ts` keeps it in a `WeakMap`), so coalesced metric counters, and buffered request-log rows once #1758 lands, lose up to one batch or one second on a clean shutdown. A hook needs: a flush method on `ShardDO`, an optional method on the Node instance surface, a way for the registry to reach the instance, a call in `close()` and `disposeWhenIdle`, and a parity entry (`unsupported` on Cloudflare, which has no eviction callback).
- **A file created on disk and reachable only through an unchanged import is not added on refresh** (`codegen/src/codegen-project.ts`). Present before #1754; found while testing its resolution cache.
- **An object type built by spreading a mapped value keeps the checker's property order** (`{ ...omitted, extra }`), so it can still differ between inference passes. Pinned by a test in #1759. A fresh checker before the first inference pass would make all passes of one run agree and is a candidate complement.
- **Studio's schema diff compares `v.from()` output text exactly** in the browser, so it can show a column whose text #1759 reordered as changed once. Display only; the deploy gate is order-insensitive since #1759.
- **Node metrics flushes are dropped when the host refuses the write** while another task's transaction is open (the same refusal #1758 retries for the request log).

## Owner decision: #1758 (request-log batching), merged 2026-11-29

Measured: of 8 successful read-only dispatches in production, 7 now write nothing and the 8th carries the batch; rows written are unchanged, so per-row billing is too. The cost: an instance that dies, or a Node host that shuts down, loses at most one batch (8 rows by default, 64 at most) or one second of successful rows; errors are never buffered. Whether a response waits for the row to be confirmed on workerd was not measured, so the latency gain is unproven. Merge it if fewer write commits and a bounded log table are worth that window; close it if a complete success log matters more.

## Second pass, 2026-11-29: workerd and memory

Measured at `origin/alpha` `d4e57ad5d`. workerd figures come from the repo's own workerd harness on the
team-chat example (local workerd: the commit it waits for is local, not replicated; `performance.now()`
ticks in whole milliseconds there, so sub-millisecond figures are loop totals divided by the count).

### Worker and Durable Object, on workerd

| #   | Finding                                                                                                                                                                                                                                                                                                                | Measured                                                                                                                                                                                                                           | Plan                                                                                        |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| X1  | A response waits for the storage commit when its dispatch wrote (output gate). A read-only query writes 1.72 statements per dispatch by default: one request-log row, plus 6 metrics rows on every 8th. With the log off, 1 read in 8 still commits.                                                                   | Exact counts over 400 dispatches. Gate: round trip minus time in the object is 1–2 ms with no write, 24–63 ms for a 4 MB write; one 400-byte insert +0.28 ms (n=300). End to end, log on against no writes is below machine noise. | #1758 moves the log rows onto the metrics flush's dispatch, so 7 reads in 8 commit nothing. |
| X2  | `buildCtx` is 15–20% of the time spent inside the object on an app with about 8 tables                                                                                                                                                                                                                                 | 25–39 µs of 162–253 µs (3,000 direct calls × 3)                                                                                                                                                                                    | schema facts shipped, #1765; the per-table accessors are open, see third pass               |
| X3  | **Withdrawn.** The first pass reported full `messages:list` snapshots on every warm write. A targeted workerd run shows warm pushes are `delta` frames (323 characters) and one run per affected socket; the 5.1 KB was the seed snapshot. Still true: each warm write runs 4 `sqlite_master` SELECTs (see third pass) | Frames typed and counted on the instance and the client, 3 warm sends, 2 sockets                                                                                                                                                   | —                                                                                           |
| X4  | First write after an eviction, 20 sockets × 5 subscriptions                                                                                                                                                                                                                                                            | 100 frames against 40 warm                                                                                                                                                                                                         | shipped, #1763                                                                              |
| X5  | Split of a 20-row query: through the Worker 2.4–6.7 ms, object direct 1.4–3.2 ms, inside the object 0.16–0.26 ms, SQL 20 µs, encode 2 µs; the Worker's share 0.6–1.2 ms                                                                                                                                                | 300–500 calls per figure                                                                                                                                                                                                           | — (nothing stands out besides X2)                                                           |
| X6  | `mask()` on a 1,000-row page: redact 0.05 µs per row, hash 0.3 µs per row; `.output()` of a 9-field object 0.3 µs per row                                                                                                                                                                                              | 5 × 100 calls                                                                                                                                                                                                                      | fine                                                                                        |

### CLI and watcher memory, on Node

No leak: heap after a forced GC flattens within about 50 saves (apps/cloud, saves 1/10/50/100/200:
646 / 657 / 662 / 664 / 666 MB), for edits, for created and deleted files, and for throw-then-fix cycles.

| #   | Finding                                                                                                                                                                                                                                 | Measured                                                           | Plan                                                       |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------- |
| M1  | The cached codegen Project is most of the dev process                                                                                                                                                                                   | 576–591 MB retained on apps/cloud, 487 MB on a 1,000-procedure app | —                                                          |
| M2  | A second ts-morph Project stays alive in dev: the binding scan's module-level `lastScan` (`config/src/infer-bindings.ts`)                                                                                                               | 119 MB on apps/cloud, 84 MB at 1,000 procedures                    | — (a deliberate time-for-memory cache; same file as #1752) |
| M3  | Most of the Project is dependency typings, not the app: on apps/cloud the app is 3.3 of 21.5 M characters; drizzle-orm (413 files) and kysely (266 files) arrive through the typings of `@lunora/do`, `@lunora/d1` and `server/drizzle` | Grouped program source text                                        | shipped, #1783 and #1787                                   |
| M4  | `findReferencesAsNodes` makes the Project build a second program and checker                                                                                                                                                            | +15–19 MB                                                          | —                                                          |
| M5  | RSS sits far above the heap: one-shot `codegen` peaks at 1.27–1.53 GB against a 530–640 MB heap; the Vite dev process ranges 1.6–3.7 GB                                                                                                 | `/usr/bin/time -l`, `ps`                                           | — (follows from M1)                                        |
| M6  | `migrate generate`, `sdk generate` and `init` stay under 420 MB and 1.4 s                                                                                                                                                               | 3 runs each                                                        | fine                                                       |

### Third pass, 2026-11-29 (at `fa088ca47`)

- **Verified on workerd:** the socket objects from `getWebSockets()` and the ones handed to
  `webSocketMessage` are identical within a warm instance, so the per-socket memos work there; a write
  re-runs only the affected subscription on each socket.
- **X2, what building the context costs** (Node, median of 5 × 20,000, at 8 / 60 / 200 tables):
  `createShardCtxDb` 2.76 / 39.9 / 146 µs, about two thirds of it re-deriving schema facts (shipped, #1765);
  one `defineLazyFacade` per table 2.5 / 22 / 70 µs. Installing the table accessors from one shared
  descriptor map would cut that to about 0.8 / 6 µs at 8 / 60 tables, but through the telemetry proxy a
  shared getter receives the raw writer as `this` and table calls would drop out of the telemetry
  tally, so it needs a change in `observability/src/database-telemetry.ts` too: an owner decision,
  worth it mainly for apps with many tables.
- **CDC probes on shards without CDC:** `cdcEnabled()` (`do/src/cdc-meta.ts`) caches only a "yes", so a
  shard without `__cdc_log` asks `sqlite_master` 4 times per write (cursor, epoch, shape poke, retention
  sweep). Caching "no" needs an invalidation after every migration pass (a new hook the generated
  `ensureMigrated` calls), and must not strip cursors when a seed runs before the migration.
- **M3, shrinking the codegen program** (heap after GC, apps/cloud / apps/playground; generated output
  byte-identical in every simulated case):

    | Change                                                                                     | Heap               |
    | ------------------------------------------------------------------------------------------ | ------------------ |
    | baseline                                                                                   | 626 MB / 353 MB    |
    | `@lunora/config`'s cloudflare typings stop importing `@lunora/codegen` (two IR types move) | 576 MB / no change |
    | drizzle-orm out of the default program                                                     | 565 MB / 284 MB    |
    | kysely out (arrives only through better-auth's typings)                                    | 607 MB / 331 MB    |

    Recommended: the first row (small, cannot change an inferred type; same files as #1752, so after
    it). Drizzle needs every edge cut at once (`ShardDO.db`, the `D1Client` drizzle getters, the
    `SQL`-typed exports of shard-engine and sql-store, and the seeded `_generated/drizzle.*.ts`): five
    packages for 10–20%, an owner decision. Rejected: stubbing modules inside codegen (a stub is
    `any`, and an `any` flowing through a conditional type changes an emitted type silently) and
    limiting `types`/`lib` (changes the globals handlers compile against).

### N1 design (shipped, #1774)

Idle shards on the Node host: a fixed cap on open shards (256, about 770 file descriptors), least
recently used closed first, never one with a socket, an armed alarm, a live SSE stream, work in flight,
or an in-memory database. It needs a flush hook from the registry into the shard instance (the
"no flush before shutdown" follow-up below), which is in the file #1758 changes, so it waits for #1758.
Closing gives back file descriptors; RSS mostly does not shrink (the allocator keeps it).

## Looked at and found fine

The Worker `/_lunora/rpc` hop (about 11 µs over the platform's Request/Response cost), identity
resolution (once per request, memoised), argument validation (once, compiled fast paths), the RLS read
path (pushed into SQL), function metrics (batched), the warm subscription refresh path (shared runs,
encode cached per outcome), `ctx-db` by-id lookups and keyset paging, the scheduler alarm, the SQL
rate-limit sweep, the HTTP adapter's streaming and backpressure, the prepared-statement LRU, the Vite
per-module hooks, `writeIfChanged`, and the CLI `--version` fast path.

## Not covered

workerd measurements (output-gate latency for W3, Request/Response cost), mask's per-row cost on large
pages, `.output()` validation per row, admin import/export routes, `relay-hub.ts`, companions and CDC
archive per write, `packages/db` client side, the studio host under load, heap snapshots of a
long-running watcher, and end-to-end timings of deploy, migrate, init and `sdk generate`.

## Fourth pass, 2026-11-30

- **W2 / X2 step B, shipped in #1770.** Table accessors come from one descriptor map built per isolate:
  7.1–7.6 µs per context at 60 tables against 30–37 (11 against 37 through the telemetry proxy). No
  change to the telemetry proxy was needed: the accessors store the db they were installed on, so a
  facade is still bound over the proxy.
- **CDC presence, #1773.** The memo holds "no" as well as "yes"; a migration pass and a rolled-back
  transaction drop it. One `sqlite_master` probe per instance instead of 4 per write.
- **N3, shipped in #1769.** A job gets a timer only inside a 60 s window, a pass arms at most 1,000 rows,
  32 deliveries run at once, and a delivery gives up its slot after 5 minutes. 100,000 pending jobs:
  start-up 85–142 ms and 33–48 MB before, about 1 ms and under 1 MB after.
- **Flush before close, #1771.** `NodeShard.beforeClose` and `ShardDO.flushBeforeClose()`; closes the
  "No flush before a graceful Node shutdown" follow-up. A forced close under an open transaction still
  cannot flush.
- **N1, idle shards, #1774.** Cap of 256 open file-backed shards, least recently used closed first; kept open by
  a request, a `waitUntil`, a socket, an armed alarm or an open SSE stream. 2,000 shards opened once:
  6,012 descriptors and 366–437 MB RSS before, 780 and 256–277 MB after.
- **CLI, #1772.** `view` and `rules` 598 → 249 modules and 64 → 25 MB heap; `dev status` and a second
  `dev` 1,131 → 843 modules.
- **M3 first step, withdrawn.** Moving the two wrangler IR types out of `@lunora/config`'s cloudflare
  typings saves nothing: the same typings reach `@lunora/codegen` through the shared declaration chunk
  (`SchemaIR`, `AgentIR`, `ContainerIR`, `QueueIR`, `ServiceBindingIR`, `WorkflowIR` in the inferred-binding
  and schema-info types). Getting the 50 MB on `apps/cloud` needs a types-only entry on
  `@lunora/codegen` that config's typings import instead: an owner decision.

## Fifth pass, 2026-11-30

- **N1, shipped in #1774 with the cap as an option.** `maxOpenShards` on `createNodeShardRegistry`,
  `createNodePlatform` and `createNodeAppHost` (per Durable Object binding, default 256), and
  `LUNORA_MAX_OPEN_SHARDS` in the generated Node server. It is a target: busy shards keep the registry above it.
- **G4, shipped in #1777.** `vite dev` compares a content hash of `_generated/` with the one it last notified and
  sends no second worker reload when a save leaves it unchanged. The hash costs 0.6–1.0 ms per save
  (0.3–1.4 MB of output); the saved worker evaluation was not timed in a live server.
- **New: RLS pre-read, #1778.** A write by id to a table without a policy read the row first and threw the
  result away: one point read per write, one D1 round trip per row on a `.global()` table. Now 0 reads.
- **C7 and more of C2, #1779.** `--help` no longer evaluates the 8 SDK generators (391 → 303 ms).
  `run`, `shards`, `admin-token` (and by graph walk `backup`, `export`, `import`, `insights`, `pause`,
  `workflow`): 666 → 273 modules, about 430 → 260 ms, 65 → 25 MB heap. Not achieved: `link`, `logs`, `env`,
  `prepare` still load codegen through helpers that need it (`resolveTargetOrThrow`, `resolveProjectTarget`,
  binding inference, the deploy handler).
- **D2, mapped, owner decision.** Every bulk write to a `.global()` table is a loop of single-row writes: 1–3
  D1 trips per inserted row and 2–4 per deleted or patched row on a table without a search index (an
  index adds at least one more trip per row, and a patch that loses a race retries), plus one probe per relation pointing at a
  deleted table; the cascade tree is read once by the shard (to notify subscriptions) and once by the D1
  writer. A general batch is blocked by per-row triggers, per-row conflict errors (a missed compare does
  not abort a D1 batch), `skipDuplicates`, and companion statements that need each row's before and after
  image; Postgres `batch` is `Promise.all`. Feasible slice: `insertMany` on a table with no triggers,
  companions or search index as multi-row `INSERT`s (about ⌊100 / columns⌋ rows each) in one D1 batch, CDC
  rows included. Also seen: `insertManyUnsafe` on a global table runs validators and triggers, which its
  documentation says it skips.

Looked at and not recommended:

- **N9** (`dead` scheduler rows on Node): the Cloudflare scheduler never prunes them either; retention of
  dead letters is a product decision.
- **N8**: one short string per terminated workflow run; the eager optional hosts cost start-up once.
- **N6** (R2 `list` on Node): the walk already prunes by prefix and cursor; what is left is one
  `readdir` and sort per directory per page. A listing cache would have to trust directory mtime.
- **W4** (`rpc-batch` re-serialising): passing shard bodies through unparsed needs a new Worker-to-shard
  framing, and the Worker strips the unredacted `errorDetail` on that path.
- **W5** (middleware context copy): already per-key and tuned; the remaining 10 µs needs prototype
  chaining, which changes what `Object.keys(ctx)` returns.
- **Node metrics flush dropped on a host refusal**: documented as deliberate in `function-metrics.ts` (a
  retry after a partial multi-statement write would double count).

## Sixth pass, 2026-11-30

- **C4 and C5, #1782.** `lunora codegen`'s export-gap warning calls `inferExportedClasses` and no longer runs the
  capability scan: 41.0 → 0.9 ms on a generated 200-file project (the audit's 322 ms on a 1,000-procedure app was
  not reproduced; that fixture has no capability imports). The binding scan resolves bare imports through a
  module resolution cache that lives for one inference: 122.7 → 48.4 ms with 848 aliased imports reached from the
  entry, no change on a plain project.
- **G6, #1781.** The bench fixture imported its builders from a module that does not export them, so 200 of 200
  procedures were `unknown` and type inference never ran. It now resolves (0 `unknown`), has two edited-save
  cases, and a normal test fails the run when a procedure comes out as `unknown`. Large cold 323 → 1,101 ms,
  warm 276 → 1,003 ms, reused Project 123 → 181 ms; edited body 421 ms, edited return type 588 ms.
- **N7, #1784.** On the Node host a query waits for an open mutation and a mutation waits for running queries
  (`ShardHost.runShared`, a reader/writer lock; `ShardDO.isQueryFunction`, emitted by codegen). 50 concurrent
  queries during an open mutation: 50 × 503 before, 50 × 200 after; 1,000 sequential queries on an idle shard within
  about ±1% (median). Subscription refreshes, alarms and the request-log write still rely on the 503 and their
  own retries. Review found and fixed: a gated query must re-pin its request scope (it could run under another
  caller's identity), a joined seed must not hold the gate while waiting, a tagged query's dedup lookup and write
  belong inside the gate, and an upgrade whose read returned must not wait forever.
- **M3, drizzle typings, #1783 and #1787.** No root entry's declarations reach `drizzle-orm` any more;
  `pnpm run dts:check` (`scripts/check-dts-drizzle-free.js`) fails with the import chain if one does. It is not
  wired into CI. Compiler program of `examples/todo-app`: 725 → 280 files, 407 → 0 drizzle, 277 → 220 MB heap.
  `examples/team-chat` (D1 `.global()` and auth): 1,314 → 872 files, 407 → 0 drizzle, 348 → 289 MB; its 266 kysely
  files remain (better-auth's typings). What it took: `ShardDO.db` → `@lunora/do/drizzle`, the SQL-typed
  shard-engine exports → `@lunora/shard-engine/sql`, `D1Client`'s drizzle members → `@lunora/d1/drizzle`, and an
  opaque `SqlFragment` in `SqlDialect`. The trap: the declaration bundler emits a shared chunk per module reached
  from two entries, with that module's imports, so moving an export to a subpath is not enough; the module that
  declares it must not import a drizzle type.
- **D1, snapshot after a wake: measured on workerd, not built.** A restored memo has no baseline, so a re-run
  subscription gets a full `data` frame even when unchanged: 20 sockets × 5 subscriptions, one write outside
  every range after an eviction, sent 60 snapshots (203 KB), all byte-identical to what the clients held; warm,
  the same write sends nothing. A persisted result hash would let the server send `settled` instead (no client
  change), at 8–9 µs per attachment write per socket (32 subscriptions) plus about 1 µs per KB hashed, on every
  changed push; sending a frame costs 0.9 µs (3 KB) to 7 µs (60 KB), so the saving is bandwidth and client work,
  not server CPU. Not recommended per push. A debounced write would be cheap but is only safe if an abnormal
  Durable Object restart always closes its sockets, which is not verified.
- **Dependencies, #1785 and #1788 (not a performance item, recorded here because it changed the baseline).** Every
  minor and patch update, 12 majors, and `pnpm audit` from 21 advisories to 1 (minimatch GHSA-g3hv-75wg-m249,
  blocked by `eslint-plugin-import-x` until `@anolilab/eslint-config` moves). Reverted because they need code
  changes: pglite 0.6, es-module-lexer 3, creem 2, `@c15t/react` 3, `@polar-sh/sdk` 1. Not attempted: vitest 5 with
  codspeed 6, expo 58, tsrs. jsdom 31 made `html-to-image`'s style copy about ten times slower, which pushed a
  studio test that ran the real PNG export past its 30 s limit in CI; #1788 makes that test force the failure.
  Upstream, not fixed: `html-to-image` 1.11.13 has no rejection handler on `img.decode()`, so a decode failure after
  load would leave a PNG export pending.

Still open: the rest of C2 (`link`, `logs`, `env`, `prepare`), D2 (owner decision), the wake snapshot above,
wiring `dts:check` into CI, and on the Node host the paths that still rely on the 503 (subscription refresh,
alarms, request log).

## Seventh pass, 2026-12-01

- **CI and leftovers.** `dts:check` runs in the api-surface lint job (#1790). On Node, a subscription refresh waits for an open
  mutation instead of sending a `SHARD_UNAVAILABLE` frame and losing the change (#1792). A PNG export in Studio is bounded
  at 30 s and refuses a second one while the first still rasterises (#1791, #1797). `html-to-image` is patched so a failed
  decode rejects at once (#1802; upstream fix in the PR body).
- **D2, shipped (#1793, #1803).** On D1, a `.global()` table with no per-row hook (trigger, aggregate, rank or search
  index; for deletes no cascading relation or soft delete; for patches plain values only and no unique column a hook
  writes) is written in batches of at most 100 statements. 50 rows: `insertMany` 50/100 → 1 call, `deleteMany` 100/150 →
  1, `patchMany` 100/150 → 2 (one read, one batch). A patch whose version check misses aborts its batch through a
  sentinel error, and that batch is re-run per row, so conflict semantics are unchanged. Rows are announced as each
  batch commits. Not covered: calls through the RLS middleware in `@lunora/server` still loop per id.
- **D1, snapshot after a wake, shipped (#1801)** after the owner chose to build it. A keyed 64-bit digest of the last
  delivered result per subscription sits in the socket attachment; a re-run after a wake that matches sends `settled`.
  At most two attachment writes per socket per changed flush (remove before the sends, write after), none when nothing
  changes; 32 subscriptions grow the attachment 7.8 → 8.7 KB.
- **Dependencies.** pglite 0.6, es-module-lexer 3, creem 2 (#1794, which also fixed Creem credit moves that never sent the
  required idempotency key), Polar SDK 1 on API 2026-10 (#1800), cross-spawn patched, OpenTelemetry 1.10, better-auth,
  postgres 4 and the Cloudflare toolchain (#1796), vitest 5 with CodSpeed 6 (#1804), `@lunora/ai` on the Agents SDK with
  `agents` as an optional peer that codegen requires for `ctx.ai` and agent apps (#1805). CI runs Node 22.23.4 and 24.15.0
  so astro 7 and nuxt 4 build (#1799).
- **Release blocked for a day.** From #1785 until #1806 every release run failed: building `@lunora/x402` regenerated its
  `LICENSE.md` and the release job requires a clean tree. Nothing published between 2026-11-28 and 2026-12-01 15:03.
- **Review findings.** A check of every Qodo finding on the merged PRs found seven unanswered ones; they are fixed in
  #1798 or answered on their PRs. The check used to gate merges had been reading Qodo's comment wrong for part of the
  session.

Still open: `minimatch` (moderate, blocked upstream), expo 58, tsrs, detached reads inside a mutation on the Node host
(possible, not shown reachable), the RLS middleware bypassing the batched global writes, and alarms and the request log
on Node still relying on the 503 by design. neore moved to creem 2 and the current Lunora set in anolilab/neore#1117
(not merged here).
