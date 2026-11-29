# Performance audit 2026-11-28 — findings

Audited at `origin/alpha` `83a99449e`. Five areas, each by a read-only auditor that had to prove a finding
with a count, a profile or a timing. Timings come from Node 24 on one shared machine and are indicative;
counts and ratios are exact. Nothing was measured on workerd. celld was out of scope by owner decision.
"M" = measured, "E" = estimated. The plan column names the plan that covers a row; "—" is backlog.

## CLI and config

| #   | Finding                                                                                                  | Evidence                                                                              | Cost                                                                                                   | Effort | Plan                                              |
| --- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------ | ------------------------------------------------- |
| C1  | Every run probes `pnpm`/`bun`/`yarn`/`npm --version` when there is no lock file and no launching manager | `packages/cli/src/cli.ts` (end of `runCli`), `packages/config/src/package-manager.ts` | M: `--help` 925 ms vs 234 ms; `dev` start 1,549 ms incl. exit                                          | S      | [690](./690-cli-package-manager-probe-once.md)    |
| C2  | Light commands import the `@lunora/config` root barrel, which loads codegen, ts-morph and advisor        | `commands/{view,logs,link,env,rules,prepare}/handler.ts`, `util/tui-prompts.tsx`      | M: `view` 631 modules, 445 ms, 65 MB heap; root barrel 279 ms / 54.6 MB vs `config/cli` 49 ms / 7.5 MB | S–M    | — (touches `config/src/index.ts`, wait for #1752) |
| C3  | `dev status/stop/logs` load the deploy and migrate graph through a static `provisionBindings` import     | `commands/dev/handler.ts`                                                             | M: `dev status` 1,182 modules, 570 ms, 266 MB RSS                                                      | S      | — (same file as #1752)                            |
| C4  | `lunora codegen` runs a second full binding inference for the export-gap warning                         | `commands/codegen/handler.ts`                                                         | M: 322 ms of 4.0 s on a 1,000-procedure app                                                            | M      | — (check against #1752 first)                     |
| C5  | The binding scan resolves every bare import without a resolution cache                                   | `config/src/replica-export-graph.ts`                                                  | M: 213 package.json reads, 1,216 stats per run on 201 files                                            | S      | — (same file as #1752)                            |
| C6  | A second `lunora dev` scans bindings before saying a server is already running                           | `commands/dev/handler.ts`                                                             | M: 480 ms                                                                                              | S      | —                                                 |
| C7  | `--help` floor: `@visulima/fs` barrel and all 8 SDK generators load for metadata                         | `config/cli`, `commands/sdk/index.ts`                                                 | M: 106 ms over bare node, about 30 ms removable (E)                                                    | S      | —                                                 |

## Codegen and bundler plugins

| #   | Finding                                                                                                    | Evidence                                                                                        | Cost                                                                              | Effort | Plan                                                   |
| --- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------ | ------------------------------------------------------ |
| G1  | The fixpoint runs two extra inference passes because union members render in a checker-dependent order     | `codegen/src/run-codegen.ts` (convergence check), `discover/functions/unwrap-handler-return.ts` | M: 0.9–1.4 s of a 2.1–2.7 s edited save, and of every cold run, on a 126-file app | M      | [693](./693-codegen-stable-union-order-fixpoint.md)    |
| G2  | The re-export check recomputes `getExportedDeclarations()` per export name                                 | `codegen/src/discover/unregistered-procedures.ts`                                               | M: 246 ms vs 0.87 ms on a 277-export barrel, every run                            | S      | [691](./691-codegen-export-scan-and-refresh-caches.md) |
| G3  | Any codegen throw in watch mode drops the project, so the fixing save is a cold start                      | `vite/src/codegen-plugin.ts`, `rspack/src/plugin.ts`                                            | M: 7–8 s vs 2–3 s                                                                 | S–M    | —                                                      |
| G4  | Generated modules are invalidated and the worker gets a full reload even when `_generated/` did not change | `vite/src/codegen-plugin.ts`                                                                    | E: second worker evaluation per save                                              | S      | —                                                      |
| G5  | Each refresh reads and hashes every tsconfig source and re-resolves every import                           | `codegen/src/codegen-project.ts`                                                                | M: about 50 ms of a 210 ms refresh                                                | S      | [691](./691-codegen-export-scan-and-refresh-caches.md) |
| G6  | The codegen bench resolves nothing (all returns `unknown`) and has no edited-save case                     | `codegen/__bench__/run-codegen.bench.ts`                                                        | M: bench 559 ms vs about 7 s real                                                 | S      | —                                                      |

## Worker request path

| #   | Finding                                                                                            | Evidence                                                                                | Cost                                                                | Effort | Plan                                             |
| --- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ------ | ------------------------------------------------ |
| W1  | `rls()` and `mask()` spread the db, which runs every lazy table facade getter on each guarded call | `server/src/rls/middleware.ts`, `server/src/mask/middleware.ts`, `server/src/facade.ts` | M: +57 µs per call at 60 tables, +418 µs with both at 200           | M      | — (next wave)                                    |
| W2  | `ctx.db` installs one accessor per table on every dispatch and subscription re-run                 | `codegen/src/emit/shard.ts`                                                             | M: 11.9 µs at 60 tables, 39.4 µs at 200                             | M      | —                                                |
| W3  | Every successful dispatch writes a request-log row; retention prunes once a minute                 | `do/src/shard-do.ts`, `observability/src/request-log.ts`                                | M: 5.5–9 µs per insert, 102,000 rows in a burst vs 1,000 documented | S–M    | [694](./694-request-log-batched-success-rows.md) |
| W4  | `/_lunora/rpc-batch` parses and re-serialises every shard result                                   | `runtime/src/create-worker.ts`                                                          | M: about 2.2 µs per KB; 7.5–8 ms for 3.6 MB                         | M      | —                                                |
| W5  | Each middleware `next({ ctx })` copies the whole context                                           | `server/src/builder/extend-context.ts`                                                  | M: 13.7 µs for 3 steps at 20 keys                                   | M      | —                                                |

## Durable Object and data layer

| #   | Finding                                                                                       | Evidence                                                                      | Cost                                                                         | Effort | Plan |
| --- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------ | ---- |
| D1  | After a hibernation wake the first write re-runs every live query and re-sends full snapshots | `do/src/socket-table-index.ts`, `do/src/shard-do.ts` (`refreshSubscriptions`) | M: 500 runs / 6.0 MB vs 100 runs / 3 KB warm (100 sockets × 5 subscriptions) | M      | —    |
| D2  | Bulk writes to `.global()` tables go to D1 row by row; deletes read the cascade tree twice    | `shard-engine/src/ctx-db.ts`, `sql-store/src/ctx-db.ts`                       | M: 1–2 trips per inserted row, 3–4 per deleted row                           | M–L    | —    |

## Node host

| #   | Finding                                                                                                           | Evidence                                                       | Cost                                                                       | Effort | Plan                                                        |
| --- | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------- | ------ | ----------------------------------------------------------- |
| N1  | Shards are never closed                                                                                           | `platform-node/src/node-shard-registry.ts`                     | M: 2,000 shards = +435 MB RSS, 6,000 fds, kept after idle                  | M      | — (next wave)                                               |
| N2  | The server socket end has no `bufferedAmount`, so engine backpressure is off; `maxPayload` is the 100 MiB default | `platform-node/src/node-socket-pair.ts`, `node-http-server.ts` | M: +301 MB RSS from one stalled client                                     | S      | [692](./692-node-host-backpressure-kv-range-queue-drain.md) |
| N3  | One timer per pending scheduled job; overdue jobs all fire at once                                                | `platform-node/src/node-scheduler-host.ts`                     | M: 100k jobs = 210 ms blocked start, +50.6 MB; 5,000 concurrent dispatches | M      | —                                                           |
| N4  | A queue delivers one batch per poll; the pending count scans every due row                                        | `platform-node/src/node-queue-host.ts`, `node-mail-host.ts`    | E: 10 mails/s ceiling; M: count 20.9 ms at 1M rows                         | S      | [692](./692-node-host-backpressure-kv-range-queue-drain.md) |
| N5  | `ShardKvStore.list` scans and deserialises the whole table and ignores `limit`                                    | `platform-node/src/node-kv-store.ts`, `node-shard-state.ts`    | M: 45.5 ms at 100k keys vs 0.026 ms as a range                             | S      | [692](./692-node-host-backpressure-kv-range-queue-drain.md) |
| N6  | R2 `list` reads and sorts the whole directory per page                                                            | `platform-node/src/node-r2-bucket.ts`                          | M: 14.6 ms per page at 20k objects, 772 ms full walk                       | M      | —                                                           |
| N7  | Shard reads are refused with 503 while a mutation's transaction awaits I/O (investigate)                          | `platform-node/src/node-shard-host.ts`                         | not measured                                                               | M      | —                                                           |
| N8  | Workflow host `terminated` set never shrinks; optional hosts load eagerly                                         | `platform-node/src/node-workflow-host.ts`                      | M: 498 modules, 110–200 ms import                                          | S      | —                                                           |
| N9  | `dead` scheduler rows are never swept on Node                                                                     | `platform-node/src/node-scheduler-host.ts`                     | not measured                                                               | S      | —                                                           |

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
