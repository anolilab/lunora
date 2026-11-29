# Performance audit 2026-11-28 — findings

Audited at `origin/alpha` `83a99449e`. Five areas, each by a read-only auditor that had to prove a finding
with a count, a profile or a timing. Timings come from Node 24 on one shared machine and are indicative;
counts and ratios are exact. Nothing was measured on workerd. celld was out of scope by owner decision.
"M" = measured, "E" = estimated. The plan column names the plan that covers a row; "—" is backlog.

## CLI and config

| #   | Finding                                                                                                  | Evidence                                                                              | Cost                                                                                                   | Effort | Plan                                              |
| --- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------ | ------------------------------------------------- |
| C1  | Every run probes `pnpm`/`bun`/`yarn`/`npm --version` when there is no lock file and no launching manager | `packages/cli/src/cli.ts` (end of `runCli`), `packages/config/src/package-manager.ts` | M: `--help` 925 ms vs 234 ms; `dev` start 1,549 ms incl. exit                                          | S      | shipped, #1755                                    |
| C2  | Light commands import the `@lunora/config` root barrel, which loads codegen, ts-morph and advisor        | `commands/{view,logs,link,env,rules,prepare}/handler.ts`, `util/tui-prompts.tsx`      | M: `view` 631 modules, 445 ms, 65 MB heap; root barrel 279 ms / 54.6 MB vs `config/cli` 49 ms / 7.5 MB | S–M    | — (touches `config/src/index.ts`, wait for #1752) |
| C3  | `dev status/stop/logs` load the deploy and migrate graph through a static `provisionBindings` import     | `commands/dev/handler.ts`                                                             | M: `dev status` 1,182 modules, 570 ms, 266 MB RSS                                                      | S      | — (same file as #1752)                            |
| C4  | `lunora codegen` runs a second full binding inference for the export-gap warning                         | `commands/codegen/handler.ts`                                                         | M: 322 ms of 4.0 s on a 1,000-procedure app                                                            | M      | — (check against #1752 first)                     |
| C5  | The binding scan resolves every bare import without a resolution cache                                   | `config/src/replica-export-graph.ts`                                                  | M: 213 package.json reads, 1,216 stats per run on 201 files                                            | S      | — (same file as #1752)                            |
| C6  | A second `lunora dev` scans bindings before saying a server is already running                           | `commands/dev/handler.ts`                                                             | M: 480 ms                                                                                              | S      | —                                                 |
| C7  | `--help` floor: `@visulima/fs` barrel and all 8 SDK generators load for metadata                         | `config/cli`, `commands/sdk/index.ts`                                                 | M: 106 ms over bare node, about 30 ms removable (E)                                                    | S      | —                                                 |

## Codegen and bundler plugins

| #   | Finding                                                                                                    | Evidence                                                                                        | Cost                                                                              | Effort | Plan           |
| --- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------ | -------------- |
| G1  | The fixpoint runs two extra inference passes because union members render in a checker-dependent order     | `codegen/src/run-codegen.ts` (convergence check), `discover/functions/unwrap-handler-return.ts` | M: 0.9–1.4 s of a 2.1–2.7 s edited save, and of every cold run, on a 126-file app | M      | shipped, #1759 |
| G2  | The re-export check recomputes `getExportedDeclarations()` per export name                                 | `codegen/src/discover/unregistered-procedures.ts`                                               | M: 246 ms vs 0.87 ms on a 277-export barrel, every run                            | S      | shipped, #1754 |
| G3  | Any codegen throw in watch mode drops the project, so the fixing save is a cold start                      | `vite/src/codegen-plugin.ts`, `rspack/src/plugin.ts`                                            | M: 7–8 s vs 2–3 s                                                                 | S–M    | —              |
| G4  | Generated modules are invalidated and the worker gets a full reload even when `_generated/` did not change | `vite/src/codegen-plugin.ts`                                                                    | E: second worker evaluation per save                                              | S      | —              |
| G5  | Each refresh reads and hashes every tsconfig source and re-resolves every import                           | `codegen/src/codegen-project.ts`                                                                | M: about 50 ms of a 210 ms refresh                                                | S      | shipped, #1754 |
| G6  | The codegen bench resolves nothing (all returns `unknown`) and has no edited-save case                     | `codegen/__bench__/run-codegen.bench.ts`                                                        | M: bench 559 ms vs about 7 s real                                                 | S      | —              |

## Worker request path

| #   | Finding                                                                                            | Evidence                                                                                | Cost                                                                | Effort | Plan                                             |
| --- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ------ | ------------------------------------------------ |
| W1  | `rls()` and `mask()` spread the db, which runs every lazy table facade getter on each guarded call | `server/src/rls/middleware.ts`, `server/src/mask/middleware.ts`, `server/src/facade.ts` | M: +57 µs per call at 60 tables, +418 µs with both at 200           | M      | — (next wave)                                    |
| W2  | `ctx.db` installs one accessor per table on every dispatch and subscription re-run                 | `codegen/src/emit/shard.ts`                                                             | M: 11.9 µs at 60 tables, 39.4 µs at 200                             | M      | —                                                |
| W3  | Every successful dispatch writes a request-log row; retention prunes once a minute                 | `do/src/shard-do.ts`, `observability/src/request-log.ts`                                | M: 5.5–9 µs per insert, 102,000 rows in a burst vs 1,000 documented | S–M    | PR #1758, held for an owner decision (see below) |
| W4  | `/_lunora/rpc-batch` parses and re-serialises every shard result                                   | `runtime/src/create-worker.ts`                                                          | M: about 2.2 µs per KB; 7.5–8 ms for 3.6 MB                         | M      | —                                                |
| W5  | Each middleware `next({ ctx })` copies the whole context                                           | `server/src/builder/extend-context.ts`                                                  | M: 13.7 µs for 3 steps at 20 keys                                   | M      | —                                                |

## Durable Object and data layer

| #   | Finding                                                                                       | Evidence                                                                      | Cost                                                                         | Effort | Plan |
| --- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------ | ---- |
| D1  | After a hibernation wake the first write re-runs every live query and re-sends full snapshots | `do/src/socket-table-index.ts`, `do/src/shard-do.ts` (`refreshSubscriptions`) | M: 500 runs / 6.0 MB vs 100 runs / 3 KB warm (100 sockets × 5 subscriptions) | M      | —    |
| D2  | Bulk writes to `.global()` tables go to D1 row by row; deletes read the cascade tree twice    | `shard-engine/src/ctx-db.ts`, `sql-store/src/ctx-db.ts`                       | M: 1–2 trips per inserted row, 3–4 per deleted row                           | M–L    | —    |

## Node host

| #   | Finding                                                                                                           | Evidence                                                       | Cost                                                                       | Effort | Plan           |
| --- | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------- | ------ | -------------- |
| N1  | Shards are never closed                                                                                           | `platform-node/src/node-shard-registry.ts`                     | M: 2,000 shards = +435 MB RSS, 6,000 fds, kept after idle                  | M      | — (next wave)  |
| N2  | The server socket end has no `bufferedAmount`, so engine backpressure is off; `maxPayload` is the 100 MiB default | `platform-node/src/node-socket-pair.ts`, `node-http-server.ts` | M: +301 MB RSS from one stalled client                                     | S      | shipped, #1757 |
| N3  | One timer per pending scheduled job; overdue jobs all fire at once                                                | `platform-node/src/node-scheduler-host.ts`                     | M: 100k jobs = 210 ms blocked start, +50.6 MB; 5,000 concurrent dispatches | M      | —              |
| N4  | A queue delivers one batch per poll; the pending count scans every due row                                        | `platform-node/src/node-queue-host.ts`, `node-mail-host.ts`    | E: 10 mails/s ceiling; M: count 20.9 ms at 1M rows                         | S      | shipped, #1757 |
| N5  | `ShardKvStore.list` scans and deserialises the whole table and ignores `limit`                                    | `platform-node/src/node-kv-store.ts`, `node-shard-state.ts`    | M: 45.5 ms at 100k keys vs 0.026 ms as a range                             | S      | shipped, #1757 |
| N6  | R2 `list` reads and sorts the whole directory per page                                                            | `platform-node/src/node-r2-bucket.ts`                          | M: 14.6 ms per page at 20k objects, 772 ms full walk                       | M      | —              |
| N7  | Shard reads are refused with 503 while a mutation's transaction awaits I/O (investigate)                          | `platform-node/src/node-shard-host.ts`                         | not measured                                                               | M      | —              |
| N8  | Workflow host `terminated` set never shrinks; optional hosts load eagerly                                         | `platform-node/src/node-workflow-host.ts`                      | M: 498 modules, 110–200 ms import                                          | S      | —              |
| N9  | `dead` scheduler rows are never swept on Node                                                                     | `platform-node/src/node-scheduler-host.ts`                     | not measured                                                               | S      | —              |

## Found while fixing (no plan yet)

- **The engine waits for a stalled socket and then sends anyway.** `awaitWsDrain` (`shard-engine/src/subscription-delivery.ts`) polls up to about 2 s and then sends, so between its 1 MiB threshold and a host's ceiling a stalled client costs one of the 8 fan-out workers up to 2 s per send, on every host. The Node host now disconnects a client above 16 MiB unsent (#1757); the engine behaviour is unchanged.
- **No flush before a graceful Node shutdown.** The Node host calls nothing on a shard instance before closing its database and cannot reach the instance (`node-durable-object.ts` keeps it in a `WeakMap`), so coalesced metric counters, and buffered request-log rows once #1758 lands, lose up to one batch or one second on a clean shutdown. A hook needs: a flush method on `ShardDO`, an optional method on the Node instance surface, a way for the registry to reach the instance, a call in `close()` and `disposeWhenIdle`, and a parity entry (`unsupported` on Cloudflare, which has no eviction callback).
- **A file created on disk and reachable only through an unchanged import is not added on refresh** (`codegen/src/codegen-project.ts`). Present before #1754; found while testing its resolution cache.
- **An object type built by spreading a mapped value keeps the checker's property order** (`{ ...omitted, extra }`), so it can still differ between inference passes. Pinned by a test in #1759. A fresh checker before the first inference pass would make all passes of one run agree and is a candidate complement.
- **Studio's schema diff compares `v.from()` output text exactly** in the browser, so it can show a column whose text #1759 reordered as changed once. Display only; the deploy gate is order-insensitive since #1759.
- **Node metrics flushes are dropped when the host refuses the write** while another task's transaction is open (the same refusal #1758 retries for the request log).

## Owner decision: #1758 (request-log batching)

Measured: of 8 successful read-only dispatches in production, 7 now write nothing and the 8th carries the batch; rows written are unchanged, so per-row billing is too. The cost: an instance that dies, or a Node host that shuts down, loses at most one batch (8 rows by default, 64 at most) or one second of successful rows; errors are never buffered. Whether a response waits for the row to be confirmed on workerd was not measured, so the latency gain is unproven. Merge it if fewer write commits and a bounded log table are worth that window; close it if a complete success log matters more.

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
