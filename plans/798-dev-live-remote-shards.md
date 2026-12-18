# Plan 798 — Live remote shard data for `lunora dev` (plan 797 workstream C, option P)

**Baseline:** `a3bd46aa23` (2026-12-16), branch `feat/dev-remote-shards`
**Status:** Phase 1 (read-only) and phase 1b (decisions 5, 6, 8: request-log data source, vite / framework-worker
flavors, Studio banner) implemented; phase 2 (opt-in writes with OCC) implemented on `feat/dev-remote-writes` (§7),
on the decisions taken 2026-12-16 (§8)

## 0. Headline

Local function code can run against the **current** rows of a deployed shard, read-only, by making the local
shard a follower of the deployed one. The follow machinery already exists: region read replicas
(`packages/shard-engine/src/replica.ts`) bootstrap from an owner's snapshot and replay its CDC changelog through
the schema-aware writer. Phase 1 points that follower at the deployed shard through the authenticated admin
plane instead of a sibling Durable Object stub. Handlers keep running on local SQLite, so the synchronous storage
API, the reader, indexes, relations, search and live queries all behave exactly as they do locally; only where the
rows come from changes.

Writes are refused unless the session opts in with `--allow-remote-writes` (phase 2, §7): a mutation then runs
against the mirror, is rolled back, and its logical writes are committed on the deployed shard under optimistic
concurrency control keyed on the deployed changelog position.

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
- Read-your-writes holds within a shard for a phase-2 commit (§7.3); there is no bookmark across shards.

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
| `mutation` RPC (client, scheduler, cron, queue, action's `runMutation`, `/rpc-batch` entry)    | `REMOTE_DATA_READ_ONLY` (403); with `--allow-remote-writes`, see §7.4                           |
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
  route alike); `writable: true` renders "LIVE from <env>, writes enabled". `plan.ts` sets `writable` from
  the session's `writes` (`--allow-remote-writes`, §7.5) for every flavor.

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

| Phase | Work                              | Gate                               |
| ----- | --------------------------------- | ---------------------------------- |
| 1     | read-only follower (this branch)  | §5                                 |
| 1b    | vite / framework-worker flavors,  | built (decisions 5, 6, 8)          |
|       | request-log source, Studio banner |                                    |
| 2     | writes with remote OCC            | built (§7); `test:workerd` pending |

## 7. Phase 2: writes (built)

Built on decisions 1–3 (§8). Packages with storage, SQL or Durable Object changes: `@lunora/shard-engine`,
`@lunora/do`, `@lunora/runtime` (signal format), `@lunora/codegen` (the emitted `adminWriter`) and every
generated `_generated/shard.ts`.

### 7.1 Version: the changelog position

No `_v` column (decision 1). A write set carries the deployed changelog position (`appliedSeq`, epoch) the mirror
stood at when the mutation ran. The deployed shard refuses it (`REMOTE_WRITE_CONFLICT`, 409, `data: {conflict,
cursor}`) when:

- `forked`: the epoch differs, or the position is past the deployed cursor (the shard was reset or restored);
- `below-floor`: the oldest retained changelog **key** is past `position + 1`, so "no entry since" cannot be told
  from "entry compacted away" (the key floor, not the payload floor: validation asks whether an entry touched a
  table, which a compacted payload still answers);
- `changed`: any entry after the position belongs to a table the mutation read or wrote
  (`cdcTouchesTables`).

Validation is **table-grained**, which is sound and coarse: a deployed write to any row of a table the mutation
touched is a conflict. The mirror pulls right before each attempt, so the collision window is one round trip, and a
collision costs a retry, never a lost update. Reads the changelog cannot see (`.global()` and `.memory()`
tables, storage, the scheduler) are not validated, as such reads are not transactional with a shard write in
production either.

### 7.2 Write shape: logical writes, replayed deployed-side

Decision 2. The handler-facing `ctx.db` on a mirror is wrapped (`recordRemoteWrites`, installed by
`ShardDO.instrumentDb`, and through `RLS_UNWRAP_SYMBOL` for policied procedures) so each `insert` / `insertMany`
/ `insertManyUnsafe` / `patch` / `patchIf` / `patchMany` / `patchWhere` / `replace` / `delete` /
`deleteMany` / `deleteWhere` / `deleteAll` / `restore` call is recorded after it ran on the mirror, with the id
the mirror minted. The writer's own derived writes (triggers, cascades, companions) go through its internal
reference and are not recorded; the deployed writer derives them again. An update call (`patch`, `patchIf`,
`patchMany`, `patchWhere`, `replace`, `restore`) is recorded as one `update` per row it stored (`storedUpdateOf`,
fed by `ShardDO.recordRemoteWriteDelta` from the writer's `broadcast` before the `after` triggers ran), carrying
only the columns that write set (`RowWriteDetail.written`: its patch's, an `$onUpdateFn` value included, even one
equal to the stored value) or otherwise changed against the row it started from (a `before` trigger's in-place
nested change, which the `asStored` replay keeps from running twice by handing that trigger a copy), and the
columns it removed. A column only an earlier trigger set (an id it minted locally) does not ship: the deployed
replay runs that trigger again. The broadcast's second argument marks a trigger's or an `onDelete` action's write
(`RowWriteDetail.derived`), which is left out. A `patchIf` whose
condition failed stores nothing and ships nothing (validation keeps its row unchanged until the replay). Each recorded write is a copy
taken when the call returns, so a handler that reuses one document object across writes ships each write's own
state. Only a `ctx.db` built for a mutation records (`ShardDO.handlerDb`, given the function kind by the
generated `buildCtx`); an action's `ctx.db` refuses even while a mutation's capture is open beside it.

A soft delete (`delete` / `deleteMany` / `deleteWhere` / `deleteAll` on a `.softDelete()` table) is an update of the
marker, which the writer reports like one. Each row the call soft-deleted ships as a by-id `delete` carrying that
update's columns as `set`: the marker and the `$onUpdateFn` values it stamped. So a `deleteWhere` or `deleteAll` no
longer ships its `where`, and one that names a row a trigger inserted during the mutation is refused at commit, as a
`patchWhere` is. A row an `onDelete` cascade soft-deleted is derived and ships nothing: the deployed cascade
soft-deletes it again and stamps its own marker and update hooks, the same rule as a trigger's write. A hard delete,
and a soft one that stored nothing (no row matched, or each was deleted already), ships as the call.

`__lunora_admin__:commitRemoteWrites` validates and replays in **one** transaction under the deployed writer gate,
through the generated `adminWriter(headroom, auth)` (now `protected override`, with an `auth` parameter so
`.serverDefault()` columns stamp the dev caller's user). An insert replays the row the mirror stored, before its
`after` triggers, through `allowExplicitId` with `checkForeignKeys`, so its id, defaults and `_creationTime` are the
ones the handler saw. An `update` replays as `replace` with `asStored`, which merges its columns over the deployed row:
an `$onUpdateFn` value is the one the handler may have returned or copied, a `v.from` column is not parsed again, a
server default keeps the value the update left it, and an optional field's stored `null` passes as on `patch`.
Validators, the foreign-key check, triggers and unique indexes still run deployed-side. A soft delete's `delete`
replays with `asStored: { set }`, which writes the marker and update-hook values given instead of computing them,
checks them against their columns' validators as a stored `replace` does, and refuses a table without
`.softDelete()`, a missing marker or any other column (`DeleteOptions` cannot express it on a hard delete, and the
wire parser refuses a hard delete carrying `set`); its delete triggers, `onDelete` actions and
companion removals run as on any soft delete. The `.global()` writer (`sql-store`) refuses `asStored` on
`replace` and `delete` alike. Hard deletes still ship as calls. A foreign-key check is
reported as a read of the parent's table. Then `flushChangedTables()` re-runs deployed live queries.

### 7.3 The local transaction

`ShardDO.runInTransaction` on a mirror routes every mutation span (RPC, `ctx.runMutation`, `independent` callers)
to `runRemoteDataTransaction`: `ensureFresh(pullTo)`, run the handler inside a local transaction that is always
rolled back (capture by rollback), ship the set through the proxy, and on commit `ensureFresh(cursor)` before
answering, so the caller reads its own write. A conflict pulls to the cursor the refusal named and runs the handler
again, up to `LUNORA_REMOTE_WRITE_RETRIES` re-runs (positive integer, default 3, so 4 attempts; read from the
local worker env by `envPositiveInt` like `LUNORA_REPLICA_MAX_STALENESS_MS`), then `REMOTE_WRITE_CONFLICT`. Before each re-run `runInTransaction` calls the generated
span's `onRetry`, which drops the abandoned run's deferred object deletes.

A set from a called mutation carries the request's replay key (`x-lunora-mutation-id` under its dedup namespace)
and the local result. The deployed shard checks `__idempotency` under `remote-dev:<namespace>` before validating
and records the key in the replay's transaction, so a retried request answers the first run's result instead of
committing twice. When a re-run refuses or writes nothing, the mirror sends a probe (an empty set carrying only the
replay key): the deployed shard answers the stored result if the key exists, so a commit whose reply was lost is
not reported as a failure. A mutation an action composed carries its own `TransactionCaller` (the ctx's identity,
the system-dispatch check and a key derived as `<action key>/runMutation/<n>`), passed into the span rather than
read from the shard's per-request fields, which a sibling request may have overwritten. A patch
`.dropStalePatches()` dropped locally stores no row, so it ships nothing. Inserts that
skip the `v.from` transform (trusted ids, `insertManyUnsafe`) ship the stored row. The validation epoch is read
live, not from the view's construction. The follower's own replay calls `runLocalTransaction`
directly. A commit whose pull-back fails is reported (`recordShapeError`), not thrown: the write stands, and a
client told "failed" would retry it.

### 7.4 What stays refused with writes on

| Write                                                            | Why                                                                 |
| ---------------------------------------------------------------- | ------------------------------------------------------------------- |
| scheduled, cron and lifecycle-hook mutations (system dispatches) | the deployed environment runs its own; a local one would run twice  |
| `ctx.scheduler` inside a mutation (outbox custody throws)        | the replay drops the schedule, and the local scheduler would run it |
| an action's direct `ctx.db` write (no capture open)              | it commits on its own, outside any span to ship                     |
| a `.global()` table write, a cascade's or trigger's included     | the deployed D1, which the capture rollback cannot undo             |
| `wipeShard`                                                      | not replayed                                                        |
| admin row edits, imports, `runSql`, `runAs` on the mirror        | unchanged from phase 1                                              |
| `defineWebSocket` routes                                         | unchanged from phase 1                                              |

All answer `REMOTE_DATA_READ_ONLY` with the reason.

Unbuffered I/O that a conflict re-run would repeat, or that the capture rollback cannot undo, answers
`REMOTE_DATA_SIDE_EFFECT` (403):

| Call                                                                                                | Where                           | Why                                                         |
| --------------------------------------------------------------------------------------------------- | ------------------------------- | ----------------------------------------------------------- |
| `ctx.storage` store/upload/delete/multipart (`deleteAfterCommit` allowed)                           | a mutation on a writable mirror | runs again on each retry; not undone by the rollback        |
| `ctx.kv.put` / `delete`; every call on any surface not known safe (payments, queues, notify, x402…) | a mutation on a writable mirror | same                                                        |
| `ctx.vectors` deleteByIds/upsert/upsertMany/upsertNow                                               | any function on any mirror      | the deployed shard syncs Vectorize from the rows it commits |

The guard is an allow-list (`remoteWriteRefusals`): `db`, reads, telemetry and the buffered `scheduler` / `events` pass, so a
surface added later is refused until it is judged safe. Analytics writes are allowed (fire-and-forget telemetry,
harmless if repeated). RLS stays local-only (§8).

### 7.5 Authorization, confirmation, audit

- Scope `remote-dev:write` (`shared/admin-token-scope.ts`), granted only explicitly at `lunora admin-token create
--scope`. The worker now signs a named token's scopes into the admin signal
  (`as1.<exp>.<name>.<scopes>.<sig>`; an unscoped signal keeps the 4-part shape), so the shard enforces the scope
  itself: `authorizeAdminCall` refuses `commitRemoteWrites` from a named token without it
  (`ADMIN_SCOPE_REQUIRED`, 403). **Root keeps full power**, as for every other admin op.
- CLI: `--allow-remote-writes` needs `--remote-data`; before anything starts, `lunora dev` asks the user to type the
  environment's name. Without a TTY it refuses unless `--yes` is given; `--yes` without `--allow-remote-writes`
  is a usage error. A `--background` daemon gets the confirmation as `--allow-remote-writes --yes`. Production
  only when named, by the phase-1 source rules.
- The write decision lives in the proxy: a read-only proxy refuses `remote_write` frames even if the worker sets
  `LUNORA_REMOTE_DATA_WRITES` itself. Write frames may be up to 1 MiB (follow frames 16 KiB).
- Every attempt is audited on the deployed shard: `remoteDevWrite` / `remoteDevWriteConflict` /
  `remoteDevWriteReplayed` / `remoteDevWriteFailed` with `token` (the named token, or `root`), the
  `functionPath` whose `ctx.db` wrote, `baseSeq`, `cursor`, the ops, the conflict and the dev caller's `asUserId`.
- Banner: `Data: LIVE from <env> (<origin>), writes enabled — mutations write deployed data`. The proxy prints one
  line per commit with its changelog position, and a warning per conflict.

### 7.6 Tests

- `packages/shard-engine/__tests__/remote-writes.test.ts`: validation (each conflict), parsing, replay order and id
  handling, the recording proxy (expansions, no-capture / `wipeShard` / `.global()` refusals, RLS unwrap), and
  updates replayed between two real writers (`$onUpdateFn` value, `patchWhere`, trigger-made updates, a column an
  earlier trigger set, a removed column, a missing parent, a transform column and a stored `null`), and soft deletes
  replayed the same way (the marker and `$onUpdateFn` value under a different deployed clock, `deleteWhere` per row,
  the delete trigger and the `onDelete` cascade running again deployed-side, a hard delete shipped as the call).
- `packages/shard-engine/__tests__/remote-data.test.ts`: the commit transport (wire encoding, conflict data,
  errors), the writes verdict and env flag.
- `packages/do/__tests__/shard-do.remote-writes.test.ts`: mirror → proxy → deployed commit end to end with
  read-your-writes, the rollback, conflict retry and give-up, read-only, system dispatch, action direct write and
  scheduler refusals; deployed side: scope refusal and named-token audit, below-floor, malformed set.
- `packages/runtime/__tests__/named-admin-tokens.test.ts`: the forwarded signal carries the signed scopes.
- `packages/cli/__tests__/commands/dev-remote-data.test.ts`: proxy forwarding only in a writes session, conflict
  data pass-through, the confirmation, flag conflicts, daemon args, banner.
- Follow-up (2026-12-16): the probe after a refusing or empty re-run, `LUNORA_REMOTE_WRITE_RETRIES`, dropped stale
  patches, stored rows for trusted-id inserts, the composed caller, the side-effect and vector guards, malformed-set
  audit, the live epoch; codegen: `adminWriter` vector sync (off for CDC apply and import), composed caller emit.
- Not run here: `pnpm run test:workerd` (the orchestrator runs it).

## 8. Decisions

Taken by the user on 2026-12-16:

1. **Row version:** the changelog position (CDC seq); refuse validation below the compaction floor. No `_v` column.
   Built (§7.1).
2. **Write shape:** logical writes replayed through the deployed writer. Built (§7.2).
3. **Write auth:** a new named-token scope granted explicitly, plus `--allow-remote-writes` and an interactive
   confirmation naming the environment; production only when named; every remote-dev write audit-logged with the
   token name. Built (§7.5). Root keeps full power.
4. **Push invalidation:** keep polling (`LUNORA_REPLICA_MAX_STALENESS_MS`). No change.
5. **Request log:** both the console line and a data-source field (env + changelog position) on Studio request-log
   entries. Built (§2.5).
6. **Vite / framework-worker flavors:** support `--remote-data` through `remote-bindings-plugin.ts` (session vars
   plus a separate storage dir). Built (§2.6).
7. **CDC prerequisite:** keep requiring `.cdc()`.
8. **Studio indicator:** a banner "LIVE from <env>, read-only" (or "writes enabled"). Built (§2.5).

Open after phase 2:

1. **Validation grain.** Table-grained conflicts retry on any deployed write to a touched table; a busy table can
   exhaust the retries. Row/range-grained validation needs the `(table, id, seq)` index (`.dropStalePatches()`
   tables only today) or the range versions of the old §7 design.

Resolved by the user on 2026-12-16 (built in the phase-2 follow-up):

2. **RLS on the deployed replay:** keep it local-only. A `remote-dev:write` holder can send any write set to
   `commitRemoteWrites` directly, so a deployed re-check is no boundary against them; it would only catch policy
   drift. Documented in the CLI docs.
3. **Retry budget:** `LUNORA_REMOTE_WRITE_RETRIES` (positive integer, default 3) (§7.3).
4. **Vector sync on admin writes:** the generated `adminWriter` syncs Vectorize after commit like the normal writer
   (Studio row edits included); CDC apply (the owner already synced) and bulk import (`backfillVectors`) opt out.
   `ctx.vectors` writes on a mirror are refused (§7.4).
5. **`.dropStalePatches()` tables:** only applied patches are recorded (§7.3); a dropped patch stores no row.
6. **Caller fields on a composed mutation:** threaded through `TransactionCaller` (§7.3).
7. **Side effects of a re-run:** refused with `REMOTE_DATA_SIDE_EFFECT` (§7.4).

Resolved after #1934 (update images):

8. **Soft-delete stamps** (#1938). A soft delete ships per row with the marker image the mirror stored and replays
   through `delete`'s `asStored`, so triggers, cascades and companion removals still run (§7.2). A cascaded row's
   stamps are computed deployed-side, as a trigger's are.
