# Plan 797 — Run local function code against a deployed project's Durable Object data

**Baseline:** `8f54ed99f1` (2026-12-15)
**Status:** IN PROGRESS — workstream A (snapshot pull) shipped on `feat/dev-remote-durable-objects`; B and C need a decision (§9)

## 0. Headline finding

`lunora dev --remote` proxies D1, KV, R2, Vectorize, queue producers, services and AI to the deployed resources,
but Lunora's tables live in the shard Durable Objects, which stay local. A **live** remote shard for local code
is not possible on the platform today and would be a large new subsystem to emulate. A **snapshot** of the deployed
shard data, copied into the local shards, is possible with the endpoints that already exist, keeps every local
guarantee, and is safe by construction. That slice ships as `lunora pull --from <env>`.

## 1. Current state (audit)

- Remote dev planning: `packages/config/src/cloudflare/remote-bindings.ts` (`REMOTE_ELIGIBLE_KEYS`,
  `materializeDevWranglerConfig`); `durable_objects` is deliberately left out. Wired by
  `packages/cli/src/commands/dev/plan.ts` (`resolveRemotePlan`) and `packages/vite/src/remote-bindings-plugin.ts`.
- **wrangler 4.169.1** (`pnpm-workspace.yaml` catalog `^4.169.1`): `config-schema.json` →
  `DurableObjectBindings.items` has `name`, `class_name`, `script_name`, `environment` and
  `additionalProperties: false`. There is no `remote` field, unlike D1/KV/R2/services.
- **miniflare 5.20261127.1-beta**: its `durableObjects` option schema accepts a `remoteProxyConnectionString`, but
  `wrangler-dist/cli.js` never sets it for a Durable Object (no match for `remoteProxyConnectionString` near any
  `durableObjects`/`className` code). So there is a plumbing hook in miniflare, but no supported config path.
  The same holds for the vite plugin, which embeds that wrangler.
- Even with a remote DO binding, the object would run the **deployed class code**. Lunora runs function handlers
  inside the shard DO (`packages/do/src/shard-do.ts`, `invokeHandler` ~line 8758), so a remote shard would run
  the deployed functions, not the local ones under development.
- Shard storage is SQLite through `ctx.storage.sql.exec`, a **synchronous** API used throughout
  `packages/shard-engine/src` (e.g. `introspect.ts:2033`, `replica.ts:262`). A storage backend reached over the
  network cannot satisfy a synchronous call inside workerd.
- Existing data plane: `/_lunora/admin/export` (NDJSON, every shard-local and `.global()` table, optional
  `sections`) and `/_lunora/admin/import` (with `?dryRun`, `?onConflict=replace`, delete rows) in
  `packages/runtime/src/data-movement-admin-routes.ts`; CLI halves in `packages/cli/src/commands/data-transfer/`.
- Auth reuse: `resolveAdminBearer` (`packages/cli/src/util/admin-token.ts`; `.dev.vars` only for loopback),
  `resolveAdminBaseUrl` (https required off-loopback), `resolveWorkerUrl` / `resolveProductionWorkerUrl`
  (`packages/cli/src/util/resolve-target.ts`; the `lunora link` record is honoured only for the matching env).

## 2. Existing seams (do not reinvent)

- `runExportCommand` / `runImportCommand` (streaming, end-marker checked, replace plan + confirmation).
- The `lunora link` record and the admin-token resolvers above.
- The `lunora dev` banner (`printBanner` in `packages/cli/src/commands/dev/handler.ts`).

## 3. The behavioural contract to preserve

- Nothing about `lunora dev --remote` for D1/KV/R2 changes, except a banner line saying writes reach deployed data.
- `lunora export` without the new `sections` option sends the same body as before (`{}` or `{ tables }`).

## 4. Design options and decisions

| Option                                                         | What runs where                                                                                          | Semantics                                                                                                                                                                    | Verdict                                                                                                                                                                                      |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **R. Cloudflare remote DO binding**                            | Deployed class code, deployed storage                                                                    | Live; writes go to prod; deployed OCC and reactivity                                                                                                                         | **Not available** (no `remote` on DO bindings in wrangler 4.169.1); and it runs deployed code, so it misses the goal                                                                         |
| **S. Local shard code, storage proxied to the deployed shard** | Local code; every SQL statement a round trip to a new storage RPC on the deployed shard                  | Live; writes to prod; transactions only if the whole write set commits remotely; local live queries never see other clients' writes                                          | **Rejected for now**: the SQLite API is synchronous, so the engine's storage layer would need an async rewrite; and a "run SQL on a production shard" RPC is a new, very sharp admin surface |
| **P. Local code, data ops through the deployed admin plane**   | Local code; reads via an admin read RPC; writes committed as a write set with read versions (remote OCC) | Live; writes to prod (opt-in); OCC needs a row-version contract, which does not exist (plans/README "No row-version contract exists"); reactivity needs a subscription proxy | **Deferred** (workstream C): a platform feature, L-sized                                                                                                                                     |
| **D. Snapshot pull into local shards**                         | Local code, local storage seeded from the deployed export                                                | Point in time (per shard; not one cross-shard instant); writes stay local; local OCC, transactions and live queries unchanged; local latency                                 | **Chosen** (workstream A)                                                                                                                                                                    |

Decisions for D:

1. **Separate command, not a `dev --remote` side effect.** A pull replaces local rows; tying it to every dev start
   would silently discard local work, and a dev start must not depend on reading production.
2. **`--from <env>` is required.** Production is read only when named. A `--url` that matches the production link
   is refused under any other name, while the single link record is the production one. A loopback source is
   refused.
3. **The target cannot be chosen.** It is this project's running dev server (`.lunora/dev.json`, no port
   fallback), and must be loopback. `.global()` tables live in D1 or behind Hyperdrive, so the session records
   `externalSql` when it starts its worker, and again on each edit to the config it runs (a watch that fails
   withdraws it): the remote D1 and off-machine Hyperdrive bindings of that config. A session reporting any is refused, and so is one that records nothing (`--no-worker`, a
   `cloudflare: false` or framework-sidecar worker, a session still starting): unknown is not local.
4. **Two tokens, never crossed.** The source token comes from `--token` / `LUNORA_ADMIN_TOKEN` (never `.dev.vars`);
   the target token from `.dev.vars` only, because `LUNORA_ADMIN_TOKEN` in that shell is the deployed one.
5. **Schema tables only** (`sections: []`). Auth tables carry password hashes; KV and storage are read live under
   `--remote` and can be large. Schema-declared auth tables are ordinary tables to the export, so a pull with no
   `--tables` names the local schema's tables (static discovery, which cannot read an `authTables(...)` spread)
   minus better-auth's credential tables and `.externallyManaged()` ones, whose rows an adapter owns; the rows stay
   on the deployed worker. `--tables` can name one.
6. **`--mode replace`** so each pulled table ends up holding exactly the snapshot's rows, with the import's plan,
   confirmation and `--dry-run` reused. Tables without rows in the snapshot are left alone (documented; reset first
   for an exact copy).
7. **Snapshot file is private and temporary** (mkdtemp 0700, file 0600, removed in `finally`).
8. **Visible afterwards.** One record per source worker under `.lunora/pulled-snapshots/` (public identifiers only)
   makes the `lunora dev` banner print `Data: snapshot of <env> (<origin>), N rows pulled <time>` for every source,
   with the tables a pull stopped part-way through; `lunora reset` deletes them.

## 5. Workstreams

- **A. `lunora pull` (S).** **Done.** `packages/cli/src/commands/data-transfer/pull.ts`, `commands/pull/*`,
  `util/pulled-snapshot.ts`, `export.ts` gained `sections`, dev banner rows (pulled snapshot; `--remote` writes
  reach deployed data), reset clears the record, docs in `packages/cli/docs/index.mdx`.
- **B. Studio indicator (S).** Not done. Studio has no channel for dev-session facts today; the cheapest route is
  the studio host reading `.lunora/pulled-snapshots/` through `readPulledSnapshots` and the remote plan and showing a banner. Needs a decision
  on where Studio surfaces environment state.
- **C. Live remote data (L).** Option P above; phase 1 (read-only) is plan 798, phase 2 (writes) is designed there and stopped. Needs: a row
  version per document; an admin read RPC and a write-set commit RPC on the shard with read-version validation;
  a subscription proxy for reactivity; and the safety envelope below.
- **D. MCP / agent tool (S).** Not done: a tool that replaces local rows with production data should stay a human
  CLI action until someone asks for it.

## 6. Platform parity

No `ctx.*` surface or binding changes. `lunora pull` uses the admin export/import routes and works against any host
that serves them.

## 7. Phasing & ordering

| Phase | Work             | Gate                                                                                                                               |
| ----- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| A     | `lunora pull`    | `packages/cli/__tests__/commands/pull.test.ts`; `pnpm run test:workerd` by the orchestrator (touches DO data paths through import) |
| B     | Studio indicator | Studio test asserting the banner from a fixture record                                                                             |
| C     | Live remote data | Its own plan; STOP below                                                                                                           |

## 8. Risks & STOP conditions

- **Risk:** production rows on a laptop. Mitigate: auth tables excluded, temp file deleted, `--from` explicit.
  Teams with data-residency rules should not pull production at all; consider a project-level opt-out (§9.2).
- **Risk:** the export materialises each shard's rows in worker memory (`data-movement-admin-routes.ts` comment);
  a very large deployment can fail to export. Mitigate: `--tables`.
- **STOP (C)** if live writes to production cannot be made both opt-in per session and visible in every surface
  (banner, Studio, request log on the deployed side); a laptop writing production silently is worse than no feature.
  Required envelope for C: read-only by default, a separate `--allow-remote-writes` flag plus an interactive
  confirmation naming the environment, a refusal for production unless named, and the deployed worker logging
  every remote-dev write with the token name.

## 9. Open questions (answer during execution)

1. Does a team want live data (C), or does a pull cover the debugging need? Decide after A has been used.
2. Should `lunora.config` be able to forbid `lunora pull --from production` for a project?
3. Should `pull` also offer `--with-storage` (the `storage` section) for fully local dev without `--remote`?
4. Studio indicator placement (B).
