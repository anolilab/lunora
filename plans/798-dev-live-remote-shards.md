# Plan 798 — Live remote shard data for `lunora dev` (plan 797 workstream C, option P)

**Baseline:** `a3bd46aa23` (2026-12-16), branch `feat/dev-remote-shards`
**Status:** Phase 1 (read-only) and phase 1b (decisions 5, 6, 8: request-log data source, vite / framework-worker
flavors, Studio banner) implemented; phase 2 (writes) decided 2026-12-16 (§8), built separately

## 0. Headline

Local function code can run against the **current** rows of a deployed shard, read-only, by making the local
shard a follower of the deployed one. The follow machinery already exists: region read replicas
(`packages/shard-engine/src/replica.ts`) bootstrap from an owner's snapshot and replay its CDC changelog through
the schema-aware writer. Phase 1 points that follower at the deployed shard through the authenticated admin
plane instead of a sibling Durable Object stub. Handlers keep running on local SQLite, so the synchronous storage
API, the reader, indexes, relations, search and live queries all behave exactly as they do locally; only where the
rows come from changes.

Writes stay refused. A write path needs a row-version contract on the deployed side that does not exist and cannot
be built cleanly from what this branch has (§7), so phase 2 is designed here and not built.

## 1. Why not a per-call remote reader

Plan 797 §4 option P says "reads via an admin read RPC". Taken literally (every `ctx.db` read is a round trip to
the deployed shard) it does not work with this engine:

- `.filter(fn)` predicates are JS closures (`reader-where-filter.ts`); only a tagged subset is pushable to SQL. A
  remote reader would have to ship index ranges and filter locally, re-implementing over-read, keyset paging,
  search, rank, geo and relation traversal (`ctx-db.ts`, ~5,900 lines) on a second path.
- The reactive layer keys invalidation on index key ranges a local read touched (`read-write-set.ts`); remote
  reads would have nothing local to invalidate against.
- SQLite access is synchronous inside the shard (plan 797 §1), so a network-backed storage layer is option S, which
  797 rejected.

A local **follower** gets the same answer ("the deployed shard's current rows") with none of those problems: reads
run against local SQLite that the deployed changelog keeps current. The admin read route is the follow feed.

## 2. Design (phase 1, implemented)

### 2.1 Data path

```
local handler ──ctx.db──▶ local ShardDO (SQLite mirror)
                              │ ensureFresh() before each query / subscribe, alarm while sockets are open
                              ▼
          LUNORA_REMOTE_DATA_PROXY (http://127.0.0.1:<port>/frame, per-session key)
                              │  lunora dev process: adds the deployed admin bearer, logs the read
                              ▼
   https://<deployed>/_lunora/rpc  {functionPath: "__lunora_admin__:replicaFrame", shardKey, args: {frame}}
                              │  existing admin gate (root or named token)
                              ▼
          deployed ShardDO: serveReplicaFrame(replicaOwnerHost, frame)  (bootstrap | pull page)
```

- **Deployed side:** one new shard admin op, `__lunora_admin__:replicaFrame`, serving the same two frames the
  region-replica channel serves (`replica_bootstrap`, `replica_pull`) through the shared `serveReplicaFrame`
  extracted from `handleReplicaControl`. Authenticated by the admin bearer through the worker's existing
  `/_lunora/rpc` admin forwarding (`create-worker.ts` applies `applyAdminGate` to `__lunora_admin__` envelopes and
  forwards `shardKey`), so no new worker route and no `LUNORA_RELAY_SECRET` requirement. Gate is the same as
  `exportShard`: a named token may use it, because a named token can already export every schema table. Each
  bootstrap (a whole-shard read) is written to the deployed shard's audit log with the token name; pull pages are
  not audited (one per second per followed shard would drown the log), they appear as admin RPCs.
- **Local side:** when the worker env carries `LUNORA_REMOTE_DATA_PROXY` + `LUNORA_REMOTE_DATA_KEY`, an owner-role
  shard (not a relay or region replica) builds its `ShardReplica` with an HTTP transport to that proxy instead of
  a sibling stub, following the deployed shard of the **same name** (`currentShardKey()`, `__root__` for the
  default shard). `ShardReplica` itself is unchanged apart from the injectable transport.
- **The proxy** lives in the `lunora dev` process. The admin token therefore never enters workerd, the temp
  wrangler config or `.dev.vars`; the worker holds only a loopback URL and a random per-session key that dies with
  the process. The proxy accepts only the two frame types and forwards nothing else.

### 2.2 Consistency

- A query runs `ensureFresh()` first: inside the replica staleness window (`LUNORA_REPLICA_MAX_STALENESS_MS`,
  default 1 s, read from the local worker env) it answers from the mirror, otherwise it pulls until the deployed
  log is drained. So a read is at most one window behind the deployed shard, and a read that had to pull is as
  of the moment the pull drained. Cross-shard reads are per-shard instants, as in production fan-out.
- Bootstrap reads the owner cursor before the export, so replaying from it is idempotent (existing replica rule).
- A compacted gap re-snapshots; a forked timeline (restore on the deployed side) marks the follower divergent and
  every later read fails with `REMOTE_DATA_UNAVAILABLE` until `lunora dev` restarts. The mirror lives in its own
  wrangler persistence directory (`.lunora/remote-data/<env>/`), wiped when the session starts and when it ends,
  so a restart always bootstraps and local dev data in `.wrangler/state` is never touched or mixed in.
- Not available: read-your-writes (there are no writes), and a bookmark across shards.

### 2.3 Reactivity

Re-poll, not push. A shard with open sockets arms its alarm every staleness window and runs `ensureFresh()`;
replayed pages go through `runShardApplyCdc` + `flushChangedTables()` (the path region replicas and the
`applyCdc` admin op already use), which re-runs exactly the local live queries whose read ranges the replayed rows
touch. Sound because invalidation is driven by the same writer bookkeeping as a local write; the cost is latency
(≤ one window plus a round trip) and one admin RPC per window per shard with subscribers.

Push from the deployed side was considered and rejected for phase 1: the deployed shard cannot open a connection
to a laptop, and holding a WebSocket from the local DO to the deployed worker would need a new admin socket type,
reconnect/resume logic and a server-side subscriber registry for something polling already answers correctly.
Recorded as decision 4 (§8).

### 2.4 What is refused, and how

In remote-data mode the local shard refuses everything that would write the mirror, so the mirror can never
diverge from the deployed rows:

| Entry                                                                                          | Result                                                                                          |
| ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `query` RPC                                                                                    | runs on the mirror after `ensureFresh()`; `REMOTE_DATA_UNAVAILABLE` (503) when it cannot follow |
| `mutation` RPC (client, scheduler, cron, queue, action's `runMutation`, `/rpc-batch` entry)    | `REMOTE_DATA_READ_ONLY` (403)                                                                   |
| `action` RPC                                                                                   | runs (its own `runQuery`/`runMutation` calls take the rows above)                               |
| `__lunora_admin__:*` read ops (data browser, logs, metrics)                                    | allowed, against the mirror                                                                     |
| every other admin op (row edits, import, apply, migrations, `runAs`, `runSql`, `replicaFrame`) | `REMOTE_DATA_READ_ONLY`                                                                         |
| `subscribe` / `stream` / `shape_subscribe` frames                                              | `ensureFresh()` first, then as usual; a refusal is sent as a subscription error                 |
| `defineWebSocket` route upgrade                                                                | refused (its frames run mutations)                                                              |
| alarm background tiers (TTL, sources, outbox, global polls)                                    | off, as on any replica; the alarm only follows                                                  |
| delivery authorization configured                                                              | refused outright (`REMOTE_DATA_UNAVAILABLE`): its fenced `/rpc` path bypasses the gate          |

Bindings: `--remote-data` implies `--remote`, so D1 (`.global()` tables), KV, R2 and the rest are the deployed
resources too. Without it, shard rows would be the deployed ones while `.global()` rows were local, a view that
existed nowhere. `--remote`'s known hazard stands: an **action** that writes a KV/R2/D1 binding directly writes
production, exactly as under `--remote` today. Shard rows cannot be written.

### 2.5 CLI surface

`lunora dev --remote-data <env>`, a new flag rather than a value on `--remote`:

- `--remote` is a boolean that `LUNORA_REMOTE` and `lunora.config` can turn on by default; data from a deployed
  environment must never be switched on by a default, so the flag has no env or config counterpart.
- It names the environment, which the safety rules need anyway (as `lunora pull --from`).

Resolution reuses `lunora pull`'s source rules, now shared as `util/deployed-source.ts`: the `lunora link` record
for that env (production only via `--remote-data production`, and a non-production name that resolves to the
production link is refused), https enforced by `resolveAdminBaseUrl`, loopback refused, a URL carrying
credentials/query refused, the admin bearer from `LUNORA_ADMIN_TOKEN` only (`.dev.vars` is never sent to a
deployed worker). `--local` conflicts with it. The flag is forwarded to a `--background` daemon.

Visibility:

- banner: `Data: LIVE from <env> (<origin>), read-only — mutations are refused`;
- the dev terminal: one line per bootstrap and per non-empty pull (`remote-data[<env>] shard … +N changes`), and
  each refused frame or failed follow;
- the local shard logs each query it serves from the mirror (`[lunora] remote-data <env>: <path>`), so the
  worker's own output says where the rows came from;
- the deployed shard's audit log records each bootstrap with the token name;
- the local request log (`__lunora_reqlog__`) files each dispatch with `data_source_env` and `data_source_seq`
  (the changelog position the mirror had applied when the dispatch was admitted), and Studio's Logs tab badges
  the row `<env> @<seq>` (decision 5);
- Studio shows a fixed "LIVE from <env>, read-only" banner (decision 8). The dev host passes
  `{environment, writable}` as `window.__LUNORA_REMOTE_DATA__` (CLI studio server and the Vite `/__lunora`
  route alike); `writable: true` renders "LIVE from <env>, writes enabled". `writable` is hard-coded `false` in
  `packages/cli/src/commands/dev/plan.ts` (`remoteDataChildEnv` and the wrangler plan's `remoteData`) until
  phase 2 sets it.

### 2.6 Flavors

- **wrangler** (`lunora dev` spawning `wrangler dev`): the CLI owns the worker's config (temp config `vars`) and
  its persistence (`--persist-to`).
- **vite** (decision 6): the worker runs inside the framework dev server through `@cloudflare/vite-plugin`. The
  CLI sets `LUNORA_REMOTE_DATA_SESSION` (`@lunora/config` `readRemoteDataSession`; JSON `{environment, origin,
writable, worker: {persistDirectory, vars}}`) on the child; `remote-bindings-plugin.ts` turns on its temp
  wrangler config with those `vars` and sets `persistState: {path}` to the mirror dir, apart from
  `.wrangler/state`. Where the plugin cannot inject the config (a user `cloudflare.configPath`, or
  `cloudflare: false` with a BYO plugin) the child throws instead of running local under the session's name.
  A project without `@lunora/vite` (Rsbuild) is refused up front. A `--background` session goes through the
  daemon, never the direct spawn, so the proxy outlives the CLI. Plain `vite dev` never follows.
- **framework-worker** (SvelteKit / Nuxt): the `wrangler dev` sidecar on `wrangler.dev.jsonc` gets a temp copy of
  that config with the session `vars` (`materializeDevWranglerConfig`'s new `wranglerPath`) and
  `--persist-to` the mirror dir; the framework child gets the session without `worker`, for the Studio banner.
- Refused with a usage error naming the flavor: `--target node` and own-dev-server targets (no wrangler session),
  `--no-worker` on the wrangler flavor, `--tunnel`.

## 3. Platform parity

No `ctx.*` surface or binding changes. The follower transport is a plain `fetch`, so the engine half is
host-neutral; the dev half needs a wrangler / `@cloudflare/vite-plugin` session (§2.6). The deployed half is an admin op on the shard and works on any
host that serves `/_lunora/rpc` admin envelopes and has CDC (`.cdc()` on the app).

## 4. What the platform cannot do (and so this does not)

- No remote Durable Object binding (wrangler 4.169.1, plan 797 §1), and one would run deployed code anyway.
- No asynchronous SQLite in the shard, so storage cannot be proxied (option S).
- **No changelog, no follow.** CDC is opt-in (`.cdc()` on `defineApp`). A deployed app without it is refused with
  `REMOTE_DATA_UNAVAILABLE` naming `.cdc()`; `lunora pull` remains the answer there.
- A shard over the owner's bootstrap cap (`LUNORA_REPLICA_MAX_BOOTSTRAP_ROWS`, default 50,000 rows, read on the
  **deployed** worker) cannot be mirrored.
- Reading a shard key the deployed app never created addresses a new, empty deployed Durable Object (Durable
  Objects are created on first address). It stores nothing; noted, not prevented.
- No push from the deployed side to a laptop (§2.3).

## 5. Tests (phase 1)

- `packages/shard-engine/__tests__/replica.test.ts`: `serveReplicaFrame` (bootstrap, pull, refusals), a follower
  over an injected transport.
- `packages/shard-engine/__tests__/remote-data.test.ts`: env config parsing, the HTTP transport, the admin read-op
  allowlist.
- `packages/do/__tests__/shard-do.remote-data.test.ts`: query bootstraps through the proxy and answers from the
  mirror; mutation / admin write / socket route refused with `REMOTE_DATA_READ_ONLY`; admin read allowed; the
  deployed-side `replicaFrame` op serves and audits, and refuses without CDC.
- `packages/cli/__tests__/commands/dev/remote-data.test.ts`: source resolution rules, proxy auth and frame
  filtering, the wrangler args/vars, flavor refusal, banner line; `pull.test.ts` keeps covering the shared source
  rules.
- `packages/config/__tests__`: `materializeDevWranglerConfig` writes `vars`.
- Phase 1b: `packages/observability/__tests__/_scenarios/request-log.ts` (data source round-trip and event),
  `shard-do.remote-data.test.ts` (dispatches filed under env + seq), `packages/studio/__tests__` (banner in
  `app.test.tsx`, badge in `logs-panel.test.tsx`), `packages/config/__tests__` (`remote-data-session`, named
  `wranglerPath`, `render-html` injection), `packages/vite/__tests__` (`remote-bindings-plugin` session wiring
  and refusals, `studio-plugin`), `dev-remote-data.test.ts` (per-flavor plans, session env, sidecar args,
  daemon background, Rsbuild refusal).
- Orchestrator: `pnpm run test:workerd` for `@lunora/shard-engine` and `@lunora/do` (DO + SQL paths).

## 6. Phasing

| Phase | Work                              | Gate                      |
| ----- | --------------------------------- | ------------------------- |
| 1     | read-only follower (this branch)  | §5                        |
| 1b    | vite / framework-worker flavors,  | built (decisions 5, 6, 8) |
|       | request-log source, Studio banner |                           |
| 2     | writes with remote OCC            | decided 2026-12-16 (§8)   |

## 7. Phase 2: writes (designed, not built — STOP)

**Why it stops here.** Remote OCC needs the deployed shard to answer "has anything this mutation read changed
since version V?". There is no row-version contract (`plans/README.md`: "No row-version contract exists"), and the
candidates available on this branch do not make one cleanly:

- the CDC `seq` of a row's last change is the obvious version, but the log is compacted (key floor and payload
  floor, `ctx-db-cdc.ts`), so "no entry since V" cannot be told apart from "entry compacted away"; and a
  `(table, id, seq)` index exists only for `.dropStalePatches()` tables;
- mutations read **ranges** (index scans, `.collect()`), so validation needs phantom protection over index ranges,
  not point versions; the local range algebra (`read-write-set.ts`) is built for invalidation, where a false
  positive costs a re-run, while validation needs the opposite guarantee;
- a mutation's write set is not just rows: triggers, aggregate/rank/search companions, scheduled-function outbox
  rows and CDC entries are produced by the **writer**, so committing a write set remotely means replaying the
  local writer's decisions on the owner or running the writer there, which is the deployed code again.

**Design if it goes ahead.**

1. Contract: every shard row carries a durable version (`_v`, the commit seq that last wrote it), maintained by the
   writer, independent of CDC retention; index ranges carry a range version (max `_v` over the range plus a
   tombstone floor for deletes).
2. Local mutation runs against the mirror inside a local transaction that records its read set (point reads with
   `_v`, ranges with their range version) and its **logical** write set (the `insert/patch/replace/delete` calls,
   not the writer's derived rows), then rolls back.
3. `__lunora_admin__:commitRemoteWriteSet` on the deployed shard validates the read set under its write gate and,
   if unchanged, replays the logical writes through its own writer (so triggers and companions run deployed-side),
   returning the new cursor; on conflict the local mutation retries after a pull, as a local OCC retry does.
4. Envelope (plan 797 §8): read-only by default; `--allow-remote-writes` plus an interactive confirmation naming the
   environment; production refused unless named; every remote write logged by the deployed worker with the token
   name; banner, Studio and the deployed request log all show it.

## 8. Decisions (user, 2026-12-16)

1. **Row version:** the changelog position (`.cdc()`) is the version; validation below the compaction floor is
   refused. No `_v` column.
2. **Write shape:** logical writes, replayed through the deployed writer.
3. **Write auth:** a new named admin-token scope (e.g. `remote-dev:write`) granted explicitly, plus
   `--allow-remote-writes` and an interactive confirmation naming the env. Production only when named. Every
   remote-dev write is audit-logged on the deployed worker with the token name.
4. **Live queries:** keep polling (`LUNORA_REPLICA_MAX_STALENESS_MS`).
5. **Data source:** both the console line and a data-source field (env + changelog position) on Studio
   request-log entries. Built (§2.5).
6. **Vite / framework dev servers:** support `--remote-data` there via `remote-bindings-plugin.ts` (session vars
   plus a separate storage dir). Built (§2.6).
7. **`.cdc()`:** keep requiring it (`REMOTE_DATA_UNAVAILABLE` otherwise).
8. **Studio:** a banner "LIVE from <env>, read-only" (or "writes enabled") while a session runs. Built (§2.5).
