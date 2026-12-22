## @lunora/sql-store [1.0.0-alpha.271](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.270...@lunora/sql-store@1.0.0-alpha.271) (2026-12-22)

- fix(sql-store): let isolates that start together on postgres all come up (#2105)
- fix(sql-store)!: make tables with a min or max index writable on postgres and mysql (#2102)

## @lunora/sql-store [1.0.0-alpha.270](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.269...@lunora/sql-store@1.0.0-alpha.270) (2026-12-22)

- fix(shard-engine,do): erase replayed deletes and keep ttl sweeps moving (#2072)

## @lunora/sql-store [1.0.0-alpha.269](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.268...@lunora/sql-store@1.0.0-alpha.269) (2026-12-22)

- fix: close the review findings left open on service identity and named databases (#2079)

## @lunora/sql-store [1.0.0-alpha.268](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.267...@lunora/sql-store@1.0.0-alpha.268) (2026-12-22)

- release every package
- fix(sql-store): keep unique constraints and concurrent starts intact on a rename (#2076)

## @lunora/sql-store [1.0.0-alpha.267](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.266...@lunora/sql-store@1.0.0-alpha.267) (2026-12-22)

- feat(server): let a global table live in a named D1 database (#2066)

## @lunora/sql-store [1.0.0-alpha.266](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.265...@lunora/sql-store@1.0.0-alpha.266) (2026-12-21)

- perf: cut read-meter, erase, cdc-insert and masking overhead (#2054)

## @lunora/sql-store [1.0.0-alpha.265](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.264...@lunora/sql-store@1.0.0-alpha.265) (2026-12-21)

- fix(sql-store): decide MySQL case-only renames by the engine and re-check emptiness at drop (#2049)

## @lunora/sql-store [1.0.0-alpha.264](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.263...@lunora/sql-store@1.0.0-alpha.264) (2026-12-21)

- fix(shard-engine): carry retained changelog entries through a rename chain (#2039)

## @lunora/sql-store [1.0.0-alpha.263](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.262...@lunora/sql-store@1.0.0-alpha.263) (2026-12-21)

- fix(sql-store): drop an empty rename target and rename onto it as one unit (#2038)

## @lunora/sql-store [1.0.0-alpha.262](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.261...@lunora/sql-store@1.0.0-alpha.262) (2026-12-21)

- fix(sql-store): resolve an empty side of a global rename and finish index renames on retry (#2020)

## @lunora/sql-store [1.0.0-alpha.261](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.260...@lunora/sql-store@1.0.0-alpha.261) (2026-12-21)

- fix(shard-engine): stop declared renames splitting data, hiding rolled-back rows, or breaking replay (#2010)

## @lunora/sql-store [1.0.0-alpha.260](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.259...@lunora/sql-store@1.0.0-alpha.260) (2026-12-20)

- feat(schema): rename a table or column in place with .renamedFrom() (#1986)

## @lunora/sql-store [1.0.0-alpha.259](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.258...@lunora/sql-store@1.0.0-alpha.259) (2026-12-18)

- fix(auth): stop in-flight provisioning, audit and sweep promises hanging a cancelled request's isolate (#1958)

## @lunora/sql-store [1.0.0-alpha.258](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.257...@lunora/sql-store@1.0.0-alpha.258) (2026-12-18)

- fix(shard-engine)!: replay soft-delete stamps as the mirror stored them (#1941)

## @lunora/sql-store [1.0.0-alpha.257](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.256...@lunora/sql-store@1.0.0-alpha.257) (2026-12-18)

- fix(shard-engine): replay remote-write updates as the rows the mirror stored (#1939)

## @lunora/sql-store [1.0.0-alpha.256](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.255...@lunora/sql-store@1.0.0-alpha.256) (2026-12-16)

- feat(server): add forbid() policies and nudge towards rls("required") (#1901)

## @lunora/sql-store [1.0.0-alpha.255](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.254...@lunora/sql-store@1.0.0-alpha.255) (2026-12-06)

- fix(server): judge write policies on the row the store writes (#1865)

## @lunora/sql-store [1.0.0-alpha.254](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.253...@lunora/sql-store@1.0.0-alpha.254) (2026-12-06)

- fix(values)!: type a write by what a v.from schema accepts (#1862)

## @lunora/sql-store [1.0.0-alpha.253](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.252...@lunora/sql-store@1.0.0-alpha.253) (2026-12-04)

- fix(auth): let .auth() serve an app whose schema declares the auth tables (#1820)

## @lunora/sql-store [1.0.0-alpha.252](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.251...@lunora/sql-store@1.0.0-alpha.252) (2026-12-01)

- perf(server): batch checked bulk deletes and patches under RLS (#1809)

## @lunora/sql-store [1.0.0-alpha.251](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.250...@lunora/sql-store@1.0.0-alpha.251) (2026-12-01)

- deps(test)!: update vitest to 5 and CodSpeed to 6 (#1804)

## @lunora/sql-store [1.0.0-alpha.250](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.249...@lunora/sql-store@1.0.0-alpha.250) (2026-12-01)

- perf(sql-store): delete and patch eligible global rows as one D1 batch (#1803)

## @lunora/sql-store [1.0.0-alpha.249](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.248...@lunora/sql-store@1.0.0-alpha.249) (2026-12-01)

- perf(sql-store): insert eligible global rows as one d1 batch (#1793)
- perf(codegen)!: keep drizzle typings out of apps with global tables (#1787)

## @lunora/sql-store [1.0.0-alpha.248](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.247...@lunora/sql-store@1.0.0-alpha.248) (2026-11-30)

- perf(codegen)!: keep drizzle typings out of apps that do not use drizzle (#1783)

## @lunora/sql-store [1.0.0-alpha.247](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.246...@lunora/sql-store@1.0.0-alpha.247) (2026-11-26)

- fix(shard-engine): name the table and column in a row validation error (#1713)

## @lunora/sql-store [1.0.0-alpha.246](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.245...@lunora/sql-store@1.0.0-alpha.246) (2026-11-24)

- perf(sql-store): read a table's catalog once per provisioning pass (#1701)

## @lunora/sql-store [1.0.0-alpha.245](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.244...@lunora/sql-store@1.0.0-alpha.245) (2026-11-23)

- fix: four data-path bugs in rank, sql-store and dispatch metrics (#1636)

## @lunora/sql-store [1.0.0-alpha.244](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.243...@lunora/sql-store@1.0.0-alpha.244) (2026-11-23)

- security(shard-engine)!: apply relation policies to counts (#1679)

## @lunora/sql-store [1.0.0-alpha.243](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.242...@lunora/sql-store@1.0.0-alpha.243) (2026-11-23)

- security(server)!: close two row-level-security gaps on shapes and relations (#1637)

## @lunora/sql-store [1.0.0-alpha.242](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.241...@lunora/sql-store@1.0.0-alpha.242) (2026-11-23)

- fix(do): close the gaps reviewers found in the global refresh (#1674)

## @lunora/sql-store [1.0.0-alpha.241](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.240...@lunora/sql-store@1.0.0-alpha.241) (2026-11-23)

- fix(do): refresh live queries on other shards after global writes (#1673)

## @lunora/sql-store [1.0.0-alpha.240](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.239...@lunora/sql-store@1.0.0-alpha.240) (2026-11-22)

- Republish with the internal dependency ranges the release commit declares. These tarballs were packed from the manifest read before the version step, so they shipped older floors (an existing lockfile could keep a sibling that lacks what the code imports) and some exact pins such as `@lunora/platform@1.0.0-alpha.80` (installs hold a second copy). The release tool now publishes the versioned manifest (#1666).

## @lunora/sql-store [1.0.0-alpha.239](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.238...@lunora/sql-store@1.0.0-alpha.239) (2026-11-20)

- feat(cloud)!: lunora cloud control plane on workers for platforms (#85)

## @lunora/sql-store [1.0.0-alpha.238](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.237...@lunora/sql-store@1.0.0-alpha.238) (2026-11-20)

- fix(sql-store): read the pre-write snapshot of a global write from the primary (#1632)

## @lunora/sql-store [1.0.0-alpha.237](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.236...@lunora/sql-store@1.0.0-alpha.237) (2026-11-09)

- feat(cli): apply generated SQL migrations per stage (#1516)

## @lunora/sql-store [1.0.0-alpha.236](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.235...@lunora/sql-store@1.0.0-alpha.236) (2026-11-05)

- feat(d1): refuse unconfirmed destructive migration sql; fix the add-column race (#1489)

## @lunora/sql-store [1.0.0-alpha.235](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.234...@lunora/sql-store@1.0.0-alpha.235) (2026-11-05)

- feat(shard-engine): accept endCursor on findMany for reactive pages (#1485)

## @lunora/sql-store [1.0.0-alpha.234](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.233...@lunora/sql-store@1.0.0-alpha.234) (2026-11-03)

- fix: resolve open review defects across agent, client, codegen and SDKs (#1460)

## @lunora/sql-store 1.0.0-alpha.234 (2026-11-03)

- fix: resolve open review defects across agent, client, codegen and SDKs (#1460)

## @lunora/sql-store [1.0.0-alpha.233](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.232...@lunora/sql-store@1.0.0-alpha.233) (2026-11-03)

### Build System

* **typecheck:** check lint:types with tsrs instead of tsc ([#1450](https://github.com/anolilab/lunora/issues/1450)) ([34dab36](https://github.com/anolilab/lunora/commit/34dab36db2d19fdfa95dcedf470994fa660002b4))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.186
* **@lunora/do:** upgraded to 1.0.0-alpha.280

## @lunora/sql-store [1.0.0-alpha.232](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.231...@lunora/sql-store@1.0.0-alpha.232) (2026-11-03)

### Bug Fixes

* **sql-store:** let global reads ask for the primary ([#1449](https://github.com/anolilab/lunora/issues/1449)) ([490a8fa](https://github.com/anolilab/lunora/commit/490a8fa203fe2f170e62d71239ca5d54b0b28051))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.185
* **@lunora/do:** upgraded to 1.0.0-alpha.279

## @lunora/sql-store [1.0.0-alpha.231](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.230...@lunora/sql-store@1.0.0-alpha.231) (2026-11-02)

### Bug Fixes

* stop held queue copies stalling; page unlimited global findMany under the read cap ([#1443](https://github.com/anolilab/lunora/issues/1443)) ([12e6675](https://github.com/anolilab/lunora/commit/12e66757340c955af552e8eab16df3e9ec736b6e))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.84
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.183
* **@lunora/do:** upgraded to 1.0.0-alpha.276

## @lunora/sql-store [1.0.0-alpha.230](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.229...@lunora/sql-store@1.0.0-alpha.230) (2026-11-02)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.83
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.182
* **@lunora/do:** upgraded to 1.0.0-alpha.275

## @lunora/sql-store [1.0.0-alpha.229](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.228...@lunora/sql-store@1.0.0-alpha.229) (2026-11-02)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.82
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.181
* **@lunora/do:** upgraded to 1.0.0-alpha.274

## @lunora/sql-store [1.0.0-alpha.228](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.227...@lunora/sql-store@1.0.0-alpha.228) (2026-10-31)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.81
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.180
* **@lunora/do:** upgraded to 1.0.0-alpha.273

## @lunora/sql-store [1.0.0-alpha.227](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.226...@lunora/sql-store@1.0.0-alpha.227) (2026-10-31)

### ⚠ BREAKING CHANGES

* **cli:** `lunora deploy --preview` is refused on every target.
`DeployRequest.preview` (@lunora/config) and `DeployedIdentity.preview` (the
`--format json` deployment block) are removed, and the scaffolded CI job is
renamed from `preview` to `check`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* feat(cli): add import/restore modes with a plan and safe replace

`lunora import` and `backup restore` could only append (or, with `--replace`,
overwrite matching `_id`s), so restoring into a populated deployment silently
mixed old and new rows. `--mode` now chooses:

- append: insert, an existing `_id` is a conflict (import default)
- upsert: overwrite an existing `_id` (the old `--replace`)
- replace: upsert, then delete the stored rows of the file's tables the
  file lacks; tables the file does not name are never touched
- require-empty: refuse unless those tables are empty (restore default)

Every mode but append first reads the target's rows for the file's tables
through the admin export route and prints a per-table plan (add / overwrite /
delete). `--dry-run` stops there. Overwriting or deleting asks on a TTY and
needs `--yes` otherwise.

replace never clears first: it writes every file row, and deletes only after
that write came back clean, via new `op: "delete"` import rows that route to
the shard their doc names. A failed run leaves old rows plus what was
written, never fewer, and re-running converges. Deletes are hard and an
already-gone `_id` is a no-op. The shard plane (@lunora/shard-engine) and the
global plane (@lunora/sql-store, so D1 and Hyperdrive) both apply delete rows;
the runtime refuses global deletes unless `importGlobalsSupportsDelete` is
set, which the emitted worker options now do. The import route is
host-neutral, so Cloudflare, Node and celld behave the same.
* **cli:** `lunora import --replace` and `lunora backup restore
--replace` are removed; use `--mode upsert`. `backup restore` now defaults to
`--mode require-empty`. `ImportShardResult`, the sql-store `ImportResult`
and the admin import response gain a `deleted` count.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* feat(cli): let the drift gate check stored rows before blocking

The deploy gate judged schema files only: it blocked a tightening the data
already satisfied, `--update-schema-baseline` accepted one the data broke, and
the identity `up` that `lunora migrate create` scaffolds cleared the gate the
moment it existed.

`lunora deploy` now reads the stored rows of each table a blocking change
touches, through the runtime's admin export (every shard and the global
plane; the same route on Cloudflare and celld), and runs the new validators
from the codegen IR on the changed fields. Every row fits: the change passes
and the baseline advances on success. A row does not fit: the gate stays
blocked and names up to ten rows by table, _id, field and reason, never a
stored value, shard key or record key. The target is the env-guarded `--migrate-url` or the
project link plus LUNORA_ADMIN_TOKEN; without one the block stands.

A check that cannot be completed never passes: unique columns and indexes,
TTLs, field constraints, refinements other than a literal `.max(n)`,
unresolved validators, a repointed `v.id()`/`v.storage()`, and a missing
target or failed read all keep the gate's answer.
`--update-schema-baseline` now runs the same check for every
change rows can settle and refuses otherwise; changes rows cannot settle (an
index, a call site) it still accepts. With `--allow-schema-drift` as well,
the run ships but the baseline advances only if the rows confirm it.
Codegen marks a migration whose `up`
returns its document unchanged as `identity`, and such a migration covers
nothing. `DriftChange` gains the `field` it concerns, `SchemaDriftDecision`
the `uncovered` changes, and `CodegenResult` the parsed `schemaTables`.
* **cli:** `lunora prepare --update-schema-baseline` refuses a change only
stored rows can confirm (it reads no deployment) and points at `lunora deploy`.
`lunora deploy --update-schema-baseline` refuses while a stored row does not
fit or the rows cannot be read. An identity `defineMigration` no longer covers
a breaking change. `runSchemaDriftGate` is async. `@lunora/wire` moves to the
CLI's runtime dependencies.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* chore(api): record import modes and the row-checked drift gate

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(cli): take drift-gate row evidence only from the deploy target

The stored-row check read whatever `--migrate-url` or the link named, so a
local dev worker, or another environment's worker whose rows happened to
fit, could clear a tightening that then shipped to a production whose rows
do not. The URL now has to be the deployment this run ships to: a local or
private address is refused, a URL other than the one linked for this `--env`
is refused, and a `*.workers.dev` URL must carry the Worker name Wrangler
deploys for the `--env`. A refused URL keeps the gate blocked and the
message names it and why.

The scaffolded production CI job now runs `lunora deploy --migrate-url` with
LUNORA_DEPLOY_URL and LUNORA_ADMIN_TOKEN from the provider's secrets, so the
row check can run there, and drops the preceding `lunora prepare`, which
blocked before the deploy could check (deploy runs the same gates).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* refactor(cli): share the overwrite predicate and drop row-check casts

Move `overwrites` into import-plan so reportPlan and planDestroysRows use it
instead of spelling the same mode check twice more. isRowCheckable is now a
type guard, so planCheck no longer casts table/field, and the unused
StoredRowFailure type export is gone.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* docs(cli): drop --preview from the deploy synopsis and skill

The deploy synopsis and the deploy skill still listed `--preview`, which the CLI now refuses, and
the environments page promised per-pull-request isolation the scaffolded pipeline does not do.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(cli): tie the row-check target to its path, env and routes

The drift gate's row source was compared with the link by origin only, ignored a link recorded for
another env, and took any custom domain on trust. Two paths on one host can be two Workers, so the
path now counts; a URL linked to another env is refused; and a custom domain must match a
`route`/`routes` pattern the deploying env declares in the Wrangler config, and is refused when it
matches another env's route. A project with no routes at all still has nothing to compare with.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(cli): check record keys in the stored-row check

The row check validated a changed `v.record()` field's values but never its keys, so tightening the
key validator passed rows whose keys the new schema rejects. Keys are now checked against `keyType`
and reported as `[*]`, never by name.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(cli): keep stored text out of export read errors

The export reader's errors quoted the HTTP error body, a slice of a non-row line and, through
`JSON.parse`, a fragment of a malformed line. The drift gate prints those messages, so stored values
could reach CI logs. They now name only the status, line number and line length.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(runtime): honour delete import rows only under ?deletes=true

The admin import endpoint treated any line carrying `op: "delete"` as a hard delete, and the CLI
forwards file lines unchanged, so a change-feed dump imported under the default append mode could
remove stored rows with no plan and no prompt. A delete row now counts only on a request that sets
`?deletes=true`, which only the `--mode replace` prune sends; anywhere else it is a BAD_ROW.
* **cli:** an admin import that sends `op: "delete"` rows must add `?deletes=true`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(shard-engine): prune import deletes without onDelete actions

An import's delete row went through the full ORM delete, so `--mode replace` with a partial file
cascaded or nulled holder rows in tables the file never names, and a global row with shardBy holders
failed outright. The writer's delete takes `skipOnDelete`, which both import planes now pass: the
row goes, triggers still fire, and no other row changes. The docs say a holder outside the file
keeps its reference.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* chore(api): record the import delete option

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(cli): hold the replace prune behind --verify and fresh file rows

The prune ran before `--verify`'s parity and storage checks, so a run those checks fail could still
delete the planned rows. They now run first and block the prune. The write pass also indexes the
rows it sends, and the prune skips any planned deletion the file now carries, so a file that changed
between the passes never loses its newer row.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(shard-engine): refuse unknown import ops and failed delete probes

The direct shard import RPC dropped an `op` other than "delete", so a misspelt delete was inserted
as a document; it is now kept and refused as a BAD_ROW. A delete row whose ownership probe threw
counted as already absent, so a replace prune could report a clean run over a row it never removed;
the probe failure is now the row's error.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(cli): check geoPoint ranges and refuse unknown kinds in the row check

A stored geoPoint passed with any finite lat and lng, though `v.geoPoint()` limits them to ±90 and
±180. A validator kind the checker has no rule for now makes the check inconclusive at planning,
instead of failing every row it reads.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(cli): resolve the row-check URL like the deploy and refuse mapped IPv6

The row check read `--migrate-url` raw, so an empty value was refused as a URL and the link for the
`--env` never stood in for a missing one. It now resolves the URL the way the deploy's migrate step
does. An IPv4-mapped IPv6 host (`[::ffff:127.0.0.1]`) is checked as the IPv4 address it carries, so
a loopback or private address in that form is refused.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(codegen): see an identity migration through wrapping parentheses

`up: ((doc) => doc)` was not recognised as an identity, so the scaffold-style empty migration could
still cover its table in the drift gate. The initializer is unwrapped before the check.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* docs(cli): say a replace prune still fires delete triggers

The prune skips `onDelete` actions, not triggers, and import inserts fire theirs too. The docs and
the writer option's comment claimed no other row could change; they now say a trigger still runs.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* docs(cli): tell restores to stop writes to the target

`require-empty` and `replace` act on a read of the target taken before the write, so a row
written in between can slip past either. The docs now say to stop writes while a restore runs.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* perf(cli): skip the upsert plan read under --yes

An upsert read every stored row of the file's tables only to count `_id` matches for its prompt, so
`--mode upsert --yes` (and `migrate … --replace`) paid a full export, which can exceed the export
route's per-shard memory on a large table. With `--yes` and no `--dry-run` it now plans nothing.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(cli): pass --format to the import a backup restore runs

`backup restore` called the import without its output format, so the import's json guard never
fired: a `--format json` restore on a TTY that needed confirmation drew the prompt on the stdout the
json summary owns. It now refuses there and asks for `--yes`, like `lunora import`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(cli): accept an unlisted custom domain only when no env has routes

An env without routes of its own accepted any custom domain as the row-check target even when other
envs declared routes. Only a project that declares no routes anywhere now takes a custom domain
as given, as the docs say.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(cli): dry-run a replace's deletes before writing anything

The worker probe only checked that deletes are reported, not that every planned delete is taken. A
worker whose `.global()` importer cannot delete passed it, the shard deletes landed and the prune
stopped at the first global batch on every re-run. The planned deletes now go through a dry run
first, and a refusal stops the import before any row is written.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(codegen): mark a v.object whose shape could not be read

An unresolved v.object(expr) (built at runtime, a cyclic or unreadable
spread, or no argument) parsed to an empty shape, which the stored-row
check treated as a real empty object. An old `{}` value then passed the
drift gate although the runtime shape requires properties.

Add `unresolvedShape` to the validator IR and make the row check report
such a field as inconclusive instead of validating it.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(cli): reject an export that ends inside a row

The export reader delivered whatever text remained at end of stream as a
final row. The runtime newline-terminates every row, so a parseable
remainder is a response cut off mid-row, yet the row check or import
plan treated the export as complete. Throw instead.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(shard-engine): require the deletes opt-in on the shard import RPC

The `?deletes=true` opt-in was enforced only by the runtime NDJSON
parser. A direct `__lunora_admin__:importShard` call (the batch path
Studio uses) hard-deleted any row tagged `op: "delete"` without it.

Carry a `deletes` flag from the import request through the fan-out to
the shard, and refuse delete rows as BAD_ROW, checked or not, unless it
is set.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* docs(cli): stop saying deploy --preview runs the drift gate

The deploy skill still described `lunora deploy --preview` as running
the schema-drift gate, but the flag is refused. A non-live version can
only come from `wrangler versions upload`, which skips the gate.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* chore(api): record the string-typed import row op

ImportRow.op widened to string so a misspelt op is refused rather than
read as an insert; the snapshot still pinned the literal "delete".

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(cli): never trust a workers.dev row-check target on its name

A *.workers.dev host passed the row-check target test when its first label
matched the Worker name, but the account subdomain after it cannot be read
from the config, so a same-named Worker in another account passed and was
sent the admin bearer. Such a target is now accepted only when the project
link for the deploy's env names it; otherwise the check is inconclusive
and the message says how to link or confirm the drift.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* feat(cli)!: end every export with a row-count marker

A response or file cut on a row boundary is still valid NDJSON that reads
as a smaller export, so a short export passed as complete to the drift
gate, the import plan and a restore.

Every export now ends with `{"end":true,"rows":N}`. The runtime export and
the scheduled backup write it; `lunora export`, the row reads, `lunora
import` of an NDJSON file and Studio's shard import refuse a stream with no
marker, a count that differs from the rows read, or anything after it,
before any row is written. The runtime import endpoint applies the same
check when a body carries a marker. `lunora seed` and Studio's export write
it too.
* **cli:** NDJSON files without the end marker (older exports and
backups, hand-written files) no longer import until a marker line is added.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* docs(cli): say a replace import needs writes stopped, and why

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(sql-store): prune global rows on a replace import

prepareRow called deleteOneRow with a writer, dialect and args it does not
have, and returned its promise as a prepared row. Every delete row for a
.global() table on D1 or Hyperdrive threw a ReferenceError, so a replace
restore could not prune them.

Prepare a delete as its own entry and apply it in the import loop, where
the writer is in scope, so it is counted as deleted and a dry run writes
nothing.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(cli): count a repeated _id in the import plan as an overwrite

The plan counted every source row but deduplicated source ids, so each
repeat of an _id raised the add count and lowered the overwrite count,
although the importer inserts the first copy and overwrites it with the
next. Track repeats per table and count them as overwrites.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(cli): let rows confirm a bigint literal field

A v.literal(1n) source text stayed the string "1n", which never equals a
stored bigint, so every row of a changed bigint literal field was listed
as a failure and the gate stayed blocked. Read it as a bigint.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* docs(cli): say what the scaffolded CI gate can and cannot read

.lunora/ is not committed, so CI has no project link and a *.workers.dev
target is not read there. Say so in the scaffolded pipelines and the
docs, add the end-marker rewrite step to the migration skill, and cover
that a compatible change passes a dry-run with no URL or token.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* test(runtime): expect the export end marker in the workerd backup test

The scheduled backup now ends its NDJSON with the end marker readers use to tell a complete export
from a truncated one, so the R2 object holds the two rows and then {"end":true,"rows":2}. Assert
the marker instead of a two-line file.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(cli): keep GitLab production secrets out of merge-request pipelines

The scaffold asked for masked variables only, so a merge-request pipeline,
which runs the project's own code, could read the admin token. Ask for
Masked and Protected variables scoped to the production environment, have
the deploy job declare environment: production, and pin that the check job
references none of them.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* docs(cli): say how to make a pre-marker export importable

A file without an end marker is refused with a message saying it predates
the marker (or was cut short) and how to append one after checking it is
complete; the backups page and the alpha migration guide say the same.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* feat(studio): offer the import modes, plan and prune in the import panel

Studio only sent onConflict, so replace and require-empty and the prune of
rows the file lacks were CLI-only. Add the same four modes for the shard,
a plan that writes nothing, and the replace prune through the shard RPC:
the deletes are checked first, sent with deletes: true, and run only after
every file row is written.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* chore(studio): record the import modes in the api snapshot

The import result gains an optional `deleted` count and the import panel its mode, plan and
delete messages.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(cli): make replace refuse what it cannot do safely

The delete check ignored shards it could not reach, so a replace wrote the file
and pruned only the reachable shards. Rows with no _id were written under new
ids on every run while the prune deleted the previous run's copies, so replace
now refuses them. The overwrite confirmation counted a file repeating its own
_id as an overwrite of stored rows, a dry run kept every planned delete in
memory, and the plan took a bare JSON.parse of its own line.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(cli): carry the restore plan in backup restore's json result

backup restore --dry-run --format json computed the per-table plan in the import
leg and then dropped it. Put it in the result document.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(cli): read NULL in a removed global column as unset

A .global() column that was never set is stored and exported as SQL NULL, so
dropping it listed every row as still holding it and kept the deploy blocked.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(cli): tie the row-check target to its route path and the current config

Routes on one host that differ only by path (example.com/prod/* and
example.com/staging/*) were one route, so another env's URL passed. A project
link also vouched for its URL without being held against the Worker name and
routes Wrangler deploys now. Compare the path, and check a linked URL against
the current config.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(runtime): count the end marker against the scheduled backup cap

A snapshot whose rows ended within a marker's length of the cap was stored over
it. Check the size again after the marker, before anything is written.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(studio): report a failed prune as one, and keep the plan and labels honest

A delete failing after every file row was sent showed the file-row resume text,
which points at a line already sent. Say the file is written and the prune
failed. Drop a shown plan when the file, shard or mode changes, word the upsert
option for what it does, and stop the upsert confirmation mentioning deletes.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* docs(cli): say a worker must be redeployed before the CLI that needs its marker

A worker from before the end marker does not write it, so the new CLI refuses its
export until it is redeployed; the deploy skill also overstated that every
non-live version skipped the drift gate.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(studio): assert the upsert option exists, format the import, refresh ai knowledge

The upsert wording test compared an element to `true`, so it could never pass; it now checks the
element it found. `admin-export-import.ts` gets its Prettier formatting, and the generated
`shared/ai-knowledge-data.ts` is rebuilt from the current docs.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(cli): compare hosts in one spelling and hold a linked domain to its routes

A hostname with a trailing dot (app.acme.workers.dev., localhost.) is the same host
in DNS but missed every suffix and equality test, so an unlinked workers.dev
target or a local address passed as a custom domain. Canonicalise the host once
before any comparison. A linked custom domain is now also checked against the
routes the current env deploys, so a link kept after a route moved cannot vouch
for the old URL.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(cli): treat a v.literal it cannot evaluate as uncheckable

A literal whose source is a constant, an expression, a template with a
substitution or a numeric form like 1_000 was compared as raw text, failing
every row or passing a row that spelt the source. Resolve plain literals and
report the rest as inconclusive.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(cli): validate the plan's parsed line without casts, pin the mixed-decision block

Read the wire row through a plain-object guard instead of a cast, and pin that
conforming rows never clear a decision that also holds a change rows cannot
decide unless --update-schema-baseline is passed.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* test(d1): assert the delete test removes the row, add workerd coverage for replace pruning

The dry-run delete test now checks the real run removes the row. A workerd test
drives a replace restore on real D1: overwrite, then a checked, counted and
repeatable prune.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* feat(cli)!: remove --update-schema-baseline, settle its two cases in the gate

The flag accepted a new baseline on the operator's word, including changes no
stored row could confirm. The two cases it existed for are now handled by the
gate itself:

- A dropped index (unique or not), or an index reshaped without becoming
  unique, is safe: it cannot invalidate a stored row. The baseline advances
  with the deploy.
- A new unique index, an index that becomes unique, or a field that becomes
  unique is verified against the table's stored rows. The deploy is refused,
  naming the repeating rows by _id and never printing a value, while any
  value repeats or the rows cannot be read. NULLs never repeat and a
  .shardBy() table is compared per shard.

--allow-schema-drift remains the one-run override: it checks nothing and
leaves the baseline unchanged. `lunora prepare` reads no deployment, so for
a change only stored rows can confirm it refuses and points at `lunora
deploy`. An unreadable baseline now says to fix or delete it. The codegen
`updateSchemaBaseline` option and the dead gate paths are gone.
* **cli:** `lunora deploy` and `lunora prepare` no longer accept
--update-schema-baseline (it is an unknown-option error), and
CodegenOptions.updateSchemaBaseline is removed. DriftChange gains an
optional `uniqueOn`; a removed index is now a safe change.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* feat(cli)!: classify schema drift by what it can do to stored data

Nothing the gate cannot verify is left needing a baseline reset. Changes that
cannot make a stored row invalid no longer block, and warn instead:

- a dropped table (its rows are left in place), a dropped relation, a TTL
  added, moved or shortened (with the count of rows the next sweep deletes
  when the deployed worker can be read) and .commitOrdered() turned off;
- a dropped index, which is refused only while a function still names it
  through withIndex (codegen now returns every withIndex read), with the
  function named.

A shard-mode flip, a table turned .memory() and a jurisdiction change still
block, because they move or empty data, and now clear once a new migration
accompanies them; the message shows an export/import example. A migration
whose up is a named identity function is treated as the no-op it is, and one
that cannot be resolved as a real transform.
* **cli:** DriftChange gains warning, expiry and index; CodegenResult
gains indexReferences; the removed table, relation, TTL and commit-ordering
changes are safe instead of breaking.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(cli): key unique constraints as SQLite does, and accept an absent v.any()

A unique key now treats true and 1 as one value, as SQLite's index does, and is
a JSON typed tuple so no value can imitate a separator. A required v.any()
field no longer fails every row that lacks it, as the runtime accepts it.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(cli): pick the most specific route when tying a target to its env

Cover all of fe80::/10, not inherit the top level's routes into an env that
declares an empty list, tell the top level from env.production, choose the
most specific route a URL matches instead of any other env's, and compare
paths before another env's link refuses a URL.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(cli): confirm an overwrite only when a stored row is matched

Count the stored rows an _id of the file matches separately from repeats within
the file, and ask for confirmation on that count.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(sql-store): report a delete whose companion write failed as landed

A hard delete removes the row before its companion and after-delete trigger
writes run. A failure there is now marked post-commit, so the import says the
row was deleted instead of reporting a plain failure.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(studio): reject keyless rows in replace, drop stale plans, split the card

Replace refuses rows with no _id, a plan that settles after the mode, shard,
file or CSV table changed is not shown, and the import half of the panel is its
own component with the failure reporting in a helper.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* feat(server)!: clear data-moving drift only for a migration that names it

A shard-mode flip, a table turned .memory() and a jurisdiction change moved
or emptied data, and any new migration on the table (or, for a jurisdiction
change, any migration at all) cleared them. An unrelated migration no longer
does.

defineMigration takes a typed `covers` declaration, read statically by
codegen: `{ table, shardMode }`, `{ table, memory: true }` or
`{ jurisdiction }`. The gate clears such a change only when some new
migration's `covers` matches it exactly (the mode a table moves to, or the
jurisdiction the schema moves to, `none` when removed). Where a table is
involved the migration must also iterate it with an `up` that rewrites rows;
a jurisdiction change has no table, so `covers` alone is the acknowledgement.
A missing, different or unreadable `covers` keeps the block, and the message
names what to declare, with an example.
* **cli:** a shard-mode flip, .memory() and a jurisdiction change are no
longer cleared by a migration that does not declare `covers`. DriftChange
gains `coverage`; MigrationIR gains `covers`; MigrationDefinition gains
`covers`.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(cli): refuse 0/8, 100.64/10 and 198.18/15, and keep a wildcard route off its apex

A mapped 0.0.0.0, a carrier-grade NAT address or the benchmarking range passed the
target check and so received the admin bearer. They are private now. A route for
*.x.com matched x.com itself, but Cloudflare matches subdomains only, so the apex
could be classed as this env's route.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* feat(server)!: block a new or shorter TTL until a migration declares it

A new, moved or shorter TTL deletes the rows already past the cutoff on the next
sweep, which a warning let through. It now blocks like a shard-mode flip: a new
migration clears it by declaring covers: { table, ttl: { field, after } } and
rewriting rows on that table. The blocked message counts the stored rows the sweep
would delete when lunora deploy can read the worker, and says so when it cannot.
A longer or removed TTL keeps every row and only warns.

Turning .commitOrdered() on is backfilled by a migration that returns each row
unchanged, because rewriting stamps the sequence, so the identity placeholder is no
longer called a no-op for it.
* **cli:** a TTL added, moved or shortened blocks until a migration declares
it in covers. MigrationCovers gains ttl; DriftCoverage gains ttl; DriftChange gains
identityRewrites.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* chore(lunora): update the api snapshot for MigrationCovers

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

### Features

* **cli:** row-checked drift gate, import modes, refuse shared-state previews ([#1399](https://github.com/anolilab/lunora/issues/1399)) ([958c9c7](https://github.com/anolilab/lunora/commit/958c9c7735d1cb79e42c78ca4c21a40cfface288))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.179
* **@lunora/do:** upgraded to 1.0.0-alpha.272

## @lunora/sql-store [1.0.0-alpha.226](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.225...@lunora/sql-store@1.0.0-alpha.226) (2026-10-31)

### Features

* **sql-store:** atomic .global() writes, statement deadlines, fewer round trips ([#1395](https://github.com/anolilab/lunora/issues/1395)) ([1d7524c](https://github.com/anolilab/lunora/commit/1d7524c8bc1a2b3b5bec345cfab861c4bd310f68))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.80
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.178
* **@lunora/do:** upgraded to 1.0.0-alpha.271

## @lunora/sql-store [1.0.0-alpha.225](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.224...@lunora/sql-store@1.0.0-alpha.225) (2026-10-30)

### Bug Fixes

* **sql-store:** require the table for global by-id calls ([#1428](https://github.com/anolilab/lunora/issues/1428)) ([5680500](https://github.com/anolilab/lunora/commit/56805003af8612bd8f437cefb9a5cce882e4e008))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.79
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.177
* **@lunora/do:** upgraded to 1.0.0-alpha.269

## @lunora/sql-store [1.0.0-alpha.224](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.223...@lunora/sql-store@1.0.0-alpha.224) (2026-10-30)

### Bug Fixes

* **deps:** require the errors release that defines the duplicate-rows code ([#1429](https://github.com/anolilab/lunora/issues/1429)) ([fe5d405](https://github.com/anolilab/lunora/commit/fe5d40505851942c8734f094ec904b075b96f6d8))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.175
* **@lunora/do:** upgraded to 1.0.0-alpha.267

## @lunora/sql-store [1.0.0-alpha.223](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.222...@lunora/sql-store@1.0.0-alpha.223) (2026-10-30)

### Performance Improvements

* **wire:** skip decodeWire on tagless json text ([#1384](https://github.com/anolilab/lunora/issues/1384)) ([ec9dd3d](https://github.com/anolilab/lunora/commit/ec9dd3de697df597b24cbea981ea25a1a2c8fcea))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.174
* **@lunora/wire:** upgraded to 1.0.0-alpha.5
* **@lunora/do:** upgraded to 1.0.0-alpha.265

## @lunora/sql-store [1.0.0-alpha.221](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.220...@lunora/sql-store@1.0.0-alpha.221) (2026-10-30)

### Performance Improvements

* **sql-store:** batch import id probes, one catalog read per studio page ([#1386](https://github.com/anolilab/lunora/issues/1386)) ([2984272](https://github.com/anolilab/lunora/commit/2984272957df66c2a6b4ef67195b69839daef751))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.172
* **@lunora/do:** upgraded to 1.0.0-alpha.263

## @lunora/sql-store [1.0.0-alpha.220](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.219...@lunora/sql-store@1.0.0-alpha.220) (2026-10-29)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.171
* **@lunora/do:** upgraded to 1.0.0-alpha.262

## @lunora/sql-store [1.0.0-alpha.219](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.218...@lunora/sql-store@1.0.0-alpha.219) (2026-10-29)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.170
* **@lunora/do:** upgraded to 1.0.0-alpha.261

## @lunora/sql-store [1.0.0-alpha.218](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.217...@lunora/sql-store@1.0.0-alpha.218) (2026-10-29)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.169
* **@lunora/do:** upgraded to 1.0.0-alpha.260

## @lunora/sql-store [1.0.0-alpha.217](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.216...@lunora/sql-store@1.0.0-alpha.217) (2026-10-29)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.168
* **@lunora/do:** upgraded to 1.0.0-alpha.259

## @lunora/sql-store [1.0.0-alpha.216](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.215...@lunora/sql-store@1.0.0-alpha.216) (2026-10-29)

### ⚠ BREAKING CHANGES

* **hyperdrive:** Mysql2Like now requires query(text, params) instead of
execute(text, params). A real mysql2/promise connection or pool has both,
so only hand-written doubles need renaming.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(hyperdrive): bind pgvector id lists and metadata as json text

createPgVectorIndex broke on postgres.js, the driver its docs show. With
fetch_types: false (Hyperdrive's recommended setting) postgres.js knows no
array types, so the id array bound to ANY($1::text[]) went over as the
malformed literal "a,b,c" and getByIds/deleteByIds threw. And because
postgres.js types each parameter from the server's Describe, a bare
$n::jsonb parameter had the already-serialised metadata JSON-encoded a
second time: metadata was stored as a string and filters never matched.

Id lists now bind as one JSON text parameter expanded with
jsonb_array_elements_text, and every JSON parameter is cast ::text::jsonb.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(hyperdrive): bind mysql2 array and object params as one value

mysql2's query() interpolates values client-side and expands an array
into a comma list and a plain object into `key = value` pairs, so since
the switch from execute() such a param changed the statement's shape
instead of binding one value. execute()'s binary protocol sent them as
JSON text. fromMysql2 and buildMysqlExec now normalise every param: an
array or object becomes its JSON text, an ArrayBuffer becomes bytes,
scalars, dates and byte views pass through, and undefined throws, as it
did under execute(), instead of silently binding NULL.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* perf(hyperdrive): run postgres.js statements as prepared statements

fromPostgresJs called client.unsafe(text, params), and unsafe defaults to
prepare: false. Cloudflare warns against that under Hyperdrive: its
transaction pooling does not reliably support unnamed statements (queries
can hang or fail), and each one pays a Parse/Describe round trip before
Bind/Execute. The adapter now passes { prepare: true }; a client built
with prepare: false still wins.

Prepared reads are cacheable by Hyperdrive, which is safe for .global()
only because its config now has caching disabled (the deploy and docs
change that requires it). The docs, skills, registry item and the config
remediation build postgres.js with Cloudflare's recommended
{ fetch_types: false, max: 5 }, with the caveat that array params then
need binding as JSON text, and the .global() snippets go through
fromPostgresJs instead of calling sql.unsafe directly.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* docs(hyperdrive): state that mysql needs backslash escapes enabled

Since MySQL statements go over as text, mysql2 escapes string values
client-side and writes a quote as \'. On a server whose sql_mode includes
NO_BACKSLASH_ESCAPES that sequence ends the literal, so a stored string
could break out of it. The mode is off in MySQL's default sql_mode; the
docs, the global setup skill and the adapter JSDoc now mark it
unsupported.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* refactor(hyperdrive): rename Mysql2Execute to Mysql2Client

The mysql2 adapters call query() now, so the execute-based name no longer
describes the type. The snapshot also picks up the multi-line formatting of
PostgresJsLike.unsafe's options.
* **hyperdrive:** the exported `Mysql2Execute` type from `@lunora/hyperdrive/global`
is now `Mysql2Client`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* docs(codegen): pass postgres.js options in hyperdrive examples

The generated hyperdriveGlobal JSDoc and the ctx.sql missing-binding diagnostic
now show postgres(cs, { fetch_types: false, max: 5 }), matching the docs.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(hyperdrive): quote mysql strings so no sql_mode can end the literal

mysql2's query() escapes a quote as \', which closes the literal when the server's
sql_mode has NO_BACKSLASH_ESCAPES and lets a bound string inject SQL. Strings (and
the JSON text of arrays and objects) are now rendered by toMysqlParams with ''
for a quote and \\ for a backslash, which keeps every value inside its literal
under any mode. A hex _utf8mb4 literal was rejected: it takes the charset's
default collation and comparing it with a plain literal fails.

That mode stays unsupported because backslashes come back doubled under it.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* feat(cli): warn when a bound hyperdrive config still caches queries

An app with .global({ backend: "hyperdrive" }) tables needs query caching off, but
deploy only turned it off on configs it created or reused by name. A binding whose
id was set by hand or by an earlier deploy kept caching on silently. With API
credentials present, deploy now reads each such config and warns with the
`wrangler hyperdrive update <id> --caching-disabled` command. It never changes a
config the user picked.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(cli): keep the hyperdrive caching check from blocking a deploy

The cache-status GET for an already-bound config is advisory, but a network
failure or timeout rejected out of provisionHyperdrive and aborted the deploy.
It now logs the same "could not check" warning and carries on.

A schema that exists but can't be read used to leave caching on. Since it may
declare .global({ backend: "hyperdrive" }) tables, configs are now set up with
caching off and the parse error is logged.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* docs(hyperdrive): note how mysql2 reads ? and ?? in query text

mysql2's client-side formatter skips a ? inside a quoted string or comment, but
reads ?? as an identifier placeholder. A real-MySQL test pins the literal case.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(hyperdrive): bind a mysql string to ?? as its identifier again

mysql2's ?? escaper reads String(value) and never toSqlString, so the quoted-
literal wrapper toMysqlParams returns for strings came out as `[object Object]`.
The wrapper now also has toString returning the raw text.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* test(hyperdrive): pin multi-command postgres.js statements without params

postgres.js sends a statement with no params over the simple protocol even with
prepare: true, so semicolon-separated commands keep working.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(sql-store): cast search token rows ::text::json on postgres

postgres.js types a bare $n::json parameter from the server and JSON-encodes the
already-serialised token rows again, so json_to_recordset got a scalar and every
search-indexed .global() write through fromPostgresJs failed. A postgres.js wire
test inserts and searches such a table.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(cli): skip the hyperdrive caching check on a dry run

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

### Bug Fixes

* **hyperdrive:** safe caching, mysql text protocol, prepared postgres.js ([#1394](https://github.com/anolilab/lunora/issues/1394)) ([ad59bcf](https://github.com/anolilab/lunora/commit/ad59bcf85763e3ee9853c101fa377d00b9d0c63f))

## @lunora/sql-store [1.0.0-alpha.215](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.214...@lunora/sql-store@1.0.0-alpha.215) (2026-10-28)

### ⚠ BREAKING CHANGES

* **hyperdrive:** `runMigrateToHyperdriveCommand` is now `runMigrateBackendCommand`
and requires a `direction`.
* **hyperdrive:** ImportShardResult and the global ImportResult gain a required
`replaced` count; `streamingImport` takes an `onConflict` argument.
* **storage,search-core:** countSearchTokens takes (document, index) instead of
(text, analyzer).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

### Features

* **hyperdrive:** wire the admin global plane, add replace imports and migrate hyperdrive-to-d1 ([#1360](https://github.com/anolilab/lunora/issues/1360)) ([f25b400](https://github.com/anolilab/lunora/commit/f25b400a13fbf76d19e5e587f4d20f00242a7ece)), closes [#1274](https://github.com/anolilab/lunora/issues/1274)

### Performance Improvements

* **storage,search-core:** signing key reuse, parallel chunk reads, linear dedup ([#1376](https://github.com/anolilab/lunora/issues/1376)) ([ececf5e](https://github.com/anolilab/lunora/commit/ececf5e579b8e142c88033c0dd3d86ea522a5376))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.167
* **@lunora/do:** upgraded to 1.0.0-alpha.256

## @lunora/sql-store [1.0.0-alpha.214](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.213...@lunora/sql-store@1.0.0-alpha.214) (2026-10-27)

### Performance Improvements

* **sql-store:** cut per-request rebuilds, pinned-write probes and cdc log scans ([#1362](https://github.com/anolilab/lunora/issues/1362)) ([4d44ab4](https://github.com/anolilab/lunora/commit/4d44ab4d1d27d77c1f4521fefc9722b540b948b9)), closes [#1372](https://github.com/anolilab/lunora/issues/1372) [#1367](https://github.com/anolilab/lunora/issues/1367)

### Miscellaneous Chores

* **deps:** link @lunora/wire from the workspace again ([#1379](https://github.com/anolilab/lunora/issues/1379)) ([2de853f](https://github.com/anolilab/lunora/commit/2de853f620e92153da77c2fda4419c7355b92c42))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.165
* **@lunora/do:** upgraded to 1.0.0-alpha.254

## @lunora/sql-store [1.0.0-alpha.213](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.212...@lunora/sql-store@1.0.0-alpha.213) (2026-10-27)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.73
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.164
* **@lunora/do:** upgraded to 1.0.0-alpha.253

## @lunora/sql-store [1.0.0-alpha.212](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.211...@lunora/sql-store@1.0.0-alpha.212) (2026-10-26)

### Features

* **server:** require the table for ctx.db by-id reads and writes ([#1344](https://github.com/anolilab/lunora/issues/1344)) ([97244c5](https://github.com/anolilab/lunora/commit/97244c5eae27fb0c9ab19a71e7e0b50b02b13782))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.163
* **@lunora/do:** upgraded to 1.0.0-alpha.251

## @lunora/sql-store [1.0.0-alpha.211](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.210...@lunora/sql-store@1.0.0-alpha.211) (2026-10-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.72
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.162
* **@lunora/do:** upgraded to 1.0.0-alpha.250

## @lunora/sql-store [1.0.0-alpha.210](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.209...@lunora/sql-store@1.0.0-alpha.210) (2026-10-26)

### Features

* **server:** require the table in ctx.db.get(table, id) ([#1342](https://github.com/anolilab/lunora/issues/1342)) ([92cca06](https://github.com/anolilab/lunora/commit/92cca0604d33fc93db2ad49530572e8b99508f3b))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.161
* **@lunora/do:** upgraded to 1.0.0-alpha.249

## @lunora/sql-store [1.0.0-alpha.209](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.208...@lunora/sql-store@1.0.0-alpha.209) (2026-10-26)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.160
* **@lunora/do:** upgraded to 1.0.0-alpha.248

## @lunora/sql-store [1.0.0-alpha.208](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.207...@lunora/sql-store@1.0.0-alpha.208) (2026-10-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.71
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.159
* **@lunora/do:** upgraded to 1.0.0-alpha.247

## @lunora/sql-store [1.0.0-alpha.207](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.206...@lunora/sql-store@1.0.0-alpha.207) (2026-10-25)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.158
* **@lunora/do:** upgraded to 1.0.0-alpha.246

## @lunora/sql-store [1.0.0-alpha.206](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.205...@lunora/sql-store@1.0.0-alpha.206) (2026-10-25)

### Bug Fixes

* bug, security and perf fixes from the 2026-10-19 audit ([#1272](https://github.com/anolilab/lunora/issues/1272)) ([7f9d455](https://github.com/anolilab/lunora/commit/7f9d455405fc23686ee253a404b7e231dc5bb702))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.70
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.157
* **@lunora/do:** upgraded to 1.0.0-alpha.244

## @lunora/sql-store [1.0.0-alpha.205](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.204...@lunora/sql-store@1.0.0-alpha.205) (2026-10-24)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.69
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.156
* **@lunora/do:** upgraded to 1.0.0-alpha.243

## @lunora/sql-store [1.0.0-alpha.204](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.203...@lunora/sql-store@1.0.0-alpha.204) (2026-10-23)

### Bug Fixes

* **sql-store:** probe only the pinned table on a by-id get ([#1313](https://github.com/anolilab/lunora/issues/1313)) ([4c98434](https://github.com/anolilab/lunora/commit/4c98434b8aa19fe9fbe39b6efbc6f5dfaa59ae93))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.155
* **@lunora/do:** upgraded to 1.0.0-alpha.242

## @lunora/sql-store [1.0.0-alpha.203](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.202...@lunora/sql-store@1.0.0-alpha.203) (2026-10-22)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.154
* **@lunora/do:** upgraded to 1.0.0-alpha.241

## @lunora/sql-store [1.0.0-alpha.202](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.201...@lunora/sql-store@1.0.0-alpha.202) (2026-10-22)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.153
* **@lunora/do:** upgraded to 1.0.0-alpha.240

## @lunora/sql-store [1.0.0-alpha.201](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.200...@lunora/sql-store@1.0.0-alpha.201) (2026-10-22)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.152
* **@lunora/do:** upgraded to 1.0.0-alpha.239

## @lunora/sql-store [1.0.0-alpha.200](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.199...@lunora/sql-store@1.0.0-alpha.200) (2026-10-22)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.151
* **@lunora/do:** upgraded to 1.0.0-alpha.238
* **drizzle-orm:** ^0.45.3 → 1.0.0-rc.5

## @lunora/sql-store [1.0.0-alpha.199](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.198...@lunora/sql-store@1.0.0-alpha.199) (2026-10-20)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.68
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.150
* **@lunora/do:** upgraded to 1.0.0-alpha.237

## @lunora/sql-store [1.0.0-alpha.198](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.197...@lunora/sql-store@1.0.0-alpha.198) (2026-10-20)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.149
* **@lunora/do:** upgraded to 1.0.0-alpha.236

## @lunora/sql-store [1.0.0-alpha.197](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.196...@lunora/sql-store@1.0.0-alpha.197) (2026-10-20)

### Bug Fixes

* **shard-engine:** correct unique-index, rank, FK and parsed-write handling ([#1264](https://github.com/anolilab/lunora/issues/1264)) ([067708e](https://github.com/anolilab/lunora/commit/067708e4c8f823a363d77809a77d4386041efdfc))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.148
* **@lunora/wire:** upgraded to 1.0.0-alpha.2
* **@lunora/do:** upgraded to 1.0.0-alpha.235

## @lunora/sql-store [1.0.0-alpha.196](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.195...@lunora/sql-store@1.0.0-alpha.196) (2026-10-20)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.67
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.147
* **@lunora/do:** upgraded to 1.0.0-alpha.234

## @lunora/sql-store [1.0.0-alpha.195](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.194...@lunora/sql-store@1.0.0-alpha.195) (2026-10-20)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.66
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.146
* **@lunora/do:** upgraded to 1.0.0-alpha.233

## @lunora/sql-store [1.0.0-alpha.194](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.193...@lunora/sql-store@1.0.0-alpha.194) (2026-10-19)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.65
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.145
* **@lunora/do:** upgraded to 1.0.0-alpha.232

## @lunora/sql-store [1.0.0-alpha.193](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.192...@lunora/sql-store@1.0.0-alpha.193) (2026-10-19)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.64
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.144
* **@lunora/do:** upgraded to 1.0.0-alpha.231

## @lunora/sql-store [1.0.0-alpha.192](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.191...@lunora/sql-store@1.0.0-alpha.192) (2026-10-19)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.63
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.143
* **@lunora/do:** upgraded to 1.0.0-alpha.230

## @lunora/sql-store [1.0.0-alpha.191](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.190...@lunora/sql-store@1.0.0-alpha.191) (2026-10-18)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.141
* **@lunora/do:** upgraded to 1.0.0-alpha.228

## @lunora/sql-store [1.0.0-alpha.190](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.189...@lunora/sql-store@1.0.0-alpha.190) (2026-10-18)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.62
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.140
* **@lunora/do:** upgraded to 1.0.0-alpha.227

## @lunora/sql-store [1.0.0-alpha.189](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.188...@lunora/sql-store@1.0.0-alpha.189) (2026-10-18)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.61
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.139
* **@lunora/do:** upgraded to 1.0.0-alpha.226

## @lunora/sql-store [1.0.0-alpha.188](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.187...@lunora/sql-store@1.0.0-alpha.188) (2026-10-18)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.60
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.138
* **@lunora/do:** upgraded to 1.0.0-alpha.225

## @lunora/sql-store [1.0.0-alpha.187](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.186...@lunora/sql-store@1.0.0-alpha.187) (2026-10-18)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.137
* **@lunora/do:** upgraded to 1.0.0-alpha.224

## @lunora/sql-store [1.0.0-alpha.186](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.185...@lunora/sql-store@1.0.0-alpha.186) (2026-10-18)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.59
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.135
* **@lunora/do:** upgraded to 1.0.0-alpha.221

## @lunora/sql-store [1.0.0-alpha.185](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.184...@lunora/sql-store@1.0.0-alpha.185) (2026-10-17)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.58
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.134
* **@lunora/do:** upgraded to 1.0.0-alpha.220

## @lunora/sql-store [1.0.0-alpha.184](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.183...@lunora/sql-store@1.0.0-alpha.184) (2026-10-17)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.133
* **@lunora/do:** upgraded to 1.0.0-alpha.219

## @lunora/sql-store [1.0.0-alpha.183](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.182...@lunora/sql-store@1.0.0-alpha.183) (2026-10-15)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.131
* **@lunora/do:** upgraded to 1.0.0-alpha.217

## @lunora/sql-store [1.0.0-alpha.182](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.181...@lunora/sql-store@1.0.0-alpha.182) (2026-10-15)

### Performance Improvements

* **wire:** publish the wire codec once instead of inlining it into every package ([#1198](https://github.com/anolilab/lunora/issues/1198)) ([7020e2c](https://github.com/anolilab/lunora/commit/7020e2cec53c3e5c0f28ab8e569b33ee0ae3a55b))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.56
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.130
* **@lunora/wire:** upgraded to 1.0.0-alpha.1
* **@lunora/do:** upgraded to 1.0.0-alpha.216

## @lunora/sql-store [1.0.0-alpha.181](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.180...@lunora/sql-store@1.0.0-alpha.181) (2026-10-15)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.129
* **@lunora/do:** upgraded to 1.0.0-alpha.215

## @lunora/sql-store [1.0.0-alpha.180](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.179...@lunora/sql-store@1.0.0-alpha.180) (2026-10-15)

### ⚠ BREAKING CHANGES

* **sql-store:** SqlDialect requires a `render(query)` member; custom dialects must supply it.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* ci(codspeed): give the benchmark job a 60-minute budget

The full bench suite under CodSpeed instrumentation took 25-29 minutes on alpha before any
new bench landed, and a PR touching a low-level package runs the full suite through
`vis affected`. Runs were being cancelled at the 30-minute job timeout on PRs that added
nothing slow.

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>

### Performance Improvements

* **sql-store:** render through the dialect object so a shard bundles only sqlite-core ([#1176](https://github.com/anolilab/lunora/issues/1176)) ([8942c32](https://github.com/anolilab/lunora/commit/8942c32559f2b69fbd016281b310c9d6bbc66f20))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.55
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.128
* **@lunora/do:** upgraded to 1.0.0-alpha.213

## @lunora/sql-store [1.0.0-alpha.179](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.178...@lunora/sql-store@1.0.0-alpha.179) (2026-10-14)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.127
* **@lunora/do:** upgraded to 1.0.0-alpha.211

## @lunora/sql-store [1.0.0-alpha.178](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.177...@lunora/sql-store@1.0.0-alpha.178) (2026-10-14)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.126
* **@lunora/do:** upgraded to 1.0.0-alpha.210

## @lunora/sql-store [1.0.0-alpha.177](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.176...@lunora/sql-store@1.0.0-alpha.177) (2026-10-14)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.125
* **@lunora/do:** upgraded to 1.0.0-alpha.209

## @lunora/sql-store [1.0.0-alpha.176](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.175...@lunora/sql-store@1.0.0-alpha.176) (2026-10-14)

### Performance Improvements

* **sql-store:** provision .global() tables in a few batches ([#1149](https://github.com/anolilab/lunora/issues/1149)) ([ccfe208](https://github.com/anolilab/lunora/commit/ccfe208bd5a9dc59928da8ea2e83b754e642493a))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.208

## @lunora/sql-store [1.0.0-alpha.175](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.174...@lunora/sql-store@1.0.0-alpha.175) (2026-10-14)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.54
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.124
* **@lunora/do:** upgraded to 1.0.0-alpha.207

## @lunora/sql-store [1.0.0-alpha.174](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.173...@lunora/sql-store@1.0.0-alpha.174) (2026-10-13)

### ⚠ BREAKING CHANGES

* **server:** a field name containing a dot now descends into an object column instead of
addressing a literal key with that name.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* feat(server): add table .timestamps() for last-change tracking

Adds `defineTable(...).timestamps({ field? })`, which injects an epoch-millisecond column
(default `updatedAt`) that is stamped on insert and restamped on every update (any patch or
replace, including soft delete and restore) unless the write sets it. It is shorthand for
`v.timestamp().defaultNow().$onUpdateFn(() => Date.now())`. Codegen injects the same column, and
a test pins that the result is identical to declaring it by hand (IR, data model, drizzle schema
and shard output).

A column the author already declares is kept only if it restamps on update; a plain column of
that name, a second `.timestamps()` call, the soft-delete field, and a `field` that is not a
string literal are refused, at runtime and in codegen alike, rather than silently doing nothing
or letting the generated types name a column the runtime never creates.

The return type adds the column to the builder's `Shape`, so a later `.index()` or `.ttl()` can
name it; call `.timestamps()` before them.

Soft delete built its merged row directly and skipped the `$onUpdateFn` recompute, so any
`$onUpdateFn` column went stale on delete. Both the shard and the SQL (D1) engines now run it
there as well.

The generated migration for a `.global()` table now adds a new column as nullable. SQLite
rejects `ADD COLUMN ... NOT NULL` on a table that already has rows and D1 is SQLite, so adding a
required column failed exactly when it mattered; the runtime auto-provisioner already made this
choice. Rows written before the column existed read back without it until their next write.

Not host-backed: this only changes row contents on the existing ctx.db write path, so no
PlatformCapabilities entry is needed.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* feat(server): add explain to describe how a read would run

`ctx.db.<table>.explain(args)` takes the arguments of `findMany` and returns the SQL it compiles
to, the bound parameters, and the database's own plan, one line per step, without running the
read. It answers "does an index serve this filter?" (`SEARCH … USING INDEX by_room` versus
`SCAN`) from the same statement the read would execute, rather than from a lookalike.

Both stores compile the statement through one shared step that `findMany` now also uses, so a plan
cannot describe a different query than the read runs. `explain` subscribes to nothing: a live query
that explains must not become reactive to the table it describes. Relation filters in `where` are
resolved first, which reads the related table. The RLS gate merges the read policy exactly as it
does for `findMany`, and the secure-by-default guard gates it as a table-named read.

Plans come from SQLite's `EXPLAIN QUERY PLAN` on shard tables and D1, and plain `EXPLAIN` on a
Postgres or MySQL `.global()` backend. SQLite, workerd's Durable Object SQLite and a real D1
binding are exercised against the real engine; the Postgres and MySQL path is covered with canned
plan rows only, not a live server.

`explain` becomes a reserved table name, since per-table accessors share a namespace with the
writer's methods. A schema with a table named `explain` must rename it.

The mask gate refuses an `explain` whose filter reaches a masked column, relation predicates
included: resolving one reads the child table and inlines the matching ids into `params`, which
would be the value oracle `findMany` already refuses. `params` also carries RLS-injected values,
so the docs say to keep the output server-side.

Platform mapping: advisory `queryExplain` in PlatformCapabilities, rated native on Cloudflare,
Node and celld. It is carried by no host contract, since it prefixes a statement the engines
already build. Only Cloudflare is verified against its real engines; the Node and celld notes say
what was and was not run.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* feat(server): let orderBy place NULLs first or last

An `orderBy` entry can now be `{ field: { sort: "asc" | "desc", nulls: "first" | "last" } }`
besides the plain direction. Without it, NULLs still sort first ascending and last descending,
and an un-annotated read compiles byte-for-byte as before.

The keyset seek now separates two questions it used to answer with one: which way the value
comparison runs (from the direction) and where the NULL group sorts (from the placement). That
keeps paging correct when a page boundary falls inside the NULL run, for all four direction and
placement combinations. A placement is recorded only on a nullable column and only when it differs
from the default, so a column that never holds NULL never picks up a clause that could cost its
index, and existing cursors keep their meaning.

Each store states the placement its own way: SQLite and D1 add `NULLS FIRST/LAST` when asked,
Postgres always spells it out for nullable keys, and MySQL, which has no such syntax, gets a
leading `(col IS NULL)` sort key.

The object form is validated at runtime, since `orderBy` can arrive as an RPC argument and the
placement ends up in SQL text; it is mapped to fixed literals and anything else is rejected as
VALIDATION_ERROR.

Verified by paging in pages of 2 and 3 over rows with a NULL run and a tie, comparing both the
unpaged and the concatenated paged order with an independently computed reference, on node:sqlite,
workerd's Durable Object SQLite and a real D1 binding. SQLite walks the index for a requested
placement; Postgres and MySQL are covered by the emitted ORDER BY text only, not a live server.

Not host-backed: it only changes the ORDER BY the engines already build, with the same result on
every target, so no PlatformCapabilities entry is needed.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* feat(server): write through a relation with connect, disconnect and set

`insert`, `patch` and `upsert` accept a nested write under a relation's name. For a to-one, `{
author: { connect: userId } }` sets the foreign key from the target and `{ author: { disconnect:
true } }` clears it. For a to-many, `{ posts: { connect: [...], disconnect: [...] } }` points
rows at the parent or releases them, and `{ posts: { set: [...] } }` makes the list complete.

It is composed in the table facade, the way `upsert` is: each target is read with the bound
writer's `get` and each child is written with its `patch`. When the facade is re-bound over the
RLS-wrapped writer, every child write is gated by its own policy, and triggers, validators and
live queries see it as the write it is. Nothing reaches into a store. The engines only publish a
small per-relation descriptor (`relationWrites`, next to `relationEdges`): the key column, the
column it references, whether the key can hold null, and whether both tables share a backend and
shard.

The whole write is one mutation, so a failure partway through rolls back the children already
written. A relation that crosses to a `.global()` table or another shard is refused with
UNPROCESSABLE before anything is written, since a D1 write does not roll back with the Durable
Object and a row on another shard cannot be addressed from this one. `disconnect` and `set` need
a key that can hold null; `v.optional(...)` alone means absent, not null, so they are refused
there rather than writing a null the schema does not describe. A write is capped at 500 rows,
setting a key and its relation together is refused, and `insertMany`, `patchMany` and `replace`
reject a relation write instead of storing it as a column value.

Codegen now emits the foreign-key column into the generated `OneRelation<Target, Field>` type,
so the insert type makes that key optional when the relation supplies it. The type cannot forbid
the key and its relation together or require the key when neither is given; the runtime refuses
the first and the store's own validation catches the second. `relationWrites` becomes a reserved
table name, like the other writer members.

Many-to-many through a join table is not a relation kind yet; plan 489 sets out the design.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* docs(plans): add plan 489 for many-to-many relations through a join table

Nested relation writes stop at one hop because a relation is a single foreign key. This records
the design for a through relation, the open decision between a new relation kind and a write
helper, and the gates for each phase, without implementing it.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(server): validate relation writes first and tighten null placement and explain

Relation writes are now parsed in full before the first row is written, so a malformed or
unsupported request leaves the parent unwritten instead of relying on the mutation's
transaction. An object under a relation name must use connect, disconnect or set; an unknown
operator is a VALIDATION_ERROR rather than a stored column. A relation between `.global()`
tables, or into one, is refused because each write there is its own commit. Children are not
pointed at a parent that has no value for the referenced column, and an upsert whose target
key is supplied by a relation write says so. The to-one and to-many write types are now unions
that reject connect+disconnect and set+connect at compile time, `OneRelation` no longer
defaults its field to `string`, and codegen quotes the foreign-key name. The engine descriptor
field `writable` is renamed `colocated`.

orderBy null placement now treats `v.union(x, v.null())`, `v.any()` and `v.null()` as nullable,
so a requested placement is no longer ignored on them and a `desc` seek no longer drops their
NULL rows. A plain-string direction other than asc/desc is rejected instead of sorting
ascending, and an entry whose value is undefined now throws instead of sorting ascending.

explain: the documentation no longer claims it subscribes to nothing (a relation filter's id
lookup is an ordinary read), the Cloudflare capability note names the Hyperdrive path that is
only checked against canned rows, and a vacuous test is removed.

Plan 489 is brought in line with the plan template.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(server): refuse relation writes through masked keys and test the gaps reviewers named

A relation write copies a value between rows, and the mask middleware reads that value through the
mask. A to-one connect on a masked referenced column, or a masked foreign key, would have stored
the masked form (a null or a hash token) and a disconnect on a masked key would never match. The
mask middleware now marks such a relation refused, and the facade reports it as UNPROCESSABLE.

The server mirror types of explain now return QueryPlan, and static discovery counts a
ctx.db.explain("table") call as a read of that table for the RLS and mask advisors.

New tests: a nested relation write is gated by the child's own update policy; a masked relation is
refused; null placement pages correctly on a real Postgres and a real MySQL (the MySQL half skips
where mysqld cannot be provisioned, as the collation parity suite does).

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* refactor(shard-engine): compose the read predicate in one place

Both compileFindMany functions repeated the same read composition: order
keys, keyset seek, baseWhere AND where, soft-delete scope, relation
predicate resolution, then the seek ANDed in and the limit clamped with
its +1 over-fetch. explain promises the plan it describes is the one
findMany runs, so that order is a contract and needs a single source.

composeReadPredicate in relation-predicates.ts now owns it and is
exported from @lunora/shard-engine. Each dialect keeps only its emit
step (text fragments in shard-engine, drizzle SQL in sql-store). No
behaviour change: the composition order, the cursor decode before the
relation await, and the resolver options are unchanged.

The new export changes the shard-engine public API snapshot.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* refactor(server): require explain on the writer interfaces

explain was optional on DatabaseWriterLike and on the facade, mask and rls writer
interfaces, and each consumer threw an 'unsupported' error when it was missing.
Every real writer implements it (the shard engine, sql-store which backs D1,
node and Hyperdrive, and the generated global stub), so the optionality only
let test fakes skip it.

Make it required, delete the four fallback branches, drop the optional calls
in the tests, give the fake writers an explain, remove the test that asserted
the refusal, and drop the platform doc sentence that described it.
* **server:** a custom writer passed where DatabaseWriterLike or FacadeWriterLike
is expected must now provide explain. The built-in writers already do.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* refactor(sql-store): one ORDER BY term builder for NULL placement

orderTermsFor replaces nullsPlacement and mysqlNullsKey. One switch over
the dialect name builds each key's terms, and the rank-page ORDER BY goes
through it too. The NULLS FIRST/LAST suffix is now exported from
shard-engine as nullsOrderSuffix, so the keyset reader and the store share
one spelling. Generated SQL text is unchanged.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* test(shard-engine): run null placement paging in the conformance suite

The paging case (four placements, pages of three across a NULL run, checked
against an independent reference sort) moves into the engine conformance
suite. That suite runs on the node host and on the Durable Object host under
workerd, so one case now covers both, and the two copies it replaces are
removed.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* test(sql-store): share the NULL placement fixture and the D1 helpers

The NULL placement rows, expected order and paging loop were copied into the
node and D1 suites. They now live in one runtime-neutral helper that both
import. The placement cases move out of the 3k-line ctx-db test into their own
file, and the hostile-placement case goes: normalizeOrderKeys validates
placements and is covered in shard-engine.

The D1 dialect, exec and column helpers copied across five workerd suites move
to workerd/_helpers/d1.ts. The two FTS suites take d1FtsDialect. The node
SQLite harness moves to _helpers/sqlite.ts so the placement file can use it.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* chore(server): regenerate api snapshots for required explain and the shared read composer
* **server:** `explain` is required on the writer interfaces (`DatabaseWriterLike`,
`FacadeWriterLike` and the RLS and mask writer mirrors); a custom writer must implement it.
`@lunora/shard-engine` also exports `composeReadPredicate` and `nullsOrderSuffix`.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(server): hold a declared timestamps column to the contract and run the new MySQL suite in CI

`.timestamps()` kept any declared column that had an `$onUpdateFn`. It now also requires a
`v.timestamp()` with an insert default, so a column that is not epoch milliseconds, or that
nothing stamps on insert, is refused by the runtime builder and by codegen alike. Codegen also
refuses `.timestamps(options)` and `.softDelete(options)` when the options are not an object
literal, instead of silently using the default field name.

The MySQL integration job asserts that its run step names every suite using the MySQL harness;
the null placement paging suite is added to that list and to the run step.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(server): gate relation-only patches by the parent's update policy

A patch that only changed relations wrote no parent row, so the parent's
update policy was never consulted. A caller who could read a parent but
not update it could still attach or release its children, with each child
gated only by its own policy.

The parent is now checked before any child is written, through a new
optional writer method, assertPatchAllowed. The RLS wrapper implements it
by running the update gate with an empty patch, so no row, timestamp,
version, trigger or CDC entry changes. The parent is still read first, so
a missing or unreadable parent is still NOT_FOUND.

Callers see two new outcomes on relation-only patches. A parent the caller
cannot update is refused with FORBIDDEN where it used to succeed. A parent
whose update policy uses a relation predicate is refused with
RELATION_PREDICATE_UNSUPPORTED, as a direct patch of that row already is.

assertPatchAllowed is also a reserved table name, like every
DatabaseWriterLike member, so a table of that name is rejected at codegen.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* feat(sql-store): read and search dotted JSON paths on postgres and mysql

A dotted field path into an object column (where, orderBy, index where, contains) was refused
with NOT_IMPLEMENTED on every .global() backend except SQLite. Postgres now reads it with ->
steps over jsonb and MySQL with JSON_EXTRACT, both guarded so text that is not JSON reads as
NULL, as it does on SQLite. A JSON null leaf reads as NULL. A path value is bound as JSON, so 30
never equals "30" and true never equals 1. A list of path values is sent as one JSON array
parameter, since a literal list past the wire protocol's parameter count matched nothing. The
MySQL NULL-placement term resolves its field the same way as the sort term.

contains runs over the leaf's own text: #>> '{}' on Postgres and JSON_UNQUOTE on MySQL, with
the term taken the same way, as a substring search (strpos, LOCATE) rather than LIKE, so % and _
match themselves. Case follows each engine's column rule: both are case-sensitive, unlike
SQLite's ASCII-insensitive instr. A number leaf is searched by its digits; a boolean leaf is 1
or 0 on SQLite and true or false on Postgres and MySQL; an object or array leaf by its JSON
text, which SQLite and Postgres space differently.

A range over a path whose values mix types returns different rows on SQLite, Postgres and
MySQL, since each engine orders mixed types its own way. That is documented rather than
papered over.

Postgres 16 or later is required, for pg_input_is_valid.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* chore(server): regenerate api snapshots for the writer's assertPatchAllowed
* **server:** a relation-only patch now fails with FORBIDDEN when the caller may not update the
parent row, and `assertPatchAllowed` is a reserved table name.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* feat(sql-store): backfill a required field added to a populated global table

A field added to a `.global()` table is created nullable, because SQLite, D1, Postgres and MySQL
reject `ADD COLUMN ... NOT NULL` on a populated table. The validator still treats the field as
required, so the rows that predate it read NULL and a later patch of one of them failed
validation on a column nobody touched.

When the runtime adds a required column that declares a default (`.default(v)`,
`.defaultNow()`, `.$defaultFn(fn)`), it now writes that default, evaluated once, into every row
that has no value. That includes the `updatedAt` column `.timestamps()` adds. A column that may
hold null needs nothing. A required column with no default has no value to invent: its rows keep
reading NULL and one warning per isolate names the column.

`migrate generate` marks an added required column the same way: the ALTER is followed by a
comment saying rows read NULL and giving the UPDATE to run. The snapshot records no default
value, so that value is left to the author.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(sql-store): keep the required-field backfill from sharing or losing values

A per-row `$defaultFn` on a unique column is no longer written as one value into
every existing row; it is reported like a column with no default. A backfill
that fails after its ALTER now drops the column again, so the next provisioning
pass retries the add instead of seeing the column as done and leaving rows NULL.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(shard-engine): bracket a range over a JSON path to the operand's type

A range (`gt`/`gte`/`lt`/`lte`) over a dotted path whose leaves mix JSON types returned
different rows per engine: SQLite put every text above every number, Postgres and MySQL
the other way round, and Postgres matched booleans and arrays too. The range is now ANDed
with a type test on the leaf, so `gt: 5` matches number leaves above 5 and nothing else on
the Durable Object store, SQLite/D1, Postgres and MySQL, and in the in-memory rls
evaluator. An operand that is none of number, string or boolean matches nothing.

The keyset seek opts out through `FieldOperators.crossType`: it continues an ORDER BY that
sorts every type together, so bracketing it would make the rows of other types unreachable
on page two.
* **server:** a range over a path no longer matches leaves of a different JSON type than
its operand (on SQLite, `gt: 5` used to match every text leaf).

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(shard-engine): address review of the path range bracket and the backfill

Range bracketing:
- the rls evaluator now follows the same rule as the SQL stores for booleans and bigints; the
  rule (`rangeOperandType`) and the SQLite type names live once in shared/json-field-path
- the keyset seek opts out through an internal symbol (`SEEK_RANGE`) instead of a public
  `crossType` operator key, which turned `{ crossType: true }` into a silent match-all
- `rangeTypeGuard` is required, and the DO strategies extend one `doWhereSqlStrategy` root
- the DO guard reads the path literal directly instead of rewriting `json_extract(` by regex
- a path comparison now counts the extra bound path parameters toward the D1 placeholder budget
- one mixed-type dataset is shared by the shard-engine, sql-store, hyperdrive and server tests

Required-column backfill:
- a column under any unique constraint (`.unique()` or any unique index, composite too) is no
  longer backfilled, whatever its default, as one value in every row failed the index build on
  every provisioning pass
- a failing backfill statement is reported with the UPDATE to run instead of dropping the
  column, which looped a persistent failure and could discard a concurrent request's writes

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* test(server): give the rls strategy literal a range type guard

WhereSqlStrategy.rangeTypeGuard is required now; the empty-shapes test built a strategy without it,
which only the CI type check caught because the local tsc ran against a stale shard-engine dist.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

### Features

* **server:** timestamps, atomic operators, JSON paths, explain, null placement and relation writes ([#1144](https://github.com/anolilab/lunora/issues/1144)) ([6122a22](https://github.com/anolilab/lunora/commit/6122a22bdf64905f1a3c005c8b24c005838412d5))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.123
* **@lunora/do:** upgraded to 1.0.0-alpha.206

## @lunora/sql-store [1.0.0-alpha.173](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.172...@lunora/sql-store@1.0.0-alpha.173) (2026-10-12)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.53
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.122
* **@lunora/do:** upgraded to 1.0.0-alpha.205

## @lunora/sql-store [1.0.0-alpha.172](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.171...@lunora/sql-store@1.0.0-alpha.172) (2026-10-12)

### Bug Fixes

* **ratelimit:** make the D1-backed consume atomic with ctx.db.patchIf ([#1133](https://github.com/anolilab/lunora/issues/1133)) ([e137141](https://github.com/anolilab/lunora/commit/e137141443492eca6a7485341f4e6f8486864089))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.121
* **@lunora/do:** upgraded to 1.0.0-alpha.204

## @lunora/sql-store [1.0.0-alpha.171](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.170...@lunora/sql-store@1.0.0-alpha.171) (2026-10-12)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.120
* **@lunora/do:** upgraded to 1.0.0-alpha.203

## @lunora/sql-store [1.0.0-alpha.170](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.169...@lunora/sql-store@1.0.0-alpha.170) (2026-10-08)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.119
* **@lunora/do:** upgraded to 1.0.0-alpha.201

## @lunora/sql-store [1.0.0-alpha.169](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.168...@lunora/sql-store@1.0.0-alpha.169) (2026-10-08)

### Bug Fixes

* **notify:** errors range, per-message urgency, channel secrets, SW hang ([#1043](https://github.com/anolilab/lunora/issues/1043)) ([f0e6b1c](https://github.com/anolilab/lunora/commit/f0e6b1cea73d9f5f05b793a1ebf79306e159c148))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.52
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.118
* **@lunora/do:** upgraded to 1.0.0-alpha.200

## @lunora/sql-store [1.0.0-alpha.168](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.167...@lunora/sql-store@1.0.0-alpha.168) (2026-10-06)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.116
* **@lunora/do:** upgraded to 1.0.0-alpha.199

## @lunora/sql-store [1.0.0-alpha.167](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.166...@lunora/sql-store@1.0.0-alpha.167) (2026-10-06)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.115
* **@lunora/do:** upgraded to 1.0.0-alpha.198

## @lunora/sql-store [1.0.0-alpha.166](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.165...@lunora/sql-store@1.0.0-alpha.166) (2026-10-06)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.114
* **@lunora/do:** upgraded to 1.0.0-alpha.197

## @lunora/sql-store [1.0.0-alpha.165](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.164...@lunora/sql-store@1.0.0-alpha.165) (2026-10-06)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.113
* **@lunora/do:** upgraded to 1.0.0-alpha.195

## @lunora/sql-store [1.0.0-alpha.164](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.163...@lunora/sql-store@1.0.0-alpha.164) (2026-10-05)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.112
* **@lunora/do:** upgraded to 1.0.0-alpha.194
* **drizzle-orm:** ^0.45.2 → ^0.45.3

## @lunora/sql-store [1.0.0-alpha.163](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.162...@lunora/sql-store@1.0.0-alpha.163) (2026-10-03)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.111
* **@lunora/do:** upgraded to 1.0.0-alpha.193

## @lunora/sql-store [1.0.0-alpha.162](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.161...@lunora/sql-store@1.0.0-alpha.162) (2026-10-03)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.110
* **@lunora/do:** upgraded to 1.0.0-alpha.192

## @lunora/sql-store [1.0.0-alpha.161](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.160...@lunora/sql-store@1.0.0-alpha.161) (2026-10-03)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.50
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.108
* **@lunora/do:** upgraded to 1.0.0-alpha.190

## @lunora/sql-store [1.0.0-alpha.160](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.159...@lunora/sql-store@1.0.0-alpha.160) (2026-10-03)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.107
* **@lunora/do:** upgraded to 1.0.0-alpha.189

## @lunora/sql-store [1.0.0-alpha.159](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.158...@lunora/sql-store@1.0.0-alpha.159) (2026-10-02)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.49
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.106
* **@lunora/do:** upgraded to 1.0.0-alpha.188

## @lunora/sql-store [1.0.0-alpha.158](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.157...@lunora/sql-store@1.0.0-alpha.158) (2026-10-02)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.105
* **@lunora/do:** upgraded to 1.0.0-alpha.187

## @lunora/sql-store [1.0.0-alpha.157](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.156...@lunora/sql-store@1.0.0-alpha.157) (2026-10-02)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.104
* **@lunora/do:** upgraded to 1.0.0-alpha.186

## @lunora/sql-store [1.0.0-alpha.156](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.155...@lunora/sql-store@1.0.0-alpha.156) (2026-10-01)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.103
* **@lunora/do:** upgraded to 1.0.0-alpha.185

## @lunora/sql-store [1.0.0-alpha.155](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.154...@lunora/sql-store@1.0.0-alpha.155) (2026-09-30)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.48
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.102
* **@lunora/do:** upgraded to 1.0.0-alpha.184

## @lunora/sql-store [1.0.0-alpha.154](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.153...@lunora/sql-store@1.0.0-alpha.154) (2026-09-30)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.101
* **@lunora/do:** upgraded to 1.0.0-alpha.183

## @lunora/sql-store [1.0.0-alpha.153](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.152...@lunora/sql-store@1.0.0-alpha.153) (2026-09-30)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.100
* **@lunora/do:** upgraded to 1.0.0-alpha.182

## @lunora/sql-store [1.0.0-alpha.152](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.151...@lunora/sql-store@1.0.0-alpha.152) (2026-09-29)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.99
* **@lunora/do:** upgraded to 1.0.0-alpha.181

## @lunora/sql-store [1.0.0-alpha.151](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.150...@lunora/sql-store@1.0.0-alpha.151) (2026-09-29)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.98
* **@lunora/do:** upgraded to 1.0.0-alpha.180

## @lunora/sql-store [1.0.0-alpha.150](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.149...@lunora/sql-store@1.0.0-alpha.150) (2026-09-28)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.97
* **@lunora/do:** upgraded to 1.0.0-alpha.178

## @lunora/sql-store [1.0.0-alpha.149](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.148...@lunora/sql-store@1.0.0-alpha.149) (2026-09-28)

### Bug Fixes

* **sql-store:** hold the global cdc poll cursor below late commits ([#903](https://github.com/anolilab/lunora/issues/903)) ([d118920](https://github.com/anolilab/lunora/commit/d118920b33d5ddb9a760b9eda2a46d2880a8f40e))

## @lunora/sql-store [1.0.0-alpha.148](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.147...@lunora/sql-store@1.0.0-alpha.148) (2026-09-27)

### Code Refactoring

* **sql-store,d1:** remove unused exports ([#882](https://github.com/anolilab/lunora/issues/882)) ([46f0bbb](https://github.com/anolilab/lunora/commit/46f0bbb37098517abc55d67d2876f52969fd0a2c))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.96
* **@lunora/do:** upgraded to 1.0.0-alpha.177

## @lunora/sql-store [1.0.0-alpha.147](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.146...@lunora/sql-store@1.0.0-alpha.147) (2026-09-27)

### Bug Fixes

* **sql-store:** make .global() values and D1 migrations behave alike on every engine ([#879](https://github.com/anolilab/lunora/issues/879)) ([119c979](https://github.com/anolilab/lunora/commit/119c9792baec2b2772d971d219d65c7e699d04b9))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.46
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.95
* **@lunora/do:** upgraded to 1.0.0-alpha.176

## @lunora/sql-store [1.0.0-alpha.146](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.145...@lunora/sql-store@1.0.0-alpha.146) (2026-09-27)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.45
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.94
* **@lunora/do:** upgraded to 1.0.0-alpha.174

## @lunora/sql-store [1.0.0-alpha.145](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.144...@lunora/sql-store@1.0.0-alpha.145) (2026-09-26)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.92
* **@lunora/do:** upgraded to 1.0.0-alpha.172

## @lunora/sql-store [1.0.0-alpha.144](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.143...@lunora/sql-store@1.0.0-alpha.144) (2026-09-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.44
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.91
* **@lunora/do:** upgraded to 1.0.0-alpha.171

## @lunora/sql-store [1.0.0-alpha.143](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.142...@lunora/sql-store@1.0.0-alpha.143) (2026-09-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.43
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.89
* **@lunora/do:** upgraded to 1.0.0-alpha.169

## @lunora/sql-store [1.0.0-alpha.142](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.141...@lunora/sql-store@1.0.0-alpha.142) (2026-09-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.42
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.88
* **@lunora/do:** upgraded to 1.0.0-alpha.168

## @lunora/sql-store [1.0.0-alpha.141](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.140...@lunora/sql-store@1.0.0-alpha.141) (2026-09-25)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.87
* **@lunora/do:** upgraded to 1.0.0-alpha.166

## @lunora/sql-store [1.0.0-alpha.140](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.139...@lunora/sql-store@1.0.0-alpha.140) (2026-09-25)

### Bug Fixes

* **sql-store:** push rls policies into global search SQL; fix mid-iteration reorder ([#828](https://github.com/anolilab/lunora/issues/828)) ([3256c91](https://github.com/anolilab/lunora/commit/3256c911d6efbd1937935afafb4ca770be12b830))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.86
* **@lunora/do:** upgraded to 1.0.0-alpha.165

## @lunora/sql-store [1.0.0-alpha.139](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.138...@lunora/sql-store@1.0.0-alpha.139) (2026-09-25)

### Bug Fixes

* **sql-store:** guard native search writes and purges ([#827](https://github.com/anolilab/lunora/issues/827)) ([c1f4a2d](https://github.com/anolilab/lunora/commit/c1f4a2df34052eec74ce20eb381df3a957e66cfb))

## @lunora/sql-store [1.0.0-alpha.138](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.137...@lunora/sql-store@1.0.0-alpha.138) (2026-09-25)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.85
* **@lunora/do:** upgraded to 1.0.0-alpha.164

## @lunora/sql-store [1.0.0-alpha.137](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.136...@lunora/sql-store@1.0.0-alpha.137) (2026-09-25)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.84
* **@lunora/do:** upgraded to 1.0.0-alpha.163

## @lunora/sql-store [1.0.0-alpha.136](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.135...@lunora/sql-store@1.0.0-alpha.136) (2026-09-25)

### Bug Fixes

* **sql-store:** key inverted search rows and guard live writes ([#821](https://github.com/anolilab/lunora/issues/821)) ([a7c5696](https://github.com/anolilab/lunora/commit/a7c56969395be8df799afd2b0de90fe341b7170c))

## @lunora/sql-store [1.0.0-alpha.135](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.134...@lunora/sql-store@1.0.0-alpha.135) (2026-09-25)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.83
* **@lunora/do:** upgraded to 1.0.0-alpha.162

## @lunora/sql-store [1.0.0-alpha.134](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.133...@lunora/sql-store@1.0.0-alpha.134) (2026-09-25)

### ⚠ BREAKING CHANGES

* **vectors:** a schema declaring a vector index on a `.global()` table no
longer loads. It never synced; drop `.global()` or maintain the index with
`ctx.vectors.upsert`/`deleteByIds`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* feat(do): backfill pre-existing rows into vector indexes

Vector sync only ever saw writes made after an index existed. Rows already in
a table when `.vectorize()` was added were never indexed, and changing an
index's field or dimensions never re-embedded anything. There was no path to
fix either: nothing called `upsertMany` and no admin op existed.

`__lunora_admin__:backfillVectors` walks each vectorized table through the
same sync hook `ctx.db` uses, so soft-deleted rows are purged, not indexed.

- Paged and resumable: 100 rows a page, one page per call unless `maxPages`
  says otherwise, since every row is a remote embed plus an upsert. Progress
  lives in `__lunora_vector_backfill`; the cursor only advances after a page's
  hooks all succeeded, so a failed page is retried, not skipped.
- Config changes: each table records a profile of its indexes (names, field,
  dimensions, metric, metadata). A different profile re-walks the table,
  overwriting vectors in place. An embedder change the profile cannot see
  takes `restart: true`, which resets every table up front so a later call
  without the flag still finishes the walk.
- No lost updates: a page is read inside the single-writer gate and synced as
  a link on the after-commit chain (`ShardDO.runOrderedAfterWrites`). A write
  committed while a page embeds has its hook run after the page, so the
  index ends on the newer vector, or none for a delete.

Codegen emits the `runShardVectorBackfill` override only where it emits
`ctx.vectors`. Node rates `vectorStore` unsupported, so it gets no override and
the op answers NOT_IMPLEMENTED; the capability notes say so.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* docs(bindings): match the vector docs to ctx.vectors

The package docs promised three things the typed ctx does not have:

- `upsertMany` on `ctx.vectors` (TS2339 against a real app)
- a third `namespace` argument on `getByIds`/`deleteByIds` (TS2554); that
  argument exists on the adapter `@lunora/ai/rag` uses, not on `ctx.vectors`
- `query` falling back to the index's embedder; it throws without `embed`,
  and both examples omitted it

The docs now describe the API as it is. Each corrected call was type-checked
against the blog example. The vector search concept page covers the three
behaviours this branch changes: soft-deleted rows have no vector, `.global()`
tables are rejected, and `backfillVectors` indexes pre-existing rows.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* refactor(search-core): share backfill pass planning and paging

The vector backfill needs the same three pieces the search backfill already
has, so they move to neutral names instead of being copied:

- `planSearchBackfillPass` / `SearchBackfillState` / `SearchBackfillPass`
  become `planBackfillPass` / `BackfillState` / `BackfillPass`; sql-store and
  shard-engine call the renamed ones.
- shard-engine's progress reader takes the state table as a parameter
  (`readBackfillState`); `readSearchBackfillState` is a thin wrapper.
- the keyset page read (`readKeysetPage`) is lifted out of the search page.
* **vectors:** `@lunora/search-core` renames `planSearchBackfillPass`,
`SearchBackfillState` and `SearchBackfillPass` to `planBackfillPass`,
`BackfillState` and `BackfillPass`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* refactor(server): share the global vector index rejection message

`defineSchema` and codegen's schema discovery each spelled out the same
refusal for a vector index on a `.global()` table. They share no runtime edge,
so the wording moves to `shared/global-vector-index.ts` and both import it.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(codegen): check ctx.vectors.upsertNow for user-supplied namespaces

The namespace-from-user-input lint watched `query`, `upsert` and `upsertMany`.
`upsertMany` is not a `ctx.vectors` method: the facade `createContextVectors`
builds has no such member, so it was never reachable and matched nothing.
`upsertNow` is a method and takes the same `{ namespace }` input, but it wasn't
checked. Swap it in, and correct the lint text that listed `upsertMany`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(do): harden the vector backfill against actions, bad rows and slow pages

Action writes could be overwritten by a page. `deferAfterCommit` joined the
after-commit chain only when a transaction was open and otherwise ran the
hook inline. An action's patch or delete therefore landed before a page the
chain was still holding, and the page's stale snapshot then overwrote it: a
hard-deleted row got its vector back. With no transaction open, the work is
now its own link on the chain, and the call waits for it (bounded by
`AFTER_COMMIT_WAIT_MS`, like a mutation), so the action still sees its hook's
result and error. The cost: an action now also waits for work committed before
it. Nothing on the chain writes through a hook-carrying `ctx.db` outside a
transaction; if something did, the bounded wait would turn that into a stall,
not a deadlock.

One bad row wedged the backfill for good. A non-string source, text the
model refuses or metadata Vectorize rejects failed the page on every retry,
and so blocked every later table. These failures are now kept separate:
- Row failures are counted, the first 20 ids are reported, and the row is
  skipped.
- A page that fails as a whole keeps its cursor. That is two or more attempts
  all failing, or a failed delete. The call returns the progress made so far
  with `error` set; the admin op answers 503 with that body and records it in
  the audit log.

A page held the write-hook chain for a remote call per row. Pages now hold 50
rows. They are embedded 8 at a time and written with one `upsertMany` and one
`deleteByIds` per index. A refused batch is retried one row at a time to find
the bad row. At ~300 ms per embed, a page takes about 2 s, well under the 15 s
stall bound. `maxPages` is capped at 20.

Also:
- a table ending on a page boundary no longer spends a call on an empty
  page: the page read peeks one row past the page.
- the generated override builds its adapters through one `vectorSync(env)`
  method shared with `buildCtx`, and throws `LunoraError("NOT_IMPLEMENTED")`.
- `runOrderedAfterWrites` returns the work's result.
- the search and vector admin ops share `maxPages` parsing. Search still
  defaults to running to completion; vectors default to one page.
- `VECTOR_BACKFILL_PAGE_ROWS` and `OrderedAfterWrites` are no longer exported.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* docs(platform-node): sync the vectorStore note with NODE_CAPABILITIES

The capabilities matrix gained a note about the backfillVectors admin op answering
NOT_IMPLEMENTED on Node; the docs table must restate it verbatim. Also formats a
soft-delete companion test with Prettier.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

### Bug Fixes

* **vectors:** sync gaps — global tables, pre-existing rows, soft deletes ([#818](https://github.com/anolilab/lunora/issues/818)) ([89d2c3f](https://github.com/anolilab/lunora/commit/89d2c3feace888c2bf5238687cd077d6f5cfa395))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.82
* **@lunora/do:** upgraded to 1.0.0-alpha.161

## @lunora/sql-store [1.0.0-alpha.133](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.132...@lunora/sql-store@1.0.0-alpha.133) (2026-09-25)

### Bug Fixes

* **search:** key fts5 companions by a rowid map and guard backfills ([#819](https://github.com/anolilab/lunora/issues/819)) ([8d57122](https://github.com/anolilab/lunora/commit/8d5712261cb2d5dc051b7db0f061c376fb995304))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.81
* **@lunora/do:** upgraded to 1.0.0-alpha.160

## @lunora/sql-store [1.0.0-alpha.132](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.131...@lunora/sql-store@1.0.0-alpha.132) (2026-09-25)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.80
* **@lunora/do:** upgraded to 1.0.0-alpha.159

## @lunora/sql-store [1.0.0-alpha.131](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.130...@lunora/sql-store@1.0.0-alpha.131) (2026-09-24)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.41
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.79
* **@lunora/do:** upgraded to 1.0.0-alpha.158

## @lunora/sql-store [1.0.0-alpha.130](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.129...@lunora/sql-store@1.0.0-alpha.130) (2026-09-24)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.40
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.78
* **@lunora/do:** upgraded to 1.0.0-alpha.157

## @lunora/sql-store [1.0.0-alpha.129](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.128...@lunora/sql-store@1.0.0-alpha.129) (2026-09-23)

### Bug Fixes

* **sql-store:** qualify the global-table drift probe ([#804](https://github.com/anolilab/lunora/issues/804)) ([f621477](https://github.com/anolilab/lunora/commit/f621477fbc060bb672be2d2a035d0c0f1e702858)), closes [#800](https://github.com/anolilab/lunora/issues/800)

## @lunora/sql-store [1.0.0-alpha.128](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.127...@lunora/sql-store@1.0.0-alpha.128) (2026-09-23)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.77
* **@lunora/do:** upgraded to 1.0.0-alpha.156

## @lunora/sql-store [1.0.0-alpha.127](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.126...@lunora/sql-store@1.0.0-alpha.127) (2026-09-22)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.76
* **@lunora/do:** upgraded to 1.0.0-alpha.152

## @lunora/sql-store [1.0.0-alpha.126](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.125...@lunora/sql-store@1.0.0-alpha.126) (2026-09-22)

### Tests

* **sql-store:** pin what the global cdc rollback guard does not catch ([#769](https://github.com/anolilab/lunora/issues/769)) ([f34a1c6](https://github.com/anolilab/lunora/commit/f34a1c6258aae5c17d76e6c601816a58708360e0))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.75
* **@lunora/do:** upgraded to 1.0.0-alpha.150

## @lunora/sql-store [1.0.0-alpha.125](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.124...@lunora/sql-store@1.0.0-alpha.125) (2026-09-21)

### ⚠ BREAKING CHANGES

* **sql-store:** `cdcForkedError(cursor, sinceSeq, epoch)` is now
`cdcForkedError(cursor, sinceSeq, scope, epoch?)`.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

* test(sql-store,d1): cover the unique-index and cdc-rewind guards

Node-side, over the real `node:sqlite` harness: both producers of a UNIQUE index
refused over duplicates, a duplicate-free schema still provisioned, an unrelated
DDL failure left as its own error on a table that does hold duplicates, and the
three changelog-watermark cases — a rewound log refused, a caught-up consumer
served at the boundary, and a log swept empty not accusing anyone.

Real-D1 side, under the `workerd` project, for the two things `node:sqlite`
cannot settle. Whether D1's `D1_ERROR` envelope around the engine's refusal is
one `sqliteDialect.isUniqueViolation` recognises — the guard only fires when it
is, so an unmatched wrapper would disable it silently. And whether
`sqlite_sequence` outlives a `DELETE` of every row on workerd's SQLite build,
which is the whole of the rewind witness.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

### Bug Fixes

* **sql-store:** guard the global unique-index and cdc-rewind paths ([#756](https://github.com/anolilab/lunora/issues/756)) ([56d5d7b](https://github.com/anolilab/lunora/commit/56d5d7b4ab48089a7f9ee7c860af3bfc15cffe18))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.74
* **@lunora/do:** upgraded to 1.0.0-alpha.148

## @lunora/sql-store [1.0.0-alpha.124](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.123...@lunora/sql-store@1.0.0-alpha.124) (2026-09-19)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.73
* **@lunora/do:** upgraded to 1.0.0-alpha.146

## @lunora/sql-store [1.0.0-alpha.123](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.122...@lunora/sql-store@1.0.0-alpha.123) (2026-09-13)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.39
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.72
* **@lunora/do:** upgraded to 1.0.0-alpha.144

## @lunora/sql-store [1.0.0-alpha.122](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.121...@lunora/sql-store@1.0.0-alpha.122) (2026-09-13)

### ⚠ BREAKING CHANGES

* **sql-store:** a `v.literal(<bigint>)` column on a `.global()` table is now
rejected by `defineSchema`, by the same guard that already rejects `v.bigint()`
there. It used to be accepted and read back as key padding.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

* test(d1): pin the value encodings on a real D1 database

Every one of these assertions is about what an engine does to a bound value, and
the `node:sqlite` harness cannot settle that on its own — it is a different
SQLite build from the one workerd ships, and the whole defect class is a column
whose declared affinity silently rewrites what is stored in it. So the column
types D1 actually provisioned are asserted alongside the round-tripped values,
both read back from the real binding.

Run against the unfixed code the new suite reproduces each symptom exactly:
`TEXT` where `REAL` was expected, the string `"1.0"` where `1` was written, the
number `42` from a string field, and an explicitly written `null` gone.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

### Bug Fixes

* **sql-store:** stop three value encodings corrupting reads ([#748](https://github.com/anolilab/lunora/issues/748)) ([7278722](https://github.com/anolilab/lunora/commit/72787225df560213fec3fe7d09f3ec7e72ab05ee))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.38
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.71
* **@lunora/do:** upgraded to 1.0.0-alpha.143

## @lunora/sql-store [1.0.0-alpha.121](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.120...@lunora/sql-store@1.0.0-alpha.121) (2026-09-13)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.37
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.70
* **@lunora/do:** upgraded to 1.0.0-alpha.142

## @lunora/sql-store [1.0.0-alpha.120](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.119...@lunora/sql-store@1.0.0-alpha.120) (2026-09-12)

### ⚠ BREAKING CHANGES

* `replace()` no longer re-stamps `_creationTime`. The sql-store test
"replace() mints clock() and ignores a forged document _creationTime" pinned the old
contract and is rewritten to pin preservation — that flip is deliberate, not incidental.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

* fix(shard-engine): refuse a unique index over duplicate rows

Adding a `unique: true` index classified as `severity: "safe", remediation: "none"`, so
the deploy gate waved it through. `runShardMigrations` then ran `CREATE UNIQUE INDEX`,
which throws on existing duplicates — from inside the cold-start pass, where
`ensureMigrated()` leaves `migrated` false. Every later dispatch re-ran the pass and
re-threw, so the shard never opened, and the de-dup `defineMigration` that would clear it
could not run either: `runShardDataMigration` calls `ensureMigrated()` first.

Two changes, because the gate and the runtime each need to hold on their own:

- `diffIndexes` classifies an added unique index as breaking with a backfill remedy, the
  same as an added `.unique()` column already was. A non-unique index stays safe.
- Both producers of a unique index (a declared `unique: true` index, a `.unique()` column)
  now route through one create helper that runs the existing
  `GROUP BY … HAVING COUNT(*) > 1` probe first, so an unmigratable schema fails as a
  diagnostic naming the table and the remedy rather than as a wedged shard. The probe runs
  only when the index is not already held, so a cold start costs nothing extra.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

* fix(shard-engine): make a paused data migration resumable again

Three ways the per-shard runner broke its own "each row is visited exactly once …
survives a failure" promise.

A resume cursor persisted under the `~3` prefix was refused forever. `restampResumeCursor`
only re-stamped `~2`, while `CURSOR_PREFIX` has since reached `~4`, so a migration paused
on a `~3` build threw `invalid cursor` on resume and the catch re-persisted `failed` with
the same doomed cursor. It now re-stamps every prior prefix. The claim that this is safe
was re-verified against both bumps: the runner mints from the fixed
`MIGRATION_ORDER_KEYS`, which held the same value at each, so the payload is
`[_creationTime, _id]` under `~2`, `~3` and `~4` alike.

A throw AFTER the row's write had committed re-applied a non-idempotent transform on
resume. `replace` commits its guarded UPDATE and only then awaits its after-update
triggers and `onWrite`, so a throw out of it is not proof the write failed — but the
cursor advanced only on a clean return, leaving it behind a row that was already
rewritten. The row is now counted and the cursor advanced from inside the call, the moment
the write is known to have landed; the error path reads the row back to tell a committed
write from one that never happened, so a genuinely failed row is still re-visited.

Soft-deleted rows were never visited at all: the page read passed no `includeDeleted`, so
`softDeleteScope` filtered tombstones out, the run recorded `completed`, and `restore(id)`
then handed the application a pre-migration document. `countLegacyRows` counts tombstones
(it is raw SQL) and so never reached zero for the same reason.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

### Bug Fixes

* five data-correctness defects on the write and migration paths ([#745](https://github.com/anolilab/lunora/issues/745)) ([0ac0181](https://github.com/anolilab/lunora/commit/0ac0181f730feaa9ec1a94a17ddb0477118bbf55))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.69
* **@lunora/do:** upgraded to 1.0.0-alpha.141

## @lunora/sql-store [1.0.0-alpha.119](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.118...@lunora/sql-store@1.0.0-alpha.119) (2026-09-12)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.68
* **@lunora/do:** upgraded to 1.0.0-alpha.140

## @lunora/sql-store [1.0.0-alpha.118](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.117...@lunora/sql-store@1.0.0-alpha.118) (2026-09-12)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.66
* **@lunora/do:** upgraded to 1.0.0-alpha.138

## @lunora/sql-store [1.0.0-alpha.117](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.116...@lunora/sql-store@1.0.0-alpha.117) (2026-09-12)

### Documentation

* align package docs with the shipped api ([#706](https://github.com/anolilab/lunora/issues/706)) ([40c24b7](https://github.com/anolilab/lunora/commit/40c24b7218d1326ced4d73c8961c6e339d89f562))
* correct stale symbol names in comments ([#701](https://github.com/anolilab/lunora/issues/701)) ([64536f9](https://github.com/anolilab/lunora/commit/64536f9f8f89c4286ae95635a8c5fe20ef5816db))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.65
* **@lunora/do:** upgraded to 1.0.0-alpha.137

## @lunora/sql-store [1.0.0-alpha.116](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.115...@lunora/sql-store@1.0.0-alpha.116) (2026-09-12)

### ⚠ BREAKING CHANGES

* `lunora_run_mutation` and `lunora_run_action` no longer execute on a
single call. Callers must perform the two-step handshake; the one-shot path is gone.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* docs(errors): generate the reference from the catalog

apps/docs/src/content/docs/errors.mdx was hand-written and listed 36 of
ERROR_CATALOG's 154 codes. The other 118 were on no page at all, so llms.txt,
llms-full.txt and the docs MCP server at /mcp — the three ways an agent
retrieves an explanation — had nothing to return for them.

A new apps/docs/scripts/generate-error-reference.js writes the block between two
MDX markers from packages/errors/src/catalog.ts: one section per published code,
with its transport status, title and hint. All 141 non-internal codes now have a
heading and therefore an anchor. The 13 internal codes stay out — their message
is redacted on the wire, so there is nothing for an app author to branch on.

The hand-written prose above the markers (the intro, the isLunoraError example,
the build-time solutions table, "Throwing your own") is untouched by every run.
The per-code tables it duplicated are gone.

It imports catalog.ts through Node's type stripping rather than the built
package, so it needs no build step in front of `pnpm dev`, and adds no
dependency to the zero-dependency @lunora/errors.

Wired into apps/docs's build and dev scripts next to the sibling generators, and
into scripts/check-generated-files.mjs so `pnpm run lint:generated` re-runs it in
CI and fails on a stale committed page. errors.mdx joins the generated_files
path filter so a hand edit to the output cannot skip that job.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* feat(mcp): add the lunora_explain_error tool

An agent that hits a Lunora error over MCP had nowhere to look it up: the tool
surface exposed the deployment, never the error catalog that already drives the
CLI renderer, the Vite overlay, Studio and the client SDK.

lunora_explain_error takes a code, a raw message, or both, and returns the
catalog entry (status, title, hint), any solution the message-matching tables
recognise, and a link to the published reference — anchored on that code's
section, or the bare page for an internal code, which has none.

It lives in the always-exposed tier, behind neither the write nor the
observability gate: everything it returns is static data compiled into
@lunora/errors, so it reveals no user data and needs no admin bearer. It is the
only tool here that touches no deployment, so ./local answers it directly rather
than refusing it when no dev server is running — explaining the error is exactly
what you want when nothing is up.

Matching is not re-implemented: resolveHint and findIssueSolution are the same
seams every other error surface resolves through. @lunora/errors now exports
getCatalogEntry, the guarded Object.hasOwn seam for reading the catalog by an
arbitrary string, so the tool does not reach into ERROR_CATALOG by bracket.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* feat(cli): add a stable exit-code taxonomy

An agent or a CI step had three codes to work with — 0, 1 and 130 — so telling
"not logged in" from "wrangler is missing" from "that name is already taken"
meant parsing English prose out of stderr.

The CLI now terminates with a documented code: 0 success, 1 failure, 2 usage,
3 auth, 4 permission denied, 5 not found, 6 conflict, 7 rate limited,
8 unavailable, 9 missing local dependency, 130 cancelled.

The classification is derived, not invented. ERROR_CATALOG already assigns every
code a transport status, so util/exit-code.ts maps status -> exit code once and
every catalogued code inherits its bucket. Only two kinds of code are overridden
by name: the build-time codegen diagnostics (catalogued 500 for a wire they
never cross, while what they report is the developer's own source being wrong,
so exit 2), and LOCAL_DEPENDENCY_MISSING, for which no HTTP status exists.

That new catalog code is minted by defaultSpawner, the single chokepoint every
shell-out goes through: a command that is not on PATH raises ENOENT with no PID,
which now becomes a coded error and exit 9 instead of a bare exit 1.

command.ts and cli.ts resolve their exit through the taxonomy, and both now
render a coded error through renderLunoraError, so the hint block reaches the
terminal from a command body too. The rendered block also names the code and the
exit code it carries, so the number a script branches on and the text a human
reads agree.
* PROMPT_CANCEL_EXIT_CODE is gone — use EXIT_CODE.CANCELLED.
PromptCancelledError is now util/prompt-cancelled's default export (it is that
module's only export). An unknown command exits 2 rather than 1, and any command
throwing a LunoraError exits with its mapped code rather than 1.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* feat(cli): normalize machine-readable output on --format

The flag was inconsistent and partial: nine commands took `--format json`, six
took a `--json` boolean instead, and nine agent-heavy ones had neither. An agent
had to memorize which spelling each command wanted.

`--format pretty|json` is now the one result-document flag, on 23 commands.
Converted from `--json`: info, insights, analyze, registry, deployments.
Newly covered: migrate, introspect, env, seed, run, import, export, backup,
containers. All of them go through output-format.ts, so the stdout/stderr
contract is identical everywhere — in json mode stdout carries exactly one JSON
document and every human/progress line moves to stderr.

Each document is the command's own structured result, not a stringified
rendering: env answers per-subcommand (list keys, the diff's three-way split,
doctor's missing/placeholder/extra), migrate hands back the orchestrator's
per-shard roll-up, import the batcher's summary, seed the generated rows,
introspect the dialect + tables + files written, backup the manifest entries or
the PITR receipt, run the RPC's own return value.

Three carry a documented restriction rather than a fabricated shape, and refuse
with a usage error: `export --format json` requires `--out <file>`, because with
`--out -` the NDJSON stream already owns stdout; `deployments --format json` is
`list` only; `containers --format json` is list | info | images list. In those
last two wrangler writes the document itself, so the flag is forwarded rather
than wrapped — the same thing `deployments list` already did.

RULING on `lunora dev --json`: it stays as-is, deliberately. It selects a
streaming JSON LOG-LINE format for a long-running process, where `--format json`
promises exactly one document on stdout — folding it in would give one flag two
incompatible meanings, which is the ambiguity this change exists to remove.
`dev status` / `dev stop` do print a single document under that same flag, but
they share dev's option table, and two format flags on one command is worse for
a caller than one flag whose meaning is stated. Its description now says so, and
a test pins `dev` as the only command declaring a bare `--json`.

Also refactored four functions that went over the cognitive-complexity budget as
the branches were added (export's output preflight and finish, import's report,
seed's dry run, migrate's subcommand dispatch).
* the `--json` boolean is removed from info, insights, analyze,
registry and deployments — pass `--format json`. The `json` option on their
`run*Command` library entry points is likewise replaced by `format`.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* feat(shard-engine): add relation-graph traversal

Every `v.id("target")` column already declares a foreign-key edge, and nothing read it. This
compiles those columns into a directed edge set and walks it.

`ctx.db.related(start, options)` is a bounded breadth-first traversal from a loaded document or
`{ table, id }`. It takes `edges` (an allow-list of `"<table>.<column>"` edge names), `direction`
(`"out" | "in" | "both"`), `depth` (1..4), `limit` (default 50, max 200) and a `cursor`, and returns
the `ctx.db` page envelope with each node's `document`, `depth`, `path` (edge names walked),
`pathIds` and a depth-decaying `score` (`0.5 ** (depth - 1)`). Depth and limit out of range are
refused rather than clamped; a `visited` set makes a cyclic schema terminate.

The traversal emits no SQL: every hop is one batched `findMany` back through the caller's own
writer, so read-dependency stamping, soft-delete scoping, `.global()` routing, RLS and column
masking all apply per hop. An array foreign key is followed outward only — `where` has no
array-containment operator and the alternative is an unbounded scan.

- `@lunora/shard-engine`: `deriveRelationEdges` / `findRelated`, `related` on `DatabaseWriterLike`,
  and a new `"rebound"` gating kind in `rls-guard` that re-binds `related` over the GUARDED writer
  so every hop is table-gated. `ValidatorLike._meta` now declares `inner` / `tableName`.
- `@lunora/server`: `DatabaseReader.related` plus its public option/result types, and `related`
  overrides in the RLS and mask middlewares so a traversal cannot read around either policy.
- `@lunora/codegen`: IR-side `deriveRelationEdges` feeding a new `relationGraph` `PlatformSignals`
  entry, and a `runShardFindRelated` override in the emitted shard.
- `@lunora/platform`: `relationGraph` rated `emulated` on Cloudflare and Node — the walk is Lunora's
  own expansion over reads each host already serves, carried by `ShardHost` and nothing more.
- `@lunora/ai`: `hybridRank` takes a third (graph) leg whose RRF term is scaled by each hit's depth
  decay, wired through a new `RagConfig.graphStore`.
- `@lunora/do` / `@lunora/mcp`: a read-only `__lunora_admin__:findRelated` op and the
  `lunora_find_related` MCP tool over it.

The `sql-store` / `d1` edits are a consequence, not drive-by: declaring `_meta.inner` on
`ValidatorLike` made their hand-written casts around it unnecessary.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* chore(examples): regenerate the expo shard codegen

Lane A regenerated 11 of the 12 examples' `lunora/_generated` trees; expo was
missed, so its committed `shard.ts` lacked the `runShardFindRelated` override
the merged codegen now emits. `lint:generated` caught it on the integration
branch.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* fix(mcp): bind the whole proposal into the write digest

`canonicalize` hand-listed the six `ProposedWrite` fields and `actionRequired`
listed them a third time, so the module built to stop an unreviewed write failed
OPEN: a field added to `ProposedWrite` later would be shown to the human in the
`action_required` proposal and NOT be covered by the digest, letting a
confirmation for the action a human saw also confirm one with that field
changed.

Sign the proposal whole (`stableStringify(proposal)`) and hand the same object
back as `proposedAction`, so what the human reviews and what the digest binds
cannot drift apart, and a new field is covered the moment it exists.

The new test is the gate: it pins the field set the proposal exposes and tampers
with each caller-settable one under the approved digest. Verified it fails —
rather than silently passing — by adding a seventh field and watching two
assertions go red.

Found by a thermo-nuclear code-quality review of the integration branch.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* fix(shard-engine): derive the rebound gate set

`WRITER_METHOD_GATING` is the guard's exhaustiveness control, and
`LOOP_GATED_METHODS` is derived from it so the two can never drift. The
`"rebound"` mode had no derived counterpart — `installGuardedRelated` hard-coded
`related` — so classifying a second method as `"rebound"` compiled, fell out of
the loop-gated filter, got no gate installed, and reached the guarded writer
UNGATED through the `...raw` spread. That is exactly the bypass the spread's own
comments warn about in three places. Latent rather than live, since `related` is
the only rebound method today.

Derive `REBOUND_METHODS` the way `LOOP_GATED_METHODS` is derived, and index it
against a `Record<ReboundMethod, Rebinder>`. A new `"rebound"` entry now widens
`ReboundMethod` and fails to compile until it has a rebinder. Confirmed by
classifying `count` as rebound and getting TS2741 rather than a silent hole.

The old test restated the gating map literal and would have stayed green through
all of the above. It now walks the classification and checks that no rebound
method reaches the caller as the raw one.

Found by a thermo-nuclear code-quality review of the integration branch.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* fix(cli): exit with the usage code on a bad --format

The taxonomy documented `USAGE` (2) as "the invocation itself is wrong", and
`cli.ts` already exits 2 for an unknown command — but all 22 `--format` guards
returned 1, so the CLI contradicted itself: a misspelled command exited 2 and a
misspelled flag VALUE exited 1. An agent branching on the exit code got the
wrong bucket for the most obviously-bad invocation there is.

Every `--format` refusal now resolves through the taxonomy. Two handlers needed
a channel for it: `codegen` and `advisor` classify their outcome at the
`execute` boundary from `error`/`failedAdvisories`, which cannot tell a bad flag
value from a failed run after the fact, so their result carries an optional
`code` that only a usage refusal sets. `deploy` overrides the code on its
shared `abortResult` rather than reclassifying every pre-wrangler abort.

The two sibling refusals — `deployments` and `containers` rejecting `--format
json` on a subcommand wrangler cannot render — move with them, since asking for
a flag value a subcommand cannot honour is the same class of mistake.

Scope, deliberately: this fixes the `--format` contradiction, not the wider
reclassification. 165 `code: 1` returns remain across the command tree, and each
needs its own judgement about which bucket it belongs in.

Found by a thermo-nuclear code-quality review of the integration branch.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* security(mcp): gate the relation traversal behind the observability tier

`lunora_find_related` sat in the always-exposed tier, gated by nothing. Its
server side is the shard's `__lunora_admin__:findRelated` op, whose writer comes
from the generated `adminWriter()` — built by `createShardCtxDb` WITHOUT
`enforceRls`, so `ctx-db.ts` never wraps it in `guardWriter`. No
`relationBaseWhere` or `relationMask` are passed either.

So any MCP server holding an admin bearer let a model read arbitrary rows of
arbitrary tables by `{table, id}`, plus everything reachable within four hops,
with RLS policies and column masks bypassed — by default, with no opt-in.

That is the argument the observability tools already make for log lines and
grouped errors, only sharper: these are the rows themselves. The traversal now
sits in its own tier gated by `allowObservability`, omitted from the advertised
list AND refused at dispatch, and its description and the package docs say
plainly that it reads past RLS. It was also absent from the package's tool
table entirely; that row is added.

Holding the admin bearer already confers this authority. What must not be
implied is handing it to a model.

Found by a thermo-nuclear security review of the integration branch.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* security(shard-engine): bound the traversal cursor offset

`decodeRelatedCursor` accepted any non-negative integer offset. The offset is
not a skip — `wanted = offset + limit + 1` flows straight into each hop's
`findMany({ limit })`, and `ctx-db` emits that as a bare SQL LIMIT with no
ceiling. Cursors are unsigned base64 JSON, so a forged offset made a shard
materialise every row of up to four tables inside one request, and the refusal
`readBoundedInteger` enforces on `limit` was bypassable simply by moving the
number into the cursor.

Cap the offset at 10 000 — 50 pages at the maximum `limit`, ~10 200 rows per
hop — and refuse rather than clamp, like every other bound in this module.

The docs claimed the re-walk was "bounded by the same depth and limit caps as
the first page". That was never true: even organic deep paging grows the
per-hop read window linearly with the offset. Corrected to state what the
offset actually costs.

Found by a thermo-nuclear security review of the integration branch, which
demonstrated a hand-built cursor driving a single hop to limit 1000000051.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* fix(server): refuse ctx.db.related under a required-RLS schema

Under `.rls("required")` the traversal was unusable, and failed confusingly.
`related` was the one read in the RLS wrapper that did not call `route()`: it
used `base` unconditionally, which is the GUARDED writer there, and whose
`related` is re-bound over that same guarded writer. So every hop ran
`guarded.findMany` and `guardTable` denied any non-public table EVEN WHEN a
policy covered it — a handler with correct policies got `RLS_REQUIRED` from a
table it had declared.

`related` cannot call `route()` because a traversal discovers its tables as it
walks, so there is no table name at that call site. Routing it properly means
handing the walk a reader that resolves per table, which needs `findRelated` and
the schema's edge set inside this middleware; neither is reachable from
`@lunora/server` today. The shortcuts — a reader override, or letting a supplied
filter earn guard passage — each turn an engine-internal seam from one that only
NARROWS into one that widens, which is worse than the bug.

So it refuses up front with a message naming the limitation, instead of
surfacing as a denied table mid-walk. Non-required schemas are unaffected
(`base === raw`), which is where the feature already worked.

Adds the first test of `related` through the RLS middleware; that path had none,
which is how this shipped. Verified it fails when the refusal is removed.

Follow-up: per-hop routing, which makes a policy-covered table reachable and
keeps an uncovered one denied.

Found by a thermo-nuclear security review of the integration branch.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* security(mcp): give the relation traversal its own gate

Folding it into `allowObservability` made one opt-in grant two different data
classes. An operator enabling log reading to debug a deployment would also, and
silently, hand the model every row of every table with RLS policies and column
masks bypassed. Those are not the same decision.

`lunora_find_related` now has `allowDataReads` / `LUNORA_MCP_ALLOW_DATA_READS`,
omitted from the advertised list and refused at dispatch exactly as the other
tiers are, and the docs say which gate covers what and why they are separate.

Also hardens the write-confirmation digest key. `client.getAuthToken() ?? ""`
silently degraded the key to a public constant for a tokenless client — every
input then knowable, so anyone could mint a digest that verifies while the
handshake still LOOKED like it was working. It now refuses. A tokenless server
cannot run a write anyway, so this costs nothing real. (The guard as first
written compared against `undefined`; ESLint caught that the real return type is
`string | null`, so half of it was dead.)

Not changed, deliberately: the server side keeps using `adminWriter()`. An
RLS-enforcing `findRelated` has no identity to evaluate policies under — the
admin bearer is not a principal and MCP carries no end-user session — so it
would deny nearly everything and look broken rather than be safe. Every sibling
admin RPC uses the same unguarded writer for the same reason. The defect was the
tier, not the RPC.

Found by a thermo-nuclear security review of the integration branch.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* refactor(cli): import data-transfer entry points directly

`backup` and `migrate` reached `runExportCommand` / `runImportCommand` through
the `../data-transfer` barrel. Pre-existing (both trace to `786b5735d`); they
surfaced now only because this branch touched those files and the review bot
reads changed hunks.

Kept out of the feature commits, per the house rule that pre-existing lint debt
travels separately.

Note for whoever reads the bot comment: its stated rationale — "ships extra code
to your users & slows page load" — is a browser-bundle concern and does not
apply to a Node CLI handler. Direct imports are still the clearer spelling, so
this follows the advice without adopting the reasoning.

Four other call sites still use the barrel (`export`, `import`, `seed`); left
alone because nothing flagged them and widening this commit would bury the two
that were.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* test(cli): cover migrate --format json, and exit USAGE on a bad subcommand

`migrate` was the branch's largest single refactor — an if-chain became a switch
over four `dispatch*` shells, each owning its own JSON document — and it landed
with no `--format` coverage at all. Two independent signals said so: the
code-quality review ranked it merge-blocking, and Codecov reported 54% patch
coverage on this file with 25 lines missing.

Pins the `generate` and `create` documents, that stdout carries exactly one
document with the prose on stderr, and that a bad `--format` is refused before
anything dispatches.

Writing them surfaced an inconsistency the taxonomy work had missed: an unknown
SUBCOMMAND returned 1 while `cli.ts` already exits USAGE for an unknown
top-level command. Same class of mistake, so it now exits USAGE too.

Not changed: `migrate up` with no migration id still exits 1. It is a known
subcommand missing a required argument, which belongs with the wider
reclassification of the remaining `code: 1` returns rather than here.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* security(mcp): bound the write-confirmation digest

An `actionDigest` was eternal: keyed by the deployment URL plus the admin bearer
and nothing else, so one human-approved `payments:refund` stayed confirmable for
the life of both, in every later session. Bind a deadline into the digest itself
and refuse a digest past it.

The digest is now `<expiresAt>.<signature>`, the signature covering the canonical
proposal AND that deadline. A stateless server has nowhere to record "issued at
T", so the deadline travels in the clear for the verifying instance to read —
signed alongside the proposal, so moving it breaks the signature. Ten minutes:
long enough for a human reading a proposal in a chat client, short enough that
the window is a real bound. An expired digest is refused rather than re-proposed,
because handing a fresh digest back to a call that said `confirmed: true` reads
to a model like the confirmation was accepted.

`action_required` now also reports `expiresAt` as an ISO stamp, so what a client
shows a human is the same number the verify enforces.

This does NOT make the handshake a human gate, and the module doc, the README and
the package docs now say so instead of implying otherwise. A verified digest
proves the call about to run is the call that was proposed, on this deployment,
inside its window — it cannot prove a person saw it. An MCP server has no channel
to one: no session, no end-user identity, no UI, and MCP puts the
human-in-the-loop at the host. A client that asks nobody can send back the digest
it was just handed. Enabling writes is the operator asserting that the client on
the other end does the asking; the digest is a client-UI affordance and an audit
record past that gate.

Also documented as a scope limit rather than left to be discovered: the digest is
deployment-wide, not principal-bound. On an OAuth-fronted server every principal
shares the admin bearer that keys it, so inside the window any principal holding
write scope can confirm another's identical proposal.
* `actionDigest` carries an expiry and two proposals of the same
write no longer produce the same digest string. A digest minted before this
change no longer verifies. The `idempotencyKey` guarantee is restated: the digest
already in hand keeps confirming inside its window, rather than the string being
byte-identical across proposals.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>

* security(ai): propagate the rag filter into the graph leg

`retrieve()` built `effectiveFilter` — the caller's `filter` with `rlsFilter`
merged over it — and handed it to the vector store and the lexical store. It
handed the graph store nothing. A traversal seeded from a document the caller may
see therefore returned that document's neighbours whether or not they were inside
the filter, and `hydrateFusionLeg` only hydrates, so nothing downstream narrowed
them either. A filter two legs honour and the third ignores is not a filter: an
app scoping retrieval by `orgId` leaked the neighbouring tenant's chunks the
moment it attached a `graphStore`.

`RagGraphStore.related` now receives `options.filter`, and the store must declare
whether it applies it. `enforcesFilter` is required rather than optional because
the answer is not derivable — `related` is somebody else's traversal and nothing
in `defineRag` can see whether it narrows — and a store answering `false` is
SKIPPED whenever a filter is in play rather than trusted. Retrieval then loses its
third signal and keeps its isolation, which is the right way round: a missing
signal is recoverable, a leaked tenant is not. An empty filter is not a filter, so
an `rlsFilter` returning `{}` for an admin does not cost a non-enforcing store its
leg.
* `RagGraphStore` gains a required `enforcesFilter: boolean`, and
`related`'s options carry `filter`. Every implementation must state whether it
enforces the filter it is given; `false` is the safe answer and disables the graph
leg for filtered retrievals only.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>

* security(cli): stop env --set printing the secrets it wrote

`env generate --set` writes minted secrets into `.dev.vars` and the pretty path
then names the keys and prints nothing else. The `--format json` document carried
`secrets: [{ key, value }]`, so the same invocation that discloses nothing on a
terminal put a freshly-minted `LUNORA_ADMIN_TOKEN` and every signing secret on
stdout — into CI logs, shell history, and whatever consumed the pipe. `--format`
must not be more disclosing than the default.

The `--set` document is now a separate shape carrying only `written`, the key
names. Two union members rather than an optional `value`, so that document cannot
carry a value by construction. `generate` WITHOUT `--set` is unchanged and still
returns the values: that mode exists to hand them over, and the pretty path prints
the same `KEY=value` lines to stdout.

Also applies the exit-code taxonomy to this handler's own argument validation,
which had `--format` at exit 2 and everything else at a generic 1: an invalid key,
a value `.dev.vars` cannot represent, a missing key or value, a missing `--yes` on
`push`, and an unknown subcommand are all the invocation being wrong, so they are
exit 2 too.
* `lunora env generate --set --format json` no longer includes the
minted values. Read `written` for the key names; drop `--set` if you need the
values.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>

* security(do): reject malformed findRelated options

`parseFindRelatedArgs` dropped each traversal option that had the wrong type and
fell back to its default — and every default this op has is its WIDEST setting, so
a malformed narrowing option ran a BIGGER traversal than the caller asked for:

- `direction: "sideways"` became `"both"`, walking both directions.
- `edges: "orders.customerId"` (a string, not an array) became EVERY edge.
- `limit: "1"` and `depth: "1"` became the default page and the default depth.
- a non-string entry inside `edges` was filtered out, so two of three named edges
  silently became one.

The caller is an AI agent composing JSON for `@lunora/mcp`'s
`lunora_find_related` — the caller most likely to send `"1"` for a number — and
the traversal reads through the ADMIN writer with RLS policies and column masks
bypassed. Widening its blast radius on malformed input is the wrong direction to
fail, so each option is now either absent or the right shape, and anything else is
a 400 naming the field. Ranges stay the writer's to enforce, so an out-of-range
`depth`/`limit` still fails with the message that names the cap.

`cursor: null` remains the wire's "first page" rather than a malformed cursor.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>

* fix(mcp): advertise the error tool with no deployment

`lunora_explain_error` answers from the compiled-in `ERROR_CATALOG` and needs no
deployment at all, but it reached the tool list through `toolDefinitions` inside
`lazyDeploymentTools` — which `localTools` only builds when `options.deployment`
is set. So `createLocalMcpServer()` on its own never advertised it, and "what does
SHARD_TIMEOUT mean" is precisely the question you ask when nothing is running.

Registered unconditionally now, via its own `staticErrorTools`, and filtered out
of the deployment-bound list rather than left to `createToolServer`'s
first-registration-wins rule — so the advertised list has one entry per name and
nothing depends on registration order. The dispatch-side special case inside
`lazyDeploymentTools` goes with it.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>

* fix(cli): stop telling automation to retry a ceiling

`507 -> UNAVAILABLE` gave `BACKUP_TOO_LARGE` an exit code whose documented
contract is "retryable", so a CI step or agent reading it retries a backup that
will fail identically every time. The catalog entry's own hint says so:
"backing up more often does not help — every run is a full snapshot."

Both catalogued 507s are deterministic ceilings, not transients —
`BACKUP_TOO_LARGE` (the snapshot exceeds what a Worker isolate will assemble; the
fix is `backupTables` or `--bucket`) and `STREAM_TOO_LONG` (a durable stream past
its chunk ceiling). So the status maps to `USAGE`, which covers both and any
future 507 this system raises for the same reason; a genuinely transient 507 added
later belongs in `EXIT_CODE_BY_CODE`.

Audited the rest of the table for the same shape. 421 (`REPLICA_NOT_READY`,
`REPLICA_READ_ONLY`), 429, 503 (`SEARCH_INDEX_BUILDING`) and 504 all resolve on a
later attempt and stay retryable; tests now pin that too, so the fix cannot creep.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>

* fix(cli): refuse containers --format json before probing docker

`containers build --format json` is an unsatisfiable flag combination on every
machine, but the Docker preflight ran first — so the SAME invocation answered
exit 2 on a laptop with Docker up and "start Docker or Colima" in a CI runner
without it. Automation could not tell "fix the flag" from "provision the runner".

Invocation-shaped refusals now go ahead of environment probes. While there, the
unknown-subcommand guard exits `USAGE` rather than a generic 1, and the Docker
refusal exits `MISSING_DEPENDENCY` — the bucket whose docstring names docker
explicitly, and the one that tells a pipeline to install rather than retry.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>

* fix(cli): apply the usage taxonomy past the --format guard

Several handlers had adopted `EXIT_CODE.USAGE` for an invalid `--format` and left
every other argument validation at a generic 1, so automation reading the new
contract could not tell a mistyped flag from a command that ran and failed:

- `advisor`: an out-of-range or valueless `--min-score`.
- `codegen` and `verify`: a `--target` naming no registered driver.
- `migrate create`: a name with no alphanumerics, and a table that is not a bare
  identifier.
- `seed`: a `--table` the schema does not define.
- `backup` and `deployments`: an unknown subcommand.

Scoped to handlers that already apply the taxonomy for `--format` — the commands
that have not adopted it at all (`logs`, `link`, `rules`, `registry`, `mcp`,
`init`, `dev`) belong to the broader `code: 1` reclassification the PR already
lists as a follow-up, not to a partial pass here.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>

* refactor(mcp): route tool dispatch through a family table

`tools.ts` tested `name` against three name-sets and then a switch, and checked
`OBSERVABILITY_TOOL_NAMES` twice — once inside `refuseGatedTool`, once in `callTool`. Four
dispatch mechanisms in one router is a worse shape than the one big function it was extracted
from.

The surface is four families plus write, and each already had the same three parts: a
`*_TOOL_DEFINITIONS` array, a `*_TOOL_NAMES` set, a `call*` function. `TOOL_FAMILIES` makes that a
table of `{ definitions, names, call, gate? }`; `toolDefinitions` flatMaps the open families and
`callTool` finds the owning family, checks its gate, dispatches. `refuseGatedTool`, the duplicate
observability check and the `no-unnecessary-boolean-literal-compare` disable wrapper all go with
it.

Each gate is declared once and read by `closedGate`, which both halves of the guarantee consume:
`toolDefinitions` omits a closed family, `callTool` refuses its names even when a client names one
it was never shown. Fail-closed is now one `isOptedIn(value) => value === true` over an
`unknown`-typed gate bag, so an env-plumbed `"false"`/`"0"` still cannot opt in — and the
comparison no longer needs a lint disable to survive.

`lunora_find_related`'s input schema and argument coercion move to `src/row-read-tools.ts`,
matching the module-per-family shape the error and observability tiers already had.

A table-driven suite now holds all three gates to the same contract: omitted from the advertised
list, refused at dispatch naming its env var without touching the deployment, and closed for
truthy non-booleans.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* fix(mcp): match findRelated args to the shard's rules

Two parsers, one payload, different rules. `readRelatedArguments` required only a non-EMPTY
`table`/`id` and passed `edges` through on `Array.isArray` alone. `@lunora/do`'s
`parseFindRelatedArgs` — the check the payload actually meets on the shard — requires non-blank
after `.trim()`, rejects an `edges` entry that is not a string, and rejects a malformed
`cursor`/`depth`/`direction`/`limit` rather than falling back to a default, because every default
this op has is its WIDEST setting.

So `{ table: "   " }` and `edges: ["tickets.customerId", 7]` left the MCP server looking
well-formed, and `direction: "sideways"` was forwarded to a parser that 400s it. A pre-check that
disagrees with the real check about which payloads are well-formed is worse than none.

The MCP side now applies the same rules and the same refusal text, so one payload gets one answer
wherever it is caught. Nothing that used to succeed now fails — every newly-refused payload was
already refused one hop later, with a different message.

The duplication survives. `parseFindRelatedArgs` is module-private to `@lunora/do` (its public
entry re-exports no part of `./admin-rpc-args`) and `@lunora/mcp` does not depend on `@lunora/do`;
adding that dependency would pull the Durable Object runtime, `@lunora/platform-cloudflare` and
`drizzle-orm` into a stdio/HTTP server that never runs a DO, and would still not reach a
module-private export. The rules the two share are pinned as a table in the tests instead, so the
next divergence fails here.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* refactor(ai): take fusion legs as a list in hybridRank

`hybridRank(vector, text, graph = [], k = 60)` grew its graph leg as a THIRD POSITIONAL parameter
inserted BEFORE `k`, and the call sites showed why that is a trap: the graph-only caller had to
write `hybridRank(chunks, [], graphLeg)`, passing an empty list for a leg it does not have.

The third parameter was never "a third list" — it is a list with a different scoring rule, scaling
its RRF term by a clamped `chunk.score`, which the other legs do not do. It encoded a leg KIND,
not a leg POSITION, which is exactly why the empty slot read as nonsense.

The signature is now `hybridRank(legs, { k })`, where each leg is
`{ chunks, weight?: "rank" | "proximity" }`. A caller passes the legs it has, in any number, and
declares the graph leg's rule on the leg itself. The three near-identical contribution loops
collapse into one loop over the list, and `NO_GRAPH_RESULTS` ("costs no allocation per call") goes
with them — allocation theatre in a function that immediately builds a Map, three arrays and a
sort.

`vectorRank` becomes `primaryRank`, the tie-break rank in the FIRST leg. Same behaviour for the
existing callers, where leg 0 is the vector leg.

The module moves from a sole default export to named exports, since it now exports the `FusionLeg`
and `HybridRankOptions` types alongside the function — a default plus names in one file is what
the repo forbids.

This is an API break on an alpha package: the old positional form is deleted, not aliased, and all
call sites and tests move with it.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* fix(ai): fuse the retrieval legs once, not one at a time

`retrieve()` folded one leg into the ranking at a time — the multi-query loop, then lexical, then
graph — and every `hybridRank` call both multiplies each chunk's `importance` into the score it
returns AND sorts by that score. So every pass after the first derived its ranks from an ordering
importance had already weighted, and then weighted it again.

Measured on three legs, with a source demoted to `importance: 0.1` sitting at rank 0 of the vector
leg: the sequential shape scored it `(1/63) * 0.1 = 0.00158730`, because pass 1's weighting pushed
it from rank 0 to rank 3 before pass 2 re-derived its RRF term from that demoted rank. One fusion
scores it `(1/60) * 0.1 = 0.00166667`. The gap grows with the number of legs, and it only ever
moves chunks importance had already moved — a full-weight chunk is unaffected either way, which is
why it went unnoticed.

The sequential pattern predates this branch (`alpha` already folds twice: the multi-query loop and
the lexical leg), so this is not the graph leg's bug — the graph leg made it a third pass.

`retrieve()` now collects the legs and calls `hybridRank` once. The graph leg does not need the
fused list: `legs.flatMap(...)` is the same seed set, since fusion returns the legs' union. That
deletes the `chunks = [...]` reassignment chain. A lone leg is still returned as it stands, so a
plain vector retrieval keeps cosine scores on the scale `minScore` is documented against.

`NO_GRAPH_RESULTS` is gone, and `hybridRank`'s docblock now states the once-per-call rule the
caller has to honour.

Two tests pin it: a unit case showing a fused list re-fused is weighted twice, and a three-leg
`retrieve()` case asserting the exact single-multiplication score. Both fail against the
sequential shape.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* chore(ai): accept the hybridRank api snapshot

`FusionLeg`, `FusionWeight` and `HybridRankOptions` are new public types on `@lunora/ai/rag` —
`hybridRank`'s parameter shapes, which have to be nameable now that the legs are a list. Regenerated
with `pnpm run api:update` against a fresh full build.

`hybridRank` itself is tagged `@experimental`, so the snapshot tracks only the new type names and
not the signature change that introduced them.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* docs(docs): teach agent-setup the new agent surfaces

agent-setup.md is the one URL a user pastes at a coding agent, and it knew
* `DatabaseWriterLike` gains `relationEdges`, which a writer
implementing `related` must publish — the RLS wrapper keys the traversal off it
rather than off `related`. `@lunora/server` now depends on
`@lunora/shard-engine`.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* refactor(shard-engine): fold the two edge expansions into one

`expandOutEdge` and `expandInEdge` were ~30 duplicated lines: both built a
`parentOf` map, called `readHop`, then ran an identical dedupe-and-push loop
producing the same `FrontierNode`. They disagreed about four things — the array
short-circuit, which table and `where` to read, whether the parent is recovered
via `_id` or the foreign-key column, and which table labels the reached node.

Three of those collapse into one question: which column on the table being read
carries the key a row was reached under. It is `_id` outward and the foreign-key
column inward, and it is both the batched `where`'s field and the parent lookup.
So `expandEdge(reader, frontier, edge, hop, direction)` takes a four-field
direction descriptor — `keyColumn`, `keysOf`, `skipVisitedKeys`, `table` — and
the array short-circuit becomes the in-direction's `keysOf` yielding nothing.

`skipVisitedKeys` is the one asymmetry worth naming: out-keys are ids of rows
about to be loaded, so dropping a visited one early keeps the `IN (…)` list and
the hop's budget tight; in-keys are ids of the frontier nodes being expanded
from, all of which are visited by definition, so the same filter would drop the
entire hop.

In `expandFrontier`, the two budget guards now read `remaining()` instead of
`hopOf().limit`. `hopOf` is a non-idempotent closure over the mutable `reached`,
and it was allocating a whole `HopContext` twice per edge just to read one number
off it.

No behaviour change; the 21 relation-graph tests cover both directions, array
edges, cycles and budget exhaustion.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* refactor(codegen): keep the relation-graph question, drop the copy

`deriveRelationEdges` was implemented twice — 118 lines here off the static
schema IR, and again in `@lunora/shard-engine` off the live validators. Both
docstrings claimed the two name edges identically and are both pinned by tests,
but the tests built independent fixtures and asserted independently: nothing ever
compared them, so teaching one side to unwrap `v.union` would have desynced the
codegen gate from the runtime with every test green.

The copy also had exactly one consumer — `declaration-surface.ts` doing
`deriveRelationEdges(schema).length > 0` — so 118 lines, a public `RelationEdge`
export and an api-snapshot entry existed to compute one boolean. That is the
abstraction-with-one-implementation the repo rules forbid.

So codegen keeps the QUESTION and drops the duplicate answer:
`schemaDeclaresRelationGraph(schema): boolean`, 30 lines, no exported edge type.
The edge set now has a single derivation, in `@lunora/shard-engine`, which is the
only one whose output anything consumes.

The alternative — emitting the edge set from codegen into `_generated/` — was
rejected: it would make a core `ctx.db` method depend on a generated artifact,
and the runtime must derive from the live validators anyway to stay honest about
what it can actually filter on.

The inputs still differ (static AST IR vs runtime validators), so codegen's test
now cross-pins its boolean against `deriveRelationEdges` over one shared fixture,
each case written once and projected into both worlds. Verified by mutation: an
added `v.union` unwrap on the codegen side fails the cross-pin.
* `@lunora/codegen` no longer exports `deriveRelationEdges` or the
`RelationEdge` type. Derive edges from `@lunora/shard-engine` instead; the
`relationGraph` platform signal is unchanged.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* fix(shard-engine): make RelatedStart actually discriminate

`RelatedStart` was `Record<string, unknown> | RelatedStartReference`, and arm 2
is assignable to arm 1 — so the union collapsed to arm 1 and gave zero
compile-time help. `related({ tabel: "x", id: "y" })` type-checked and failed at
runtime inside `resolveStart`, with a message about the very shape the type was
supposed to be enforcing.

The document arm now requires the `_id` that `resolveStart` reads to recognise
it: `RelatedStartReference | (Record<string, unknown> & { _id: string })`. That
is the documented discrimination, made real. Both mirrors move together
(`@lunora/shard-engine`'s `schema-types.ts` and `@lunora/server`'s `types.ts`),
and the one call site passing an untyped row now names the shape.

`types.test-d.ts` pins all four verdicts — reference accepted, document accepted,
misspelled `tabel` rejected, bare `Record<string, unknown>` rejected. Verified by
mutation: restoring the old union fails two of them at compile time.
* `RelatedStart`'s document arm requires `_id: string`. A caller
handing `ctx.db.related` a value typed only as `Record<string, unknown>` must
narrow it — the runtime already rejected such a value.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* docs: drop the related-under-rls limitation, it is fixed

The docs lane described `ctx.db.related` as unsupported under a
`.rls("required")` schema, which was true when it wrote them. The relation-graph
lane then landed per-hop routing, so every hop now gets exactly the verdict a
direct read of that table would — and the two lanes could not see each other,
both having branched from the same commit.

Removes the stale callout and its maintenance marker from the concept page, and
replaces the one-clause versions in `agent-setup.md` and the `lunora-functions`
skill with the real contract: declare a read policy for every table the walk can
reach, or narrow it with `edges`.

The concept page already carried the correct behaviour a few lines above, from
the relation-graph lane, so it was contradicting itself after the merge.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* refactor(cli): parse --format once in defineHandler

`--format` was re-asked at every layer: 23 option declarations, 22 runtime
re-validations of the raw string, ~40 `isJsonFormat(options.format)` calls and a
`loggerForFormat` re-route in each handler. Every one of them answered the same
question, and each carried a retyped command-name literal that could drift from
the command it names.

`defineHandler` now resolves it once, before the body runs, and hands the body a
narrowed `OutputFormat` plus a logger already routed for it. The 22 guards are
gone, `isJsonFormat` collapses to `format === "json"`, and a bad value exits 2
without the command doing any work.
* every `*CommandOptions.format` is `OutputFormat`
("json" | "pretty") instead of `string`, so a direct caller of `runDeployCommand`
/ `runCodegenCommand` / `runExportCommand` / `runImportCommand` / `runRpcCommand`
passes a checked value and gets no runtime re-validation. `validateOutputFormat`
and `isJsonFormat` are deleted; `loggerForFormat` now takes an `OutputFormat`.
A `run*Command` no longer re-routes the logger it was given — `defineHandler`
did that, and an embedder's own logger was never diverted anyway.

The seven per-command "rejects an unknown --format" tests asserted one fact at
seven boundaries; they are replaced by the gate's own test in
`__tests__/util/command.test.ts` plus one end-to-end proof through `lunora add`.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* feat(cli): give --format json one envelope, failures included

`--format json` answered on success and said nothing at all on failure: a failed
command wrote zero bytes to stdout and left the reason as English prose on
stderr — the exact thing the exit-code taxonomy's own docstring says this feature
replaces. The ~20 documents were also not a family: some were a bare domain
payload, some carried `code`, some `ok`, some a `subcommand` discriminant, and
`export` / `import` shared no key.

One envelope now, written once by `defineHandler` after the body returns:

    { "code": <exit code>, "data": <command payload>, "error": "<why it failed>" }

`code` is always there, `data` is absent when the run produced none, `error` is
present whenever `code` is non-zero and a reason is known — including for a
thrown error, which previously exited in silence. The ~20 per-command
`if (isJsonFormat(...)) printJson(...)` sites are gone, and `ok` / nested `code`
members are dropped from the payloads because the envelope answers that.

A command that forwards `--format json` to a tool which writes the document
itself (`deployments list`, the `containers` read subcommands, `logs`) returns
`delegated: true` and gets no envelope: a second document on that stream would
make neither parseable.

Two commands were splicing a child's output into their own document and are
fixed here: `analyze` left wrangler's bundle report on stdout, and `verify` left
tsc's diagnostics there. `import` printed its summary twice in json mode — once
to stderr, once inside the document.
* every `--format json` document is now the envelope, so a
consumer reads `.data.<field>` where it read `.<field>`. `dev --json` is
unchanged — it is a log-line stream, not a result document.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* fix(cli): map the generic failures onto the taxonomy

The exit-code taxonomy was documented and exported, but the CLI only ever emitted
a few of its buckets from its own code: the rich ones (auth, permission, not
found, conflict, rate limited, unavailable, missing dependency) fired only when a
handler happened to THROW a catalogued error. Every refusal a handler wrote by
hand exited 1, so `migrate up` with no id, an expired credential and a corrupt
snapshot were one number to a caller.

Per-site pass over the ~125 `code: 1` returns. The shape of it:

- a missing positional, a bad flag value, a flag combination a subcommand cannot
  honour, a `--yes` that was not passed → 2
- "admin token required" → 3, everywhere it is raised
- a named schema / key / template / backup / registry root that is not there → 5
- `init` onto a non-empty directory or a symlink, and a migration id that already
  exists → 6
- a detached `dev` that never became ready, and a post-deploy health probe that
  never answered → 8
- `deploy` blocked by a missing container engine → 9, the same bucket
  `containers build` already exits with for the same missing engine
- a declined confirmation prompt → 130, like the Ctrl-C it stands in for
- an HTTP failure where the status is in hand → `exitCodeForStatus(status)`, so a
  403 shard denial and a 429 stop being the same answer

Four preflight resolvers refused with a bare `undefined` over several different
reasons at once — a flag combination (2) and a missing bearer (3) among them — so
the call site had nothing left to classify from. They now return a `Refusal`
carrying the code their reason maps to. `deploy`'s pre-deploy checks did the same
thing across three project-config checks and one machine check.

`doctor`, `verify`, `advisor`, `eval` and `env doctor` keep exiting 1 on a
negative verdict: they ran and the answer is no, which is not the same as
refusing to run. The docs page states that division, and drops the stale `507 →
8` row (the code has mapped 507 to usage since it became a ceiling, not a
transient).
* commands that previously exited 1 now exit 2, 3, 5, 6, 8, 9 or
130 depending on why they failed. A caller branching on `!== 0` is unaffected; one
matching `=== 1` must be updated.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* refactor(cli): split migrate, unwind the complexity band-aids

`migrate/handler.ts` was 999 lines, one from the repo's 1000-line threshold, so
the next subcommand would have tipped it. Its four `dispatch*` shells and the
cerebro `execute` they serve move to `migrate/dispatch.ts` (162 lines), leaving
`handler.ts` (848) the migration operations themselves — which is also the half an
embedder imports, since `runMigrateGenerateCommand` is re-exported from the
package root. The dependency runs one way: dispatch reads handler, and the
command's `loader` resolves `execute` from dispatch.

The dispatch context also drops `format`: nothing downstream reads it now that
`defineHandler` writes the document.

Two extractions made to satisfy `sonarjs/cognitive-complexity` moved complexity
into parameter bags instead of removing it, and both are unwound:

- `finishExport` threaded six fields out of a scope only to reassemble them, call
  a pre-existing helper and log one line. Inlined at its one call site.
- `emitImportReport` copied six fields out of `outcome` into a literal with the
  same six names. Inlined; the assembly happens where the values are.

Inlining `finishExport` put `runExportCommand` one point over the budget, so the
complexity is actually reduced rather than re-hidden: the target-and-credential
preflight becomes `resolveExportRequest`, which is one cohesive step with one
return value — and the shape `import` has always used for the same job.

`api-snapshots/cli.api.md` is regenerated here for the whole branch: the narrowed
`format` type and the `CommandResult` envelope the two earlier commits introduced
both reach the published surface.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* fix(cli): carry the failure reason into the json envelope

The envelope defines `error` for a known nonzero result, and a dozen sites set
the code without it — so `--format json` reported an exit with nothing
explaining it, which is the gap the envelope exists to close.

`import`, `registry build` and `export` now carry the message they already
logged; `add`, `seed` and the four `migrate` adapters forward the nested
failure's reason instead of only its code. Two migrate result contracts gained
`error` to make that possible.

Three real defects alongside it:

- `logs` claimed `delegated: true` on the durable path's early refusals, which
  write nothing — so json mode suppressed the envelope and left stdout empty.
  Delegation is now claimed only once rows were written.
- `prepare` replaced the shared pipeline's own exit code with USAGE, losing
  MISSING_DEPENDENCY when Docker is absent.
- `confirmDepMutation` returned a bare `false` for two different things: a
  non-TTY run with no `--yes` (nobody could be asked — the invocation is wrong)
  and a human declining the prompt (a deliberate abort). It now reports which,
  so they exit USAGE and CANCELLED respectively. Three tests asserted the
  collapsed behaviour and are updated.

Verified against the built binary: `import --format json` and `registry build
--format json` both emit `{code, error}` where they previously emitted a bare
code.

Found by CodeRabbit on the follow-up push.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* fix(cli): carry the containers delegated and error markers into the envelope

`lunora containers`'s cerebro adapter returned only the exit code, dropping the
two markers `runContainersCommand` sets. Both matter under `--format json`:

- `delegated` suppresses the envelope for a read forwarded to wrangler with
  `--json`. Dropping it appended a second JSON document after wrangler's own, so
  stdout was two documents concatenated and parsed as neither.
- `error` carries a refusal's reason. Dropping it left `containers build
  --format json` emitting an exit code with nothing saying why.

Every existing test called `runContainersCommand`, which writes nothing, so the
adapter's drop was invisible to all of them; the two new ones drive `execute`,
where the envelope is written, and both fail against the unfixed return.

Also pins the unresolved-`--target` refusal in `codegen` and `verify`: those
return before their reporting tail, and `defineHandler` serializing them is what
keeps that path from going out as an empty stdout.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>

* refactor(cli): import command modules directly rather than through barrels

Five handlers reached their orchestrators through `../registry`,
`../data-transfer` and `./index`. The direct path names the module that actually
owns the function, which is the clearer spelling and stops a handler pulling in
every sibling the barrel re-exports.

The two tests that stubbed those orchestrators mocked the barrel, so they
silently stopped intercepting once the handler no longer went through it — both
retargeted at the module the handler imports.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>

* fix(repo): restore what the rebase dropped from the branch

Two merge drivers and one strategy option each ate content while reporting
success, so the rebased tree was missing changes this branch had already landed:

- `.git/info/attributes` maps `api-snapshots/*.api.md` and `pnpm-lock.yaml` to
  `keepours`, which resolves a conflicting hunk to the upstream side without
  reporting a conflict. Three snapshots came out at their pre-branch content —
  `EXIT_CODE` and the `CommandResult` envelope gone from `cli`,
  `LOCAL_DEPENDENCY_MISSING` gone from `errors`, every `Related*` type gone from
  `lunora`. The generated error reference lost the same entry.
- Replaying 46 commits over 11 flattened lane merges made the lanes conflict
  with each other rather than with upstream, and resolving those toward the
  commit being applied left `packages/mcp/docs/index.mdx` describing a tool
  export it no longer lists, and `packages/server/package.json` carrying two
  dependency pins older than either side.

Upstream turns out to touch only two files this branch also touches, so the
correct tree is recoverable exactly: every file only one side changed must match
that side, and the two shared files are `packages/cli/docs/index.mdx` (both
changes present) and `packages/server/package.json` (upstream's pins plus this
branch's `@lunora/shard-engine` dependency). Verified file-by-file in both
directions.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>

### Features

* make Lunora's agent surface first-class (relation graph, MCP write confirmation, CLI automation contract, error catalog reach) ([#694](https://github.com/anolilab/lunora/issues/694)) ([c03e723](https://github.com/anolilab/lunora/commit/c03e7238365d393a8edd65079e8c1508afef7718))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.36
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.64
* **@lunora/do:** upgraded to 1.0.0-alpha.136

## @lunora/sql-store [1.0.0-alpha.115](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.114...@lunora/sql-store@1.0.0-alpha.115) (2026-09-10)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.63
* **@lunora/do:** upgraded to 1.0.0-alpha.132

## @lunora/sql-store [1.0.0-alpha.114](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.113...@lunora/sql-store@1.0.0-alpha.114) (2026-09-08)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.62
* **@lunora/do:** upgraded to 1.0.0-alpha.127

## @lunora/sql-store [1.0.0-alpha.113](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.112...@lunora/sql-store@1.0.0-alpha.113) (2026-09-07)

### Bug Fixes

* **sql-store:** order an untyped global column's numbers numerically ([#656](https://github.com/anolilab/lunora/issues/656)) ([9acccd6](https://github.com/anolilab/lunora/commit/9acccd69060a2049610a1ed9a3de90fc914ed6fa))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.61
* **@lunora/do:** upgraded to 1.0.0-alpha.123

## @lunora/sql-store [1.0.0-alpha.112](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.111...@lunora/sql-store@1.0.0-alpha.112) (2026-09-07)

### Bug Fixes

* **do,shard-engine,runtime,client:** repair four core-path defects ([#649](https://github.com/anolilab/lunora/issues/649)) ([6fb9990](https://github.com/anolilab/lunora/commit/6fb99906617ed2811020d5d2ddeda16b312f8e03))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.35
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.60
* **@lunora/do:** upgraded to 1.0.0-alpha.122

## @lunora/sql-store [1.0.0-alpha.111](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.110...@lunora/sql-store@1.0.0-alpha.111) (2026-09-06)

### ⚠ BREAKING CHANGES

* **shard-engine:** `aggregate`/`groupBy` now refuse a `v.any()` / `v.union()` /
`v.from()` column instead of reducing it. Declare an `aggregateIndex` covering
the `(by, field, op)`, or narrow the column's validator.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* refactor(shard-engine): drop readCdcChanges' inert table filter

The `tables` option narrowed the page to a set of tables, and its docblock said
the shape/poke path read one filtered page per flush. Nothing passed it: both
production callers (`cdc-retention.ts`, `shard-do.ts`) pass `{ limit, sinceSeq }`
only, and the shape/poke path goes through `readCdcChangeKeys`, which takes a
single `table` and returns keys without post-images. The only thing exercising
the option was its own unit test.

It could not simply be wired up either. `tableInClause` binds one parameter per
table name against workerd's cap of 100, unchunked — its sibling
`cdcTouchesTables` chunks at 90 for exactly that reason. And chunking is not the
same shape here: `cdcTouchesTables` is an existence probe that may answer from
any chunk, while this is an ordered, LIMIT-ed page — chunks would have to be
merged back into commit order with the cursor re-derived from the merge, or the
page truncates at whichever chunk filled `limit` first.

So the option goes, the docblock says what the reader actually does, and
`tableInClause` now takes a non-empty set so the parameter cap stays one call
site away rather than one argument. Its test asserts the interleaving a
table-dropping reader would break — a single-table log looks right either way.
* **shard-engine:** `readCdcChanges` no longer accepts `options.tables`. Read one
table's changes through `readCdcChangeKeys`.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

### Bug Fixes

* **shard-engine:** reach global rows through their own by-id facade ([#626](https://github.com/anolilab/lunora/issues/626)) ([7eb4033](https://github.com/anolilab/lunora/commit/7eb40330e4d269918a8dbf8d19323826f6fe1e07))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.33
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.58
* **@lunora/do:** upgraded to 1.0.0-alpha.121

## @lunora/sql-store [1.0.0-alpha.110](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.109...@lunora/sql-store@1.0.0-alpha.110) (2026-09-05)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.57
* **@lunora/do:** upgraded to 1.0.0-alpha.120

## @lunora/sql-store [1.0.0-alpha.109](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.108...@lunora/sql-store@1.0.0-alpha.109) (2026-09-05)

### ⚠ BREAKING CHANGES

* **data:** `LocalMirror`'s `onChange` callback receives a `"diff" | "clear"`
reason argument. A zero-argument callback is unaffected.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(replica): let a replay reach the log's own readers

`events()` promises to yield every entry "continuing with every future
applyEvent / replayFromLog call", but it streams off `state-changed` and
`replayFromLog` emitted only `replay-error`/`ready`. Its phase-1 catch-up loop
exits once, so every entry a replay appended was invisible to a generator
already running. Each replayed entry now emits `state-changed`, the same
notification `applyEvent` emits for the same reason.

The same append also dropped the source entry's `timestamp`, so `EventLog#append`
stamped `Date.now()` and a replay rewrote history to the moment it ran — forty
lines below `applyEvent`, which pins the timestamp deliberately (REPLICA-07) so a
timestamp-dependent reducer stays reproducible. It is pinned on both paths now.

`EventLog#append` discarded an `InputEvent`'s own required `timestamp` the same
way, while `commitAll` has always preserved it; and `getFrom(fromSeq, 0)`
returned `{ entries: [], hasMore: true }`, which spins a paginating caller on a
page it can never advance past — `limit` is now validated like `maxEntries` and
`truncateBelow`'s floor.

Also corrects `TableDiff.id`'s docblock: it describes a `deriveInsertId`
derivation `apply-diff.ts` deliberately no longer does (hashing the diff id into
a row key is what grew the mirror by a row a second).

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(shard-engine): page and rank past a NULL sort column

A rank sort column genuinely holds NULL — `syncRankIndexEntry` writes
`record[field] ?? null`, so a document simply missing the field is a NULL in
`__sort_k<i>__` — and `col > NULL` / `col < NULL` are both UNKNOWN. The
lexicographic seek used NULL-safe `IS` for the prefix equalities but a bare
comparator at the pivot, so:

- the `rankPage` that first reached the NULL group came back EMPTY, with
  `isDone: false` on the page before it, and pagination stopped there; and
- `rank()` returned a confident position counted against a partial set, next to
  a correct total.

Four sites had the same shape (the DO writer's seek and its `countRankBefore`,
and the SQL store's twins of both). All four now go through one
`rankPivotConditionSql`, which is the treatment `pivotCondition` already applies
to the row-store's keyset seek: a NULL pivot resolves to "every non-null row" or
"no row" depending on which side is sought, and a non-null pivot picks up the
NULL group with an `IS NULL` arm when the ordering puts it there. A branch that
cannot match is dropped rather than emitted as an always-false disjunct.

The SQL store's rank `ORDER BY` also named no NULL placement, so on Postgres
(NULLS LAST ascending) the NULL group sat opposite where the seek assumes it is.
It now states the placement for the sort columns the way `compileOrderBySql`
already does for every other read.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(sql-store): round-trip a scalar in an untyped column

`v.any()`, `v.union()` and `v.from()` all store as TEXT — SQLite affinity TEXT,
Postgres TEXT, MySQL LONGTEXT — and `sqliteEncode` keys off the runtime type, so
a number or boolean written to one was COERCED by the engine on the way in: 42
landed as the text `42.0`, `true` (encoded 1) as `1.0`. The decode had no
declared type to reverse that with, so the caller read back a string. The
codec's own docblock claimed a scalar member "round-trips through SQLite's
native column type"; it cannot, and the unit test that pinned the claim called
`sqliteDecode` with a JS value that had never been bound to a column.

`sqliteEncode` now takes the column's kind and writes a number or boolean in
those three kinds in the marked, self-describing form the composites already
use, which `sqliteDecode` reverses by the marker alone. Strings, bigints and
composites keep the storage form they had: the WHERE path binds through the same
function without a kind, and changing them would stop existing equality filters
matching. Equality on an untyped numeric column did not match before this either
(a stored `42.0` never equalled a bound `42`), so nothing regresses.

The kind reaches the encoder only where the caller knows which column it is
filling — insert, upsert's soft-delete update, patch, replace — through
`serializeDocumentColumn`. `serializeColumnValue` stays kind-blind because it
also binds every WHERE comparison and the rank companion's sort keys, where both
sides of a comparison have to agree byte for byte.

The regression test writes and reads through a real column; asserting on
`sqliteDecode` alone is what let this ship.

`api-snapshots/sql-store.api.md` records this widening together with the
`SqlDialect.columnType` one from the MySQL `.unique()` fix that follows, so the
snapshot lands with that commit rather than being written twice.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(hyperdrive): index a .unique() column whole on mysql

InnoDB cannot index a LONGTEXT without a key prefix, `indexKeyPrefix` supplies
191, and the synthesized `.unique()` index went through the same `indexRef` as
every other index — so the constraint enforced uniqueness of the first 191
CHARACTERS. Two distinct 200-character values sharing that prefix raised
ER_DUP_ENTRY, which `mapWriteError` surfaced as "unique constraint violation":
a rejected write with a correct-looking error, on MySQL only, where D1 and
Postgres both accept it.

A `.unique()` character column is now declared `VARCHAR(768)` (768 × 4 bytes
under utf8mb4 is exactly InnoDB's 3072-byte single-column key limit), bytes
`VARBINARY(768)`, and the synthesized index takes no prefix. A value past the
bound is a loud write error rather than a wrong conflict. The numeric kinds and
bigint's `VARCHAR(64)` key were already indexable whole and are unchanged, as
are SQLite and Postgres, which index text of any length.

Pre-existing MySQL tables keep the type they were created with — the same caveat
the column collation carries, and for the same reason: `CREATE TABLE IF NOT
EXISTS` does not reshape one. Converting is
`ALTER TABLE <t> MODIFY <col> VARCHAR(768) COLLATE utf8mb4_0900_bin`.
* **data:** `SqlDialect.columnType` takes an optional second argument
`{ unique?: boolean }`. A dialect implementing the one-argument signature still
satisfies it.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* security(hyperdrive): reject a vector filter shape json cannot represent

The containment-filter guard exists because a filter this store cannot honour
must be an ERROR rather than a silent drop, and its own docblock names the case
it then failed to catch. The walk recursed through `Object.entries`, which is
`[]` for a `Map`, a `Set`, a `Date` or a class instance — so it inspected
nothing and rejected nothing, while `JSON.stringify` turned the value into `{}`.
`metadata @> '{"tenant":{}}'::jsonb` is satisfied by every row that has metadata
at all: a filter that fails OPEN, across tenants.

At the top level it was worse. `Object.keys(someMap).length` is 0, so the
`length > 0` gates skipped both the guard and the containment clause, and the
query went out with no filter on it whatsoever.

Both are now rejected by prototype — the only test that can see a shape whose
own enumerable entries are not its contents — and the guard runs on any filter
that is present rather than on one with countable keys.
* **data:** a `Date` in a metadata filter is now rejected along with `Map`,
`Set` and class instances. Pre-compute it into an equality-shaped metadata field.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* security(d1): decode a studio table as global only when it is

The database browser branched on `schema.tables[table] !== undefined` — whether
the schema declares that NAME — with no `shardMode` check, in six places. But
only a `.global()` table lives in D1, so a same-named `.shardBy()`/root table
describes a Durable Object's storage, not the D1 table being read. A schema
declaring a shard-local `user` alongside better-auth's D1 `user` sent every read
of the D1 table down the schema branch: it was decoded as a `.global()` row, so
the `password|secret|token|hash|salt|credential` redaction never ran, and the
same wrong branch simultaneously disabled the two guards that exist BECAUSE
redaction is imperfect — the eq-filter equality oracle and the facet's masked
bucket. Every site now goes through one `globalTableDefinition`, the test the
admin export/import path already applies.

Two ordering defects in the same reader:

- the page read was `LIMIT ? OFFSET ?` with no ORDER BY, so which rows a page
  contains was up to the plan and two identical requests could disagree — a row
  could appear on two pages or on none. It now orders by the table's `id` (every
  `.global()` table has a TEXT primary key), or `rowid` for an external table
  without one. The shard browser keyset-paginates for the same reason.
- the facet's `ORDER BY count DESC` had no tiebreaker, so which equally-frequent
  values land in the top-N — and whether the result reports `truncated` — was
  planner-dependent. It now breaks ties on the value.

Also corrects the D1 dialect's docblock, which described `bigint` as "serialized
as a decimal string" where the shared encoder writes the order-preserving
40-character key. Both sibling dialects describe it correctly, and this module is
what the `lunora migrate generate` emitter reads for the physical column form.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* test(shard-engine): give the wide-where case more than one condition

`Object.fromEntries(Array.from({ length: 200 }, () => ["title", "kept"]))` is
`{ title: "kept" }` — an object literal holds each key once. The only
behavioural case in the expression-depth-cap suite therefore ran ONE condition
while claiming 200, and passed identically with `compileWhereSql`'s halving-pair
nesting deleted.

It now builds distinct fields. 90 of them, not 200, because the two caps meet
here: one equality binds one parameter and the bound-parameter ceiling the suite
above pins is 100, so a genuinely-200-term `where` is rejected before it can be
executed at all. The structural `widestChain` assertions still cover the full
200 — those were never vacuous, and they are what discriminates against an
un-nested implementation; a flat 90-term AND is well under stock SQLite's
expression-depth limit, so this case cannot.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(d1): teach the migration lexer sqlite's other identifier quotings

The single-statement check models `'…'`, `"…"`, `--` and `/* */`, but not
SQLite's `[…]` or `` `…` `` — both of which it accepts for MS-Access and MySQL
compatibility. A `;` inside either read as the statement terminator, so a
perfectly valid migration was rejected with "contains more than one SQL
statement". Bracket quoting has no escape (it ends at the first `]`); backtick
doubles to escape, like the other two.

Two adjacent inconsistencies in the same class:

- `buildMysqlExec.all` returned mysql2's result verbatim, where mysql2 hands
  back a `ResultSetHeader` rather than a row array for a statement that returns
  no rows. The sibling `fromMysql2` normalises that to `[]`; two adapters over
  one driver disagreeing about the same shape is how a caller ends up indexing
  into a non-array. Unreachable today.
- `advanceClientWatermark`'s module docblock said the watermark advances "in the
  same transaction" as the writes, while the function's own docblock forty lines
  down says it is NOT atomic with them. Both paths exist (`shard-do.ts`); the
  module doc was the over-broad one and now names which is which.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(sql-store,d1,replica): close the review gaps in the round-26 data fixes

Five review findings, each verified against the code before it was acted on.

A UNIQUE index declared in `definition.indexes` never got the treatment a
`.unique()` column got. `indexRef` consulted only the validator's own flag, so a
declared unique index on a plain text field kept `LONGTEXT` and a `(191)` key
prefix — enforcing uniqueness of the first 191 characters, which is the same
false `ER_DUP_ENTRY` the column flag was fixed for, reachable through the other
producer. Both producers now feed one `fullValueIndexedFields` set that decides
the column type and the prefix together.

A COMPOSITE unique index cannot be handled that way: InnoDB caps a key at 3072
bytes, so bounding two columns to 768 characters each overflows it. Those are now
refused at migration time rather than silently prefixed, because a prefixed
composite UNIQUE constrains something other than what was declared.

The studio page reader chose its ORDER BY column with a test that conflated the
two table kinds. `resolveColumns` returns DISPLAY names for a `.global()` table
(`_id`, whose physical column is `id`) and PHYSICAL names for an external one, so
an external table carrying a literal `_id` column ordered by an `id` it does not
have. External tables are asked for their own primary key instead, which also
covers `WITHOUT ROWID` — those have no `rowid` to fall back on.

`subscribeToMirror` could lose a clear. `applyDiff` fans out to every `onChange`
listener, and one of them may call `clearData()` while this listener is mid-frame;
the assignment at the end of the callback then restored the map the clear had just
reset, so the next identical frame reported no changes over an emptied table. The
frame now captures a clear generation and publishes only if it still holds.

Two docblocks corrected: `mergeDiffs` promised that distinct child sequences mint
distinct ids, which an optional `id`, a shared `timestamp` fallback and a 64-bit
digest all defeat; and the watermark contract cited
`commitMutationBookkeeping(…, { strict })`, which takes no such argument — it
calls `advanceClientMutationWatermark({ strict: true })`. Also dropped an
edit-history sentence that described a previous wording rather than the contract.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

### Bug Fixes

* **auth,sql-store,codegen:** stop the auth migrator killing the isolate, and the global sweep re-running per request ([#613](https://github.com/anolilab/lunora/issues/613)) ([f170c82](https://github.com/anolilab/lunora/commit/f170c82b07857dad3053660d558a513e484309e8)), closes [#599](https://github.com/anolilab/lunora/issues/599) [#601](https://github.com/anolilab/lunora/issues/601) [#600](https://github.com/anolilab/lunora/issues/600) [#601](https://github.com/anolilab/lunora/issues/601)
* **data:** stop the mirror, rank pagination and three adapters returning wrong answers ([#604](https://github.com/anolilab/lunora/issues/604)) ([fb4a70c](https://github.com/anolilab/lunora/commit/fb4a70cd55131f72d2f5e3b8431d8396cdb8ee5a))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.32
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.56
* **@lunora/do:** upgraded to 1.0.0-alpha.118

## @lunora/sql-store [1.0.0-alpha.108](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.107...@lunora/sql-store@1.0.0-alpha.108) (2026-09-04)

### ⚠ BREAKING CHANGES

* `MaterializerReducer` returns `S | typeof UNHANDLED` and `Materializer.apply`
returns a boolean. A reducer that signalled "not my event type" by returning the input state must
return `UNHANDLED`; returning the state now means "handled, nothing to do". `EventLogDO`'s
`GET /state` (and `EventLogDOClient.getState`) answers 413 past 1000 entries.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(codegen): withhold the vector wiring from the shard on a host with no vector store

The platform gate's `vectorStore` verdict reached `emitServer` and `emitApp` and not `emitShard`,
which recomputed the flag from `schema.vectorIndexes` instead. Running codegen for a target rating
`vectorStore: "unsupported"` produced a `generated.shard` byte-identical to the Cloudflare one — the
`@lunora/bindings/vectors` imports, the `createVectorSyncHook` write hook and `vectors` on the
runtime ctx all emitted — while the type surface was correctly withheld. `emitShard` now takes
`hasVectors` like its siblings, and the shard-key namespace fragment (with the `ROOT_SHARD_NAME`
import only it reads) is gated with it. `assertRequiredPackages` was a fourth consumer of the raw
count and hard-failed the build unless the app installed `@lunora/bindings` for an import the
emitted code no longer contains; it now takes the same verdict.

The regression test asserted one of the three emitters, which is how this shipped; it now asserts
all three, plus the required-package check and the sharded fragment.

Also closed, all the same class of a check that skips the caller it exists for:

- A `defineSchemaExtension` key was never validated on either path, and the package-runtime path
  validated no table names at all — so `defineSchemaExtension("rate-limit", …)` died in emit with an
  unlocated `INTERNAL` naming `rate-limit_buckets`, a table the user never typed. Both are checked
  now at the single point both paths namespace through, with a `file:line:column` diagnostic.
- `assertNoNamespaceCollisions` was fed functions and mutators only, so two `.stream()` route files
  sanitizing to one namespace emitted a duplicate key into both the `HttpStreamsRef` interface
  (TS2300) and its object literal (TS1117) — the exact failure the assert exists to name. It now
  runs once per emitted namespace space.
- Two `NODE_CAPABILITIES` notes asserted the opposite of the code they describe, in the matrix
  codegen trusts to decide whether an app can target a host: `objectStorage` claimed the bucket
  folds `A`/`a` into one object where the code percent-escapes `A-Z` to prevent exactly that, and
  `workflows` listed "terminate is not a barrier" as a gap where the host has a barrier, a guarded
  store, and a test named for it.
- `createNodePlatform` bound nothing for `globalTables`, the fourth `emulated`, gate-bearing
  capability beside queues / workflows / object storage — so an app with one `.global()` table
  passed codegen green and failed at the first global read with nothing upstream having warned. It
  composes `createNodeGlobalStore` from a `globalTablesPath` now, on the same declare-or-omit rule
  the bucket follows.
- The reference host supplied the one `SchedulerHost.cron` shape the contract forbids (declared and
  silently inert), and the TCK leg that would catch it skipped itself because it also keyed on
  `cronTicks`, which such a host never has.
* the host conformance suite now fails a host that declares `SchedulerHost.cron`
without a `cronTicks` observer instead of skipping the leg; a host with no dynamic cron must omit
the method, as the contract already required. `createReferenceHost` no longer implements `cron`.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(shard-engine): stop silent data loss on CDC replay, relay pokes and durable streams

Three defects on the data plane, each one a place where a write, a delivery or a
transcript went missing with no error anywhere.

CDC replay's `replace` fallback carried no table scope, so it fell back to
`locateRowById(id, undefined)` — a probe over every non-global table that rests
on ids being unique across tables. That premise is false for `.source()` tables:
`liftSourceId` sets `_id` to the upstream natural primary key, so two sourced
tables with `id serial` both own a row whose id is `"1"`, and an orders update
was written into the users row. This is the normal update path, not a corner —
the incremental tick emits `op: "insert"` for a changed existing row, the PK
collision maps to a ConflictError, and the catch takes the unscoped replace. The
delete and insert siblings in the same function already carried the table.

A relay's per-socket cohort memos lived only in an instance WeakMap while
`ShardDO` builds a fresh `RelayMember` on every wake and the hibernatable sockets
survive. One eviction — the steady state, since the keepalive answers pings from
the hibernation auto-response without waking the DO — emptied them, every socket
was skipped, and the relay still answered 204, so the owner advanced the cohort
frontier and no later poke could reopen the range. They are now durable in
`__lunora_relay_memos`, hydrated on a cold miss and dropped through the same
`releaseRelayShapes` hook that retires the owner's proxy registrations, the way
`__shape_poke_cursor` and `__lunora_relay_shapes` already are. Deliveries also
gate on `trySendFrame`'s boolean instead of discarding it: a memo advanced past
frames that never left froze that shape the same way, and over-counted the
fan-out metric.

A durable-stream run whose row a TTL sweep took mid-production orphaned every
chunk it appended afterwards — the sweep's chunk delete is scoped by a subselect
over the run table, so no future sweep could reach them — and because
`appendStreamChunk` is `INSERT OR IGNORE`, the next run under that key silently
inherited them at the colliding seqs. The terminal now reclaims the chunks when
its run row is gone, and a fresh claim clears the key before inserting. Sweeping
on every attach makes the mid-run window easier to hit, not harder.
* a relay DO's `RelayHost.sql()` is now load-bearing rather than
owner-only; the engine conformance suite drives it on the host under test, so a
host whose SQL cannot carry the memos fails the suite instead of silently
freezing its subscribers after the first wake.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(shard-engine)!: report an undelivered relay poke instead of pinning the memo

The relay's delivery gate held a socket's cohort memo back when `trySendFrame`
returned false, and answered 204 regardless. That inverts the repair it was
written for. `buildShapePoke` opens each range where the last one closed, so
consecutive pokes are `(A, B]` then `(B, C]` — a memo held at `A` is BEHIND the
next poke's base, `pokeAppliesToMemo` refuses it, and refuses every poke after
it. That is exactly the permanent silent freeze that rule's own docblock
describes, and the relay cannot self-heal out of it: the owner rewinds only on a
non-ok response, and the control channel returned `noContent()` for every poke.

The memo now advances for every socket the poke was applied to, the fan-out
metric counts only the sockets that took every frame, and a poke where those two
differ answers 503 with the counts — which is the signal `rewindShapeCursor`
already acts on, the same way it does for a POST that never landed. The frame
loop is `.map` before `.every`, matching the owner's local path: a short-circuit
emits a `pokeStart` with no `pokeEnd` and strands the client's buffer.

The durable memos move to `ctx-db-relay-memos.ts`, alongside their two siblings,
and hydrate ONCE PER WAKE into a `connectionId`-keyed map rather than lazily per
socket. The per-socket form issued one `WHERE connection_id = ?` per socket in a
single poke handler, on a tier that exists only past the promotion threshold and
whose evicted wake is the steady state. A targeted poke now filters by
`targetConnectionId` before hydrating anything at all.

`__lunora_relay_memos` rows were reclaimed only through `releaseRelayShapes`,
which runs from `webSocketClose` — never dispatched for a server-initiated close,
so an expired-credential drop leaked every row it held. A relay clears the table
when it loses its last socket, the one moment every remaining row is provably
dead.

Also: `ctx-db-relay-shapes`'s cost docblock claimed the relayed path was strictly
cheaper per subscriber, which stopped being true the moment a per-subscriber memo
row landed beside the cohort row; it now describes what the code does and records
the per-cohort question as open. `durable-stream`'s three copies of the chunk
delete are one `deleteStreamChunks`.
* `RelayLink.onShapePoke` returns `RelayPokeDelivery`
(`{ delivered, matched }`) rather than a bare delivered count, and a relay's
`relay_shape_poke` response is 503 rather than 204 when a matched socket did not
take the poke.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(sql-store)!: decode untyped bigint keys and key mirror rows by content

`sqliteEncode` keys off the runtime JS type, so a bigint written to a `v.any()` /
`v.union()` / `v.from()` column is stored as the same order-preserving key a declared
`v.bigint()` column gets — but `sqliteDecode` returned it verbatim, so the column read back
as 40 characters of padding. The min/max companion inherited that: `mayHoldBigintKey`
matched those kinds and folded them in JS, but the fold coerced the padded string to
`undefined`, so deleting a group's stored extreme left the companion on a stale value. Decode
through `decodeBigintSqlKey` instead, which fixes the round-trip and the fold in one place.

That test is by SHAPE — exactly 40 characters, `"0"` or `"1"` then 39 digits — so a stored
*string* of that shape reads back as a bigint. Preferred to the alternative, which is not "no
ambiguity" but guaranteed corruption of every bigint in every untyped column, on every read.
The unambiguous wire marker cannot carry it instead: `sqliteEncode` returns at its `bigint`
branch first, takes no column kind, and doubles as `serializeColumnValue`, so a second storage
form would never match a WHERE binding built from the first. The collision is pinned by a test.

The JS fold reads every surviving row of a group, and `mayHoldBigintKey` matches columns holding
no bigint at all (`v.union(v.number(), v.null())`), so one extreme-removing write against a
200k-row group put 200k rows in the isolate. It now pages by keyset on `id`, the shape
`ensureRankBackfilled` already uses.
* `deriveInsertId` keys an id-less insert by the row's CONTENT rather than by
the diff that carried it. `subscribeToMirror` re-emits an un-keyed row (an aggregate, or a
projection dropping the pk) on every frame and stamps each frame with `Date.now()`, so the old
digest minted a fresh key per frame: a shard writing once a second grew the mirror by ~86,400
rows a day, nothing ever removed them, and every read returned the whole history. Two id-less
inserts carrying identical data now collapse onto one row — nothing downstream can tell them
apart, so that is the only key that stays stable across replays. Derived ids change value.

Also: `applyDiffInto` accepts a `bigint` primary key, matching the SQLite path that already
did — the two disagreed on where an int64-keyed row lands. And the `unknownEventHandling`
docblock now says it reacts only to a reducer explicitly returning `UNHANDLED`, since one that
returns `state` for an unrecognised type makes `"fail"`/`"warn"` inert.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(codegen): gate the studio's vector page on the platform verdict

`buildStudioFeatures` was fed the raw `.vectorize()` count and the raw
`@lunora/bindings` dependency, so a `target: "node"` build emitted
`studioFeatures.vectors: true` into the generated shard and the studio rendered
its Vector browser nav entry — advertising a binding the same build had just
withheld `ctx.vectors` and the whole Vectorize wiring for. The verdict now AND's
the entire expression, so both arms fall together; it is the one feature a signal
can force off, because failing open against a host with no vector binding points
the nav at what was withheld.

`hasVectors` also meant two different things across the three emitters that take
it: `emitServer` and `emitShard` took the platform verdict and AND'd the schema
count internally, while `emitApp` took the CONJUNCTION under the same prop name,
with optional-vs-required as the only tell. All three now take the raw verdict
and AND internally — `emitApp` gets the declaration as `vectorIndexCount` — so
the "declared but gated" decision is made in one place per emitter instead of
per call site. `platformGate.signals.vectorStore !== false` is named once per
call-site file rather than re-derived four times.

Also in this change:

- The shard emitter's docblock still said the `@lunora/bindings/vectors` import
  hangs on the schema alone; it is conditioned on the platform verdict too.
- `NodePlatform.globalTables` claimed to close the hole where a store nobody
  bound fails at the first global read. It does not: `.global()` reaches its
  backend only through `createShardCtxDb({ globalDb })`, `globalDb` comes only
  from the generated shard's `d1`/`hyperdriveGlobal` thunks, and this
  composition root builds no shard DO. Softened to what it is — a building block
  — with the hop a caller has to make written down. Wiring it end to end was the
  alternative and is out of reach here: nothing in this package constructs a
  generated shard to route a global read through.
- The `objectStorage` capability note claimed a lowercase key maps to a
  byte-identical filename unconditionally; `%`, `:` and a trailing `.`/space are
  escaped too. Corrected in the matrix and its verbatim docs copy.
- `EXTENSION_KEY_IDENTIFIER_RE` was a second copy of `TABLE_NAME_IDENTIFIER_RE`
  in a module that already imports from its home; the constant is exported and
  reused.
- `assertTableNameAllowed` ran twice on the AST path, which throws at the precise
  name node first, so the coarse second gate only ever fired for the
  package-runtime path. Moved to that path, where the check was actually missing.
- `RequiredPackageOptions` was a one-field options object with one caller and no
  importer; it is a positional parameter now.
- Four copies of the same `emulated` ⇒ codegen-emits-the-surface argument in
  `node-platform.ts` are one copy, on the composition comment.
* `EmitAppOptions.hasVectors` is optional and now means the
platform's `vectorStore` verdict, not "emit `.vectors()`" — pass the schema's
index count as the new `vectorIndexCount` alongside it. `assertRequiredPackages`
and `requiredPackagesFor` take the verdict as a positional `hasVectors` argument
and the `RequiredPackageOptions` type is gone.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(payment): stop losing refunds, retried captures and chargeback amounts

Four money-path defects on the webhook ledger, each of which left the store holding a number
that did not match the money the provider had actually moved.

**Creem refunds never reached the ledger.** `refund.created` keyed the session on
`transaction.id`, but every Creem payment row is written under the CHECKOUT id
(`checkout.completed` stores `CheckoutEntity.id`, and `getPaymentStatus` retrieves the same id
via `checkouts.retrieve`). `RefundEntity.transaction` is required while `checkout` is optional,
so the transaction read always won and the checkout fallback was dead code. Every dashboard
refund therefore hit a nonexistent row: orphaned, 500, one retry, then silently unhandled, with
the row left `captured` and `refundedAmount = 0` forever. Creem's `refundPayment` throws, so
this webhook is the only path a Creem refund has. The existing regression test pinned the bug
(it asserted `sessionId === "tx_1"` from a fixture with no `checkout`); it now asserts the
checkout id from a fixture carrying both fields, plus a second test that pins the refund key
against the key `checkout.completed` writes.

**A payment that failed and then succeeded was dropped.** `failed` was modelled as terminal,
but a declined Stripe PaymentIntent returns to `requires_payment_method` and the same `pi_` can
be confirmed again and reach `succeeded` (or `requires_capture` on a manual-capture intent).
The confirming `payment_intent.succeeded` was rejected as `illegal_transition` with a 200, so
Stripe stopped retrying while the money was captured and the row read `failed` with
`capturedAmount = 0`. `failed` now permits exactly the transitions the provider performs —
`capture`, `authorize`, and a `fail` self-loop for a second decline on the same intent — while
refunds stay illegal, since nothing was captured to reverse. `failed` accordingly leaves
`PAYMENT_TERMINAL_STATES`, so a reconcile sweep over non-terminal rows now covers it.

**A lost Dodo chargeback reversed zero.** `GetDispute.amount` is a string, so `readNumber`
yielded `undefined` and a lost dispute recorded `0` while moving the row to
`partially_refunded`. The fixture used a number the real API never sends, so the gate asserted
nothing. A whole-number string is now read as minor units, matching every money field Dodo does
document; a non-integer string is refused rather than scaled, because the dispute amount's unit
is undocumented and choosing between "25.00" meaning 25 and meaning 2500 is a 100x error on a
reversal — the action then carries no amount, which records a full reversal with the money
untouched instead of a guessed figure. No other numeric read in that adapter reads a field the
SDK types as a string.

**Every provider guide taught the webhook wiring the overview forbids.** All five pages wired
the route with `Response.json(await ctx.runAction(...))`, which collapses the deliberate 500 on
an orphaned event to a 200 and makes the whole orphan/one-retry mechanism inert for anyone who
copies a provider page. They now use `webhookResponse`, and a new test asserts no docs page
regresses to the hand-built response.

Also corrects the `paymentsFromContext` comment that claimed `??` normalises an empty-string
identity to `undefined`; it does not, and the invariant rests on the authorizer's `trim()`
clause, which the comment now says so nobody removes it.
* `PAYMENT_TERMINAL_STATES` no longer contains `failed`, and the payment FSM
accepts `capture`, `authorize` and `fail` out of `failed`. A caller sweeping non-terminal rows
will now include failed payments, which is the point: they may have succeeded on a retry.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* test(codegen): stop pinning the heaviest suite below the shared timeout

Every full `vis run test:coverage` sweep reported one or two
`Error: Test timed out in 10000ms` from `codegen:test:coverage` with zero
assertion failures, varying which specs lost the race. Run alone the project
passed 1674/1674. That was written off as sweep contention five sweeps running,
which made a real codegen failure indistinguishable from the noise.

It was not generic contention. `getVitestConfig` stopped keying its timeouts on
`process.env.CI` and settled on a flat 30s, because `vis` fans the suite across
a developer's machine while CI gets a dedicated runner — local is the MORE
contended environment and the ternary gave it the shorter fuse. Two packages
kept hand-rolled copies of the old idiom and were missed. codegen's read
`CI ? 60_000 : 10_000`, so the intent was double headroom but the effect was
that the single heaviest suite in the repo ran at a THIRD of the shared ceiling
— the one project pinned below the default.

Measured, the 10s ceiling was not margin at all. Nearly every codegen spec
builds a fresh ts-morph `Project`; constructing one costs ~1ms, but the first
type-checker query against it builds a TypeScript program and parses
`lib.d.ts` at 390-710ms, paid again per Project because nothing is shared.

    codegen alone, coverage      20 specs >5s, slowest 10,625ms -> FAILED
    sweep-shaped (slots=5+load)  13 specs >5s, slowest  9,459ms -> 5% margin

Both configs now use a flat timeout. The specs cannot be made cheaper by
sharing a Project: they overwrite the same fixture paths and assert on which
declarations are visible, so reuse would leak one case's types into the next.
Concurrency is already handled — codegen inherits the `VIS_TASK_SLOTS` worker
cap from the shared config; only the timeout half of that fix was missing. No
assertion changed.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(advisor): stop the KV IDOR lint failing builds on internal procedures

`kv_unscoped_user_key_idor` is the third arg-derived sink at ERROR, and the only one without the
`internal` downgrade its two siblings carry. ERROR is the build-failing tier (`advisory-gate`
defaults `strictAdvisories` on in CI), so an `internalMutation` doing `ctx.kv.put(args.key, …)`
aborted `lunora codegen` / `lunora deploy` over "any caller can read/overwrite/delete another user's
entry" — false by construction for a procedure no caller can reach. The evidence was missing too:
`run-codegen` handed the resolved function table to the owner-field and storage-key discovers and
not to the KV one, so `AdvisorKvKeyAccess` had no visibility to branch on.
* `AdvisorKvKeyAccess` and `KvKeyAccessIR` gain an optional `visibility`, and
`discoverKvKeyAccesses` takes the function table as a third argument (defaulted, matching its two
siblings). Findings for `internal` procedures now emit at INFO/INTERNAL, and every finding's
metadata carries `visibility`.

Also in the advisor:

- `workflow_unused` guarded on the DECLARATION array and defaulted the usage array, so `workflows`
  without `workflowCalls` reported every declared workflow as never started — a verdict about call
  sites nobody supplied. It now requires both, which is what `geo_index_unused`'s comment already
  claimed it did.
- `parseAdvisorMap` validated every field `compareToBaseline` dereferences except `checks`, which
  `checksWorsened` calls `.map` on. A row of `checks: {}` survives `?? []` and threw a TypeError
  inside the CI gate — the merge-conflicted-artifact case the docblock says it defends against.
- Column masking was documented two opposite ways in one package: the relation-load evidence
  modules said masking does not descend into `with` hops, while the lint implements (and the runtime
  does) the opposite — the loader applies the READING procedure's policy at every depth. Corrected
  in all three places.
- The docs advertised a `Lint.weight` override that no interface declares and nothing reads;
  dropped, along with the `weightOf` seam in `attributeFindings` that existed only for it. The docs
  also claimed `parseAdvisorMap` rejects an older-version baseline, which `baseline.ts` deliberately
  does not.

Four gates asserted nothing for the shape production emits, all now covered:

- `fan_out_breadth` was only ever exercised with a `group` set, yet the runtime's `ShardTrafficEntry`
  has no such field — the ungrouped deployment-wide prose and cacheKey every real run produces were
  asserted nowhere. Same for `hot_shard`'s root-shard label (`shardKey: ""`).
- `relation_references_unknown_field`'s `many`-side column swap — its only non-trivial logic — had
  three fixtures, all `r.one`. Dropping the swap raises a false ERROR on every to-many relation.
- `allow_unauthenticated_shard_access_enabled` had no fixture for the `lunora()` callee, which per
  its own docblock is the only way a default-Vite app can set the flag.
- `circular_fk`'s Johnson unblock cascade had no fixture; without it a real cycle is silently
  dropped while all ten existing tests stay green. The MAX_CYCLES cap was untested too, and the
  rotation the docblock calls load-bearing genuinely is — the search order is locale-collated while
  the rotation compares by codepoint, and they disagree on mixed-case names.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* security(do)!: close the socket-plane gaps in the stream cap, expiry drop and admin gate

Three defects on the WebSocket path, each one a control the code claims to enforce and does not.

`MAX_STREAMS_PER_SOCKET` was defeated by re-sending one stream id. The cap reads `cancellers.size`
and `id` comes straight off the client frame, so N `stream` frames sharing an id all passed the cap
and each started its own pump under a single map entry. The overwritten `AbortController` became
unreachable (neither `unsubscribe` nor `webSocketClose` could abort it) and whichever pump finished
first deleted the entry its siblings were still cancelled through. A duplicate id is now refused
with the new `STREAM_ID_IN_USE` code. The cap itself was asserted by no test at all; it is now
pinned, together with the duplicate-id case.

The credential-expiry drop ran on four of five outbound socket paths. Whisper fan-out skipped it,
and on the canonical whisper workload — presence, cursors, typing indicators — none of the other
four ever fires: no SQLite write means no refresh flush, no shape poke and no global poll, and a
passive receiver sends nothing inbound. A lapsed socket kept receiving every whisper on its joined
topics, including the sender's userId, for its whole life. The same gap existed on three further
outbound paths found by sweeping every send site: the legacy `broadcastDelta` fan-out, and both
stream pumps, where the inbound check ran once on the frame that started a run that can outlive the
credential by hours. All four now drop the socket.

An admin socket was never re-authorized. `refreshSubscriptions` recomputed `isAdmin` from the
function path alone, two lines below an `isPaidFunction` re-check that exists precisely because the
registration-time gate can no longer see a later change. Rotating or clearing `LUNORA_ADMIN_TOKEN`
closed the HTTP admin plane instantly and closed nothing here: the 60-second sub-token bounded only
how long an attacker had to OPEN a socket that then served `runSql`, `readTablePage` and `getLogs`
output indefinitely, and `isSocketExpired` cannot help because an admin socket carries no identity
expiry. The upgrade now stamps an HMAC fingerprint of the authorizing token on the attachment, and
both the subscribe gate and the refresh path re-derive it from `env` and compare exactly, so a
rotation revokes the live socket. Fails closed on an unset token, an unstamped attachment, or a
mismatch.
* `SocketAttachment` gains `adminBinding`, and an admin socket without one is
refused. Attachments minted before this change lose their admin subscriptions at the next flush;
clients reconnect and re-upgrade. `ERROR_CATALOG` gains `STREAM_ID_IN_USE` (409).

Also corrects two comments that asserted properties the adjacent code does not provide:
`withRequestIdentity` claimed a single caller and used that to argue it is race-free, but
`dispatchLifecycle` is a second caller reached from `webSocketClose`; and
`x-lunora-shard-binding` was documented as riding every forwarded request when the owner `/rpc`
path never sends it.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(studio): stop reporting verdicts for checks that never ran

Six defects where a panel answered confidently about work the server never did, plus the two
gates that were sitting on the worst of them.

Permissions playground: the probe dispatched `runAs` with whatever was in "Run as (userId)",
including nothing. The server rejects a blank `userId` with a BAD_REQUEST before dispatching,
and the probe's catch-all painted every throw as a red **Denied** — a security-diagnostic tool
answering DENY for a call that was never made, invited by the field's own "Leave empty to run
as admin" placeholder. The guard now lives in the shared probe (the function runner and the CLI
already had it at their own dispatch sites) and refuses with a neutral "Not run" outcome; the
placeholder says the field is required. The happy-path test clicked Run with the field empty
and passed only because the mock answered `runAs` unconditionally — the mock now models the
server's own argument validation.

Storage integrity check: past 10,000 bucket keys the check deliberately skips the RPC, and the
failure path bails the same way; both set `references = []`, which the panel renders as "No
dangling references. Every record's file reference points at an object that exists in the
bucket." The truncation warning written for exactly that case was nested inside the
`length > 0` branch, so it could never appear there. A check with no verdict now reports none
(`undefined`), the notice renders independently, and the all-clear needs a completed scan. A
bucket of exactly the cap that enumerated to its end is no longer called truncated.

KV browser: clicking Filter cleared the key list but only re-keyed the load effect when the
prefix changed, so a no-op Filter — including the very first click — blanked the list for the
rest of the session. The action bumps the reload nonce.

Studio shell: the login gate opens on the raw token while the client was built from the
debounced one, so every panel's first admin read after a login ran on a credential-less client
for 300 ms. The mirror now snaps on the empty/non-empty transition; editing an existing token
stays debounced.

`useAdminSpec`: the "fetcher must be stable" contract was violated at both call sites, and
because `classify` mints a fresh object every settled fetch re-rendered and refetched. Under
vitest the loop is unbounded (a test asserting one fetch times out); in the build only React
Compiler's silent bail held it. The effect reads both callbacks through effect events, so it is
keyed on `inlineSpec` alone and a caller cannot get it wrong.

Bulk drain: `written` was assigned only from the resolved result, so a failed delete/patch
always reported "at least 0 rows were already deleted" no matter how many batches had committed.
The count is accumulated at the transport, where a batch is on disk the moment its call
resolves.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(client): hold, never destroy, an offline write of unknown identity

The built-in offline queue purged the queuing user's own durable writes on every
reload. `passesReplayIdentityGate` had no branch for "nobody signed in yet": the
constructor hydrates the queue and opens a socket itself, the socket's `open`
flushes with no auth gating, and the app's session resolve lands a tick later —
so a write stamped `subj:u1` met a `null` current identity, was rejected
`OFFLINE_IDENTITY_CHANGED` and unpersisted. Irreversible.

The client already owned the rule: `replayIdentityVerdict` returns `"unknown"`
for exactly that state and its docblock says dropping there destroys the write.
The outbox path honoured it; the queue path — the default for the standalone
client — never did. Both now route through the one verdict, which grew a third
outcome: hold (stay queued and persisted, stamp intact) instead of a boolean.
`rejectQueuedForIdentityChange` gets the same per-item treatment, so signing in
from signed-out no longer drains the signing-in user's own restored writes, and
no longer wipes the whole durable read cache on every cold boot.

The sticky-`subject` machinery that keeps a token refresh from reading as a user
switch was unreachable in production: every shipped adapter calls
`setAuthToken(token)` with no subject, and `useAuth`'s `setToken` gave apps no
way to pass one. `getCurrentUser` now establishes it from the resolved user —
the one call every adapter's identity store already makes — so a refresh keeps
the identity, the queue and the read cache. A subject carried across a token
change is unconfirmed until the next session resolve attributes the NEW
credential, and every replay verdict holds for that window: the client cannot
yet tell a refresh from an account switch, and must not replay one user's writes
under the other's token.

Also: re-stamp `ShardConnection.identity` alongside the queue and watermarks, or
every read cached after a late subject resolve is filed under a fingerprint the
next session's identity gate rejects; bound `clientWatermarks` by identity;
open sockets for queued-write shards when a `crossTabSync` tab self-promotes,
which a write-only shard's restored writes otherwise never got.
* clearing the auth token now clears an established subject. A
credential-less subject would let the next sign-in inherit the previous user's
identity, queue and read cache.

Two tests asserted the destroyed-write behaviour with a signed-out fixture
titled "a different identity"; both are rewritten to hold, with separate cases
for a genuinely different identity that still drops.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* security(server): close the policy gates that failed open on the request edge

`mask()`'s `bypass` was the one policy hook evaluated by TRUTHINESS, and it failed
open: a `bypass` returning a claim rather than a decision (`({ auth }) =>
auth.identity?.role`, the `.can(...)` forgotten) skipped the whole mask for every
caller whose claim was merely present, serving `ssn` / `email` / `hashedPassword`
raw with no error and nothing in the logs. Narrowed to `=== true`, matching every
sibling gate. No test covered it; one now returns a truthy non-boolean and asserts
the column stays masked.

`storageRules()` rebuilt `ctx.storage` as an allowlist literal and dropped
`deleteAfterCommit`, which the generated ctx installs on every dispatch that can
host a mutation handler — so a guarded mutation threw a bare `TypeError` on a
method its own type promises. It is now a guarded method, gated as a `delete` at
ENQUEUE time (the queue replays `delete(key)` after the transaction commits, past
every wrapper, so the enqueue is the only point a rule can see the key).

`ctx.db.system` reached the same R2 adapter `storageRules` fences, ungated: a query
under a `read` prefix rule could still enumerate key/size/sha256 for every object
in the bucket, and fetch any one by key. Bytes were gated; keys and hashes were
not. The middleware now rewrites `ctx.db.system` too — the `_storage` enumeration
is filtered to the objects that clear both `list` and `read`, and the by-key `get`
is refused like `getMetadata`/`head`. `list` rules consequently govern something
real, which their docblock previously admitted they did not.
* `httpRoute(...).output(v)` now binds `.stream()`, so a stream
handler must yield the declared output type and each chunk is parsed through the
validator before its SSE frame is written. `.output()` used to be accepted and
silently discarded on a stream route — SSE was the one result path that skipped
`applyOutput`, whose contract is that every transport routes through it. A chunk
that violates the schema ends the stream with a redacted `event: error` frame.
* `defineListArgs(...).toQueryArgs()` now rejects an over-long
`in`/`notIn` array instead of truncating it, matching what the validated `.input()`
path does with the same value. Truncating `in` merely narrows; truncating `notIn`
DROPPED exclusions and returned rows the caller asked to exclude.

Also in `@lunora/server`:

- `document-history`'s `redact()` now walks `Map` and `Set`. Both round-trip
  through the wire codec and a `Map` holds NAMED keys, so a column holding
  `new Map([["refreshToken", tok]])` was retained verbatim against the module's
  "secret-shaped fields are dropped recursively" claim.
- `listForDocument`'s `limit` is clamped. It was the one preset read with no
  ceiling on `take()`, and it returns full un-RLS'd row snapshots.
- `defineActionCache`'s "What it does not do" now states that the cache is global:
  the key is `(name, args)` with no identity component, so a `compute` closure that
  reads `ctx.auth.userId` serves one caller's result to every other caller.

In `@lunora/runtime`:

- `serverQuery` and an `httpRoute`'s `ctx.run*` skipped `assertDispatchableEnvelope`,
  leaving the RLS-blind `__lunora_relation__:*` read reachable single-shard — and
  the shard applies no gate of its own, citing the worker's refusal as the reason.
  The refusal is now one shared guard applied on every dispatch surface, the
  scheduler/cron root included. `ctx.run*` also stamps `x-lunora-system: "1"`, so
  an unguarded dispatch there read raw rows as a trusted caller.
- The two admin RPCs the worker serves itself at `/_lunora/rpc` never evaluated
  `adminGate` (it is scoped to `/_lunora/admin/*` to stay off the data hot path), so
  an Access-only deployment got 403 on the Studio's auth-audit and
  notification-device reads. The grant is now recorded once the envelope has named
  one of them, leaving ordinary RPC traffic untouched.
- `resolveX402Charge` served every paid procedure FREE when `options.functions` was
  absent, under a docblock promising the paywall is fail-closed by construction. It
  warns once now, like the identical missing-registry condition for `replicaReads`.
- `health-routes` sorted by `localeCompare` under a comment claiming snapshot
  stability; `localeCompare` resolves against the runtime's locale and ICU version,
  which the repo says twice in writing. Now UTF-16 code unit.
- The two scheduler admin routes reading a bare `request.json()` read under the
  shared byte budget like every sibling.

New gate: `admin-route-table.test.ts` walks every `/_lunora/admin/*` path declared
in the source through a credential-less worker and asserts none of them answers.
Nothing previously enumerated the route table, so a newly added admin route that
forgets its gate was caught by no test. Verified by ungating one route and watching
it go red.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* chore(shard-engine): record adminBinding on the socket attachment snapshot

`SocketAttachment` gained `adminBinding` when the socket plane started
re-authorizing admin subscriptions, but the type lives in `shard-engine` while
the change landed in `@lunora/do`, so the per-package `api:check` that ran there
never saw this snapshot.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(advisor,platform-node): validate baseline check entries and unwind a failed compose

`parseAdvisorMap` guarded the `checks` container but not its entries, which left the same
defect one level in: `checksWorsened` keys a Map on `check.name` and compares
`check.occurrences` with `>`, so a `null` entry throws inside the CI gate the same way a
`checks: {}` did, and a non-numeric `occurrences` makes every comparison `false` — a corrupt
baseline then reads as "no regression". Both the procedure rows and the project bucket now
require each entry to carry a string `name` and a finite `occurrences`, the only two fields a
baseline's checks are ever read for; `level` and `weight` stay unchecked because nothing reads
them off a baseline.

`createNodePlatform` built the shard connection, the registry and the scheduler before queues,
object storage and global tables. Several of the later steps throw on bad input — a queue whose
dead-letter target nothing declares, a `globalTablesPath` that cannot be opened — and the throw
escaped before any platform object existed, so the sqlite handle (with its WAL/SHM sidecars),
the registry's live shards and the scheduler's armed timers leaked for the life of the process.
Construction now records each resource's own teardown thunk — they are three different shapes,
a bare `dispose()`, a `close()` method and a `dispose()` method — and unwinds them in reverse
on the way out, swallowing a teardown error so the construction error still reaches the caller.
* `close()` unwinds the same list, so it now runs in reverse construction order
(global store, scheduler, registry, shard) rather than the previous scheduler-shard-registry-
global-store order. Scheduler timers still come before the connection they would fire against.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* security(runtime)!: refuse to build an x402 paywall that cannot see its paid functions

`.x402({ price })` tags are read off the `functions` registry, so a worker configured with an
`x402Charge` gate and no registry paywalled nothing: `resolveX402Charge` returned `undefined` for
every path, and EVERY paid procedure dispatched free — no 402, no settlement, no receipt — under
a docblock promising the paywall is fail-closed by construction. The condition warned once per
worker and served the request, trading an authorization hole for a log line nobody reads.

Move the refusal to worker construction: `createWorker` now throws `MISCONFIGURED` when
`x402Charge` is supplied without `functions`, naming both ways to fix it. A misconfigured paywall
should fail at boot with an actionable message, not serve paid functions free at runtime. Per-RPC
refusal was the wrong lever — it would have taken a free app down over a paid-function config,
which is the objection the warn-instead choice was answering; construction-time refusal answers it
without leaving the gate inert.
* `createWorker({ x402Charge })` without `functions` now throws instead of building
a worker that serves paid procedures free. `defineApp()` always supplies the registry, so only a
hand-rolled `createWorker` can hit this; no example or template passes `x402Charge` today.

The identical missing-registry condition on `replicaReads` is left as a warning. It is a placement
optimization, not a gate: inert means every read is served by the shard owner, which is correct and
merely slower, so refusing to boot over it would trade availability for nothing.

Also enforce the studio orphan check's live-key cap during iteration, not only between pages.
`StorageListFunction` is a caller-supplied seam and the admin route returns its result unchanged,
so nothing enforces `objects.length <= limit`; the walk pushed every object of every page and
only then re-tested the cap. An over-sized cursorless page therefore produced a key list past the
bound while reporting `truncated: false` — a complete verdict over work it did not bound. Take
only what fits and mark the walk truncated when a page's keys were dropped.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(replica): key rows on the wire form and bound the /state body

Three defects around the content-derived row id and the event-log DO's unpaged read.

Derived row ids hashed a JSON encoding of the row AFTER the wire decoder had run, so every
value with no own enumerable key rendered as `{}`. A `Date`, a `URL`, a `Map`, a `Set`, an
`ArrayBuffer` and a literal `{}` therefore shared one digest and one mirror row — the upsert
that content-keying exists to enable was overwriting unrelated rows. `NaN`/`+-Infinity`
collapsed onto `null`, a typed array aliased the plain object with the same indices, and a
`bigint` did not hash at all: `JSON.stringify` threw, and in `applyDiffToDb` that throw is
inside the transaction, discarding every well-keyed row in the batch. Encode with
`stableWireKey` (`encodeWire` + `stableStringify`) instead, which is already what
`subscribeToMirror` keys its `known` map with, so the keyed and un-keyed paths now agree on
what "the same row content" means.
* derived ids change for any row holding a `bigint`/`Date`/`Map`/`Set`/`URL`/
bytes/non-finite number, and an `undefined` array element is now distinct from `null`. Pure-
JSON rows are unchanged. `canonicalizeForHash` is gone (it was exported for the bench and
tests only, never from `src/index.ts`).

`MaterializerRuntime.applyEntries` reported an entry as unknown whenever no reducer that RAN
handled it — but a materializer already past the entry's seq does not run. Replaying an entry
to catch up a lagging materializer, over events a snapshot-recovered sibling had applied, was
therefore classified unknown and `"fail"` aborted on an event that was in fact processed.
Unknown now means no materializer handled it, not that the subset still behind it declined.

`GET /state` checked only the entry COUNT, and parsed every payload before that check, so
exactly 1000 valid-but-large entries built the whole body inside a 128 MB isolate. Both bounds
are now decided on the raw rows before a single payload is parsed, `/since` shortens a page
that would exceed the same budget (reporting it through `truncated`/`cursor`), and `/append`
carries a matching per-event cap in the same units — so an event the log accepts is always
readable, and no read can pull more than the cap times the page size.
* `/append` now rejects an event whose serialized payload exceeds 32768
characters, and one with no `payload` at all (which previously reached the NOT NULL column and
surfaced as a 500).

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

### Bug Fixes

* close 4 audit rounds across the data path, request edge, socket plane and money path ([#590](https://github.com/anolilab/lunora/issues/590)) ([c2a8377](https://github.com/anolilab/lunora/commit/c2a8377e01c6b34926a3fe9810b3a404702ab479))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.31
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.55
* **@lunora/do:** upgraded to 1.0.0-alpha.117

## @lunora/sql-store [1.0.0-alpha.107](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.106...@lunora/sql-store@1.0.0-alpha.107) (2026-09-03)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.54
* **@lunora/do:** upgraded to 1.0.0-alpha.116

## @lunora/sql-store [1.0.0-alpha.106](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.105...@lunora/sql-store@1.0.0-alpha.106) (2026-09-03)

### ⚠ BREAKING CHANGES

* 34 public API changes across mail, storage, payment, replica,
studio, workflow, agent, codegen, cli and the shard runtime. The full list is in

### Bug Fixes

* audit rounds 7-11 ([#579](https://github.com/anolilab/lunora/issues/579)) ([224a42a](https://github.com/anolilab/lunora/commit/224a42a741f524e0110da55917c79fd08c90a885))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.30
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.53
* **@lunora/do:** upgraded to 1.0.0-alpha.115

## @lunora/sql-store [1.0.0-alpha.105](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.104...@lunora/sql-store@1.0.0-alpha.105) (2026-09-02)

### ⚠ BREAKING CHANGES

* `lunora import` and `lunora backup restore` against a remote
URL now require `--yes`, as does `lunora seed --reset` off a TTY.
`lunora deploy --allow-schema-drift` no longer advances the schema baseline;
use `--update-schema-baseline` for that.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(protocol): close the wire-codec divergences the fixture never asserted

All eight non-JS ports accepted a map entry with MORE than two elements while
the reference rejects it, so `[["k","v","EXTRA"]]` threw in the JS client and the
Durable Object runtime and decoded to `Map{k→v}` everywhere else — two peers of
one deployment reading different values from identical bytes.

The cause is instructive: an earlier fix hardened the reference in both
directions and added only the too-short case to
`protocol/fixtures/wire-codec.json`. Every port was written against the fixture,
not against the reference, so the too-long half was never implemented. The
fixture is the contract, and it was incomplete.

So each divergence here is fixed fixture-first — add the entry, watch all eight
go red, then fix — which is both the repair and the permanent guard. Kotlin
turned out to have no map-entry check at all, and its rejection helper was
catching the resulting `ClassCastException` only by accident.

Also aligned: a typed-array payload whose byte length is not a multiple of its
element size is now rejected rather than handed back as raw bytes for the
consumer to misread; an unknown typed-array constructor name decodes to raw
bytes and drops the name, which is what the protocol README already specified
and only the reference did, and which matters because the name survived into
`stableWireKey` and therefore into subscription dedup; and duplicate map keys
collapse last-wins to match the reference. That last one was measured rather
than assumed — `Map.prototype.set` overwrites at the FIRST occurrence's position
and collapses under SameValueZero, so bigint keys merge while structurally equal
`Date` and bytes keys do not, and a second fixture case pins that half.

Python's decoder leaked `IndexError`, `TypeError` and `ValueError` out of a read
loop whose guard catches only `WireFormatError`, so one malformed frame killed
every subscription on the client — and on the built-in socket path it was
swallowed instead, leaving the query silently stale. Fixed at the source: the
decoder now raises only `WireFormatError`, and `_is_bigint_literal` no longer
uses Unicode-aware `str.isdigit()`, which accepted digits `int()` refuses. A
string `set`/`arr` payload decoded to a set of its characters — inventing data —
where the `map` branch in the same file already had the type guard its siblings
lacked; Ruby raised a `NoMethodError` its own assertion could not accept. Java
and Kotlin charged the WebSocket frame envelope against the value's depth
budget, so a value the reference legitimately encodes at the cap produced a
frame they refused.

Two reference behaviours are tightened rather than reproduced. A payload-less
`date` decoded `undefined` into an Invalid Date and re-encoded it as a NaN
timestamp, and a non-object `error` props slot ran `Object.keys` over a string
and produced `{0:"a",1:"b"}` where every port produced `{}`. Both are JS
accidents rather than contracts, both are shapes `encodeWire` never emits, and
every port already rejected them — so the reference now agrees with the ports
instead of eight languages reproducing the accident.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(sql-store): store a global bigint in an order-preserving key

`v.bigint()` on a `.global()` table was stored as plain decimal text, so every
range filter, `ORDER BY`, page cursor and `MAX` over it compared
lexicographically. `where: { cents: { gt: 9n } }` returned ZERO rows while 10n
and 100n sat in the table, and `max` answered 9 for a set whose maximum was 100.
`=` stayed exact under both encodings, which is why nothing ever surfaced
loudly and five audit rounds went past it.

The shard plane solved this and says so in its own comment: "Plain decimal text
(`"10"`) is exact for `=` but sorts `"9"` after `"10"`, so ranges and `ORDER BY`
would silently return the wrong rows instead." Same schema, `.shardBy()`
correct, `.global()` wrong. That encoder is now exported and imported rather
than restated — a second copy of an order-preserving encoding is the thing that
drifts, and a cross-plane parity test compares the two answers row for row.

A backfill ships with it, because read-tolerance alone would be a NEW silent
break: with the format changed, `eq: 10n` binds the key and stops matching a row
written as `"10"`. The rewrite is keyset-paged and in-place, self-terminating
(its probe matches nothing on a converted table), and the decoder still reads
plain decimal text so no row is garbage mid-conversion. Reductions over a padded
key are refused with a typed error naming the aggregate index that answers them,
where `sum` past 2^53 previously escaped as a raw driver `RangeError`.

MySQL `.global()` tables inherited `utf8mb4_0900_ai_ci`, folding distinct values
together: `count` for tenant "Acme" answered 3 where two rows were "Acme" and
one "acme", `.unique()` rejected `alice@` against `Alice@`, and `rankPage`
partitioned by tenant returned another tenant's row. Every character column now
declares `utf8mb4_0900_bin` — column-level because a column's own collation
beats the connection's on every `column = 'literal'` comparison, and the `0900`
variant because `utf8mb4_bin` is PAD SPACE and would still disagree with SQLite
and Postgres on trailing whitespace. Pre-existing tables keep their collation;
`CREATE TABLE IF NOT EXISTS` cannot reshape one, so that is an operator `ALTER`,
documented in the dialect.

Three more: adding a field to an existing global table provisioned nothing and
every later insert died on `table p has no column named slug` — an untyped
driver message that never mentioned `lunora migrate` — while two siblings in the
same package already ALTER their own tables; `patch`/`replace`/`delete` ran
their compare-and-swap through `all`, which had no `onBookmark`, so D1's session
bookmark never advanced and read-your-writes was lost for exactly the write path
it exists for; and the admin import iterated only declared columns, so a field
renamed since the snapshot was dropped and reported as a clean success, where
the shard twin refuses the identical row.
* `v.bigint()` columns on `.global()` tables are re-encoded once,
automatically and in place, on the next migration. Values past 39 digits are now
refused with a typed `BAD_REQUEST` rather than mis-sorted. Existing MySQL tables
need `ALTER TABLE <t> CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin`
to pick up the collation fix.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(agent): bound what a delegated run, a voice session and a retry can spend

An unauthenticated caller could start a run on another user's owned thread: both
owner guards read `owner !== undefined`, so a named stranger was refused and the
identity-less caller was not. That admits second-order prompt injection — the
injected row persists and is read into the model context on the victim's NEXT
turn, with the victim's tools — plus victim-billed inference and, under
`onConcurrentRun: "replace"`, termination of their in-flight run. The docblock
asserted the opposite ("the owner is immutable"), and the test that covered it
blessed the gap in its comment. The match is exact in both directions now: no
owner is an identity that owns nothing, not a wildcard.

`agent.asTool` had no depth bound. Each child gets a distinct thread key, so the
per-thread run-queue cap never applied across a delegation chain, and a
timed-out parent did not terminate its child — it reported "did not finish"
while the subtree kept growing and billing. Depth rides the run input; the
refusal is returned as the tool's answer rather than thrown, so the parent's
model answers with what it has instead of failing and retrying its durable step.

A voice session had no bound of any kind — no turn cap, no text-frame cap, and
an audio overflow that reset its own counter, so the utterance limit bounded
peak memory rather than throughput and never closed the socket. Voice turns also
ignored the agent's `compaction` config while text turns honoured it, on a
thread the two share, and the greeting was re-synthesised on every reconnect.
Turns, text length and audio are capped; wall-clock is not, deliberately — a
hibernating socket is not billed for time, and every paid action now is.

The scheduler's `recordRetry` wrote the time index while skipping every guard
`handleSchedule` enforces on the same value, two hundred lines below a comment
explaining that anything past 15 digits breaks the index's lexical ordering and
anything at 1e21 "would corrupt the index outright". A raised `maxAttempts`
walked the backoff ladder past both: the job sorted above every alarm bound and
was never dispatched again, then `parseInt` on the exponential form armed the
alarm at epoch millisecond 8 — permanently in the past, so the object re-woke
forever. Over-cap retries dead-letter now rather than firing at the cap, which
would park the job in year 33658 with no `/dead` row and nothing to act on.

A leaked workpool slot had no reset path in any shipped surface: `/status`
diagnosed the wedge perfectly and offered no way out. An admin release route
proxies the DO's existing `/complete`; a lease was the wrong shape, since it
would steal the slot of a job that is legitimately running long.

Also: `/list` and `/dead` are cursored and their clients walk every page, so a
dedupe check past 100 pending jobs stops silently scheduling duplicates and the
dead-letter panel stops hiding the backlog it exists to show; a cron trigger
that matches no registered key warns instead of reporting success; and a queue
message is only recorded as dead-lettered when a dead-letter queue exists.

One bad subscription used to abort an entire client reconnect — nothing
resubscribed, offline mutations never flushed, streams never resumed — while the
status still read `connected`. Args are encoded once at subscribe time, the way
the shape path already did it, and a decode failure reaches the subscription's
`onError` instead of escaping the socket listener. Subscribers are no longer
deduped by callback identity, so two consumers sharing one function reference
get two registrations rather than the first unsubscribe silently killing the
second.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(auth): key the rate limiter on a header the client cannot write

better-auth reads only `x-forwarded-for`, which Cloudflare does not set and any
client can send, and nothing in the repo configured otherwise. Every request
whose XFF was not exactly one bare IP collapsed onto a single shared bucket, so
three clients behind any proxy chain exhausted it and a fourth was denied
sign-in on its first attempt — at 3 requests per 10 seconds, app-wide. The same
package already refuses that header elsewhere as "attacker-chosen" and reads
`cf-connecting-ip` instead; the limiter now expresses that same policy through
better-auth's own configuration rather than a second one beside it.

Reading a header the client cannot write closes both directions of the hazard,
which matters because it was not possible to verify whether the edge appends to
a client-supplied XFF (shared-bucket denial of service) or replaces it (limiter
bypass). When no trustworthy IP resolves at all, a catch-all rule applies a
coarse global flood cap instead — a shared bucket cannot be sized for one
client, and dropping the limit discards the protection entirely.

A `javascript:` OAuth `redirectURI` reached `location.assign` in the auth app's
origin. The surrounding docblock argues correctly that the value is
authorization-server-vetted against registered redirect URIs — a claim about
HOST trust that says nothing about scheme.

A storage-rule table and a shape both gained a registration-time refusal rather
than a silent wrong answer. A `defineShape` over a `.memory()` table seeded once
and then never updated: the poke path replicates from the changelog and a memory
table is deliberately never appended to it, so the diff could not move. Making
memory tables pokeable is not implementable correctly — without the log nothing
records which keys LEFT, so a presence row for a departed user would survive on
the client forever — and the same root cause let the resume path vouch for a
table it has no record of, so a reconnecting client kept its pre-disconnect
state indefinitely. Both refuse now, and the docs page that promised live
queries "work exactly as they do on a durable one" says what is true.

A hard delete followed by a re-insert of the same id in one poke window emitted
no delta, because the changelog reports only the latest op per id and the
diff's never-replicated exemption assumed a sole op.

The remaining half is coverage for controls that had none. Deleting the RLS
filter from the legacy reader, or the masking from `.filter()`/`.first()`, left
the entire server suite green; so did removing the bulk-insert methods from the
writer guard's gated list. Those gaps are closed with tests proven RED by
mutation, and the gated-method list is now a `Record` over the writer interface,
so a new table-first method fails to compile until it is classified. The DO
admin read dispatch table was reachable but never driven by a test, leaving its
prototype-pollution guard with a permanently-dead branch. And the playground's
tests, excluded from CI as a hang, were a 15-second cold codegen against a
10-second local timeout — they run now.
* a `defineShape` over a `.memory()` table is refused at
subscribe with `SHAPE_MEMORY_TABLE`, and a read of a memory table marks its
subscription un-resumable. Both were previously silent wrong answers.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(cli): keep the provisioned config in scope for the artifacts built from it

`lunora build --emit-bindings` handed an IaC deployer a manifest describing the
UN-provisioned config — the exact failure the function's own docblock says it
exists to prevent ("reading it earlier would describe the requirements the
project happened to have written down, not the ones the bundle actually has").
The dry-run rollback added last round restored the file before the artifact
steps ran, so a project with a declared nightly cron emitted `"crons": []` for
Terraform and the deployed worker never fired it. Two fixes in one branch
cancelled out. The rollback now belongs to whoever produces the last artifact,
so the manifest and the wrangler bundle are both built inside the provisioned
window.

`lunora add --from <dir>` skipped the untrusted-source confirmation that
`--source` triggers, and the same predicate was duplicated one file over, so
fixing only the reported site would still have written a files-only item
silently. One shared check covers both.

Registry output stripped C0/C1 controls but not the Unicode bidirectional
overrides that are the actual terminal-spoofing vector, and `JSON.stringify`
carried them through binding and env-var values regardless. There were also two
subtly different strippers in one directory, one citing the other; there is one
now, at the render boundary — deliberately not at parse time, because that
layer's output is WRITTEN to the user's manifests and it validates by rejection
rather than silent mutation.

Also: an export whose atomic rename failed left the complete plaintext dump in
its staging file; the `d1-to-hyperdrive` self-migration guard compared raw URLs,
so a trailing slash walked past it while both legs resolved to one worker; and
`lunora verify --format json` reported only the first platform diagnostic from
the documented CI gate.

A signed image URL decoded to a transform the signer never authorised: values
were not escaped, so a user-influenced `background` spliced new keys under a
valid signature. The sibling builder in the same directory already guarded this.
Escaping the separators fixes it without rejecting the legitimate overlay URLs
that guard would have refused.

Every live studio panel stopped streaming after an admin-token change: the
subscription effect omitted `client` from its deps under a comment claiming it
was provider-stable, while a docblock in the same file said the opposite. And
`vite build` continued after codegen threw, bundling the previous run's
generated output — the plugin failed the build on the softer signal (an ERROR
advisory) while the hard one was log-only.

Also in the studio: "Delete N matching" could send a predicate-free request
during the search debounce, because the button read the raw search box while the
request sent the debounced one — and the server accepted it as a full-table
delete, indistinguishable from `clearTable`. Both halves are closed. The
operation tape now names what a truncate or a restore actually targeted, the
"Apply index" button says Copy because that is what it does, and the flags
documented as making the studio "read-only" now say they hide controls, which is
all they ever did.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* ci: auto-review pull requests stacked on the audit branch

CodeRabbit only auto-reviews a pull request whose base branch is listed in
`reviews.auto_review.base_branches`; every other base gets a "Review skipped"
notice and a manual `@coderabbitai review` runs against an empty file set. The
audit fixes ship as one pull request per subsystem stacked on
`fix/audit-round-5` so each is a bounded, reviewable diff, which means that
branch has to be on the list.

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix: close the review findings on rounds 5-6

Sixteen review threads plus the two the description left open, each with a
regression test verified RED against the unfixed code.

The two open ones:

`.meta()` cleared the unbounded-string lint and enforces nothing. The
predicate matched source TEXT, so `.meta({ schema: { maxLength: 200 } })`
cleared it — and so did the bare substrings `length`/`max` anywhere in the
initializer: a comment, a nested field NAME, a default string. Detection is
now an AST walk over the validator chain, and the 132 call sites across
examples, templates and the registry that believed they were bounded now use
`.max(n)`, which emits the same JSON Schema fragment AND enforces it.
`v.string().max(<literal>)` is modelled in the AOT args compiler rather than
declining the node, so adding the bound the advisor asks for does not cost
the function its fast path; a repeated bound keeps the tighter one.

`describeObject` skipped the truncation every sibling branch applies. A JSON
body carrying its own `constructor` property is a plain object whose OWN
`constructor.name` is whatever was sent, so a client sized the validation
error it got back, and that lands in logs.

Also fixed:

- The staged export wrote at 0666-before-umask and was world-readable for the
  length of the dump.
- The registry display sanitiser passed LF through, so a manifest value could
  forge its own CLI output lines.
- The custom-source confirmation named `--source` when the resolver reads
  `--from`, asking the operator to confirm a place nothing read from.
- A voice control frame was JSON-parsed in full before its size was checked,
  so a 32MiB message was parsed once per frame on the DO's single thread.
- `cf-connecting-ip` was trusted off Cloudflare, where nothing sets it:
  rotate the header, get a fresh rate-limit bucket. Gated on the runtime;
  declared proxies still get `x-forwarded-for`.
- Import validation used `key in shape`, so a snapshot key named
  `constructor` read as declared and reached the writer unvalidated.
- A dead-letter park that got its row durable and then failed to clear the
  pending rows had its time-index claim restored, re-dispatching a job the
  dead-letter says is finished.
- A shape joining a `.memory()` relation target froze the same way a
  memory-backed shape table does; the walk now rejects both.
- A `staged: true` search index over an empty table refused every query
  forever, because nothing ever wrote its progress row.
- The bigint re-encoding pass scanned the whole table on every ctx-db — per
  request on a Hyperdrive binding — because completion was never recorded,
  and its length-only predicate skipped every negative 39-digit value,
  leaving one stored as decimal text that `eq` no longer matches.
- Studio's advisory-index metadata accepted `[null]`/`[42]` as fields, and
  its operation tape threw on a null import row before the RPC could
  validate it.
- Two docblocks in `value-codec.ts` described symbols that had moved out, so
  IDE hover attributed them to `sqliteEncode`.
- The `__agg_` companion is a DOUBLE, so it is exact per contribution, not
  per total; the aggregate refusal said otherwise.
- The CodeQL suppression named `js/unsafe-code-construction`; the alert is
  `js/bad-code-sanitization`.

`__lunora_*` tables are excluded from the studio table browser, and a
pre-existing `lint:types` failure in `@lunora/client`'s test is fixed.
* a `v.string().meta({ schema: { maxLength: n } })` never
bounded anything at runtime and now reads as unbounded to the
`unbounded_string_arg` lint. Replace it with `.max(n)`, which emits the same
schema fragment and enforces the length.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_019dhrsvdiJJuDAMjmiKVrae

* test(client): type the dead-jobs fetch mock's request input

`fetch`'s input is `string | URL | Request`; the mock narrowed only the `URL`
case and called `.includes` on the rest, which fails `tsc` on the `Request`
member. Only a URL string can be substring-matched for the cursor.

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* ci: list every audit chain branch as a CodeRabbit base

Each audit-round group PR is based on the previous group's branch so the
reviewer sees one bounded diff; CodeRabbit auto-reviews only the bases on
this list.

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* ci: run the lint, test and scan workflows for PRs based on fix branches

The audit fixes ship as a chain of pull requests, each based on the previous
`fix/*` branch so a reviewer sees one bounded diff. The lint, test, CodeQL and
dependency-review workflows only triggered for pull requests targeting the
release branches, so every PR in the chain was green with nothing but the
metadata checks. A `fix/**` base pattern runs the real gates for them.

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* ci: run an app's codegen before its tests

The vis `test` and `test:coverage` targets depended only on upstream builds,
while the lint targets also depend on the app's own `codegen`. The playground's
`lunora/_generated` is gitignored, so a fresh CI checkout had none of it and
its tests failed on a missing module while passing locally, where the directory
already existed.

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* ci: match any audit-chain branch as a CodeRabbit base

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

### Bug Fixes

* rounds 5-6 — session expiry, global bigint ordering, MySQL collation, agent bounds, CLI safety, SDK parity ([#544](https://github.com/anolilab/lunora/issues/544)) ([811de77](https://github.com/anolilab/lunora/commit/811de77004306ce4556a63b045628a9de2244202)), closes [#545](https://github.com/anolilab/lunora/issues/545)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.29
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.52
* **@lunora/do:** upgraded to 1.0.0-alpha.114

## @lunora/sql-store [1.0.0-alpha.104](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.103...@lunora/sql-store@1.0.0-alpha.104) (2026-09-01)

### ⚠ BREAKING CHANGES

* `AuthLike.roles`, `TestIdentity.roles` and
`ShapeReadWhereRequest.roles` are removed. Roles come from the identity's
`roles` claim.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(codegen): compare validator interiors in the schema drift gate

`FieldSnapshot` recorded only `kind` and `optional`, so the drift gate was
blind inside a validator. Repointing a foreign key from `v.id("users")` to
`v.id("orgs")`, swapping a union member, changing an array's element type,
adding `.unique()` or removing `.nullable()` all produced a byte-identical
snapshot: zero drift, same hash, and a deploy that proceeded onto data the
new schema rejects.

The snapshot now records `ref`, `literal`, `of`, `key`, `fields`, `members`,
`unique`, `nullable` and `refined`, and the classifier walks them recursively.
Changes are graded rather than blanket-breaking: `changedFieldShape` and
`addedFieldConstraint` are breaking and want a backfill, while widening a
type or relaxing a constraint is safe.

Union members are ordered canonically, so `v.union(a, b)` and `v.union(b, a)`
stay the same snapshot. Top-level `fields`, `indexes` and `relations` keys are
sorted too: declaration order was load-bearing on a hashed, ledger-recorded
file, so moving a field up a line reported drift and burned a schema history
slot for an edit that changed nothing.

Deepening the snapshot changes every existing schema's hash. Each shard
appends one history row on its next cold start, whose diff against its
predecessor is empty. `SCHEMA_SNAPSHOT_VERSION` is deliberately NOT bumped —
every new field is optional, so old baselines still parse, where a bump would
hard-reject every stored snapshot with no upgrade path. To stop an upgrade
drift-storm, each new dimension is only compared when the BASELINE recorded
it, so a pre-deepening baseline reports exactly the drift it did before and
one successful deploy re-blesses it.

The studio's schema-diff view had the same shallow comparison and rendered all
of the above as unchanged while the gate blocked them. It now routes each
field through the shared differ rather than holding a second opinion, and
renders column types via `describeShape`, so a repointed key no longer shows
`id` on both sides of a row flagged as changed. Its `CHANGE_SHAPE` map was
also missing the new change types — already a `tsc` failure, and at runtime a
throw that blanked the entire change list, so a migration containing one of
these showed the operator nothing at all.

`emit.ts` and the golden fixtures move together here: the emitted `resolveShape`
drops the `roles` field that the RLS change removed, and the fixtures capture
both that and the deeper snapshot, so splitting them would leave a commit whose
fixture tests fail.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* perf(shard-engine): index the default sort and bound keyset seeks

Every declared index was created over its fields alone, and no index existed
for the default `_creationTime` order at all. So the common reads sorted their
whole match set into a temp B-tree to return one page: an unfiltered page cost
a full table sort (3593.8us -> 15.9us with a `(_creationTime, id)` index, 226x
at 50k rows), and a filtered-and-ordered read over a declared index cost the
same over every row sharing the key. Declared indexes now carry
`(<fields>, _creationTime, id)`; unique indexes deliberately do not, since the
sort keys would change what the constraint constrains.

The ORDER BY omitted `_creationTime` between the declared fields and the `id`
tiebreak, which skips the index's middle column and defeats the index that now
exists. Fixed in `normalizeOrderKeys` rather than in the two ORDER BY builders,
because that is the single place both builders AND `buildSeek` read their key
list from — fixing only the builders would give the seek a different total
order than the sort it pages, which skips or repeats rows across a page
boundary.

SQLite will not drop an equality-pinned EXPRESSION from an ORDER BY, so an
index-aligned sort still built a temp B-tree even though the index is built in
exactly that order. Reads now drop the leading run of index fields their range
pins with `.eq()` — only the leading run, since a two-field index with one
field pinned still has to order by the second (32622.9us -> 57.4us, 568x).

The keyset seek's lexicographic OR gave the planner no range on any single
column, so it walked the index testing every row. A redundant leading-column
bound, ANDed on, hands the range back and the walk becomes a seek. It is gated
on a non-nullable leading key with a non-null pivot — exactly when the seek
emits a bare comparator — because the `OR col IS NULL` arm turns the conjunct
into a second disjunction and the planner drops the range again. Row-value
comparison is no help: SQLite does not apply its range optimisation to an
expression index, and every shard index is on `json_extract(...)`.

`buildSeek` is now nested rather than flattened. The flat expansion repeats the
prefix equalities in every disjunct and binds `k(k+1)/2` parameters; a bounded
page ANDs two seeks, so ten columns bound 110 against Workerd's per-statement
cap of 100 and the statement failed to prepare. Factoring the shared prefix out
is the same predicate at `2k-1`: 40 instead of 112. The `where` compiler's list
budget also now subtracts what the rest of the tree already spent, instead of
assuming a list is the only thing binding parameters.

`with: { rel: { limit: n } }` bounded the result but not the fetch: a page of
100 parents asking for 5 children each read every child of all 100 and threw
the rest away. A capped relation now fans out one bounded read per parent
(50,000 rows -> 600). That costs one read per parent, and on a D1-backed
fetcher each is a Workers subrequest against a hard per-request cap, so past 32
parents it falls back to the single batched read and slices. Both branches
return the same rows.

sql-store gets the sort keys too, except on MySQL: `id` is `VARCHAR(768)` there,
which is 3072 bytes — InnoDB's entire index key limit — so appending it to any
other column fails `CREATE INDEX` and takes the migration down. A prefix would
create but buy nothing, since MySQL cannot satisfy an ORDER BY from a prefixed
column. An existing SQLite database is re-provisioned when an index's shape
changes, since `CREATE INDEX IF NOT EXISTS` would otherwise no-op and leave the
fix inert on every deployment that already ran.
* the pagination cursor prefix moves from `~2` to `~3` and
in-flight cursors are rejected with a 400. Dropping `.eq()`-pinned fields
changes a `.withIndex(q => q.eq(f, v)).paginate()` cursor from `[v, id]` to
`[creationTime, id]` — the same length, so the seek's arity check cannot catch
it and the old payload would page against a `_creationTime` pivot holding a
channel id, silently and shaped like a correct page.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(shard-engine): stop search answering from a half-built index

Two ways a search index served a confident, correctly-shaped, wrong answer.

An analyzer-profile change made `backfillSearchIndexPage` DELETE the whole FTS
companion before re-walking it, so the index was EMPTY for the entire duration
of the rebuild and every search over that table returned nothing. The re-walk
is DELETE-then-INSERT per row, so it converges in place instead: stale analysis
on a shrinking suffix beats no rows at all.

The sibling case is a NEWLY declared index over a table that already holds
rows. It covers a growing prefix (`id ASC`) while its backfill walks, and the
read queried the companion regardless — so a matching document past the cursor
was simply missing from a result set that looked complete. Reads now consult
`isSearchIndexComplete` and refuse.

Refusing rather than falling back to the LIKE scan is deliberate. That path has
no relevance index: it takes the newest `MAX_SEARCH_SCAN` candidate rows and
scores those, dropping older matches with no signal, and its own comment
justifies the approximation on the grounds that it never runs in a Durable
Object. The two partial answers are complementary — the backfill covers the
oldest prefix, the scan window the newest 1024 — so falling back would swap one
silent wrong answer for another on exactly the large tables the backfill is
paged for.

The refusal carries a new `SEARCH_INDEX_BUILDING` code rather than
`SERVICE_UNAVAILABLE`, whose catalog entry documents it as an upstream
dependency failing to respond. Nothing is down: one index on one table is
warming, and the backfill advances on every read, so a caller that retries
makes progress where a generic outage code invites it to back off.

One `__lunora_search_state` primary-key read per search call, placed after the
backfill page so it observes the progress that read just made, and never asked
per row or per hit. A table small enough to index in one page is complete from
its first migration and never reaches the branch.

Three existing tests asserted the partial behaviour, all on a `staged` index.
`staged` is an opt-in to ENTER the partial state; it does not make a partial
answer correct, and a staged index stopped mid-`maxPages` is the identical hole.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(shard-engine): keep data migrations and export round-trips truthful

A mid-batch failure re-applied the transform. The runner persisted the
page-start cursor, so a resume re-walked every row of the failed batch and ran
a non-idempotent transform (the `version + 1` shape) again over rows it had
already rewritten. The cursor now advances per row, and the counters increment
only once a row is fully handled, so the persisted state names the last
completed row rather than the last page.

The rewrite also lost concurrent writes. It ran off the page document, read up
to a whole batch of `await`s earlier, while `replace` compare-and-swaps only on
the snapshot it reads inside its own call — so a user mutation landing in that
gap was overwritten with the pre-mutation value, with no conflict and no error.
Each row is now re-read between the transform and the write, and the transform
re-applied against the fresh row up to three attempts before giving up. Failing
immediately would let one hot row abort a shard's run; skipping would leave
rows silently unmigrated.

A paused run could also never resume across the cursor prefix bump. The runner
mints its own cursor from a fixed key list that did not change, so the stored
payload is still valid and only its prefix is stale — but there is no reset
path, so every retry decoded the same dead cursor and failed again, with the
only escape being a full run in the opposite direction. The stale prefix is
restamped on the resume read alone, justified there by that key list being a
constant; the decoder itself stays strict, since a same-length page cursor is
exactly what it cannot afford to accept.

Export/import did not round-trip. `_commitSeq` rode into the import and was
rejected as an unexpected field; it is a per-shard counter, so replaying one
shard's numbering would break the monotonicity readers page on, and it is now
stripped so `insert` re-allocates it. An unset optional column also came back
as `null` instead of absent, contradicting its own declared type — fixed where
the row is decoded rather than at the import site, so every reader agrees, with
the import additionally normalising `null` so snapshots taken before this
restore.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(do): tear down socket state on error and bound what grows per shard

A Durable Object dispatches exactly ONE termination event per socket. On a
terminating exception it dispatches an error event, not a close one — so a
protocol error, an event timeout, or a `webSocketMessage` handler that threw
got `webSocketError` and never got `webSocketClose`. That handler rethrew and
tore nothing down, so the socket's shape-poke cursor row survived at its last
value and pinned op-log retention for the whole shard, permanently. It now
delegates to the close path with the 1006 shape the runtime synthesizes for
the disconnect half of the same branch, and logs rather than throws.

Relayed shape registrations were never released. A relay only detaches when it
loses its LAST socket, so every retired connection on a busy relay left a row
behind that kept the retention floor pinned at its cursor. Unsubscribing and
closing now release per socket, which covers the common case the detach never
reached. Cohort rows are deliberately untouched: they are keyed per shape, not
per socket, so no single connection may retire one.

`functionStats` grew without limit — one entry per distinct function path, on a
map that never evicted, so a shard accumulated them for its whole lifetime.
New paths are refused past a cap rather than evicting incumbents, matching the
argument the durable side already makes; the doc comment claiming a bound is
now true. The dedup GC's throttle stamp was written after the sweep it guards,
so a sweep that threw re-ran on every subsequent mutation instead of backing
off. Durable-stream runs now sweep expired state in a `finally`, so every
branch sweeps after its own work — sweeping first eats the transcript an
expired-but-replayable resume is about to read.

Sixteen unguarded `ws.send` calls under `webSocketMessage` threw on a socket
that had gone away mid-handler, and a throw there is fatal to the channel; they
now go through the guarded send. The stream loop's own sends are left alone,
since their throw is the loop-abort signal the enclosing catch consumes.

A queue message dropped for exceeding its retries vanished silently unless a
capture hook was configured, which is not the production shape; it is now
always logged with its id, queue and error. `restampIdentity` reported a
failure under the wrong operation and could lose the record entirely — it now
reports the operation that actually failed and re-appends under the original
stamp, making the docblock's claim true rather than aspirational.

The log and span ring buffers dropped entries with no signal, so a shard under
load showed a plausible-looking window with no indication anything was missing;
both now count drops and surface it on the admin reads. The OTLP batcher's
drop-oldest loop was audited for the same defect and is unreachable — it drains
at exactly its cap and reassigns synchronously before its first await — so it
keeps a comment saying it is a backstop and a test pinning that nothing is
dropped, rather than a counter that can only ever read zero.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* ci: cover shared/ in the generated-files filter

The `generated-files` job only runs when `files-changed` reports a match, and
the filter listed `packages/codegen/**` but nothing under `shared/`. Those files
are not a package — they are inlined into each consumer's bundle — so a change
confined to `shared/schema-snapshot.ts` reaches the `LUNORA_SCHEMA_SNAPSHOT`
literal in all 13 examples' generated output while the job is skipped and its
required check stays green. That is the same failure mode the filter's own
comment already describes one level up.

Also ignore `.netlify` for Prettier: it is a gitignored build output, so it only
exists in a checkout where the docs have been built, and then `lint:prettier`
fails on a bundle nobody wrote.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* chore(codegen): regenerate example generated files

Deepening `FieldSnapshot` changes every schema's hash, so all 13 committed
`lunora/_generated/shard.ts` trees carry a stale `LUNORA_SCHEMA_SNAPSHOT`.
One line each, from `pnpm run lint:generated`.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(server): restore middleware-contributed roles and read the singular claim

Deriving `auth.roles` from the identity claim alone silently disabled
`@lunora/cloudflare-access`. The Access envelope carries `groups`, never
`roles`, and `accessRoles()` exists precisely to map verified groups onto role
labels by setting `ctx.auth.roles` — which the claim-only path ignored. There
was no compile-time signal either, because that middleware declares its own
context type. A role-gated ALLOW branch stopped firing and Access users lost
rows they should see; a role-gated DENY branch stopped firing and rows LEAKED,
which is the defect the roles work set out to fix.

`AuthLike.roles` is back and the effective list is the union of the two
sources. What stays removed is the same field on the TEST harness: a middleware
setting `ctx.auth.roles` is a real request-path producer, while a test setting
it directly is a world with no producer at all, and that difference is the
whole point.

The claim reader also missed the shape the framework's own stack produces.
`@lunora/auth` mirrors better-auth's `admin()` plugin, which stores a multi-role
value comma-joined in a SINGULAR `role` column, so an app forwarding its user
record verbatim had a `role` claim and no `roles` claim. Both names are read
now. The emitted `resolveIdentity` returned `{ userId }` and nothing else, so
`.auth()` plus `rls(policies, { roles })` resolved to an empty list for every
app and all 13 examples while the docs said otherwise; it forwards `role` too.

The shape-read path is documented rather than changed. It has no middleware to
union with by construction, so an app deriving roles in middleware has them on
queries and not on live shapes. Closing that means moving the mapping onto the
identity, not adding a field the shape request has no producer for — and the
comment there claimed "same single source as the request path", which the union
makes false.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(server): guard every table's facade, not only the masked and policy ones

The mask where-scope guard and the RLS relation filter were both installed on
the wrapped writer, but each middleware re-bound only the tables it had a
policy for. The idiomatic per-table form therefore skipped both.

For masking: `mask({ users: { ssn } })` with a read on the UNMASKED `posts`
left `ctx.db.posts` on its raw binding, so `ctx.db.posts.findMany({ with: {
author: { where: { ssn } } } })` was served — the value oracle the guard was
written to close — and `relationMask` was absent too, so the masked column came
back in the clear. Every one of the guard's own tests used the flat
`ctx.db.findMany("posts", …)` form, which was guarded, so none of them could see
it.

For RLS the same narrow loop leaks rows rather than values: every wrapped read
threads `relationBaseWhere`, which is what applies a policy to `with`-hydrated
children, so `ctx.db.<nonPolicyTable>.findMany({ with: { <policyTable>: true }
})` reached the unwrapped writer with no relation filter and returned child
rows the policy exists to hide.

Both loops justified the exemption on the grounds that a `.global()` table's
facade entry is bound to the D1 writer and re-binding it would query the wrong
backend. That premise is false: codegen binds every table's entry through the
one shard ctx-db, `.global()` included, and says why — `createShardCtxDb` routes
global ops to D1 internally and stamps the subscription hooks, so binding a
global facade straight to `globalDb` would skip both. The exemption bought
nothing and cost a guard.

The two tests that pinned the old binding behaviour are rewritten, not deleted,
with the reason the previous expectation was wrong.

Also collapses the read guard, which was copy-pasted at three call sites, into
one helper — and states there why `count`/`aggregate`/`groupBy` deliberately get
less (none accepts an `orderBy` or a `with`, so there is no sort oracle and no
hop to walk), so the narrower scalar guard reads as a choice rather than an
omission.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* refactor: give the shared invariants one home each

Four places had grown a local copy of something that already had a canonical
owner, and the copies were not equivalent in consequence.

The relation-operator name set had four encodings, the newest of them inside a
security guard. That guard uses it to decide whether to DESCEND into a `where`
node, so an operator it does not know is a node it walks straight past — which
reopens the value oracle it exists to close, silently, on the new operator only,
with every existing test still green. The names now live in
`shared/relation-operators.ts`, which both `@lunora/server` guards and the
engine read; the engine's per-operator metadata is keyed by that union, so a
sixth name added on one side fails to compile rather than diverging.

The relay proxy key was built by hand at three sites — the write and two
reclamation paths, in two modules — with nothing enforcing that they agree. A
registration that is never reclaimed is exactly what pins op-log retention
forever, so a changed separator would reintroduce the leak the release path was
added to fix. One `relayProxyKey` now, beside the `shapeRoutingKey` whose
docblock already makes this argument.

`shapeForm` enumerated the interior keys it compares, so a dimension added to
`FieldSnapshot` and to the builder but forgotten there would be recorded and
never compared — a byte-identical diff over a changed shape, the exact bug the
snapshot deepening exists to catch, reintroduced one key at a time. It now
destructures the flags and compares the rest, which fails safe: a new interior
key is compared automatically, and a new flag over-reports until it is named.

The studio synthesised a one-field snapshot and ran the whole schema differ over
it, per field, to answer a boolean. `diffExistingField` is exported instead.

Also documents the invariant the relay release actually depends on — `subId`
unique per connection — rather than versioning the registration: clients mint
these monotonically and the key is scoped by connection, so a reused id is a
protocol violation whose blast radius is the offending client's own
subscription, and an incarnation field would have to reach every SDK's wire
format to buy a conforming client nothing.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(shard-engine): make the fan-out budget a total, not a per-level cap

The capped-relation fan-out was bounded at 32 parents per level, with a comment
claiming that also contained the nesting — that a level-2 fan-out would see
`MAX_FANOUT_READS * cap` parents and so fall back to one batched read.

It does not. Each level-1 read resolves its own nested `with` inside its own
`fetcher` call, seeing only its own `cap` parents, comfortably under any
per-level threshold. So the levels multiply instead of falling back:
`with: { a: { limit: 5, with: { b: { limit: 5 } } } }` over 32 parents costs
32 + 160 reads, and a third level another 800 — against a Workers subrequest cap
of 1000 paid and 50 free, where exceeding it is a hard request failure rather
than a slow page. A per-level bound is exactly the shape that looks safe and
multiplies anyway.

The allowance is now carried in a `FanOutBudget` shared by every level of one
read, threaded the way `relationBaseWhere` already is and for the same stated
reason. Measured with the old bound in place, the two-level case above spends 60
reads where the budget holds it to 32.

`buildOrderClause` also stopped restating the tiebreak rule and reads it from
`normalizeOrderKeys` instead. That was the one place the "single source" claim
was untrue, and the two had already drifted: the hand-rolled version took the
tiebreak direction from the stage while `normalizeOrderKeys` derives it from
`tiebreakDirectionFor`, which agree only because a staged read happens to have a
uniform direction.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(shard-engine): serve a rebuilding search index instead of refusing it

The search refusal conflated two states that deserve opposite answers, and in
doing so cancelled out the fix it shipped alongside.

Not wiping the companion on an analyzer-profile change was justified as "stale
analysis on a shrinking suffix beats no rows at all" — but completeness was
`planSearchBackfillPass(...).finished`, which is false for the WHOLE rebuild, so
the preserved rows were unreadable and every search 503'd until the re-walk
finished. On a large table that is thousands of reads' worth of refusals, and an
`ANALYZER_VERSION` bump became a fleet-wide search outage.

A NEW index covers a growing prefix, so a search over it returns a confidently
wrong subset and refusing is right. A REBUILDING index holds every row, just
some under the old analysis, and serving it is strictly better than a 503.

The two are only distinguishable at the instant of the profile flip: from the
rebuild's second page the state row is byte-identical to a new index mid-walk,
and keeping `done` set would make the plan report finished and stop the re-walk
half-analysed. So coverage is latched in the row that already exists — a
`covered` column written as `MAX(existing, done)`, seeded once from the rows
already completed, which is the upgrade path for indexes built before this
change. `planSearchBackfillPass` is untouched: sql-store DOES wipe on a profile
change, so an encoding that made a rebuild resumable cross-engine would make it
re-walk forever or serve an emptied index.

`staged` also refused forever on a table that had no rows to walk — the write
path had covered it from row one, so the operator backfill it directed you to
had nothing to do. Staged now skips only when there is something to skip.

The docs said a staged index makes a table "searchable progressively" and "only
finds documents written after the deploy". Both were false; they now state the
real contract and how an operator makes the index usable.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(client): stop a throwing handler, a raw error and a close from losing state

Four separate ways a failure path made things worse than the failure.

`reportPersistenceError` called the app-supplied handler unguarded, and every
one of its call sites is either a `.catch()` on a floating promise or a
compensating cleanup whose remaining steps get skipped. In `rewriteStamp` that
costs data outright: the remove has already succeeded, so a handler that throws
skips the re-append and a reload before the next flush loses the mutation — the
exact window that function was added to close. Guarded at the definition, since
all eight callers share the exposure, falling through to the same warning so the
failure it was reporting stays visible.

The queue's drop log wrote the raw handler error to the Workers log. The reach
is narrower than it looks — the error is always branded — but `toDispatchError`
turns a non-envelope 4xx into an `INTERNAL` carrying the upstream's raw response
text, which is how a token in an upstream body reaches stdout. Routed through
the same redaction every other error-to-output path uses. Its wording was also
checked against the code rather than against the commit that described it: only
a deterministic 4xx reaches that line, retry exhaustion never does, so the
message now says so instead of sending an operator to a dead-letter queue the
message never entered.

`webSocketClose` rethrew a failed relay post. That post is documented
fire-and-forget, recoverable by the coarser detach and full-drain reclamation,
while a rejection out of a Durable Object close handler breaks the actor and
takes every other live socket on the shard with it — and there is nobody to hand
it to, since the socket is already gone and nothing retries a close. Both relay
posts log and swallow now, matching the `webSocketMessage` sibling and the
branch that already downgraded a relay failure to a log when a dispatch error
won.

The log and span ring buffers accepted any capacity above zero, so a fractional
one truncated to a ring of zero that evicted everything handed to it, and
`Infinity` removed the memory bound on a buffer that lives as long as the DO.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(shard-engine): never drop a unique index it cannot re-create

Re-declaring a UNIQUE index over different columns dropped the old one so the
new one could be created. If the table already held rows that are duplicates
under the NEW column list, the create then failed — after the drop — leaving the
table with no unique constraint at all. The failed migration re-runs on every
wake and fails the same way, so nothing closes the gap on its own.

Both engines now probe for those duplicates first and refuse, naming what has to
be de-duplicated, with the previous index left in force. There is a TOCTOU
window between the probe and the create; it is acceptable, because this runs at
provisioning time only when an index's declared fields actually changed, and
losing the race costs a failed migration rather than a silently unprotected
table.

Applied to both twins deliberately. They already carry the same catalog-parsing
logic, and a guard on one destructive DDL path but not the other is worse than
the duplication it avoids.

Also removes a docblock that was committed twice in `schema-drift.ts`, the first
copy orphaned above the second.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(shard-engine): keep the fan-out budget internal and unspent by empty reads

Three follow-ups on the budget and the search-coverage migration.

The budget was a field on `QueryArgs`, which is the caller's own query surface.
It is internal accounting that happens to need to cross the injected `fetcher`
boundary — as a public argument it reads as a knob, and its obvious value
(`{ remaining: Infinity }`) disables the subrequest bound and turns a slow read
into a failed one. It travels under a `Symbol.for` key now: unnameable in the
public type, absent from the API surface, and still able to ride the args object
to the next level. `Symbol.for` rather than `Symbol()` because a package can
appear twice in a dependency graph and `shared/` is inlined per bundle, so a
module-local symbol could be written by one copy and read by another.

A `limit: 0` relation charged the budget for reads it never issued: it is
answered without touching the database, but still subtracted one unit per parent
key, so a zero-limit relation could exhaust the allowance and push a LATER
capped relation onto the unbounded batched path — the over-fetch the budget
exists to bound. It now short-circuits before the accounting.

The `covered` backfill ran inside the same `try` as the `ALTER TABLE` that adds
the column, so it executed only on the single call that added it. If the process
stopped in between, or the update itself failed, every later call took the
ALTER's catch and skipped the backfill forever — leaving an index completed
before this build permanently marked uncovered, refusing every search for the
length of its next rebuild. The two are separate statements now, with the update
scoped `AND covered = 0` so it is a matchless no-op after the first pass rather
than a write on every migration call.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

### Bug Fixes

* round 4 — RLS roles, mask oracle, schema drift depth, pagination indexes ([#542](https://github.com/anolilab/lunora/issues/542)) ([61c28eb](https://github.com/anolilab/lunora/commit/61c28eb650d97cdd9d427690fd275f5b0f011df7))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.28
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.51
* **@lunora/do:** upgraded to 1.0.0-alpha.113

## @lunora/sql-store [1.0.0-alpha.103](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.102...@lunora/sql-store@1.0.0-alpha.103) (2026-09-01)

### ⚠ BREAKING CHANGES

* **shard-engine:** close round-3 audit findings across the data path, guards, mirrors and tests (#541)

### Bug Fixes

* **shard-engine:** close round-3 audit findings across the data path, guards, mirrors and tests ([#541](https://github.com/anolilab/lunora/issues/541)) ([dfc2d4d](https://github.com/anolilab/lunora/commit/dfc2d4d07bf8f67214122dc7f14d83a9b1533d07))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.50
* **@lunora/do:** upgraded to 1.0.0-alpha.112

## @lunora/sql-store [1.0.0-alpha.102](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.101...@lunora/sql-store@1.0.0-alpha.102) (2026-09-01)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.27
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.49
* **@lunora/do:** upgraded to 1.0.0-alpha.111

## @lunora/sql-store [1.0.0-alpha.101](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.100...@lunora/sql-store@1.0.0-alpha.101) (2026-08-31)

### Bug Fixes

* close the silent-success class across all 55 packages ([#536](https://github.com/anolilab/lunora/issues/536)) ([dad6b74](https://github.com/anolilab/lunora/commit/dad6b74b79dd336b13f0b922a6ab32d3345c9657))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.48
* **@lunora/do:** upgraded to 1.0.0-alpha.110

## @lunora/sql-store [1.0.0-alpha.100](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.99...@lunora/sql-store@1.0.0-alpha.100) (2026-08-29)

### ⚠ BREAKING CHANGES

* eleven packages now declare peerDependencies. Consumers that
relied on those packages resolving through hoisting must install them; the
alternative was shipping types that fail to resolve off this repo's node_modules.

`@lunora/workflow` is an optional peer of `@lunora/runtime`, so packem inlines
its types rather than importing them — the published `@lunora/runtime` carries no
`@lunora/workflow` dependency, as its source comments already promised.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01AWDgSnuBJaeQHfEitB2zeL

* fix: satisfy eslint and the template matrix after the packem gate

Two CI failures from making packem warnings fatal, each a gate that the local
packem sweep does not cover.

`@lunora/advisor` back to a real dependency on `@lunora/errors`. `ae-metrics.ts`
imports `LunoraError` as a VALUE, and import/no-extraneous-dependencies requires
that for anything under `src/` regardless of whether the module reaches the
bundle. packem cannot see it because that module's value exports are
quarantined — `src/index.ts` re-exports only its types — so the throwing code is
tree-shaken out. The two rules disagree by construction; the packem side is now a
commented `unused` exclusion that says which condition would end it.

`@lunora/workflow` becomes a REQUIRED peer of `@lunora/runtime`. As an optional
peer it was auto-installed anyway, and every one of the twelve templates then
resolved `@lunora/workflow` from the npm REGISTRY instead of this checkout — the
scaffold matrix builds its local-tarball map from required peers only, on the
assumption that optional ones are never pulled in. Forcing the type to inline
instead (`resolveExternals.exclude`) does not work: that option governs the JS
bundle, and the declaration build has its own resolver, so the import survived.
A required peer matches the other seven packages here and keeps the type
resolvable for consumers.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01AWDgSnuBJaeQHfEitB2zeL

### Build System

* ship .mjs everywhere and make packem warnings fatal ([#526](https://github.com/anolilab/lunora/issues/526)) ([b3eaacc](https://github.com/anolilab/lunora/commit/b3eaacc5a31fe4634a5f4a6c59fda6fbbc8315e1))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.26
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.47
* **@lunora/do:** upgraded to 1.0.0-alpha.109

## @lunora/sql-store [1.0.0-alpha.99](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.98...@lunora/sql-store@1.0.0-alpha.99) (2026-08-28)

### Bug Fixes

* **client,codegen,sql-store:** address four review findings ([#524](https://github.com/anolilab/lunora/issues/524)) ([0a97170](https://github.com/anolilab/lunora/commit/0a971705b4b5dea84564acd8f44dd77b81b39040))

## @lunora/sql-store [1.0.0-alpha.98](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.97...@lunora/sql-store@1.0.0-alpha.98) (2026-08-28)

### Bug Fixes

* close nine copied-helper divergences across eight packages ([#522](https://github.com/anolilab/lunora/issues/522)) ([a2455bb](https://github.com/anolilab/lunora/commit/a2455bb0f58b9873633504c3f1e9bfeb44a5870e))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.25
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.46
* **@lunora/do:** upgraded to 1.0.0-alpha.108

## @lunora/sql-store [1.0.0-alpha.97](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.96...@lunora/sql-store@1.0.0-alpha.97) (2026-08-28)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.45
* **@lunora/do:** upgraded to 1.0.0-alpha.107

## @lunora/sql-store [1.0.0-alpha.96](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.95...@lunora/sql-store@1.0.0-alpha.96) (2026-08-27)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.44
* **@lunora/do:** upgraded to 1.0.0-alpha.106

## @lunora/sql-store [1.0.0-alpha.95](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.94...@lunora/sql-store@1.0.0-alpha.95) (2026-08-27)

### Bug Fixes

* **shard-engine:** reject cursors minted before the tiebreak changed direction ([#503](https://github.com/anolilab/lunora/issues/503)) ([fdc58bc](https://github.com/anolilab/lunora/commit/fdc58bc6acc6c4f794da42e038c6953d2554c0fe))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.43
* **@lunora/do:** upgraded to 1.0.0-alpha.105

## @lunora/sql-store [1.0.0-alpha.94](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.93...@lunora/sql-store@1.0.0-alpha.94) (2026-08-27)

### Performance Improvements

* **shard-engine:** sort the id tiebreak the way the key it breaks sorts ([#495](https://github.com/anolilab/lunora/issues/495)) ([8302b06](https://github.com/anolilab/lunora/commit/8302b06c8cbb81c4392c1ca1a3b1e520bdf03a6d))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.42
* **@lunora/do:** upgraded to 1.0.0-alpha.103

## @lunora/sql-store [1.0.0-alpha.93](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.92...@lunora/sql-store@1.0.0-alpha.93) (2026-08-26)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.41
* **@lunora/do:** upgraded to 1.0.0-alpha.102

## @lunora/sql-store [1.0.0-alpha.92](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.91...@lunora/sql-store@1.0.0-alpha.92) (2026-08-26)

### Performance Improvements

* five profiled hot-path optimizations ([#487](https://github.com/anolilab/lunora/issues/487)) ([12e867c](https://github.com/anolilab/lunora/commit/12e867ceeeae59d364c4d7dc234febab187d0150))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.40
* **@lunora/do:** upgraded to 1.0.0-alpha.101

## @lunora/sql-store [1.0.0-alpha.91](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.90...@lunora/sql-store@1.0.0-alpha.91) (2026-08-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.24
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.39
* **@lunora/do:** upgraded to 1.0.0-alpha.100

## @lunora/sql-store [1.0.0-alpha.90](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.89...@lunora/sql-store@1.0.0-alpha.90) (2026-08-26)

### ⚠ BREAKING CHANGES

* **do:** `trimCdcChanges` and `compactCdcDocs` take a per-pass row
bound. `minCdcDocSeq` is replaced by `minCdcReplayableSeq`, `countCdcChanges`
is removed, and `shapeProbeKey`/`shapeRangeKey` are no longer exported.
`ShapeDiffCache` is a class with methods instead of a record with public
mutable fields. `cdcChangedTables`, `readSqlCdcChangedTables` and
`readGlobalChangedTables` take a `cursorOnly` argument.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* fix(shard-engine): let a failed cdc index build degrade rather than brick

`CREATE INDEX IF NOT EXISTS` is idempotent, not cheap. On a deployment
upgrading into the new `("table", seq)` index, the first cold start builds it
over everything the changelog accumulated while it had no retention —
synchronously, on the request path. A failure there aborted the whole table
migration, so every subsequent request restarted the build from scratch and
the shard was unbootable rather than slow.

The index build now fails alone. Reads fall back to the `seq` scan they used
before it existed, the retention sweep bounds the log over the following
minutes, and the next cold start retries against a smaller table.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* feat(sql-store): bound the .global() changelog with a leased retention sweep

The `.global()` `__cdc_log` had no retention at all, and could not simply
copy the shard-local sweep: that log has an owner, this one does not. Every
shard in every region writes it, so nothing knows a `seq` that is safe for
all of them, and left alone each would trim it at once.

The cross-shard floor turns out not to need a cursor registry. Its two
consumer classes want opposite things and each is served exactly:

Shape pollers hold in-memory cursors the store cannot see, so the read path
reports the retained floor and a poller below it treats the tick as no
visibility and re-reads every shape — the same self-healing path a changelog
error already takes. A trimmed poller is slow for one tick, never wrong, and
no assumption is made about how far behind a shard can be. The floor is read
only when retention is configured, so a deployment that never trims pays
nothing on a two-second poll.

Streaming-export consumers hold opaque cursors issued outside the
deployment. Nothing here can see them, so nothing guesses: retention is
opt-in (`LUNORA_GLOBAL_CDC_RETENTION_MS`), and `readSqlCdcChanges` refuses a
page below the floor with `CDC_LOG_TRIMMED` rather than serving the
surviving tail behind an advanced cursor.

The window is time, not rows. A row count is a memory bound on one object;
this log is shared, so it is not a bound any single consumer can reason
about, while "older than N" is exactly what they compare their lag against.

A one-row lease settles who sweeps: whoever wins the compare-and-set does,
everyone else returns, and the lease doubles as the interval so the sweep
rate is a property of the log rather than of the shard count. A per-isolate
throttle keeps the lease attempt off every changelog append.

The log this protects was also never written. `createSqlCtxDb` gates its
changelog on `options.cdc`, and codegen passed that flag to the three
shard-local writers and to neither global one — so the global `__cdc_log`
did not exist in any generated app, and the poll's changed-tables fast path
was unreachable while looking, from the shard side, exactly like a backend
with CDC disabled. The shard's own `cdc` config now threads through to both
global writers, so one switch governs both changelogs.
* **do:** `trimSqlCdcChanges` / `trimD1CdcChanges` are replaced by
`sweepSqlCdcRetention` / `sweepD1CdcRetention`, which take a time window
instead of a `seq` checkpoint no caller could compute. `cdcChangedTables`
and `readSqlCdcChangedTables` may now report a `floor`, and the `d1` /
`hyperdriveGlobal` config thunks accept `cdc` and `cdcRetentionMs`.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* fix(codegen): wire the .global() export, cdc-sync and apply worker options

Three worker options the runtime consumes were never set by codegen, and
each fails silently rather than loudly when absent.

`exportGlobals` is the worst of them: `export-stream.ts` guards on
`wantGlobals && exportGlobalsFunction`, so with no function the loop is
skipped, no row is written, and the response is a 200. `lunora export`,
`lunora backup create` and the scheduled R2 backup therefore emitted
shard-local rows only — while `importGlobals` WAS wired, so an
export/import round trip restored cleanly having lost every `.global()`
row. The docs describe the opposite.

`syncGlobals` and `applyGlobals` are the same shape on the admin CDC
endpoints: the sync endpoint returned shard-local changes at 200 and the
apply endpoint reported `globalApplied: 0`. `create-worker.ts` even
documents "wire it to @lunora/d1's readD1CdcChanges" — an instruction
nothing followed, which is why that reader had no production caller.

The emitted sync helper probes `sqlite_master` for `__cdc_log` and returns
an empty page when it is absent, matching `runShardCdcSync`, so an app that
has not enabled CDC reports "no changes" instead of throwing.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* fix(do): refuse resume for dependencies the changelog cannot speak for

`evaluateResume` reasoned entirely from `__cdc_log`, but the log records
shard-local table writes only. Anything else a query reads is invisible to
it, and the verdict was optimistic about all of them.

The concrete case is `.global()` tables: `onRead` stamps them into the
read-set, but `insertGlobal` and its twins write to D1 and broadcast — they
never reach `recordCdc`, so no CDC row exists for a global table from any
DO. `cdcTouchesTables` therefore answered `false` for a table that had just
changed, and the client kept a stale value until some shard-local table in
its read-set happened to move. The old `CDC_RESUME_SCAN_LIMIT` masked this
by re-snapshotting long-offline clients outright; removing that cap removed
the accidental safety net with it.

The fix is one rule rather than a case per source. `cdcCanVouchFor` defines
the vouchable set positively — a dependency is vouchable iff a table of that
name exists in this DO's SQLite, which is exactly the namespace `recordCdc`
appends for. `.global()` tables are never created locally, the flags/admin
wildcard `"*"` is not a table, and anything unrecognised falls to the same
default: cannot vouch, re-snapshot. The empty read-set becomes an instance
of the rule instead of its own branch, and the next capability added is safe
by construction rather than by remembering. The gate runs before the
at-the-high-watermark fast path, because a `.global()` write bumps no cursor
here — "already at the watermark" is precisely the state a client that
missed one arrives in.

A PITR restore reverts all of SQLite including the epoch row meant to detect
it, so the proactive bump is rolled back with the data. The one record the
restore cannot reach is the cursor each client cached, so the existing
per-client `sinceSeq > cursor` refusal now also re-mints the epoch
shard-wide: the first client to prove the rollback seals it for everyone who
reconnects later, after post-restore writes have climbed the cursor back
past their own and the per-client guard no longer fires.

That proof is client-supplied, and the epoch it must match rides on every
frame the client already holds — so any subscriber can forge it. The seal is
latched to once per wake: unbounded, each forged frame would cost a write
and invalidate every other subscriber's cached resume, turning one cheap
request into N full snapshots. One seal is all a real fork needs, so the cap
costs the genuine case nothing.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* fix(shard-engine): keep relayed shape subscribers recoverable

Two ways a relayed subscriber went permanently stale, both silent.

The cohort cursor advanced synchronously before a best-effort multicast
that swallows failures, so one failed POST to a relay left the frontier at
the new checkpoint while every socket on that relay still memoed the old
one. The relay gates delivery on `memo.cursor === poke.fromCursor`, so no
future poke ever matched again and those sockets sat on stale rows until
they happened to reconnect.

The owner now rewinds the frontier — in memory and durably, min-only — when
a leg fails, and the relay admits a poke whose range it has partly applied
(`memo.cursor >= fromCursor && memo.cursor < checkpoint`) instead of
demanding equality. Rewinding is safe because a shape diff is not a log
replay: `buildShapeDiff` ships each changed key's CURRENT membership and
value, so a wider range is the same answer plus redundant keys. The
synchronous advance stays, so an interleaving seed still cannot double-apply.
Recovery is now bounded by the next write rather than by a reconnect.

Second, the cohort registry and per-socket proxies were plain in-memory
Maps on the owner — and an owner in relay mode holds no sockets of its own,
so it is freely evictable between writes. After eviction the multicast
returned immediately on an empty registry and NO relayed subscriber
received anything again, for any write, until each reconnected. It also
blinded the retention floor: `minShapeCursor()` returned undefined at
exactly the moment the registry was lost, so the sweep was free to trim the
range those cohorts still needed. Both now live in
`__lunora_relay_shapes`, hydrated once per wake — one row per cohort, which
is cheaper per subscriber than the `__shape_poke_cursor` row the local path
already writes per socket. Proxy rows carry the forwarded identity, without
which a rehydrated proxy would resolve anonymously.

Reclamation stays deliberate: rows drop on relay detach and when the relay
set empties, and nothing else. A per-subscription staleness heuristic would
trade a bounded leak for a silent delete of a live subscriber's range.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* fix(client): stop a full re-seed merging into the stale view it replaces

Four defects on the live-sync path, all silent.

A full shape re-seed was byte-identical on the wire to a delta poke, and
the client cleared its view only on a forked epoch or a diverged base — so
a seed was spliced onto whatever rows it already held. A seed emits only
inserts, so nothing the client kept could ever leave. `.global()` shapes
full-re-seed on every reconnect, and an op-log shape past retention does
too with the epoch unchanged, so both guards were inert. A row deleted
while a tab was away survived for the life of that tab. Pokes now carry a
per-shape `reset` flag, set at every full-seed site (local, global and
relayed), and a reset part clears before applying.

The delta path had none of the poke path's atomicity: `subscriptionFrames`
stamped the same cursor on every frame of a run and the client advanced on
each. A socket dying mid-run left a partly-applied value behind a fully
advanced cursor, and the next reconnect resumed on it — permanently wrong,
never re-snapshotted. The cursor now rides only the last frame of a run.

`pokeBuffers` was keyed by `pokeId` alone and is client-global, but
`pokeId` comes from a per-DO counter that also resets on eviction. Two
shards emitting `poke-1` interleaved: one applied with the other's epoch
and wiped its view, the other found no buffer and dropped its rows while
its cursor stood still. Keyed by `(connection, pokeId)` now.

`baseCheckpoint` was stamped on only one of six poke paths — the one where
a gap is least likely — so the divergence check was armed exactly where it
could not fire and disarmed on every path where a poke actually goes
missing. The live local path now stamps the last checkpoint that carried
rows, and the relayed path stamps `fromCursor`, which the delivery gate
already proves the socket holds.

Also: a cross-tab follower no longer replays a resume cursor with no value
behind it (it would resume into an empty view and hang), and a recognised
row delta that cannot merge re-subscribes for a snapshot instead of
replacing the query value with the raw delta object.

Every field is additive and optional, so a stale client or SDK against a
new server keeps today's behaviour rather than breaking; `protocol/` and
its fixtures record the new keys for the eight non-JS SDKs.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* fix(do): give staged search indexes the backfill their docs promise

`.searchIndex(..., { staged: true })` is documented as "skip the
migration-time backfill on this large table, run it out-of-band later", and
`backfillSearchIndexes` carries a docblock naming the out-of-band caller as
"a one-shot admin RPC, a migration step". No such caller existed on
Cloudflare — the only production caller anywhere was the experimental Node
host. So a staged index indexed rows written after the deploy and nothing
before it, permanently, with no supported repair. Non-staged indexes
self-heal a page per migration pass, which is why this stayed hidden.

Wired to the machinery that already exists rather than building more:
`backfillSearchIndexes` takes a page budget and reports progress, a
`backfillSearch` admin RPC drives it, and `lunora run` already forwards any
`__lunora_admin__:` path with the admin bearer — so there is no new CLI
surface. A finished index costs no budget, so a schema whose complete
indexes outnumber the budget still reaches the one that needs work.

Separately: `ctx.scheduler` threw inside every `.global()` table trigger.
`createSqlCtxDb` defaults an absent scheduler to `throwingScheduler`, and
codegen passed one to the shard writer and to neither global writer — while
the same generated object literal resolved the scheduler a few entries
below. A `defineTrigger` on a global table calling `runAfter` failed at
runtime in an app that had a scheduler configured, and nothing rejected it
at build time.

Known gap, documented rather than papered over: a staged index on a
`.global()` table is still stranded. The backfill needs a raw exec and the
DO holds only a writer, so closing it needs a new seam.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* docs(search): name the command that backfills a staged index

The page told readers to "run backfillSearchIndexes from a one-shot admin
path", which described the exact gap the previous commit closed: no such
path existed. It now names the real command, says the backfill is not
optional, and explains the page budget and its resumability — and is honest
that a `.global()` staged index still has no equivalent entry point.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* fix(sql-store): the .global() retention sweep threw on every MySQL deployment

MySQL rejects a `LIMIT` inside an `IN (subquery)` outright — "This version of
MySQL doesn't yet support 'LIMIT & IN/ALL/ANY/SOME subquery'" — so the
bounded DELETE the sweep issues worked on SQLite and Postgres and threw on
every Hyperdrive-MySQL deployment. Materialising the bounded select through
a derived table is the one form all three accept; MySQL's own
`DELETE … ORDER BY … LIMIT` would need a dialect split, since Postgres has
no such syntax, and Postgres requires the alias so it is not optional.

The dialect split in the sweep lease had no test at all: the SQLite suite
only ever exercised `supportsReturning: true`, leaving the MySQL
affected-rows compare-and-set and its `ON DUPLICATE KEY UPDATE` seed to ship
unexecuted. Both engines now carry the sweep case against a real server —
pglite for Postgres, mysql-memory-server for MySQL — and it was the MySQL
one that found this.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* fix(sdks): honour pokePart.reset in all eight non-JS clients

A full shape (re)seed carries the shape's complete membership and is
inserts-only, so a client that splices it onto the view it already holds
keeps every row that left the shape while it was disconnected — for the life
of the client. `.global()` shapes full-reseed on every reconnect and an
op-log shape past changelog retention does too, so this is the common path,
not an edge case. The TypeScript client and the server were fixed with a
`pokePart.reset` flag; the eight ports still merged.

Each client now records the flag per shape while buffering a poke — sticky,
so a seed split across several parts still replaces — and clears that
shape's rows before applying at `pokeEnd`. Each carries a conformance case
driving `resetPokeSequence` to `resetExpectedRows` from the shared fixture,
and each was confirmed to fail without its fix.

The cursor-omission risk that came with the same server change (a delta
frame may now legitimately arrive with no `cursor`, since only the last
frame of a run carries one) turned out to be already handled in all eight:
every port narrows through a presence check into a nullable slot rather than
decoding into a primitive that would silently become 0 and drive the cursor
backwards. An existing manifest case already pins it.

The Dart suite was reporting PASS without running. Case 16 awaited
`StreamIterator.moveNext()` only after feeding the frame it consumes, but
`watch()` is a `Stream.multi` that registers on listen and a `StreamIterator`
listens on its first `moveNext` — so the frame reached no listener, the event
loop emptied, and the isolate exited 0 having run 16 of 70 cases and printed
nothing at all. The runner read that as a pass. Starting each `moveNext`
before its frame is what lets cases 17-70 run.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* test(sdks): require the reset case of every port, not just the eight that have it

`protocol/conformance-cases.json` is the list every SDK suite reads at run
time and fails against, so a name added there turns every language red until
it is covered — which is how the repo stops coverage drifting between ports.
The `reset` case was deliberately left off it while the eight fixes landed
one group at a time, since adding it early would have failed the ports that
had not been written yet.

All eight now assert it, so it becomes required. Verified the gate actually
bites by removing Go's `covers(...)` and watching the suite fail with the
missing name, rather than trusting that listing it was enough.

Rust and Swift dispatch by manifest name rather than declaring standalone
tests, so both drop the "plain test because the manifest would red the other
ports" comment along with the `#[test]` attribute — that reason has expired.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* fix(client): an unseeded delta is not a merge failure

The unmergeable-delta guard treated "no cached base" and "a base the delta
will not splice into" as the same thing, and re-subscribed for both. The
first is the legacy `ShardDO.broadcastDelta` fan-out, which stamps no cursor
at all — its own comment says the path "has no diff baseline to protect" —
so handing the change to a subscriber that has not been seeded strands
nothing, and is what that path has always done. Collapsing the two turned
every broadcast to an unseeded subscriber into a re-subscribe, which the
workerd integration suite caught and no unit test did.

Only the second case is dangerous, and it stays guarded: wholesale
replacement there publishes the `{ key, op, table, row }` envelope over a
real query result, and a frame carrying a cursor advances it, so nothing
would ever reconcile it.

The regression got in because the fix was speculative — its author said
plainly they could not construct a path where the current server sends an
unmergeable delta. It shipped anyway and broke a demonstrable one. The new
unit test pins the distinction so the mocks suite catches it next time
rather than a real workerd.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* feat(codegen): let an app turn CDC on, and cover delta-sync in a fixture

`config.cdc` was permanently `undefined` for every `defineApp()` project —
and every template uses `defineApp()`. The builder never assigns it, no
capability row produces a `.cdc()` method, and `.extend()` merges
`WorkerOptions` rather than `ShardConfig`, so the emitted `createShardDO({…})`
call had no way to carry it.

That is wider than the `.global()` half already fixed. `runShardMigrations`
gates FIVE tables on the flag — `__cdc_log`, `__cdc_meta`,
`__client_watermark`, `__shape_poke_cursor`, `__lunora_relay_shapes` — and
`ShardDO.cdcEnabled()` probes `sqlite_master` for `__cdc_log`, which
`computeOpLogShapeSeed` requires to resume. So on the templated path even
SHARD-LOCAL shapes could never resume: every reconnect re-seeded full
membership, and custom mutators had no watermark table.

The builder gains `.cdc()`, defaulting OFF. Inferring it from
`hasShapes && hasGlobalTables` was the tempting alternative and is wrong:
one flag governs both changelogs, so a project declaring only a `.global()`
shape would silently start paying a changelog row on every shard write too.

The reason this survived a PR, two reviews and an audit is that nothing
exercised it: no example or fixture declared a shape, none set `cdc`, and
the codegen suite asserts substrings of emitted text without ever compiling
it. The new `delta-sync` fixture declares both a shard-local and a
`.global()` shape, commits its generated output, and is imported by its test
so `tsc` pulls the emitted `shard.ts` into the program and actually compiles
it. Verified by breaking the golden's types on purpose and watching tsc fail.

Verified the fixture earns its place: reverting the cdc threading fails
three tests naming exactly that change.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* perf(shard-engine): memoize the table catalog the resume vouch reads

`cdcCanVouchFor` scanned `sqlite_master` on every resume evaluation, and that
question is asked on the hot path the two-stage read exists to keep flat.
Measured against a stubbed baseline on the `cdc-resume-probe` bench: 25.9k hz
with the scan against 31.5k without, so it cost ~18% of `evaluateResume` —
which is what CodSpeed flagged.

The catalog moves only when a migration runs, so it is memoized per `sql`
handle. That restores the baseline exactly (31.4k) with the correctness
intact.

Only POSITIVE answers are cached. A dep the memo does not know re-reads the
catalog once and retries, so a table created by a later migration is picked
up rather than refused forever — a stale negative would silently deny every
resume for it, which nothing else would notice. The reverse case, a table
dropped after being cached, would leave a stale vouch, but a query whose
dependency no longer exists cannot read it, so no live subscription can hold
one. The re-read path has its own test, confirmed to fail against a naive
cache.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* fix(do): refuse resume for a query that read outside the changelog

`cdcCanVouchFor` can only judge dependencies that reach the read-set, and
`ctx.kv`, `ctx.storage`, `ctx.vectors`, `ctx.db.system` and `ctx.flags`
stamped nothing at all. So a query reading a local table AND one of them
arrived with a fully-vouchable read-set and resumed clean while the external
value had moved — the same silent-stale class as the `.global()` case, just
through a door the rule could not see.

Those reads now stamp `UNVOUCHABLE_DEP`, so the existing rule does the work
rather than a second mechanism appearing.

Stamped on CALL, not property access: `createShardCtxDb` probes
`typeof scheduler.list === "function"` while building the ctx, so an eager
`get` trap would mark every query in a scheduler-enabled app unresumable
before a handler read anything.

Deliberately NOT stamped, each for a reason: `ctx.storage.getUrl` /
`getSignedUrl` are pure URL construction with no I/O — and they are what real
handlers call, so stamping them would have made the common storage query
never-resumable for nothing; `ctx.secrets` cannot legitimately move a
subscriber's result; `ctx.analytics` / `ctx.notify` are write-only;
`ctx.env` is static; the action-only surfaces are never subscription-cached.

The sentinel is deliberately NOT `ADMIN_WILDCARD`. That value carries a
second meaning — `writeTouchesMemo` short-circuits on it, re-running the
query on every write-flush — so reusing it would have added a permanent
per-write tax. A distinct name can never appear in a written-table set, so
the live refresh path is bit-for-bit unchanged and a query that read KV
still re-runs exactly when one of its real tables moves.

It also must not escape: the delta frame picked its `table` from the
insertion-ordered read-set, so a query touching KV first would have put the
sentinel on the wire for every client and all eight SDK ports. The frame now
picks the first real dependency.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* test(do): pin the relay registry against real workerd eviction

The relay fixes were verified with a `RelayHost` double over `node:sqlite`,
with eviction simulated by constructing a second `OwnerRelay` over the same
storage. That is faithful to the mechanism but not to the transition, and
the registry-loss defect IS the transition: an owner in relay mode holds no
sockets of its own, so it is freely evictable between writes, and the
in-memory Maps went with it.

Two tests now drive `evictDurableObject` against a real owner+relay pair: a
relayed cohort still receives its poke after the owner is evicted, and
`minShapeCursor()` still reports a real floor rather than `undefined` — the
input `ShardDO.retentionFloor` folds in, so losing it lets the changelog
sweep trim the range those cohorts still need. Confirmed failing without the
hydration: `expected undefined to be 1` is the floor literally gone.

The floor is read through a test-only accessor rather than by driving the
sweep, which sits behind two env knobs and a 60s interval — a sweep-driven
test would prove the sweep works, not that the floor exists.

Deliberately NOT covered, and stated rather than faked: the failed-multicast
leg. `requestRelayMessage` yields one on exactly three conditions, and each
is closed under workerd — an unresolvable binding fails every leg and is
already caught by `canAddressSiblings()`, a same-namespace DO fetch throws
only on an uncaught callee exception with no fault injection available, and
every well-formed relay poke answers 204. Probed empirically rather than
read: a poke to a never-announced relay index, and one to an owner-role DO,
both return 204. So the rewind path stays covered by the double alone.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* fix(sdks): bound the pending poke buffers, and say why pokeId needs no scoping

Went looking for the `(connection, pokeId)` requirement `protocol/README.md`
§5.3 imposes and found the eight ports already satisfy it by construction:
every one holds exactly one socket (`attach_socket` REPLACES the sender, no
`handleFrame` carries connection identity), and the frames carry no shard
identity to key on anyway. Two connections means two client instances with
their own buffers, so the collision is unreachable everywhere.

Adding a synthetic key would have fixed a tenth of an already-broken
configuration — routing two sockets into one client also orphans the first at
the second attach, and `resendSubscriptions` then sends every shard's
subscriptions down whichever attached last — while implying multi-socket
support that does not exist. Recorded in the SDK capability matrix instead,
and §5.3 now says the requirement binds a multiplexing client rather than
reading as blanket.

The reachable half of the same paragraph WAS failing. "A socket that drops
mid-poke discards the buffer" — but a buffer is released only at `pokeEnd`,
and an abandoned poke never sends one, so seven of eight accumulated buffers
for the client's lifetime: one per reconnect, unbounded against a peer that
opens pokes it never closes. Rust alone had a cap; the TS client caps at 256.
Classic manifest drift — one port hardened, seven not, every gate green.

It is worse than a leak. `pokeId` resets on DO eviction, so a stale buffer
can be reached by a later poke's `pokeEnd` and APPLY ITS ROWS. Confirmed by
deleting the eviction in the Python port: the ghost row reaches the view.

Rust's oldest-first eviction ported to the other seven. Go and Swift needed
an explicit order list, their maps being unordered, and prune it at `pokeEnd`.
Enforced fleet-wide by `pending_poke_buffers_are_bounded` in the manifest,
asserted black-box in all eight since an evicted buffer is indistinguishable
from one never opened. Gate confirmed to bite on both mechanisms — the
`covers()` call and the dispatcher arm.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* fix(do): keep the relay binding through an empty header and a cold alarm wake

Two ways `shardBinding` went missing, both taking the whole relay tier
silently dark — `siblingStub` resolves nothing, `canAddressSiblings()` is
false, and `onFlush` returns before the multicast.

An EMPTY header overwrote a known binding. A sibling POST stamps
`shardBinding() ?? ""`, so a peer that does not yet know its own binding
sends the empty string — and `headers.get` returns `""` rather than `null`,
so the `??` on the receiving side treated it as a value. `siblingStub` then
resolved `env[""]` to nothing, and the tier stayed dark until some later
request happened to carry a real value. Now an empty header is "not
supplied". The test asserts a relay detach still reaches its owner after one
arrives; without the fix it goes nowhere.

The binding also did not survive an alarm-only wake. An owner in relay mode
holds no sockets of its own, so it is evicted freely, and the TTL sweep and
external-source poll both end in `flushChangedTables` → `onFlush`. An alarm
carries no request, so the per-request binding is gone. No rows are lost —
the cohort cursor never advances, so the next flush that can address
siblings covers the widened range and `buildShapeDiff` ships current values
— but a shard whose subscribers all sit on relays and whose data changes
only on a timer generates no relay→owner traffic to re-supply it, so "until
the next request" can mean indefinitely. The owner now records the binding
when it learns one and reads it back at most once per wake.

The read deliberately does not create its table first: it sits behind the
`canAddressSiblings` guard that exists to keep a single-DO shard's flush off
SQLite entirely, so a missing table just means "nothing recorded".

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* feat(advisor): warn when a query branches on a flag it cannot be invalidated by

Completes the flags decision. `ctx.flags` reads no longer force a
re-snapshot on reconnect — that converged only the reconnect moment while
leaving the query stale for as long as the client stayed connected, paying a
permanent cost for half the property.

Flags are an input the invalidation system does not model: flipping one
appends nothing to `__cdc_log`, so it re-runs no live subscription either.
The reactive path already exists and is correct — a `useFlag` subscription is
tagged `ADMIN_WILDCARD` and re-evaluated on every write-flush. Branching on a
flag inside a cached query is a point-in-time evaluation, and the right
answer is to say so, which is exactly how this repo already handles
`Date.now()` in a query.

WARN rather than the precedent's INFO half: that half exists because a
mutation genuinely has no hazard, running once. Here the hazard is real and
its failure mode is silence — a stale flag branch is indistinguishable from
a correct one client-side, and INFO is filtered out of most surfaces. It also
cannot flood a codebase the way the mutation half did: queries only, and only
on an explicit `ctx.flags` touch.

Known limit, pinned by its own test rather than left implicit: a destructured
receiver (`const { flags } = ctx`) is not detected. That matches
`receiverNameOf`, which misses `const { random } = Math` identically —
following the binding needs the type checker and would make this one lint
behave unlike its siblings.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* test(codegen): recapture the delta-sync goldens after the rebase

The committed `lunora/_generated` goldens predate alpha's emitter work, so
the snapshot test failed once this branch was rebased onto it — the emitted
output now carries alpha's `lifecycle` hook manifest and prototype guard as
well as this branch's search-backfill override.

Regenerated with the repo's own `__tests__/capture-expected.ts` rather than
hand-merged, since the goldens are emitter output by definition. Codegen is
green again at 1343 tests.

* fix(shard-engine): close the delta-sync review findings

**The relay registry stored identity outside the wire codec.** `args` round-trip
through `encodeWire`/`decodeWire` because a value can be a `bigint`, `Date` or
`Uint8Array`; `identity` went through bare JSON on both legs. A `bigint` claim
therefore threw on the seed path, and — the quieter half — a `Date` claim came
back a string, so a rehydrated shape resolved RLS under a claim of a different
type than the live registry used. Not an error, a different answer. Both legs now
use the codec; two regression tests cover the throw and the silent retype, and
both fail against the previous code. The table is new in this branch, so there is
nothing stored to migrate.

**The membership cache did not collapse concurrent reads.** `rows()` awaited
`load()` before publishing its entry, so every caller arriving in that window
started its own backend read — the exact fan-out the cache exists to prevent, and
it inflated `readCount` while doing it. It now caches the in-flight promise and
drops the entry if the read rejects, so a failure is retried next tick rather
than served for the object's life.

**The schema-less backfill hook threw an internal code.** `INTERNAL` is
catalogued `internal`, so `errorToResponse` replaced "this shard was built
without a generated schema" with "internal error" and the caller got a bare 501.
`NOT_IMPLEMENTED` carries the same status and keeps the reason.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_016xX4FTtqmhWH97TomT8uww

* test(shard-engine): use the real SubscriptionIdentity shape

The round-trip test put claims at the top level, but `SubscriptionIdentity` is
`{ identity?: Record<string, unknown>; userId?: string }` — the claims live in
the nested `identity`, which is what the review's `Record<string, unknown>` note
was pointing at. `lint:types` failed with TS2353 on the invented keys.

Nesting them exercises the same defect: `JSON.stringify` still throws on a
nested bigint, and a nested `Date` still round-trips to a string. Re-verified
against `HEAD~1` — both cases fail there and pass with the codec fix.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_016xX4FTtqmhWH97TomT8uww

* chore(shard-engine): refresh the api snapshot after the rebase

The rebase onto alpha left the committed snapshot behind this branch's own
surface, so `Lint (api surface)` failed. Regenerated off a fresh build.

Everything in the diff is this branch's work: the new delta-sync exports
(`GlobalPollTick`, `ShapeDiffCache`, `CdcChangeKey`, `ShapeProbeCounters`,
`ReadShapeCdcKeys`, `CDC_LOG_TABLE_SEQ_INDEX`, `SearchBackfillProgress`) plus
three signature changes its commits already describe — `backfillSearchIndexes`
takes `maxPages` and reports progress, `trimCdcChanges` takes the retention
bound, and `selectShapeMemberIds` became `selectShapeMembers` returning each
surviving row's document from the same SELECT that tests membership. No export
was dropped.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_016xX4FTtqmhWH97TomT8uww

* fix(shard-engine): correct the review fixes the audit found overclaimed

A thermo pass over yesterday's three fixes found the code correct but two of
them justified by comments that are wrong about the call graph. Both reviewers
converged on the same three items independently.

**The single-flight cache guarded a race the design forbids.** `rows()` grew a
promise-publish-before-await, a try/catch and a rethrow to collapse concurrent
callers. There are none, and there deliberately cannot be: `tick.rows` has one
call site, reached through two serial loops that both carry `no-await-in-loop`
disables saying concurrency there is unwanted, and the tick is discarded at the
end of each poll. The catch's claim that a cached rejection would persist "for
the rest of the object's life" was wrong for the same reason. Simplified to the
five-line form, and the docblock now says what is true — the map holds the
in-flight promise so an entry exists from the moment a read starts, which keeps
serialization a property of the caller rather than a requirement here. Failure
recovery stays with `requestResync()`, which already owns it.

**The identity codec claim was overstated.** Routing `identity` through the wire
codec is right for consistency, but the authorization divergence the previous
message described cannot occur: claims reach a shard only through the
`x-lunora-identity` header, which is itself `JSON.stringify`d, so a bigint claim
already throws at the worker and a `Date` is already a string. The transport
half is also still asymmetric — `seedRelayShape` encodes `args` across the
relay→owner hop and forwards `identity` raw. The docblock now records both
facts. Closing the hop is a wire-format change on the relay path and is
deliberately not done here.

Both columns now go through a named `encodeColumn`/`decodeColumn` pair, mirroring
`encodeDocJson`/`decodeDocJson` in `do-sql.ts`, so the halves cannot drift apart
the way they already did once.

**The tests pinned the wrong row shape.** Both seeded cohort rows, which
`OwnerRelay.relayShapes` hydrates while discarding identity entirely. Only a
proxy row carries it, so both cases now set `relayIndex`/`connectionId`, and one
asserts that addressing survives the round trip.

Also from the audit: the `flagsClient` alias the rebase left behind is gone (it
existed only while it was wrapped, and that wrapping was reversed), its 18-line
rationale moved out of the emitted template into the emitter's docblock so it
stops shipping into every generated app, the `no-secrets` suppression now wraps
the whole function instead of sitting between two object properties,
`read-footprint.ts` no longer lists `ctx.flags` among the stamped reads, the
redundant `{ status: 501 }` on a catalog code that already carries it is dropped,
and the protocol table's `delta` row documents the `lastMutationId` that rides
every frame.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_016xX4FTtqmhWH97TomT8uww

* fix(shard-engine): close the relay-shape seed and probe review findings

Three defects and four hardenings from the outstanding review notes on the
delta-sync read path.

A relayed shape seed reported its checkpoint at the op-log cursor it was
computed at while memoing the socket at the cohort frontier. Any joiner to a
cohort whose frontier already lagged — which an unrelated write is enough to
cause — was therefore told a base the next multicast poke would not stamp, so
its very first poke failed the client's divergence check and re-seeded it. The
seed now reports the frontier it memos; the poke stamps the socket's own memo
rather than the range's opening cursor, which the admission rule (a range, not
an equality) allows to differ.

A non-uniform relay shape whose subscribe carried no connection id registered
no proxy and wrote no row, but still returned seed frames. The subscriber
rendered one snapshot and was never poked again for the life of the socket,
with nothing logged. It is now refused with RELAY_SHAPE_UNROUTABLE.

`cdcTouchesTables` bound one parameter per table in the read-set, and the
read-set is however many tables one query happened to read. Past workerd's
100-parameter statement cap the resume probe threw instead of answering. It is
chunked now.

Also: the search backfill decided its page budget after walking the page, so a
call arriving with nothing left wrote 500 more rows than the caller asked for;
the shared per-flush scan and membership map are typed read-only, since every
subscriber of a shape in one flush is handed the same objects; the changed-key
read no longer aliases `MAX(seq)` to the column it aggregates; and the backfill
docs name the `.global()` twin, which the shard-local entry point silently
skips.

* test(codegen): recapture the delta-sync golden after the rebase

The base branch added a `head` method to the no-storage `ctx.storage` stub;
the fixture this branch introduced predates it.

* fix(do): close the delta-sync audit findings

Two silent data-divergence paths, one inert feature, and the maintainability
findings from the same audit round.

**A shape over a quiet table pinned the whole retention floor.** A shape whose
table saw no write in a flush was skipped without advancing its cursor, and
`retentionFloor` is a MIN over every recorded cursor — so one subscriber to a
quiet table held the log's floor at its seed cursor indefinitely, and an
operator who set `LUNORA_CDC_LOG_RETENTION` watched the log keep growing with no
error, no metric, and nothing to grep. Such a shape now advances anyway: its
diff over that range is empty without reading the log. The relay tier cannot do
the same — advancing a cohort cursor with no delivered poke puts every relay
socket below the next poke's base and freezes them — so that ceiling is written
down at the floor computation instead.

**The `.global()` PITR applier and bulk importer wrote with CDC off.** Restored
rows reached the tables and nothing else: a warehouse connector's cursor walked
past a range with no entries and its mirror diverged from the database with
nothing on either side able to notice. Both writers now carry the app's own
`cdc` setting.

**A shard-local shape with CDC off seeded once and then never updated.** The
seed reads the table, not the log, so it succeeded; every later diff threw `no
such table` into a per-shape catch and the client rendered one snapshot and went
silent for the life of the socket, reported only on a counter. The subscribe is
now refused with `SHAPE_REQUIRES_CDC`, naming the switch. The playground shipped
in exactly this state and is fixed.

Also: the unvouchable-read sentinel no longer reaches the Studio's reactor
watched-table list; `backfillSearch` rejects a malformed `maxPages` instead of
reading it as "no cap"; the retained-floor predicate and its refusal are stated
once rather than six times across three packages; the two `CDC_SWEEP_MAX_ROWS`
constants no longer share a name at different values; `.global()` poll counters
get their own type, since they are not membership probes and were rendered
through the same component; the instrumented `sql` getter returns one handle per
dispatch, which is what the resume path's table-catalog memo was keyed on; and
the `sealForkedTimeline` threat model no longer understates what a forged frame
buys.

### Performance Improvements

* **do:** rebuild the delta-sync read path — metadata scan, hydrate last ([#432](https://github.com/anolilab/lunora/issues/432)) ([f98847d](https://github.com/anolilab/lunora/commit/f98847df4605b3e20b51c13904411138f434a9bc))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.23
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.38
* **@lunora/do:** upgraded to 1.0.0-alpha.99

## @lunora/sql-store [1.0.0-alpha.89](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.88...@lunora/sql-store@1.0.0-alpha.89) (2026-08-25)

### ⚠ BREAKING CHANGES

* authorizeShard takes a single ShardCaller object
({ identity, shardKey }) instead of two positional arguments. Both
previously-natural shapes now fail to compile, which is deliberate -- an
optional argument would have documented the trap while leaving every
un-updated gate silently breaking cron dispatch.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

* fix(examples): update authorizeShard call sites

team-chat's gate no longer type-checks against the ShardCaller object.
The remaining changes are code samples and comments that would otherwise
teach the positional shape that no longer exists.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

* fix(studio): mask the global data browser

The .global() browser had no mask preview at all: a table carrying a
.use(mask(...)) policy rendered in cleartext, with no toggle and no
header chips, while the sharded browser honoured the same policy on every
surface.

The policy metadata was reachable all along -- maskPolicies is
schema-wide rather than shard-scoped, and a .global() table's declared
field names join against it identically.

Covers the grid cells, header chips, the toggle, the facet sidebar, and
the drill-down filter chips. That last one is the non-obvious surface:
facet a covered column with the preview off, click a value, toggle back
on, and the chip still held the secret.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

* build(api): pin re-exports to one printed signature

A subpath re-exporting another subpath's declaration printed the whole
signature again, so auth-ui's six framework ports each re-printed core's
271 declarations and the snapshot reached 39,299 lines -- a real surface
change was unreviewable inside it.

A declaration now prints in full once, under the subpath whose entry
directory contains it, and every other subpath records a pin naming where
the signature is tracked. Keyed by declaration identity rather than name,
so two subpaths exporting the same name from different files stay two
sections. The same rule the script already applied across packages, now
applied within one.

Coverage is unchanged: every export is still recorded per subpath, so
losing a re-export still fails for that port by name. auth-ui drops to
16,691 lines.

Also fixes the drift reporter, which keyed sections by bare export name:
in a multi-subpath snapshot the last section overwrote the others, so a
real signature change could summarise as no change. The gate always
compared whole files, so this affected the message, not the verdict.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

* test(runtime): format and annotate the fixture bearer

The scheduler-dispatch test's authorization header trips the secret
scanner's kingfisher.http.2 rule; it is a fixture matching the stub admin
token asserted a few lines below, so it carries an inline allow naming
what it is rather than a baseline entry.

Both files also went in unformatted -- they predate the pre-commit hooks
being wired up, which is what would otherwise have caught this.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

* fix(examples): regenerate every stale _generated tree

All 13 examples carried generated output predating a codegen change --
the lifecycle field on RegisteredLunoraFunction, runShardInit/runReactor
dispatch, the inTransaction predicate and the untracked ctx.runQuery
path. 26 files, and nothing had ever noticed.

Output is deterministic (two consecutive sweeps produced byte-identical
diffs) and every regenerated tree typechecks clean.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

* build: gate lunora codegen output

check-generated-files.mjs proved three generators reproduce their
committed output and did not cover lunora codegen -- the repo's primary
generator -- so every _generated tree under examples/ drifted unwatched.
All 13 were stale.

The generator list now discovers an entry per example with a codegen
script, so a new example is covered as soon as it has one. Templates are
not gated because they commit no generated output at all: every one of
the 13 lists lunora/_generated in its .gitignore, so there is nothing to
hold to a generator.

The job gains the build the sweep needs, matching what the api-surface
job already pays.

The gate was also not triggering: the generated_files filter matched
manifests and generate-*.js, so a change to packages/codegen/src/emit.ts
-- the exact thing that caused this drift -- matched nothing and the job
never ran. The filter now covers packages/codegen, examples, and the
script itself.

Known limitation, unchanged and now documented: the script compares git
status codes rather than content, so drift inside a file that was already
dirty before the sweep is invisible. Harmless in CI, which starts clean;
it means a local run mid-change cannot detect drift in files you have
already modified.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

* docs(studio): record why filter rows stay unmasked

The question of whether the sharded browser's filter bar should mask has
now been asked twice and answered from memory both times. The answer is
no, and the reason is an invariant rather than a preference: a filter
clause rendered in that bar is always simultaneously rendered verbatim in
the address bar, because useDataBrowser mirrors toFilterClauses through
onViewChange into ?filters=. Masking a row would blank a value legible
three inches above it while making the input uneditable.

That is what separates it from the .global() drill-down chips, which are
masked: those are read-only, fed only by a facet click, and held in local
state that never reaches the URL. The two data-derived paths into a
sharded filter are already closed at the source -- a facet click cannot
reach a covered column while the preview is on, and FK traversal seeds
search rather than filters.

Two tests now pin the halves the rationale rests on, so it fails loudly
rather than rotting into a stale comment.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

* fix(sdk): chain the dart generated-check analysis

A `\` continuation followed by a comment terminates the command, so the
prose spliced mid-chain detached everything after it: the analysis ran
unchained from the `cp` that stages the smoke, in a script that runs
without `set -e`.

That is the hole the chain was added to close, still open on the one leg
this script exists to gate. The comment moves above the case label, with a
note saying why it cannot live inside the chain. No other shell file in
the repo has the pattern.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

* refactor(shared): one fnv1a, not four

`shared/fnv1a.ts` argues in its own header that a shared definition is
what enforces non-drift. Four definitions existed, one of them
`shared/content-digest.ts` in the same directory, and
`notify`'s carried a comment requiring it to reproduce the algorithm
byte-for-byte or delete the wrong subscription row -- a hand-maintained
contract against a function it did not import.

Equivalence was proven before consolidating, across 4,016 inputs
including astral characters and lone surrogates, because a digest change
here picks which row gets deleted. The offset is now a parameter so
`contentDigest` can run its second pass through the same function.

`@lunora/client`'s `hashToken` is deliberately NOT folded in: it uses
`charCodeAt` and combines FNV with djb2, so it is a different digest.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

* refactor(studio): share the toolbar button classes

Five copies across the data feature, several commenting themselves
"shared", two already differing in class order. A theme tweak had to land
in five files.

Two exports rather than one, because three of the five carried
`aria-pressed:` styling and two did not. The pressed classes are inert
without the attribute so a single constant would render identically --
but which buttons are toggles is the thing a reader needs.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

* refactor(codegen): let tsc classify the capabilities

The gate map was `Partial`, with the unmapped keys repeated in a second
list and a test asserting the two partitioned `CapabilityKey`. The map is
now total and credential-based is spelled `null`, so an unclassified
capability fails `tsc` where it is written instead of a test at CI time
-- verified by deleting an entry and reading TS2741.

The surviving test covers what the type cannot: `CAPABILITIES` is a
runtime array, so a row added there without widening `CapabilityKey`
would still leave a real capability out of the map. That is the fail-open
`notify` had.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

* fix(runtime): throw the typed error on a denied voice shard

The voice upgrade returned a bare 403 `Response` where every other shard
path throws `FORBIDDEN_SHARD`, so a denied caller there got a status with
no error code to branch on.

Deliberately NOT collapsed into `assertShardAuthorized`, despite reading
like a copy of it: that helper default-denies only a NON-default shard,
and there is no default voice shard, so routing through it would admit a
caller who names the default shard as their threadKey. The difference now
says so in a comment.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

* fix(studio): mask the foreign-key hover preview

Hovering an FK cell fetched the TARGET row and rendered its first eight
fields verbatim. The grid's mask view covers the browsed table and says
nothing about another table's columns, so a target's covered columns
showed in the clear in a tooltip beside a grid masking exactly those.

The policies are deployment-wide, so the target resolves without another
fetch. The test uses a column the NAME HEURISTIC cannot catch: the first
version used `apiKey`, which the heuristic masks whichever table is
looked up, so it passed against the unfixed code and proved nothing.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

* docs: fix an authorizeShard that 403s the default shard

`assertShardAuthorized` runs the callback for EVERY shard the caller
names once one is configured -- the non-default test is in the `else`,
reached only when there is no callback. So `identity?.userId === shardKey`
rejects the default shard, which is where an unsharded table lives, and an
app copying the snippet 403s every unsharded RPC it has.

The snippets are corrected across the concept docs, the scaling tutorial
and the template comments, and the package's own docs already recommended
the safe form -- the two contradicted each other on lines this branch had
just touched.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

* ci: self-list lint.yml in the generated_files filter

The job's workflow now carries the `build:packages` step the codegen
sweep cannot run without. A PR editing only `lint.yml` to drop it matched
`frontend_lintable` -- so eslint ran -- but not `generated_files`, so the
generated-files job was skipped and its required check stayed green while
the guard it protects was removed. The file's own header states this
self-listing rule; four other filters already follow it.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

* test: pin the AI filter grounding and drop two tautologies

The studio's rationale for leaving filter rows unmasked cited
generateFilter sending column names only, in a comment about another
package with nothing checking it. Now asserted subtractively -- everything
the caller supplied is removed from the serialised payload and the residue
must contain no user data -- rather than as a not.toContain of a value the
test never supplied, which would pass whatever the code did.

Also: a bigint equality assertion that called one pure function twice with
the same argument, and an admin-function count pinned at 50 that would
fail the day someone legitimately adds one.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

* style(studio): format useMaskView

An eslint --fix arrow-body-style rewrite landed after the file was
formatted, and the version restored from a mutation-test backup captured
that state -- so the concise body became a block body Prettier had never
seen. CI's `prettier --check .` caught it.

This is the ordering CLAUDE.md warns about, in reverse: Prettier must run
BEFORE eslint --fix, and anything restored from a backup afterwards needs
the check re-run against it.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

### Bug Fixes

* restore guards and gates that passed silently ([#478](https://github.com/anolilab/lunora/issues/478)) ([62af245](https://github.com/anolilab/lunora/commit/62af2456030c28cba83814e410a9dc2ea1d3e580))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.37
* **@lunora/do:** upgraded to 1.0.0-alpha.98

## @lunora/sql-store [1.0.0-alpha.88](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.87...@lunora/sql-store@1.0.0-alpha.88) (2026-08-25)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.36
* **@lunora/do:** upgraded to 1.0.0-alpha.97

## @lunora/sql-store [1.0.0-alpha.87](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.86...@lunora/sql-store@1.0.0-alpha.87) (2026-08-25)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.35
* **@lunora/do:** upgraded to 1.0.0-alpha.96

## @lunora/sql-store [1.0.0-alpha.86](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.85...@lunora/sql-store@1.0.0-alpha.86) (2026-08-23)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.34
* **@lunora/do:** upgraded to 1.0.0-alpha.93

## @lunora/sql-store [1.0.0-alpha.85](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.84...@lunora/sql-store@1.0.0-alpha.85) (2026-08-21)

### ⚠ BREAKING CHANGES

* **search-core:** an exact-boundary page request
(offset + numItems === 1024) now throws BAD_REQUEST instead of
returning a final page. A ≤1024-match corpus paged right up to the cap
previously got a correct last page; it now gets the same refusal every
other cap-reaching request already got, because without the probe row
the page cannot answer hasMore truthfully. The test that asserted the
boundary page succeeded encoded the bug and now expects the throw;
consumer test regexes tracking the error message were updated to match.

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01P2mHUwAGcpzDrv4ZNd8MLG

* chore(search-core): align manifest with sibling conventions

Pin @lunora/errors to 1.0.0-alpha.22 like every sibling in the
platform/runtime cluster (runtime, do, shard-engine, d1, sql-store),
so the pin moves with the release tooling instead of floating on
workspace:*. Add the fallow:audit / fallow:dead-code / fallow:health
scripts and the fallow devDependency so the package joins the repo's
dead-code and health gates, and add @vitest/coverage-v8 so the
already-declared test:coverage script can actually run.

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01P2mHUwAGcpzDrv4ZNd8MLG

* fix(search-core): reject non-finite page sizes

Math.floor(NaN) is NaN and NaN >= MAX_SEARCH_SCAN is false, so a NaN
numItems slid past both the normalization and the cap guard and came
back as a bogus empty terminal page instead of an error. planSearchPage
now refuses any non-finite numItems with the same BAD_REQUEST family
before normalizing; the cap boundary behavior is unchanged for finite
input. Adds a NaN regression test beside the boundary cases.

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01P2mHUwAGcpzDrv4ZNd8MLG

* fix(search-core): keep the errors dep on workspace:*

The exact-version pins on intra-repo dependencies work because
multi-semantic-release rewrites them on every release — as
pnpm-workspace.yaml documents. @lunora/search-core is private with no
.releaserc.json, so nothing rewrites its manifest: an exact pin
resolves locally only while packages/errors happens to sit at that
version, and the next @lunora/errors release would put the local
package outside the range, make preferWorkspacePackages inert, and
resolve the registry tarball instead — which then gets inlined into
@lunora/server, @lunora/do and @lunora/sql-store, all of which bundle
this package. The lockfile records `specifier: workspace:*` either way,
so CI would not catch the flip. Private packages stay on workspace:*,
as @lunora/auth-ui already does.

Also make the scan-cap refusal actionable: the error now names the
largest numItems that would still leave room for the probe row, since a
power-of-two page walk lands its final page exactly on the cap and the
caller otherwise has to guess. Two comments describing the old
report-isDone-at-the-cap behaviour are corrected to match.
* **search-core:** a search page ending exactly on the 1024-document scan
cap now throws BAD_REQUEST instead of returning a final page. This hits
the last page of any walk whose sizes divide the cap — numItems 512 at
offset 512, 256 at 768, 128 at 896, 64 at 960, 32 at 992, and so on.
Such a page cannot fetch the probe row that distinguishes "exactly this
many matches" from "far more", so its isDone was a guess reported as
fact; the error now names the page size to retry with.

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01P2mHUwAGcpzDrv4ZNd8MLG

### Bug Fixes

* **search-core:** refuse the capped boundary page ([#464](https://github.com/anolilab/lunora/issues/464)) ([86bfa63](https://github.com/anolilab/lunora/commit/86bfa631be8d7eabe4399b138b44dc85bf1026d6))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.33
* **@lunora/do:** upgraded to 1.0.0-alpha.92

## @lunora/sql-store [1.0.0-alpha.84](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.83...%40lunora%2Fsql-store%401.0.0-alpha.84) (2026-08-19)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.32
* **@lunora/do:** upgraded to 1.0.0-alpha.91

## @lunora/sql-store [1.0.0-alpha.83](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.82...%40lunora%2Fsql-store%401.0.0-alpha.83) (2026-08-18)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.31
* **@lunora/do:** upgraded to 1.0.0-alpha.90

## @lunora/sql-store [1.0.0-alpha.82](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.81...%40lunora%2Fsql-store%401.0.0-alpha.82) (2026-08-18)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.30
* **@lunora/do:** upgraded to 1.0.0-alpha.89

## @lunora/sql-store [1.0.0-alpha.81](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.80...%40lunora%2Fsql-store%401.0.0-alpha.81) (2026-08-15)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.29
* **@lunora/do:** upgraded to 1.0.0-alpha.88

## @lunora/sql-store [1.0.0-alpha.80](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.79...%40lunora%2Fsql-store%401.0.0-alpha.80) (2026-08-14)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.22
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.28
* **@lunora/do:** upgraded to 1.0.0-alpha.86

## @lunora/sql-store [1.0.0-alpha.79](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.78...%40lunora%2Fsql-store%401.0.0-alpha.79) (2026-08-11)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.27
* **@lunora/do:** upgraded to 1.0.0-alpha.84

## @lunora/sql-store [1.0.0-alpha.78](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.77...%40lunora%2Fsql-store%401.0.0-alpha.78) (2026-08-11)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.26
* **@lunora/do:** upgraded to 1.0.0-alpha.83

## @lunora/sql-store [1.0.0-alpha.77](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.76...%40lunora%2Fsql-store%401.0.0-alpha.77) (2026-08-11)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.21
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.25
* **@lunora/do:** upgraded to 1.0.0-alpha.82

## @lunora/sql-store [1.0.0-alpha.76](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.75...%40lunora%2Fsql-store%401.0.0-alpha.76) (2026-08-10)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.24
* **@lunora/do:** upgraded to 1.0.0-alpha.81

## @lunora/sql-store [1.0.0-alpha.75](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.74...%40lunora%2Fsql-store%401.0.0-alpha.75) (2026-08-10)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.23
* **@lunora/do:** upgraded to 1.0.0-alpha.80

## @lunora/sql-store [1.0.0-alpha.74](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.73...%40lunora%2Fsql-store%401.0.0-alpha.74) (2026-08-09)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.18
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.20
* **@lunora/do:** upgraded to 1.0.0-alpha.79

## @lunora/sql-store [1.0.0-alpha.73](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.72...%40lunora%2Fsql-store%401.0.0-alpha.73) (2026-08-09)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.19
* **@lunora/do:** upgraded to 1.0.0-alpha.77

## @lunora/sql-store [1.0.0-alpha.72](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.71...%40lunora%2Fsql-store%401.0.0-alpha.72) (2026-08-09)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.17
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.18
* **@lunora/do:** upgraded to 1.0.0-alpha.76

## @lunora/sql-store [1.0.0-alpha.71](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.70...%40lunora%2Fsql-store%401.0.0-alpha.71) (2026-08-08)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.17
* **@lunora/do:** upgraded to 1.0.0-alpha.75

## @lunora/sql-store [1.0.0-alpha.70](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.69...%40lunora%2Fsql-store%401.0.0-alpha.70) (2026-08-07)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.16
* **@lunora/do:** upgraded to 1.0.0-alpha.73

## @lunora/sql-store [1.0.0-alpha.69](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.68...%40lunora%2Fsql-store%401.0.0-alpha.69) (2026-08-07)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.15
* **@lunora/do:** upgraded to 1.0.0-alpha.72

## @lunora/sql-store [1.0.0-alpha.68](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.67...%40lunora%2Fsql-store%401.0.0-alpha.68) (2026-08-07)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.16
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.14
* **@lunora/do:** upgraded to 1.0.0-alpha.71

## @lunora/sql-store [1.0.0-alpha.67](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.66...%40lunora%2Fsql-store%401.0.0-alpha.67) (2026-08-07)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.15
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.13
* **@lunora/do:** upgraded to 1.0.0-alpha.70

## @lunora/sql-store [1.0.0-alpha.66](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.65...%40lunora%2Fsql-store%401.0.0-alpha.66) (2026-08-04)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.12
* **@lunora/do:** upgraded to 1.0.0-alpha.69

## @lunora/sql-store [1.0.0-alpha.65](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.64...%40lunora%2Fsql-store%401.0.0-alpha.65) (2026-08-04)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.14
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.11
* **@lunora/do:** upgraded to 1.0.0-alpha.68

## @lunora/sql-store [1.0.0-alpha.64](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.63...%40lunora%2Fsql-store%401.0.0-alpha.64) (2026-08-04)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.13
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.10
* **@lunora/do:** upgraded to 1.0.0-alpha.67

## @lunora/sql-store [1.0.0-alpha.63](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.62...%40lunora%2Fsql-store%401.0.0-alpha.63) (2026-08-04)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.9
* **@lunora/do:** upgraded to 1.0.0-alpha.66

## @lunora/sql-store [1.0.0-alpha.62](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.61...%40lunora%2Fsql-store%401.0.0-alpha.62) (2026-08-03)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.8
* **@lunora/do:** upgraded to 1.0.0-alpha.65

## @lunora/sql-store [1.0.0-alpha.61](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.60...%40lunora%2Fsql-store%401.0.0-alpha.61) (2026-08-03)

## @lunora/sql-store [1.0.0-alpha.60](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.59...%40lunora%2Fsql-store%401.0.0-alpha.60) (2026-08-02)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.7
* **@lunora/do:** upgraded to 1.0.0-alpha.64

## @lunora/sql-store [1.0.0-alpha.59](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.58...%40lunora%2Fsql-store%401.0.0-alpha.59) (2026-08-02)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.62

## @lunora/sql-store [1.0.0-alpha.58](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.57...%40lunora%2Fsql-store%401.0.0-alpha.58) (2026-07-31)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.4
* **@lunora/do:** upgraded to 1.0.0-alpha.61

## @lunora/sql-store [1.0.0-alpha.57](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.56...%40lunora%2Fsql-store%401.0.0-alpha.57) (2026-07-31)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.10
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.3
* **@lunora/do:** upgraded to 1.0.0-alpha.60

## @lunora/sql-store [1.0.0-alpha.56](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.55...%40lunora%2Fsql-store%401.0.0-alpha.56) (2026-07-31)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.2
* **@lunora/do:** upgraded to 1.0.0-alpha.59

## @lunora/sql-store [1.0.0-alpha.55](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.54...%40lunora%2Fsql-store%401.0.0-alpha.55) (2026-07-30)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.1
* **@lunora/do:** upgraded to 1.0.0-alpha.58

## @lunora/sql-store [1.0.0-alpha.54](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.53...%40lunora%2Fsql-store%401.0.0-alpha.54) (2026-07-30)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.57

## @lunora/sql-store [1.0.0-alpha.53](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.52...%40lunora%2Fsql-store%401.0.0-alpha.53) (2026-07-30)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.56

## @lunora/sql-store [1.0.0-alpha.52](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.51...%40lunora%2Fsql-store%401.0.0-alpha.52) (2026-07-29)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.55

## @lunora/sql-store [1.0.0-alpha.51](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.50...%40lunora%2Fsql-store%401.0.0-alpha.51) (2026-07-28)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.54

## @lunora/sql-store [1.0.0-alpha.50](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.49...%40lunora%2Fsql-store%401.0.0-alpha.50) (2026-07-28)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.53
* **@lunora/errors:** upgraded to 1.0.0-alpha.9

## @lunora/sql-store [1.0.0-alpha.49](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.48...%40lunora%2Fsql-store%401.0.0-alpha.49) (2026-07-27)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.52

## @lunora/sql-store [1.0.0-alpha.48](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.47...%40lunora%2Fsql-store%401.0.0-alpha.48) (2026-07-27)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.51

## @lunora/sql-store [1.0.0-alpha.47](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.46...%40lunora%2Fsql-store%401.0.0-alpha.47) (2026-07-27)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.50

## @lunora/sql-store [1.0.0-alpha.46](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.45...%40lunora%2Fsql-store%401.0.0-alpha.46) (2026-07-26)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.49

## @lunora/sql-store [1.0.0-alpha.45](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.44...%40lunora%2Fsql-store%401.0.0-alpha.45) (2026-07-26)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.48

## @lunora/sql-store [1.0.0-alpha.44](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.43...%40lunora%2Fsql-store%401.0.0-alpha.44) (2026-07-25)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.47

## @lunora/sql-store [1.0.0-alpha.43](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.42...%40lunora%2Fsql-store%401.0.0-alpha.43) (2026-07-25)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.46

## @lunora/sql-store [1.0.0-alpha.42](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.41...%40lunora%2Fsql-store%401.0.0-alpha.42) (2026-07-25)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.45

## @lunora/sql-store [1.0.0-alpha.41](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.40...%40lunora%2Fsql-store%401.0.0-alpha.41) (2026-07-25)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.44
* **@lunora/errors:** upgraded to 1.0.0-alpha.8

## @lunora/sql-store [1.0.0-alpha.40](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.39...%40lunora%2Fsql-store%401.0.0-alpha.40) (2026-07-24)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.43

## @lunora/sql-store [1.0.0-alpha.39](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.38...%40lunora%2Fsql-store%401.0.0-alpha.39) (2026-07-24)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.42

## @lunora/sql-store [1.0.0-alpha.38](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.37...%40lunora%2Fsql-store%401.0.0-alpha.38) (2026-07-23)

## @lunora/sql-store [1.0.0-alpha.37](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.36...%40lunora%2Fsql-store%401.0.0-alpha.37) (2026-07-21)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.37

## @lunora/sql-store [1.0.0-alpha.36](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.35...%40lunora%2Fsql-store%401.0.0-alpha.36) (2026-07-21)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.36

## @lunora/sql-store [1.0.0-alpha.35](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.34...%40lunora%2Fsql-store%401.0.0-alpha.35) (2026-07-21)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.35

## @lunora/sql-store [1.0.0-alpha.34](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.33...%40lunora%2Fsql-store%401.0.0-alpha.34) (2026-07-20)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.34
* **@lunora/errors:** upgraded to 1.0.0-alpha.6

## @lunora/sql-store [1.0.0-alpha.33](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.32...%40lunora%2Fsql-store%401.0.0-alpha.33) (2026-07-19)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.33

## @lunora/sql-store [1.0.0-alpha.32](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.31...%40lunora%2Fsql-store%401.0.0-alpha.32) (2026-07-18)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.32

## @lunora/sql-store [1.0.0-alpha.31](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.30...%40lunora%2Fsql-store%401.0.0-alpha.31) (2026-07-17)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.31
* **@lunora/errors:** upgraded to 1.0.0-alpha.5

## @lunora/sql-store [1.0.0-alpha.30](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.29...%40lunora%2Fsql-store%401.0.0-alpha.30) (2026-07-13)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.30

## @lunora/sql-store [1.0.0-alpha.29](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.28...%40lunora%2Fsql-store%401.0.0-alpha.29) (2026-07-13)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.29

## @lunora/sql-store [1.0.0-alpha.28](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.27...%40lunora%2Fsql-store%401.0.0-alpha.28) (2026-07-12)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.28

## @lunora/sql-store [1.0.0-alpha.27](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.26...%40lunora%2Fsql-store%401.0.0-alpha.27) (2026-07-11)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.27
* **@lunora/errors:** upgraded to 1.0.0-alpha.4

## @lunora/sql-store [1.0.0-alpha.26](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.25...%40lunora%2Fsql-store%401.0.0-alpha.26) (2026-07-08)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.26
* **@lunora/errors:** upgraded to 1.0.0-alpha.3

## @lunora/sql-store [1.0.0-alpha.25](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.24...%40lunora%2Fsql-store%401.0.0-alpha.25) (2026-07-07)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.25

## @lunora/sql-store [1.0.0-alpha.24](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.23...%40lunora%2Fsql-store%401.0.0-alpha.24) (2026-07-04)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.24
* **@lunora/errors:** upgraded to 1.0.0-alpha.2

## @lunora/sql-store [1.0.0-alpha.23](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.22...%40lunora%2Fsql-store%401.0.0-alpha.23) (2026-07-04)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.23

## @lunora/sql-store [1.0.0-alpha.22](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.21...%40lunora%2Fsql-store%401.0.0-alpha.22) (2026-07-03)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.22
* **@lunora/errors:** upgraded to 1.0.0-alpha.1

## @lunora/sql-store [1.0.0-alpha.21](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.20...%40lunora%2Fsql-store%401.0.0-alpha.21) (2026-07-03)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.21

## @lunora/sql-store [1.0.0-alpha.20](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.19...%40lunora%2Fsql-store%401.0.0-alpha.20) (2026-07-03)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.20

## @lunora/sql-store [1.0.0-alpha.19](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.18...%40lunora%2Fsql-store%401.0.0-alpha.19) (2026-07-02)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.19

## @lunora/sql-store [1.0.0-alpha.18](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.17...%40lunora%2Fsql-store%401.0.0-alpha.18) (2026-07-02)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.18

## @lunora/sql-store [1.0.0-alpha.17](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.16...%40lunora%2Fsql-store%401.0.0-alpha.17) (2026-07-02)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.17

## @lunora/sql-store [1.0.0-alpha.16](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.15...%40lunora%2Fsql-store%401.0.0-alpha.16) (2026-07-02)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.16

## @lunora/sql-store [1.0.0-alpha.15](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.14...%40lunora%2Fsql-store%401.0.0-alpha.15) (2026-07-02)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.15

## @lunora/sql-store [1.0.0-alpha.14](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.13...%40lunora%2Fsql-store%401.0.0-alpha.14) (2026-07-01)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.14

## @lunora/sql-store [1.0.0-alpha.13](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.12...%40lunora%2Fsql-store%401.0.0-alpha.13) (2026-06-30)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.13

## @lunora/sql-store [1.0.0-alpha.12](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.11...%40lunora%2Fsql-store%401.0.0-alpha.12) (2026-06-30)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.12

## @lunora/sql-store [1.0.0-alpha.11](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.10...%40lunora%2Fsql-store%401.0.0-alpha.11) (2026-06-30)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.11

## @lunora/sql-store [1.0.0-alpha.10](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.9...%40lunora%2Fsql-store%401.0.0-alpha.10) (2026-06-30)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.10

## @lunora/sql-store [1.0.0-alpha.9](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.8...%40lunora%2Fsql-store%401.0.0-alpha.9) (2026-06-30)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.9

## @lunora/sql-store [1.0.0-alpha.8](https://github.com/anolilab/lunora/compare/%40lunora%2Fsql-store%401.0.0-alpha.7...%40lunora%2Fsql-store%401.0.0-alpha.8) (2026-06-29)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.8

## @lunora/sql-store [1.0.0-alpha.7](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.6...@lunora/sql-store@1.0.0-alpha.7) (2026-06-28)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.7

## @lunora/sql-store [1.0.0-alpha.6](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.5...@lunora/sql-store@1.0.0-alpha.6) (2026-06-27)

### Features

* **queue:** add queues, pipelines, secrets bindings + studio queues page ([#30](https://github.com/anolilab/lunora/issues/30)) ([131460c](https://github.com/anolilab/lunora/commit/131460c5826f2ef600fa0ef81248ede91835dd0c)), closes [#29](https://github.com/anolilab/lunora/issues/29) [#31](https://github.com/anolilab/lunora/issues/31) [visulima#714](https://github.com/visulima/visulima/issues/714)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.6

## @lunora/sql-store [1.0.0-alpha.5](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.4...@lunora/sql-store@1.0.0-alpha.5) (2026-06-27)

### Features

* extending db  ([#32](https://github.com/anolilab/lunora/issues/32)) ([6b77a16](https://github.com/anolilab/lunora/commit/6b77a16996e6aa59c19c801c3ea18004deccd6dc))

### Miscellaneous Chores

* update our og pacakge image ([63e6811](https://github.com/anolilab/lunora/commit/63e6811e2dfb94bc2cc38c05292b527e884660b5))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.5

## @lunora/sql-store [1.0.0-alpha.4](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.3...@lunora/sql-store@1.0.0-alpha.4) (2026-06-24)

### Miscellaneous Chores

* **deps:** wire fallow into every package ([896a81d](https://github.com/anolilab/lunora/commit/896a81d39a064293234bba3b734cde1036e81a67))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.4

## @lunora/sql-store [1.0.0-alpha.3](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.2...@lunora/sql-store@1.0.0-alpha.3) (2026-06-22)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.3

## @lunora/sql-store [1.0.0-alpha.2](https://github.com/anolilab/lunora/compare/@lunora/sql-store@1.0.0-alpha.1...@lunora/sql-store@1.0.0-alpha.2) (2026-06-22)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.2

## @lunora/sql-store 1.0.0-alpha.1 (2026-06-21)

### Features

* publish all packages publicly for the initial alpha release ([91781b4](https://github.com/anolilab/lunora/commit/91781b485bf7a9891805c6851fe393de5f87ef40))

### Miscellaneous Chores

* lunora start ([786b573](https://github.com/anolilab/lunora/commit/786b5735d986bca4df64ccf642273a085bf7d574))
* normalize package.json key order ([d7a25f0](https://github.com/anolilab/lunora/commit/d7a25f00e0f665dd113ad17e98081b9bd69a1989))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.1
