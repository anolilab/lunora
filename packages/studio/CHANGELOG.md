## @lunora/studio [1.0.0-alpha.413](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.412...@lunora/studio@1.0.0-alpha.413) (2026-12-22)

- fix(config): write wrangler configs that deploy and read the whole schema (#2108)

## @lunora/studio [1.0.0-alpha.412](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.411...@lunora/studio@1.0.0-alpha.412) (2026-12-22)

- fix(studio): never report a healthy or empty state that was not read (#2110)
- fix(studio): stop the data grid and its panels from changing the wrong thing (#2107)
- fix(auth): keep guards and the audit log correct for large organizations and redirects (#2103)
- build(deps)!: update dependencies and fix all audit findings (#2113)

## @lunora/studio [1.0.0-alpha.411](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.410...@lunora/studio@1.0.0-alpha.411) (2026-12-22)

- release every package

## @lunora/studio [1.0.0-alpha.410](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.409...@lunora/studio@1.0.0-alpha.410) (2026-12-21)

- fix(alerts): cancel a timed-out send and report a delivery as one state (#2016)

## @lunora/studio [1.0.0-alpha.409](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.408...@lunora/studio@1.0.0-alpha.409) (2026-12-20)

- fix(alerts): stop reporting unsent alerts as delivered and losing regressions (#2005)

## @lunora/studio [1.0.0-alpha.408](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.407...@lunora/studio@1.0.0-alpha.408) (2026-12-20)

- fix(alerts): refuse stale alert actions and stop losing notifications after a failed start or a re-tag (#2001)

## @lunora/studio [1.0.0-alpha.407](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.406...@lunora/studio@1.0.0-alpha.407) (2026-12-20)

- feat(do): requeue parked alerts, close removed rules, bound slow sinks (#1996)

## @lunora/studio [1.0.0-alpha.406](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.405...@lunora/studio@1.0.0-alpha.406) (2026-12-20)

- feat(do): evaluate alert rules on the shard alarm and list them in Studio (#1993)

## @lunora/studio [1.0.0-alpha.405](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.404...@lunora/studio@1.0.0-alpha.405) (2026-12-20)

- feat(schema): rename a table or column in place with .renamedFrom() (#1986)

## @lunora/studio [1.0.0-alpha.404](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.403...@lunora/studio@1.0.0-alpha.404) (2026-12-18)

- fix(container): log a hard-timeout signal as stopping, not stopped (#1962)

## @lunora/studio [1.0.0-alpha.403](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.402...@lunora/studio@1.0.0-alpha.403) (2026-12-18)

- fix(container): log routine container stops at info, keep crashes at error (#1961)

## @lunora/studio [1.0.0-alpha.402](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.401...@lunora/studio@1.0.0-alpha.402) (2026-12-18)

- fix(studio): let the schema graph fill the panel height (#1951)

## @lunora/studio [1.0.0-alpha.401](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.400...@lunora/studio@1.0.0-alpha.401) (2026-12-17)

- feat(cli): commit lunora dev mutations to deployed shards under --allow-remote-writes (#1930)

## @lunora/studio [1.0.0-alpha.400](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.399...@lunora/studio@1.0.0-alpha.400) (2026-12-17)

- fix(runtime): keep a rotated admin token ended after a restore (#1933)

## @lunora/studio [1.0.0-alpha.399](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.398...@lunora/studio@1.0.0-alpha.399) (2026-12-17)

- fix(do): run a client's mutations on a shard in the order it sent them (#1923)

## @lunora/studio [1.0.0-alpha.398](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.397...@lunora/studio@1.0.0-alpha.398) (2026-12-17)

- feat(studio): show remote-data sessions in Studio and run them under vite (#1928)

## @lunora/studio [1.0.0-alpha.397](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.396...@lunora/studio@1.0.0-alpha.397) (2026-12-16)

- feat(studio)!: switch between named deployments and host the Studio safely (#1921)

## @lunora/studio [1.0.0-alpha.396](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.395...@lunora/studio@1.0.0-alpha.396) (2026-12-16)

- feat(server): add forbid() policies and nudge towards rls("required") (#1901)
- feat: explain an RLS decision from Studio, MCP and the CLI (#1895)

## @lunora/studio [1.0.0-alpha.395](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.394...@lunora/studio@1.0.0-alpha.395) (2026-12-05)

- fix: make silent failures loud across packages (#1846)

## @lunora/studio [1.0.0-alpha.394](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.393...@lunora/studio@1.0.0-alpha.394) (2026-12-01)

- Updated dependency @lunora/wire@1.0.0-alpha.7

## @lunora/studio [1.0.0-alpha.393](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.392...@lunora/studio@1.0.0-alpha.393) (2026-12-01)

- fix(studio): reject a png export when the image fails to decode (#1802)
- fix: close the review findings left open on merged pull requests (#1798)
- fix(studio): refuse a second png export while one is still rasterising (#1797)
- fix(studio): report a png export that never finishes (#1791)

## @lunora/studio [1.0.0-alpha.392](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.391...@lunora/studio@1.0.0-alpha.392) (2026-11-27)

- security(auth)!: digest a failed sign-in's typed identifier (#1718)

## @lunora/studio [1.0.0-alpha.391](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.390...@lunora/studio@1.0.0-alpha.391) (2026-11-23)

- fix(auth): close leftover admin and audit review findings (#1678)

## @lunora/studio [1.0.0-alpha.390](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.389...@lunora/studio@1.0.0-alpha.390) (2026-11-23)

- security(auth): record admin operations in the audit trail (#1660)

## @lunora/studio [1.0.0-alpha.389](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.388...@lunora/studio@1.0.0-alpha.389) (2026-11-22)

- Republish with the internal dependency ranges the release commit declares. These tarballs were packed from the manifest read before the version step, so they shipped older floors (an existing lockfile could keep a sibling that lacks what the code imports) and some exact pins such as `@lunora/platform@1.0.0-alpha.80` (installs hold a second copy). The release tool now publishes the versioned manifest (#1666).

## @lunora/studio [1.0.0-alpha.388](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.387...@lunora/studio@1.0.0-alpha.388) (2026-11-20)

- feat(cloud)!: lunora cloud control plane on workers for platforms (#85)

## @lunora/studio [1.0.0-alpha.387](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.386...@lunora/studio@1.0.0-alpha.387) (2026-11-20)

- feat(platform-node): deliver mail on the Node target (#1551) (#1624)

## @lunora/studio [1.0.0-alpha.386](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.385...@lunora/studio@1.0.0-alpha.386) (2026-11-18)

- Updated dependency @lunora/bindings@1.0.0-alpha.152

## @lunora/studio [1.0.0-alpha.385](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.384...@lunora/studio@1.0.0-alpha.385) (2026-11-14)

- feat(advisor): suppress one finding at one site with an inline directive (#1587)

## @lunora/studio [1.0.0-alpha.384](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.383...@lunora/studio@1.0.0-alpha.384) (2026-11-14)

- fix(studio): stop reporting unstampable indexes as dead (#1576)

## @lunora/studio [1.0.0-alpha.383](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.382...@lunora/studio@1.0.0-alpha.383) (2026-11-14)

- fix(privacy): retire restored requests like a completed erasure (#1533)

## @lunora/studio [1.0.0-alpha.382](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.381...@lunora/studio@1.0.0-alpha.382) (2026-11-12)

- fix(react): depend on the workspace client so the release pins the matching one (#1555)

## @lunora/studio [1.0.0-alpha.381](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.380...@lunora/studio@1.0.0-alpha.381) (2026-11-11)

- feat(auth): add API keys via the apiKey() plugin (#1526)

## @lunora/studio [1.0.0-alpha.380](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.379...@lunora/studio@1.0.0-alpha.380) (2026-11-09)

- feat(cli): apply generated SQL migrations per stage (#1516)

## @lunora/studio [1.0.0-alpha.379](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.378...@lunora/studio@1.0.0-alpha.379) (2026-11-07)

- feat(notify): forward FCM platform fields, add topic sends (#1505)

## @lunora/studio [1.0.0-alpha.378](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.377...@lunora/studio@1.0.0-alpha.378) (2026-11-05)

- fix(server): guard httpRoute cache headers and keep error causes in logs (#1488)

## @lunora/studio [1.0.0-alpha.377](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.376...@lunora/studio@1.0.0-alpha.377) (2026-11-04)

- perf(studio): serve advisor procedures from a generated sidecar (#1465)

## @lunora/studio [1.0.0-alpha.376](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.375...@lunora/studio@1.0.0-alpha.376) (2026-11-03)

- fix: resolve open review defects across agent, client, codegen and SDKs (#1460)

## @lunora/studio 1.0.0-alpha.376 (2026-11-03)

- fix: resolve open review defects across agent, client, codegen and SDKs (#1460)

## @lunora/studio [1.0.0-alpha.375](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.374...@lunora/studio@1.0.0-alpha.375) (2026-11-03)

### Build System

* **typecheck:** check lint:types with tsrs instead of tsc ([#1450](https://github.com/anolilab/lunora/issues/1450)) ([34dab36](https://github.com/anolilab/lunora/commit/34dab36db2d19fdfa95dcedf470994fa660002b4))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.286
* **@lunora/client:** upgraded to 1.0.0-alpha.285
* **@lunora/react:** upgraded to 1.0.0-alpha.295
* **@lunora/runtime:** upgraded to 1.0.0-alpha.275
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.186

## @lunora/studio [1.0.0-alpha.374](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.373...@lunora/studio@1.0.0-alpha.374) (2026-11-03)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.285
* **@lunora/bindings:** upgraded to 1.0.0-alpha.151
* **@lunora/client:** upgraded to 1.0.0-alpha.284
* **@lunora/react:** upgraded to 1.0.0-alpha.294
* **@lunora/platform:** upgraded to 1.0.0-alpha.80
* **@lunora/runtime:** upgraded to 1.0.0-alpha.274
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.185

## @lunora/studio [1.0.0-alpha.373](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.372...@lunora/studio@1.0.0-alpha.373) (2026-11-02)

### Features

* **runtime:** named, revocable admin tokens ([#1402](https://github.com/anolilab/lunora/issues/1402)) ([6efd702](https://github.com/anolilab/lunora/commit/6efd70285fcfe0dd5525b298494bca771c3f6a8c))


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.282
* **@lunora/react:** upgraded to 1.0.0-alpha.292

## @lunora/studio [1.0.0-alpha.372](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.371...@lunora/studio@1.0.0-alpha.372) (2026-11-02)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.283
* **@lunora/bindings:** upgraded to 1.0.0-alpha.149
* **@lunora/client:** upgraded to 1.0.0-alpha.281
* **@lunora/errors:** upgraded to 1.0.0-alpha.84
* **@lunora/react:** upgraded to 1.0.0-alpha.291
* **@lunora/mail:** upgraded to 1.0.0-alpha.137
* **@lunora/notify:** upgraded to 1.0.0-alpha.109
* **@lunora/runtime:** upgraded to 1.0.0-alpha.271
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.183

## @lunora/studio [1.0.0-alpha.371](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.370...@lunora/studio@1.0.0-alpha.371) (2026-11-02)

### Features

* **scheduler:** add retry.forever and an outbox admin surface ([#1378](https://github.com/anolilab/lunora/issues/1378)) ([b83a9ea](https://github.com/anolilab/lunora/commit/b83a9eacccb29b90981f4b55c30066ef4636e2a2))
* **shard-engine,do:** read-byte cap, near-limit and unawaited-work warnings, scheduler lag ([#1398](https://github.com/anolilab/lunora/issues/1398)) ([19a42b8](https://github.com/anolilab/lunora/commit/19a42b8c9adf9ecf99b85eab27ceb954a2310687))

## @lunora/studio [1.0.0-alpha.370](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.369...@lunora/studio@1.0.0-alpha.370) (2026-11-02)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.281
* **@lunora/bindings:** upgraded to 1.0.0-alpha.147
* **@lunora/client:** upgraded to 1.0.0-alpha.279
* **@lunora/errors:** upgraded to 1.0.0-alpha.82
* **@lunora/react:** upgraded to 1.0.0-alpha.290
* **@lunora/mail:** upgraded to 1.0.0-alpha.135
* **@lunora/notify:** upgraded to 1.0.0-alpha.107
* **@lunora/runtime:** upgraded to 1.0.0-alpha.269
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.181

## @lunora/studio [1.0.0-alpha.369](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.368...@lunora/studio@1.0.0-alpha.369) (2026-11-01)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.278
* **@lunora/react:** upgraded to 1.0.0-alpha.289
* **@lunora/runtime:** upgraded to 1.0.0-alpha.268

## @lunora/studio [1.0.0-alpha.368](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.367...@lunora/studio@1.0.0-alpha.368) (2026-10-31)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.280
* **@lunora/bindings:** upgraded to 1.0.0-alpha.146
* **@lunora/client:** upgraded to 1.0.0-alpha.277
* **@lunora/errors:** upgraded to 1.0.0-alpha.81
* **@lunora/react:** upgraded to 1.0.0-alpha.288
* **@lunora/mail:** upgraded to 1.0.0-alpha.134
* **@lunora/notify:** upgraded to 1.0.0-alpha.106
* **@lunora/runtime:** upgraded to 1.0.0-alpha.267
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.180

## @lunora/studio [1.0.0-alpha.367](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.366...@lunora/studio@1.0.0-alpha.367) (2026-10-31)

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

* **@lunora/advisor:** upgraded to 1.0.0-alpha.279
* **@lunora/client:** upgraded to 1.0.0-alpha.276
* **@lunora/react:** upgraded to 1.0.0-alpha.287
* **@lunora/runtime:** upgraded to 1.0.0-alpha.266
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.179

## @lunora/studio [1.0.0-alpha.366](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.365...@lunora/studio@1.0.0-alpha.366) (2026-10-31)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.275
* **@lunora/react:** upgraded to 1.0.0-alpha.286
* **@lunora/runtime:** upgraded to 1.0.0-alpha.265

## @lunora/studio [1.0.0-alpha.365](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.364...@lunora/studio@1.0.0-alpha.365) (2026-10-31)

### ⚠ BREAKING CHANGES

* **scheduler,runtime:** Scheduler.get (and @lunora/server's ctx.scheduler.get)
returns a ScheduledJobView with a required state and answers for finished
jobs instead of null. The Node scheduler host keeps succeeded and canceled
rows instead of deleting them.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* feat(scheduler): record cron runs and skip overlapping ticks

Cron fires recorded nothing, and a run that outlasted its interval ran
concurrently with the next tick.

Each cronJobs() job now runs under a per-job lease held in the SchedulerDO
(POST /cron/begin, /cron/end): Cloudflare delivers cron triggers to any
isolate, so module state cannot see a run elsewhere, and the DO's input
gate makes the check-and-set atomic. A tick that finds the lease held is
skipped and recorded; the holding run counts it. A lease older than the
fifteen-minute scheduled() wall clock is treated as lost and recorded as a
failed run. Every fire is kept (start, end, duration, status, error,
skipped count), the newest 50 per job. Studio's "Run now" answers
409 CRON_JOB_IN_FLIGHT while a run is going.

The worker fails open: with no schedulerDO, or one that cannot be reached,
the run goes ahead unguarded and a warning is logged, rather than a
scheduler outage stopping every cron.

Surfaces: GET /cron/runs on the DO, /_lunora/admin/scheduled/cron-runs,
the admin client's listCronRuns, and Studio's Cron triggers view (last run
per job, recent-run history). Cloudflare and celld capability notes state
the lease; Node rates cronTriggers unsupported, so there is no runtime
path to guard there.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* feat(runtime): pause and resume a deployment

There was no way to stop functions, scheduled jobs, crons and queue
consumers during an incident short of a redeploy.

The pause flag is durable in the SchedulerDO (meta:paused, GET/POST
/pause). While it is set the alarm holds every job in place (header,
index and attempts untouched) and deletes its clock rather than spin on
past-due rows; resume re-derives the clock and the held jobs run.
/cron/begin skips and records the tick (reason "paused").

The worker reads the flag per isolate with a 5 s cache (fail open) and:
answers app function calls (rpc, batch, ws, REST, socket and voice routes)
with 503 DEPLOYMENT_PAUSED and Retry-After; lets admin-bearer calls,
the admin plane, health, auth and the scheduler's dispatch callback
through so the operator can inspect and resume; hands queue batches back
with a 300 s retry (each spends a delivery attempt, stated in the docs);
answers Studio's Run now with 503.

Entry points: GET/POST /_lunora/admin/pause (PAUSE_NOT_CONFIGURED without
a schedulerDO, and GET reports supported: false), the admin client's
getDeploymentPause / setDeploymentPause, `lunora pause [status]
[--reason]` and `lunora resume`, and Studio's banner on every page while
paused (with Resume) plus a toggle on the Schedule tab. New error codes
DEPLOYMENT_PAUSED, PAUSE_NOT_CONFIGURED, CRON_JOB_IN_FLIGHT.

Platform: new advisory deploymentPause capability, emulated on Cloudflare
and celld (SchedulerDO-held), unsupported on Node (no SchedulerDO).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* chore(api): record job lifecycle, cron runs and deployment pause

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* test(scheduler): expect the cancel outcome row after a mid-dispatch cancel

The job now keeps a done: record when cancelled; the test still fails if the
failed attempt re-arms the job.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* refactor(runtime): tidy pause and cron-run edits

Scope the cron loop's no-await-in-loop disables to their lines, move the queue
pause check above the comment it had split from its code, drop a redundant
completedAt guard in the Studio job history (formatTimestamp already falls
back), and undo stray blank-line churn in PlatformCapabilities.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(playground): read job-status from the scheduler's lifecycle state

get() now keeps succeeded, failed and canceled jobs for the retention window, so a non-null
record no longer means the job is still pending. Branch on state instead.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(runtime): let adminGate operators through a deployment pause

The pause refused a function call before any adminGate grant was recorded, so an Access-only
operator (no bearer) was locked out of RPC while paused. Read the flag first and evaluate the
gate only when paused, so ordinary traffic still never pays for it.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(runtime): hold raw crons and tenant queue batches while paused

The pause only gated cronJobs() and the native queue() entry. A raw crons handler still ran on
every tick, and a Workers-for-Platforms tenant's forwarded batches (POST /_lunora/queue) were
consumed. Skip the raw handler and answer a forwarded batch with every id in retry. The built-in
backup keeps running: it executes no app code.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(scheduler): stop a running drain from dispatching after a pause

alarm() read the pause flag once, so records queued behind in-flight dispatches still started
after a pause landed. Re-check the flag before each claim and leave the due-time index in place,
and keep rescheduleAlarm() from arming a past alarm while paused.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(scheduler): keep a job that ran from reading as canceled

A cancel landing mid-dispatch wrote canceled even when the kick then went through, and a cancel
on a header left behind by a failed post-dispatch cleanup overwrote the succeeded row. Rewrite
the outcome to succeeded when the raced kick succeeds (only while the row is still this record's
and the id is not reused), and treat a header beside an outcome row as residue to clean up.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(scheduler): clear a stale failed outcome when a dead job is retried

A dead-letter purge writes its failed outcome before dropping the dead row. If that drop failed
and the job was then retried, /get read the leftover failed row ahead of the new pending header.
/dead/retry now deletes the outcome row first.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(scheduler): keep real cron runs in history through skipped ticks

Cron history was keyed by start time, so a run that held its lease through 50 skipped ticks
was trimmed the moment it was recorded, and a long pause evicted every earlier run. Key rows by
end time and fold consecutive same-reason skips into one row whose skipped count is the streak.
/cron/runs also reconciles a lapsed lease into a failed run instead of showing it in flight
until another tick arrives.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(scheduler): let the outcome sweep keep up with load and cancels

One 64-row batch per alarm that found due jobs could fall behind a 100-job drain, and a
cancel-only workload never swept at all. Sweep up to four batches, on every alarm and after
each cancel and dead-letter purge.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(client): page scheduled-job history by cursor

listScheduledHistory dropped the scheduler's continuation cursor, so outcomes past the first 100
within the retention window were unreachable. It now takes { cursor } and returns
{ records, cursor? }, and Studio's History view loads older pages on demand.
* **scheduler,runtime:** LunoraAdminClient.listScheduledHistory returns a ScheduledHistoryPage instead
of an array.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(studio): keep the pause banner through a failed status poll

Every rejected pause read fell back to not-paused, so one network blip or 5xx during a pause
hid the banner until the next good poll. Only an older worker's 404 means unsupported now;
other errors rethrow and the query keeps its last state.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* chore(api): record the paged scheduled-history client surface

listScheduledHistory now takes a cursor and returns ScheduledHistoryPage.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* docs(cli): note what else a pause holds and lets through

Raw crons handlers and forwarded tenant queue batches are now held; the scheduled backup and
adminGate-authorized operators are not.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* test(scheduler): await the dispatch-entered milestone, not a timer turn

The cron-overlap and lifecycle tests waited a zero-delay timer before asserting on an in-flight
dispatch. They now await a promise the blocking double resolves when that dispatch begins. Also
separate a run's end from the last skipped tick in the cron-history test, whose shared end
time made the row order depend on the random run id.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(scheduler): keep the pause flag until resume has re-armed the clock

Resume deleted the flag before re-arming the alarm, so a failed arm returned an error with
the deployment unpaused and held jobs left without a clock. Arm first, then clear the flag.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* perf(runtime): share one in-flight pause read per isolate

Calls that found the pause cache stale each started their own SchedulerDO read. Concurrent
callers now await the read already in flight.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* refactor(studio): drop the finally from the history pager

React Compiler cannot memoize a component holding a try/finally, so the Load more handler
catches inline instead.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(platform-node): record a job cancelled mid-dispatch as succeeded when it ran

Match SchedulerDO: a cancel landing while the handler runs keeps the claim, so a successful
attempt still settles the row as succeeded. Retry re-arm and dead-letter parking now require a
pending row, so a failed attempt leaves the job canceled rather than parking or re-arming it.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* docs(platform): say a parked job reads failed until requeued or purged

Both hosts keep a dead-lettered job until an operator requeues or purges it, so the get()
contract no longer implies it ages out. Scheduler get() fixtures now carry a lifecycle state.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(cli): refuse stray arguments to pause and resume

lunora resume ignored its positional arguments and lunora pause checked only the first, so a
typo could still flip a deployment. Both now exit with a usage error.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(scheduler): never lose a cron run or a skip decision to a write error

/cron/end released the lease before recording the run, so a failed write lost the run with
nothing left to reconcile. Record first, then release. A failed skip-history write in
/cron/begin no longer errors the request, which the worker read as an outage and ran the job
unguarded.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(runtime): keep the operator's pause reason out of the public 503

The DEPLOYMENT_PAUSED body echoed the free-text --reason to every caller, which leaks internal
incident notes. Callers now get a fixed message; the reason stays on the admin pause route.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(scheduler): list dead-lettered jobs in history when they are parked

A parked job had no completion time and no dt: entry, so it was missing from /history and
Studio until purged, and get() gave no failure time. Parking now records completedAt and
indexes it; a purge keeps that time, and a requeue drops it.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* refactor(studio): clear the history pager's loading flag on both paths

The reset sat after the await, which reads as success-only. The try and the catch now each
clear it, still without a finally.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(scheduler): record a lapsed cron lease before releasing it

/cron/runs deleted an expired lease before writing its failed-run row, so a failed write lost
the run. Record first, as /cron/end does.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* style(studio): mark the deliberate react-doctor findings in the scheduler views

The table scaffolding repeats by design and the pager's loading flag is cleared on both paths;
line-scoped disables with reasons stop the PR scan from re-posting them.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(scheduler): reject cron names the overlap lease cannot hold

cronJobs() accepted names of any length while /cron/begin refuses names over 256 characters,
which the worker reads as an outage and runs the job unguarded. Reject them at definition.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(scheduler): report a cancel as done once the job is removed

A failed outcome write after the rows were removed errored the request, so a retry answered
cancelled: false for a job that was gone. The outcome row is now best-effort.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* docs(runtime): note what a pause leaves serving and what a skip means

Custom routes handlers are not gated by a pause, like httpRouter. CronRunStatus skipped also
covers a paused deployment.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(scheduler): keep cron history whole across partial write failures

A lease left by a failed release after /cron/end was later recorded again as a lost run, and
folding a skip deleted the old row before writing its replacement. Skip a lost run already on
record, and write the folded row before dropping the old one. Also fix a misplaced doc comment.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* perf(platform-node): index scheduler rows by state and completion

Finished rows now stay for seven days, and the sweep after each delivery plus the pending scans
read the whole table. A (state, completed_at) index keeps them bounded.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(studio): keep the job history contiguous after Load more

Polling refreshed only the first page, so new outcomes pushed rows into the gap before the
loaded older pages, where they were never shown. Polling stops once older pages are loaded.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* docs(errors): regenerate error reference after rebase

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(runtime): keep a fresh pause toggle over an older read

A read of the pause flag that started before an admin POST could resolve
after it and overwrite the cache the POST had just filled, so the isolate
that set the flag kept serving (or refusing) calls for another cache window.
Writes now bump a generation; a read only fills the cache when no write
began or finished since it started.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(scheduler): drop the history entry of a requeued dead job

Requeueing a dead-lettered job removed its dead row but left the dt: index
entry parkDead wrote, which took a /history page slot until the retention
sweep reclaimed it. The entry is now deleted with the dead row.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(testing): report the dead-letter reason on a failed fake job

The fake scheduler exposed the handler's thrown message as a failed job's
error, while SchedulerDO records why the job was dead-lettered. Tests reading
get(id).error now see the same value production callers do.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(testing): match the stored dead-letter error text

SchedulerDO stores the reason as "dead-lettered after N attempts"; the fake
reported only "after N attempts".

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* style(studio): sort the cron panel imports after the rebase

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(queue): hold paused messages with a fresh retry budget

A paused deployment handed each queue batch back with a delayed retry, which
spends one delivery attempt per hold. A pause longer than max_retries times
the delay dead-lettered work that never ran.

The runtime now tells the consumer to hold instead (holdSeconds on the
trigger, forwarded by the generated queue entry). The consumer re-enqueues
each message as a fresh, authenticated copy that keeps the original id and
body, and acks the original only once the copy was sent. A message that cannot
be copied falls back to the delayed retry and logs why. A job that genuinely
throws after the pause lifts still fails on its normal budget.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(scheduler): restore the outcome of a job whose history write failed

When a dispatched job's terminal row could not be written, its pending rows
were still cleared, so neither get() nor /history had any record that it ran.

The failed write now leaves a repair marker holding the row and marks the
instance dirty, so its successor runs the orphan walk. The walk writes the row
back with its original completion time and drops the marker and any header
the job left behind, so the job is neither lost from history nor run again.
Scheduling a caller-chosen id again clears a stale marker.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(scheduler): renew a running cron job's lease

A cron lease was declared lost fifteen minutes after it began, on the premise
that every holder is a scheduled() invocation torn down at that age. A manual
run from a fetch handler, or a host that does not enforce the bound, can run
longer: the next tick then started a second copy beside it, and the first
run's real outcome was dropped.

The worker now renews the lease every five minutes while the run is alive
(POST /cron/renew), and the lease lapses fifteen minutes after its last sign
of life instead of after its start. A renewal only extends a lease the caller
still owns and that has not lapsed, so a stale worker cannot revive a lease
another run took over. A renewal that fails is logged and the run goes on.
* **scheduler,runtime:** CronRunInFlight gains an optional renewedAt field, in
@lunora/scheduler and in its mirror in @lunora/client; the scheduler gains the
internal /cron/renew route.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* chore(api): snapshot the queue hold field on TriggerTrace

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(studio): show a failed cron history read and the pause banner in a bare studio

A failed cron history request was mapped to an empty result, so an auth, server
or network error read as no runs and replaced the last runs shown. Only a
worker without a scheduler now maps to empty; any other failure is shown and
the last runs are kept.

The pause banner was gated on the app chrome's token, so a studio composed
around an injected client never showed it. It now shows when there is no chrome
or the chrome holds a token.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(runtime): stop waiting on a pause read that never settles

The flag read is shared by every caller in an isolate but belongs to the
request that started it. If that request is cancelled the read may never
settle and every caller hangs. Callers now stop waiting after three seconds,
fail open on the last state the isolate trusted, and the next caller reads
afresh.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(platform-node): reclaim expired cancelled jobs on cancel

Finished rows were swept only on a completion or a restart, so a host that
only cancels kept expired cancelled rows indefinitely.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(scheduler): commit paired history writes together and skip stale entries

Four pairs of writes were awaited one after the other, so a failure between
them left a half state: a reused id lost its old outcome without the new job
persisting, a requeued job kept a dead row that /get answered failed for, a
corrected outcome lost its history entry, and a folded skip streak counted
twice toward the history limit and evicted a real run. Each pair is now issued
in one synchronous run, which Durable Object storage commits as one.

/history also counted stale index entries toward its page, so a page of them
answered no records with a cursor. It now reads on until a record shows or the
index ends, within a bound.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* docs(cli): correct how a pause holds queue messages

Held messages are re-sent as delayed copies with their attempt budgets intact;
only a message that cannot be copied falls back to a delayed retry.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* chore(api): snapshot the queue hold option on DispatchOptions

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* feat(scheduler): pause and resume reach every named scheduler instance

A pause held jobs only on the scheduler instance the admin route addresses, so
jobs on a tenant scheduler or a workpool with its own instanceName kept running
while Studio and the CLI reported the deployment as paused.

A named instance now registers durably with the main one (its SchedulerDO
storage) the first time it is addressed, and is brought to the current pause
state by the registration itself, so one created during a pause starts paused.
The admin route applies each pause or resume to the main instance first and
then to every registered instance. An instance that cannot be reached is
reported (PAUSE_INSTANCES_FAILED, naming it) and repeating the command
converges. The registry lives in the same storage as the flag, so it needs no
new host contract; the capability notes say so for both hosts.

A custom schedulerInstanceName must also be passed to createScheduler and
createWorkpool as the new optional primaryInstanceName.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* chore(api): regenerate the studio snapshot for the pause banner text

Generated by api:update from the built package; the banner string changed with
the fan-out wording.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(runtime): keep a ticket to its upgrade and a newer pause read

A Studio socket ticket lifted the pause on any request that carried it in the
query. It is now accepted only on a WebSocket upgrade.

A flag read abandoned at its deadline could still answer later and overwrite the
newer read that replaced it. Abandoning a read now invalidates it.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(scheduler): batch cron history deletes, move a streak atomically, guard repair

A cron history far past its limit passed more than 128 keys to one delete, which
the host rejects and which failed /cron/begin. Stale rows are now deleted in
batches of 128.

A folded skip streak is written and its old key deleted in one synchronous run,
which storage commits together, so a failed delete cannot leave two copies.

Restoring a lost outcome now leaves a header that belongs to a later job of the
same id alone and drops only the stale marker.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(platform,testing): report when a parked job failed and age out fake outcomes

The reference host's get() omitted completedAt for a dead-lettered job, which the
contract requires for every terminal state; the suite now asserts it.

The fake scheduler kept finished outcomes for the harness lifetime; get() now
forgets them after the seven-day retention window the scheduler applies.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

### Features

* **scheduler,runtime:** job outcomes, cron run history, deployment pause ([#1397](https://github.com/anolilab/lunora/issues/1397)) ([4d648d3](https://github.com/anolilab/lunora/commit/4d648d35b7aa5861415d59930c4223e2645223c8))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.278
* **@lunora/bindings:** upgraded to 1.0.0-alpha.145
* **@lunora/client:** upgraded to 1.0.0-alpha.274
* **@lunora/errors:** upgraded to 1.0.0-alpha.80
* **@lunora/react:** upgraded to 1.0.0-alpha.285
* **@lunora/mail:** upgraded to 1.0.0-alpha.133
* **@lunora/notify:** upgraded to 1.0.0-alpha.105
* **@lunora/platform:** upgraded to 1.0.0-alpha.77
* **@lunora/runtime:** upgraded to 1.0.0-alpha.264
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.178

## @lunora/studio [1.0.0-alpha.364](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.363...@lunora/studio@1.0.0-alpha.364) (2026-10-31)


### Dependencies

* **@lunora/react:** upgraded to 1.0.0-alpha.284

## @lunora/studio [1.0.0-alpha.363](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.362...@lunora/studio@1.0.0-alpha.363) (2026-10-30)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.272
* **@lunora/react:** upgraded to 1.0.0-alpha.282
* **@lunora/runtime:** upgraded to 1.0.0-alpha.262

## @lunora/studio [1.0.0-alpha.362](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.361...@lunora/studio@1.0.0-alpha.362) (2026-10-30)

### ⚠ BREAKING CHANGES

* **studio:** the aiChat admin RPC no longer serves a loadKnowledge
tool; callers pass documentation excerpts in `knowledge`.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* security(runtime): turn the assistant off for a level that is not a level

LUNORA_AI_OPT_IN values that are not on the ladder, such as off, false or Disabled, fell back to
the default level. An operator who wrote one to switch the assistant off kept sending schema names
to the inference provider from the chat and every one-shot op, with nothing to say so. A set value
that is not a level now disables the assistant; an unset or empty var still takes the default, and
the Studio's readout shows disabled so the mistake is visible.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(studio): keep a failed chat turn's error in its own chat

The chat status is held per hook, so a failure in one conversation showed in the next one the
operator opened before they had asked it anything. Record which session sent the turn and show
the reason only there; a reason that latches (ai-disabled, no-ai-binding) is about the deployment
and still shows everywhere.

Also sort the docs digest's source files in code-unit order instead of localeCompare, whose
collation follows the host locale and could reorder the committed digest between machines.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* test(studio): match the excerpt's page by its whole parenthesised url

The assertions checked that an excerpt contained the docs URL as a substring, which reads like
URL sanitising to static analysis. An excerpt names its page as `Title (url): ...`, so match the
whole parenthesised URL instead; it states exactly which page is meant.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(client): stop a cancelled stream call between buffered frames

streamRpc handed the SSE pump a fresh AbortController unrelated to the caller's signal and never
checked that signal while dispatching frames. One read can carry a narration frame and the
terminal frame together, so a cancel that landed between them still delivered the next frame and
resolved the call with the answer. Tie the pump to the caller's signal, deliver nothing once it is
aborted, and reject with the signal's reason.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* security(runtime): refuse reserved shard keys on the chat RPC

The chat op is served ahead of the worker's shard gate and forwarded every tool read to any
non-empty shard key the caller named. The gate refuses keys carrying ::relay:: or ::replica::
for everyone, admins included, because only the runtime mints those names and a Durable Object
reads its own name to learn its role. Apply the same rule on the chat path.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* perf(runtime): read only the transcript turns the cap can keep

budgetTranscript parsed every entry of the caller-sent transcript before keeping the newest twelve,
so one oversized admin request made the worker validate entries it could never use. Walk
newest-first and stop once the cap is full; invalid entries are still skipped, so the same turns
are kept and the truncated flag is unchanged.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* feat(runtime): sign assistant approval tickets with a deployment secret

Approval tickets were signed with a random key each isolate made for itself, so an operator's
approval that reached a different isolate could not be verified and the card came back instead
of the read running. A deployment can now set LUNORA_AI_APPROVAL_SECRET (32+ characters); the
worker reads it off its env, never the request, and tickets then verify on any isolate. Without
it, or with a shorter value, the per-isolate key stays, which still fails safe.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(studio): keep the selected shard when asking the assistant

An advisor finding or error callout shown for a non-root shard opened a chat with no shard, so
the assistant's tool reads hit the root shard instead of the one that produced it. AdvisorView
and ErrorAlert take the shard and pass it in the seed; every panel with a shard selector
supplies its own.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(runtime): cancel an in-flight shard read when a chat turn is aborted

generateChat checked the abort signal before a tool call but never handed it to the runner, so
a cancelled turn kept a shard read running and the worker waited on it. The signal now flows
runTool -> chatToolRunner -> forwardRpcToShard -> the shard request, and the turn stops once
the read is cancelled. Other forwardRpcToShard callers are unaffected (the parameter is
optional).

Also rewrites the ai-chat module header to state what the module owns and who consumes it.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

### Features

* **studio:** a conversational assistant, served off the DO admin dispatch ([#429](https://github.com/anolilab/lunora/issues/429)) ([ccba48d](https://github.com/anolilab/lunora/commit/ccba48d4f14748105e33ab33f39383cd84880604))


### Dependencies

* **@lunora/react:** upgraded to 1.0.0-alpha.281

## @lunora/studio [1.0.0-alpha.361](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.360...@lunora/studio@1.0.0-alpha.361) (2026-10-30)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.275
* **@lunora/client:** upgraded to 1.0.0-alpha.269
* **@lunora/react:** upgraded to 1.0.0-alpha.280
* **@lunora/runtime:** upgraded to 1.0.0-alpha.259
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.175

## @lunora/studio [1.0.0-alpha.360](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.359...@lunora/studio@1.0.0-alpha.360) (2026-10-30)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.268
* **@lunora/react:** upgraded to 1.0.0-alpha.279
* **@lunora/runtime:** upgraded to 1.0.0-alpha.258

## @lunora/studio [1.0.0-alpha.359](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.358...@lunora/studio@1.0.0-alpha.359) (2026-10-30)

### ⚠ BREAKING CHANGES

* **cli:** a custom transport's error now reaches the caller as
MailSendError with the generic message "@lunora/mail: send failed", and
the original error is on `cause`. Code that matched the raw error text
must read `cause` instead. Consumers that keep the old queue recipe still
work, but they retry every failure, refusals included.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* feat(mail): tell retryable send failures from refusals

A failed send now throws MailSendError with `retryable` set. The
provider's own classification decides it: 408, 429 and 5xx are retryable,
other statuses are refusals, a validation refusal with no status or cause
is a refusal, and a network or timeout failure is retryable. A transport
that throws something unclassified is treated as retryable. The queue
recipe acks and logs refusals and retries the rest, so a refused message
no longer fills the dead-letter queue.
* **cli:** a custom transport's error now reaches the caller as
MailSendError with the generic message "@lunora/mail: send failed", and
the original error is on `cause`. Code that matched the raw error text
must read `cause` instead. Consumers that keep the old queue recipe still
work, but they retry every failure, refusals included.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* docs(cli): describe what doctor --fix changes

doctor was documented as read-only, with no mention of --fix. --fix creates
placeholder D1 databases and mints missing .dev.vars secrets, so say that
and show --dry-run.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* fix(studio): fall back to the catalog hint when an error has none

Studio read only the hint an error carried itself, so a client-side error
with a known code showed no fix. Resolve the catalog hint by code and
message, as the CLI renderer does. An explicit hint still wins.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* fix(studio): fall back to the catalog hint when an error has none

Studio read only the hint an error carried itself, so a client-side error
with a known code showed no fix. Resolve the catalog hint by code and
message, as the CLI renderer does. An explicit hint still wins.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* fix(shard-engine): report duplicate-row unique index refusals under their own code

The refusal was thrown as INTERNAL, which the wire redacts, so the message
naming the duplicate rows and the remedy never reached the caller. It now has
its own code, UNIQUE_INDEX_DUPLICATES, whose hint points at defineMigration.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* fix(cli): fill env-scoped D1 placeholders in doctor --fix

deploy --env reads each env block's d1_databases, but doctor --fix only read
the top level, so a placeholder in an env block was reported and never filled.
The placeholder path now covers every env block.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* test(cli): pin the doctor --fix pointer in the placeholder refusal

The refusal now names lunora doctor --fix. Assert it, so the pointer
cannot be dropped without a failing test.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* fix(vite): show the catalog hint for coded errors in the overlay

The overlay matched errors on their message alone, so a coded error whose
message matched no solution table entry showed nothing, even when the
catalog has a hint for its code. Fall back to that hint.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* fix(cli): check user-owned Cloudflare tokens at the user endpoint

Most tokens are created on a user profile, and the account endpoint does not
verify them. Check the user endpoint first and fall back to the account
endpoint on 401. Report a token as rejected only when both refuse it.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* fix(codegen): refuse user dispatch under the duplicate-rows code

The shard refused user dispatch with an INTERNAL error, which the wire
redacts, so the cause and its remedy never reached the caller. Refuse under
UNIQUE_INDEX_DUPLICATES instead. The hint now says to deploy the migration,
then run migrate up, since the shard retries the build on its own.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* Revert "fix(vite): show the catalog hint for coded errors in the overlay"

This reverts commit eb36e66d885306e810e8c0af72c0487d26829501.

* fix(cli): report env-scoped D1 placeholders in doctor

doctor --fix fills placeholders in env blocks, but doctor only read the top
level, so the finding that sends users to --fix never showed for those
blocks. Report each env block's placeholders, naming the block. A user-endpoint
403 now falls back to the account endpoint, as a 401 does.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* fix(cli): run wrangler for env-scoped D1 placeholders with their environment

`doctor --fix` looked up and created a placeholder's database without its
env block, so wrangler used the top-level account. An env that overrides
account_id could then receive an id from the wrong account. Pass the
environment through CLOUDFLARE_ENV for every wrangler call on that
placeholder.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* fix(cli): verify the token from its reported status, and warn on traces

The redaction warning checked only request logs, but traces keep the request
URL too, so an explicit block with traces on and no redact_query_string is
now flagged as well.

The token check rejects on a status the token reports, not on the HTTP code
alone. A 200 without a readable status is inconclusive and stays unchecked.
An account is also refused on 403 as well as 401, and an account configured
only in an env block is checked when the top level names none.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* fix(mail): classify a numeric HTTP status code as a refusal or a retry

The retry classifier read a status only when the provider wrote it as a
three-digit string. A numeric 422 fell through to the retry default, so a
permanent refusal was redelivered until it reached the dead-letter queue.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* fix(studio): match a thrown string against the catalog hints

errorHint returned nothing for a string before it reached the catalog, so a
thrown message that matches a solution showed no hint in the error alert.
A string is now matched by its text.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* fix(errors): give the duplicate-rows hint the migration id it needs

`lunora migrate up` requires an id and refuses to run without one, so the
hint for a blocked unique index named a command that could not succeed. It
now names the id.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* fix(codegen): list UNIQUE_INDEX_DUPLICATES among the RPC error codes

Generated shards now throw UNIQUE_INDEX_DUPLICATES on user calls, but the
OpenAPI and OpenRPC error lists did not name it, so typed clients and
validators built from them got a code outside their contract. The goldens
and the committed example outputs are regenerated. The OpenRPC numeric error
codes after it shift by one.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* style: clear the cognitive-complexity and mock-type lint failures

Extract the celld/standard placeholder test in the doctor D1 check into
a local predicate, and type the throwing transport mock in the mail
send-error test.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

# Conflicts:
#	packages/cli/src/commands/doctor/handler.ts

* chore(examples): regenerate clerk-auth and workos-auth lunora output

Bring the committed _generated files in line with the current codegen.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(mail): do not retry a send the provider already accepted

A success result with no message id was classified retryable, so a queue
redelivery would email the recipient twice. Throw a non-retryable error.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix: keep openrpc error numbers stable and tighten error hints

- codegen: append UNIQUE_INDEX_DUPLICATES to the error list so the OpenRPC numbers
  already published for UNPROCESSABLE and VALIDATION_ERROR do not shift; regenerate
  fixtures and example specs
- doctor: name the signal (request logs, traces) that keeps query strings and
  tolerate a null observability block
- mail: read the HTTP status through the error cause chain so a wrapped 403 refusal
  is not retried
- studio: an empty or non-string hint array falls back to the catalog hint

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* refactor(cli): export the doctor token check by name

The module exported its options type by name and the check as a default; a
file with more than one export uses named exports only.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(cli): scope celld doctor D1 checks to top-level bindings

celld rejects --env and projects only the top-level wrangler config, so
doctor and doctor --fix no longer flag or rewrite D1 placeholders in env
blocks for a celld project. Other targets still traverse env blocks.

Also document that observability-query-unredacted covers traces as well
as request logs.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(cli): check the doctor token against every configured account

An account-owned token answers only at its own account, but doctor verified
it against the top-level account (or the first env block's) alone, so a token
for another account the config deploys to was reported as rejected. It is now
checked against each configured account: one active answer passes, and only a
refusal from every account is a rejection. CLOUDFLARE_ACCOUNT_ID still
overrides them all.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* docs(errors): regenerate the error reference after rebasing onto alpha

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(errors): move the duplicate-rows hint into the hints table

Hints left the catalog, which now carries status and title only. The
`UNIQUE_INDEX_DUPLICATES` fix text sat on its catalog entry, where nothing reads
it any more, so the error reference lost it. It now lives in `ERROR_HINTS` with
the other server-side hints, and the reference is regenerated.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* chore(errors): update the api snapshot for the moved hint

`ERROR_CATALOG` no longer types a `hint` on `UNIQUE_INDEX_DUPLICATES`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(mail): retry sends on a mailer with no transport

A queue consumer whose env lacks its send binding builds a producer-only
mailer, and its `send()` rejected as a refusal. The documented consumer recipe
acks a refusal, so every queued mail was dropped until the binding was fixed.
That failure is a deploy fault, not the message's, so it is now retryable and
the messages dead-letter instead.

`lunora doctor` also stops warning about query strings for a signal that
samples no requests, and the two-endpoint token comment sits on the function it
describes.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(cli): honour a failed verify envelope and celld d1 ids in doctor

A token verify answer carrying `result.status: "active"` inside a
`success: false` envelope was read as an active token. A failed envelope now
reports no status, so the check stays inconclusive.

On a celld project the D1 placeholder finding told the user to create a
Cloudflare database. celld takes `database_id` as the database's identity, so
the fix now says to set the id celld should use, as the deploy refusal does.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* docs(mail): ack malformed queue messages in the consumer example

The example read `message.body.idempotencyKey` before its per-message error
handling, so a null body, or one without a key, threw out of the loop and
retried the whole batch. It now acks and logs such a message first.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(errors): answer a blocked unique index with 503

`UNIQUE_INDEX_DUPLICATES` answered 409. The live-stream client reconnects and
re-subscribes only on a 5xx and treats any other 4xx as a final refusal, so a
subscription opened while duplicate rows block a UNIQUE index was dropped for
good, though the shard rebuilds the index on its own once the rows are repaired.

The refusal lifts by itself, which is what 503 means, so the code now answers
503 and the existing reconnect path picks the subscription back up. The message
is still sent unredacted: redaction follows the catalog's `internal` flag, not
the status.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(sql-store): name duplicate rows that block a unique index

The shard engine refuses a `.unique()` index over duplicate rows with
`UNIQUE_INDEX_DUPLICATES`, but the global store's twin still threw a redacted
`INTERNAL` 500 with no hint, so the same condition read differently by
backend. It now throws the same code, and the hint no longer says "shard".

`lunora doctor` also trims configured account ids before probing an
account-owned token, as the credential resolver does.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(cli): keep doctor fixes off real d1 ids and past bad env blocks

`isD1PlaceholderId` matched any id containing "replace", so `doctor --fix`
could overwrite a real database id such as `replacement-orders`. It now uses
the same stand-in test as the celld check. Doctor also reads an env block's
`d1_databases` only when it is an array, so a malformed value no longer throws
out of the whole run.

The mail queue-consumer examples log a malformed message without its body,
which can still carry recipients and content.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(cli): read a null env block safely in doctor observability checks

A wrangler `env` entry set to null threw a TypeError out of `lunora doctor`
before the token, D1 and artifact checks ran. Both observability checks now
read the block optionally, as the D1 and token checks already do.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(mail): retry every send failure not proven permanent

A failed send is now dropped only when it carries an explicit permanent HTTP status (any status
except 408, 429 and 5xx). A plain Error with no code or cause, a non-Error provider result and a
custom-transport throw are retried until the dead-letter queue, instead of being treated as a
validation refusal.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(cli): verify promote --from is live before splitting traffic

A partial promote now reads `wrangler deployments status --json` first and refuses when --from is
not one of the live versions, or when the live deployment cannot be read. A full promote is
unchanged.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(codegen): log a blocked unique index once per retry window

The generated shard recorded indexes blocked by duplicate rows silently, so an operator saw nothing
in the server log while every request was refused. A migration attempt that leaves indexes blocked
now logs them with console.error, at most once per retry window. The wire message is unchanged.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(deps): require the newest @lunora/errors in server and shard-engine

Both packages throw the UNIQUE_INDEX_DUPLICATES code, so the minimum moves to the newest published
@lunora/errors instead of a release that predates it.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(cli): keep checking accounts after one token probe fails

A network failure verifying the token against one configured account threw out
of the account loop, so doctor reported the token unchecked even when a later
account would have verified it. A failed probe now counts as that account being
inconclusive, and the remaining accounts are still asked.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* test(d1): expect the duplicate-rows code from the global store

The global store now refuses a `.unique()` index over duplicate rows with
`UNIQUE_INDEX_DUPLICATES`, so its workerd test expects that code.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(errors): make the duplicate-rows hint cover global tables

The UNIQUE_INDEX_DUPLICATES hint only described the shard path
(defineMigration + migrate up), but the SQL store raises the same code
for `.global()` tables, which a shard migration never reaches. The hint
now says to fix those rows directly in the database.

Also raise the @lunora/errors floor in sql-store to alpha.75, the first
release whose catalog knows the code, and add a workerd test that the
global store refuses a unique index over duplicate rows on D1.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* ci: retrigger the lint and test workflows

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* docs(errors): regenerate the error reference after rebasing onto alpha

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(sql-store): log a unique index blocked by duplicate rows

The global store refuses a `.unique()` index over duplicate rows with
`UNIQUE_INDEX_DUPLICATES`, which is not redacted, so no transport edge logs it,
and every request re-runs the check until the rows are repaired. Operators had
no server-side signal that the store was refusing traffic. It now logs each
blocked index once per isolate, like the shard's blocked-index log.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(templates): redact request query strings in the remaining auth configs

The saas template and the clerk-auth and workos-auth examples declare their own
`observability` block, which the new `redact_query_string` default does not
touch, so they kept logging full request URLs, auth-link tokens and OAuth
callback codes included. Each now sets `redact_query_string: true`.

The CLI docs also list `status` alongside `list` for `deployments --format json`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* perf(cli): verify an account-owned token against all accounts at once

`lunora doctor` asked each configured account in turn, each with its own
five-second timeout, so unreachable accounts held up every later check by
about five seconds each. The accounts are now asked concurrently, so they cost
one timeout in total; any active answer still passes, an inconclusive one still
makes the check unchecked, and only refusals from every account reject the token.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

### Bug Fixes

* **cli:** make doctor and shard refusals point at the fix ([#1373](https://github.com/anolilab/lunora/issues/1373)) ([58946a2](https://github.com/anolilab/lunora/commit/58946a2bc283ceecfcec67b19396810bc5b71a3f))
* **deps:** pin every wire dependent to the workspace version ([#1432](https://github.com/anolilab/lunora/issues/1432)) ([07eaf13](https://github.com/anolilab/lunora/commit/07eaf13f4f4e65319cbcf9089d5def29f431ead3))


### Dependencies

* **@lunora/react:** upgraded to 1.0.0-alpha.278

## @lunora/studio [1.0.0-alpha.358](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.357...@lunora/studio@1.0.0-alpha.358) (2026-10-30)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.272
* **@lunora/client:** upgraded to 1.0.0-alpha.265
* **@lunora/react:** upgraded to 1.0.0-alpha.277
* **@lunora/runtime:** upgraded to 1.0.0-alpha.255
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.172

## @lunora/studio [1.0.0-alpha.357](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.356...@lunora/studio@1.0.0-alpha.357) (2026-10-29)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.271
* **@lunora/client:** upgraded to 1.0.0-alpha.264
* **@lunora/react:** upgraded to 1.0.0-alpha.276
* **@lunora/runtime:** upgraded to 1.0.0-alpha.254
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.171

## @lunora/studio [1.0.0-alpha.356](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.355...@lunora/studio@1.0.0-alpha.356) (2026-10-29)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.270
* **@lunora/bindings:** upgraded to 1.0.0-alpha.141
* **@lunora/client:** upgraded to 1.0.0-alpha.263
* **@lunora/react:** upgraded to 1.0.0-alpha.275
* **@lunora/platform:** upgraded to 1.0.0-alpha.76
* **@lunora/runtime:** upgraded to 1.0.0-alpha.253
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.170

## @lunora/studio [1.0.0-alpha.355](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.354...@lunora/studio@1.0.0-alpha.355) (2026-10-29)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.269
* **@lunora/client:** upgraded to 1.0.0-alpha.262
* **@lunora/react:** upgraded to 1.0.0-alpha.274
* **@lunora/runtime:** upgraded to 1.0.0-alpha.252
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.169

## @lunora/studio [1.0.0-alpha.354](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.353...@lunora/studio@1.0.0-alpha.354) (2026-10-29)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.268
* **@lunora/client:** upgraded to 1.0.0-alpha.261
* **@lunora/react:** upgraded to 1.0.0-alpha.273
* **@lunora/runtime:** upgraded to 1.0.0-alpha.251
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.168

## @lunora/studio [1.0.0-alpha.353](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.352...@lunora/studio@1.0.0-alpha.353) (2026-10-28)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.267
* **@lunora/client:** upgraded to 1.0.0-alpha.260
* **@lunora/react:** upgraded to 1.0.0-alpha.272
* **@lunora/mail:** upgraded to 1.0.0-alpha.129
* **@lunora/notify:** upgraded to 1.0.0-alpha.101
* **@lunora/runtime:** upgraded to 1.0.0-alpha.250

## @lunora/studio [1.0.0-alpha.352](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.351...@lunora/studio@1.0.0-alpha.352) (2026-10-28)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.266
* **@lunora/client:** upgraded to 1.0.0-alpha.259
* **@lunora/react:** upgraded to 1.0.0-alpha.271
* **@lunora/runtime:** upgraded to 1.0.0-alpha.249

## @lunora/studio [1.0.0-alpha.351](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.350...@lunora/studio@1.0.0-alpha.351) (2026-10-28)

### ⚠ BREAKING CHANGES

* **hyperdrive:** `runMigrateToHyperdriveCommand` is now `runMigrateBackendCommand`
and requires a `direction`.
* **hyperdrive:** ImportShardResult and the global ImportResult gain a required
`replaced` count; `streamingImport` takes an `onConflict` argument.
* **do:** codegen rejects an exported defineWorkflowEvent anywhere in lunora/ whose type
is not a string literal (WORKFLOW_EVENT_NOT_LITERAL) or that shares its type with another export
(WORKFLOW_EVENT_DUPLICATE).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(studio): keep a failed status refresh apart from a failed event send

Discovery of workflow events now also reads definitions called through a namespace import of
@lunora/workflow and definitions followed by a non-null assertion. In the Send event form, a
failed instance refresh after a delivered event is reported as such instead of as a send
failure, so the operator is not nudged into sending the event twice. readInstance no longer
uses a catch-less try.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* feat(cli): add workflow create and send-event commands

`lunora workflow create <exportName>` starts an instance (`--id`, `--params`) and
`lunora workflow send-event <exportName> <instanceId> <eventType>` delivers an event
(`--payload`). Both decode their arguments and dispatch the same admin ops the Studio
Workflows panel calls through the `lunora run` RPC path, so target resolution, the admin
bearer and HTTP-status exit codes are shared and the worker stays the only validator.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* docs(do): correct the send-event parser comment on payload validation

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* chore(cli): update api snapshot for the workflow command

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(workflows): unwrap CLI json output, trim create ids, keep send result on audit failure

- lunora workflow --format json returned the admin RPC { result } envelope, so the instance id
  sat at data.result.id; it is now data.id.
- createWorkflowInstance trims an explicit id like getWorkflowInstanceStatus and
  sendWorkflowEvent do, so the id a create returns is the one later lookups address.
- sendWorkflowEvent logs a failed audit write instead of turning an already delivered event
  into an error response that invites a duplicate send.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* refactor(studio): reset the send-event busy flag in one finally

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* refactor(studio): clear the send-event busy flag with promise finally

React Compiler cannot lower a try statement without a catch clause, so the
try/finally left the send form without automatic memoization. The send and
refresh now run in their own function, and the caller clears the flag with
.finally(), as the export/import panel already does.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(studio): reset the send-event form when the selected workflow changes

The form kept its instance id across workflow selections, so an id typed for
one workflow could send the event to a same-id instance of the next one. The
form is now keyed by the selected workflow, which starts it fresh.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(studio): send workflow events through the studio admin client

Alpha moved Studio's admin calls from useLunora to useStudioClient and
dropped the useLunora import from the workflows panel, so the send-event
form threw a ReferenceError after rebasing.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

### Features

* **do:** send events to workflow instances from admin ([#1359](https://github.com/anolilab/lunora/issues/1359)) ([d833e43](https://github.com/anolilab/lunora/commit/d833e43bbb5fe3e97e71b86d7c4c8c488d82ce4f)), closes [#1274](https://github.com/anolilab/lunora/issues/1274)
* **hyperdrive:** wire the admin global plane, add replace imports and migrate hyperdrive-to-d1 ([#1360](https://github.com/anolilab/lunora/issues/1360)) ([f25b400](https://github.com/anolilab/lunora/commit/f25b400a13fbf76d19e5e587f4d20f00242a7ece)), closes [#1274](https://github.com/anolilab/lunora/issues/1274)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.265
* **@lunora/client:** upgraded to 1.0.0-alpha.258
* **@lunora/react:** upgraded to 1.0.0-alpha.270
* **@lunora/runtime:** upgraded to 1.0.0-alpha.248
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.167

## @lunora/studio [1.0.0-alpha.350](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.349...@lunora/studio@1.0.0-alpha.350) (2026-10-27)

### ⚠ BREAKING CHANGES

* **client:** the admin methods (`listFunctions`, `listKvKeys`,
`listScheduledJobs`, `listAuthUsers`, `getAuthConfig`, ... ) are no longer
on `LunoraClient`; construct `new LunoraAdminClient(...)` from
`@lunora/client/admin` to call them. `@lunora/react`'s admin-auth hooks
throw unless the provider's client is a LunoraAdminClient. `@lunora/studio`'s
`client` prop and `@lunora/mcp`'s `client` option and `callTool` now take a
LunoraAdminClient.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* ci: note that the client size job builds its workspace deps

The step lists only the adapters; vis expands it to their whole
dependency closure (26 build tasks, including server, shard-engine and
values, which the reference apps resolve through ratelimit).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* ci: count TanStack Query in the React size budget and require baselines

- `@tanstack/*` was external to the reference apps, but the React adapter
  ships TanStack Query, so adapter-driven growth there passed the gate. It is
  now bundled; the React baseline moves from 47.3 to 56.7 KiB gzip (the other
  adapters do not use it and are unchanged).
- An app with no committed baseline got an unlimited ceiling. Check mode now
  fails it with the instruction to run `client-size:update`.
- The reference apps are written out literally instead of built from
  JSON.stringify templates, which code scanning flagged as code built from
  improperly sanitized values (the inputs were constants, so nothing was
  injectable, but the literal source is also simpler to read).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* docs(studio): embed Studio with a LunoraAdminClient

The README still built a plain `LunoraClient` for `<Studio>`, which now
requires the admin client, so following it crashed on first render. Also
points the data browser's transport note at `useStudioClient` and fixes a
`{@link}` to `readGlobalTablePage`, which moved to `LunoraAdminClient`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(mcp): reject an injected client without the admin surface

A JS caller or a cast that passes a plain LunoraClient as `client` used to
fail on the first tool call with `listFunctions is not a function`. Fail at
construction instead, with the same LunoraAdminClient message Studio and the
React admin-auth hooks give.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* ci: run the client size gate on lockfile and catalog bumps

The gate bundles TanStack Query and each adapter's framework runtime, so a
dependency bump changes the shipped size without touching `packages/**`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* test: type the mcp client stubs and sort an admin-list import

The Lint (eslint) job failed on `vitest/require-mock-type-parameters` for the
`listFunctions` stubs added with the MCP client guard, and on import order in
the admin-auth-lists test after it switched to LunoraAdminClient.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* docs(client): drop admin doc comments that restate the method

Eight auth-admin methods carried a one-line comment that only repeated the
method name; the signature already says it. The rest name a plugin
requirement, a cascade or a caveat and stay.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* refactor(studio): split five panels past the complexity budget

VectorBrowser, MetricsPanel, HealthPanel, QueuesPanel and
PermissionsPlayground each exceeded react-doctor's cyclomatic/cognitive
limit of 15. Their independent render branches move into components
(index table, matches, metrics tabs/toolbar/overview, status banner,
shards card, DLQ warning, probe outcome and run controls), and the send
form's validation into a pure parseSendInput.

The metrics sparkline series is now tagged with its shard and reads as
empty under another, instead of being reset by a setState in the effect,
which react-doctor flagged as adjusting state on a prop change. A test
covers the shard switch.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(studio): reset shard metrics series when the shard changes

The sparkline series stayed in state after a shard switch until the new shard recorded its first
delta, so returning to a previously viewed shard restored its stale history and appended new
deltas to it. A shard switch now starts an empty series.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(deps): pin @lunora/client to the version that ships ./admin

react, mcp, studio and lunorash import the @lunora/client/admin subpath but pinned older
exact versions that do not export it. Pin them to the current in-repo version.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

### Performance Improvements

* **client:** smaller browser bundle, one-pass delta merge, client size gate ([#1353](https://github.com/anolilab/lunora/issues/1353)) ([b940830](https://github.com/anolilab/lunora/commit/b9408305ff0fa5d6328a63078bf40e66e70893eb))
* **studio:** window the kv list, cache i18n, lazy-load motion ([#1363](https://github.com/anolilab/lunora/issues/1363)) ([fa992e5](https://github.com/anolilab/lunora/commit/fa992e5b636fa599a0a97ad7c9a8f4db76989c1d)), closes [#1369](https://github.com/anolilab/lunora/issues/1369)

### Miscellaneous Chores

* **deps:** link @lunora/wire from the workspace again ([#1379](https://github.com/anolilab/lunora/issues/1379)) ([2de853f](https://github.com/anolilab/lunora/commit/2de853f620e92153da77c2fda4419c7355b92c42))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.263
* **@lunora/client:** upgraded to 1.0.0-alpha.257
* **@lunora/react:** upgraded to 1.0.0-alpha.269
* **@lunora/mail:** upgraded to 1.0.0-alpha.127
* **@lunora/runtime:** upgraded to 1.0.0-alpha.246
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.165

## @lunora/studio [1.0.0-alpha.349](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.348...@lunora/studio@1.0.0-alpha.349) (2026-10-27)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.262
* **@lunora/bindings:** upgraded to 1.0.0-alpha.137
* **@lunora/client:** upgraded to 1.0.0-alpha.256
* **@lunora/errors:** upgraded to 1.0.0-alpha.73
* **@lunora/react:** upgraded to 1.0.0-alpha.268
* **@lunora/mail:** upgraded to 1.0.0-alpha.126
* **@lunora/notify:** upgraded to 1.0.0-alpha.99
* **@lunora/runtime:** upgraded to 1.0.0-alpha.245
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.164

## @lunora/studio [1.0.0-alpha.348](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.347...@lunora/studio@1.0.0-alpha.348) (2026-10-27)


### Dependencies

* **@lunora/react:** upgraded to 1.0.0-alpha.267

## @lunora/studio [1.0.0-alpha.347](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.346...@lunora/studio@1.0.0-alpha.347) (2026-10-26)


### Dependencies

* **@lunora/mail:** upgraded to 1.0.0-alpha.125
* **@lunora/notify:** upgraded to 1.0.0-alpha.98

## @lunora/studio [1.0.0-alpha.346](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.345...@lunora/studio@1.0.0-alpha.346) (2026-10-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.260
* **@lunora/bindings:** upgraded to 1.0.0-alpha.136
* **@lunora/client:** upgraded to 1.0.0-alpha.253
* **@lunora/errors:** upgraded to 1.0.0-alpha.72
* **@lunora/react:** upgraded to 1.0.0-alpha.266
* **@lunora/mail:** upgraded to 1.0.0-alpha.124
* **@lunora/notify:** upgraded to 1.0.0-alpha.97
* **@lunora/runtime:** upgraded to 1.0.0-alpha.242
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.162

## @lunora/studio [1.0.0-alpha.345](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.344...@lunora/studio@1.0.0-alpha.345) (2026-10-26)

### Bug Fixes

* **privacy:** erasure replay, coverage, retention and persistence fixes ([#1286](https://github.com/anolilab/lunora/issues/1286)) ([1ef4e1b](https://github.com/anolilab/lunora/commit/1ef4e1be46596c97f576e125cdf6c11d2d86b324))

## @lunora/studio [1.0.0-alpha.344](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.343...@lunora/studio@1.0.0-alpha.344) (2026-10-26)

### Features

* **studio:** filter a table by a cell value, including NULL ([#1318](https://github.com/anolilab/lunora/issues/1318)) ([e5c3f4b](https://github.com/anolilab/lunora/commit/e5c3f4bff3d4335ba33de46952c0039e9d057f4c))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.258
* **@lunora/client:** upgraded to 1.0.0-alpha.251
* **@lunora/react:** upgraded to 1.0.0-alpha.264
* **@lunora/runtime:** upgraded to 1.0.0-alpha.240
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.160

## @lunora/studio [1.0.0-alpha.343](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.342...@lunora/studio@1.0.0-alpha.343) (2026-10-26)

### Bug Fixes

* **seed:** validator bounds, unique indexes and dangling FKs ([#1284](https://github.com/anolilab/lunora/issues/1284)) ([8ede8ab](https://github.com/anolilab/lunora/commit/8ede8abc2e7434bc71443ad95388315ff4ec7dee))

## @lunora/studio [1.0.0-alpha.342](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.341...@lunora/studio@1.0.0-alpha.342) (2026-10-26)

### Features

* **studio:** import a CSV file into a table ([#1321](https://github.com/anolilab/lunora/issues/1321)) ([360930a](https://github.com/anolilab/lunora/commit/360930a9edc00a56f90c5cdf6a9d3218e428aeea))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.257
* **@lunora/bindings:** upgraded to 1.0.0-alpha.135
* **@lunora/client:** upgraded to 1.0.0-alpha.250
* **@lunora/errors:** upgraded to 1.0.0-alpha.71
* **@lunora/react:** upgraded to 1.0.0-alpha.263
* **@lunora/mail:** upgraded to 1.0.0-alpha.123
* **@lunora/notify:** upgraded to 1.0.0-alpha.96
* **@lunora/runtime:** upgraded to 1.0.0-alpha.239
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.159

## @lunora/studio [1.0.0-alpha.341](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.340...@lunora/studio@1.0.0-alpha.341) (2026-10-25)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.256
* **@lunora/bindings:** upgraded to 1.0.0-alpha.134
* **@lunora/client:** upgraded to 1.0.0-alpha.249
* **@lunora/react:** upgraded to 1.0.0-alpha.262
* **@lunora/platform:** upgraded to 1.0.0-alpha.75
* **@lunora/runtime:** upgraded to 1.0.0-alpha.238
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.158

## @lunora/studio [1.0.0-alpha.340](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.339...@lunora/studio@1.0.0-alpha.340) (2026-10-25)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.248
* **@lunora/react:** upgraded to 1.0.0-alpha.261
* **@lunora/runtime:** upgraded to 1.0.0-alpha.237

## @lunora/studio [1.0.0-alpha.339](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.338...@lunora/studio@1.0.0-alpha.339) (2026-10-25)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.255
* **@lunora/bindings:** upgraded to 1.0.0-alpha.133
* **@lunora/client:** upgraded to 1.0.0-alpha.247
* **@lunora/errors:** upgraded to 1.0.0-alpha.70
* **@lunora/react:** upgraded to 1.0.0-alpha.260
* **@lunora/mail:** upgraded to 1.0.0-alpha.122
* **@lunora/notify:** upgraded to 1.0.0-alpha.95
* **@lunora/runtime:** upgraded to 1.0.0-alpha.236
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.157

## @lunora/studio [1.0.0-alpha.338](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.337...@lunora/studio@1.0.0-alpha.338) (2026-10-24)

### Features

* **mcp:** serve each app function as an MCP tool, with progress for streams ([#1315](https://github.com/anolilab/lunora/issues/1315)) ([5202bfb](https://github.com/anolilab/lunora/commit/5202bfb2f4508d7e03f64cd96e0edd20aa58dab5))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.254
* **@lunora/bindings:** upgraded to 1.0.0-alpha.132
* **@lunora/client:** upgraded to 1.0.0-alpha.246
* **@lunora/errors:** upgraded to 1.0.0-alpha.69
* **@lunora/react:** upgraded to 1.0.0-alpha.259
* **@lunora/mail:** upgraded to 1.0.0-alpha.121
* **@lunora/notify:** upgraded to 1.0.0-alpha.94
* **@lunora/runtime:** upgraded to 1.0.0-alpha.235
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.156

## @lunora/studio [1.0.0-alpha.337](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.336...@lunora/studio@1.0.0-alpha.337) (2026-10-23)

### Features

* **studio:** show enum values in the schema graph ([#1319](https://github.com/anolilab/lunora/issues/1319)) ([ad062ac](https://github.com/anolilab/lunora/commit/ad062ac318896082b79e2a6af5b79be2ddb1481c))
* **studio:** show SQL run time in the results header ([#1317](https://github.com/anolilab/lunora/issues/1317)) ([27f3e8e](https://github.com/anolilab/lunora/commit/27f3e8ea19e6ec528835f7a0af708794815796d2))

## @lunora/studio [1.0.0-alpha.336](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.335...@lunora/studio@1.0.0-alpha.336) (2026-10-23)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.253
* **@lunora/client:** upgraded to 1.0.0-alpha.245
* **@lunora/react:** upgraded to 1.0.0-alpha.258
* **@lunora/runtime:** upgraded to 1.0.0-alpha.234
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.155

## @lunora/studio [1.0.0-alpha.335](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.334...@lunora/studio@1.0.0-alpha.335) (2026-10-23)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.252
* **@lunora/client:** upgraded to 1.0.0-alpha.244
* **@lunora/react:** upgraded to 1.0.0-alpha.257
* **@lunora/runtime:** upgraded to 1.0.0-alpha.233

## @lunora/studio [1.0.0-alpha.334](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.333...@lunora/studio@1.0.0-alpha.334) (2026-10-22)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.251
* **@lunora/client:** upgraded to 1.0.0-alpha.243
* **@lunora/react:** upgraded to 1.0.0-alpha.256
* **@lunora/runtime:** upgraded to 1.0.0-alpha.232
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.154

## @lunora/studio [1.0.0-alpha.333](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.332...@lunora/studio@1.0.0-alpha.333) (2026-10-22)

### Bug Fixes

* **client:** keep the session WebSocket credential out of the URL ([#1282](https://github.com/anolilab/lunora/issues/1282)) ([be89863](https://github.com/anolilab/lunora/commit/be89863726b49c0f5d8e8bb7e479b793f93197d9))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.250
* **@lunora/client:** upgraded to 1.0.0-alpha.242
* **@lunora/react:** upgraded to 1.0.0-alpha.255
* **@lunora/runtime:** upgraded to 1.0.0-alpha.231
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.153

## @lunora/studio [1.0.0-alpha.332](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.331...@lunora/studio@1.0.0-alpha.332) (2026-10-22)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.249
* **@lunora/bindings:** upgraded to 1.0.0-alpha.131
* **@lunora/client:** upgraded to 1.0.0-alpha.241
* **@lunora/react:** upgraded to 1.0.0-alpha.254
* **@lunora/platform:** upgraded to 1.0.0-alpha.74
* **@lunora/runtime:** upgraded to 1.0.0-alpha.230
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.152

## @lunora/studio [1.0.0-alpha.331](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.330...@lunora/studio@1.0.0-alpha.331) (2026-10-20)

### Bug Fixes

* **shard-engine,studio:** relay frame validation, bounded SQL console, safer run-as and export ([#1277](https://github.com/anolilab/lunora/issues/1277)) ([0805d3a](https://github.com/anolilab/lunora/commit/0805d3a06b5cce0c8e1221a2ed9c3f1c14196756))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.247
* **@lunora/bindings:** upgraded to 1.0.0-alpha.130
* **@lunora/client:** upgraded to 1.0.0-alpha.239
* **@lunora/errors:** upgraded to 1.0.0-alpha.68
* **@lunora/react:** upgraded to 1.0.0-alpha.252
* **@lunora/mail:** upgraded to 1.0.0-alpha.120
* **@lunora/notify:** upgraded to 1.0.0-alpha.93
* **@lunora/runtime:** upgraded to 1.0.0-alpha.228
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.150

## @lunora/studio [1.0.0-alpha.330](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.329...@lunora/studio@1.0.0-alpha.330) (2026-10-20)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.246
* **@lunora/client:** upgraded to 1.0.0-alpha.238
* **@lunora/react:** upgraded to 1.0.0-alpha.251

## @lunora/studio [1.0.0-alpha.329](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.328...@lunora/studio@1.0.0-alpha.329) (2026-10-20)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.237
* **@lunora/react:** upgraded to 1.0.0-alpha.250

## @lunora/studio [1.0.0-alpha.328](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.327...@lunora/studio@1.0.0-alpha.328) (2026-10-20)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.245
* **@lunora/bindings:** upgraded to 1.0.0-alpha.129
* **@lunora/client:** upgraded to 1.0.0-alpha.236
* **@lunora/react:** upgraded to 1.0.0-alpha.249
* **@lunora/platform:** upgraded to 1.0.0-alpha.73
* **@lunora/runtime:** upgraded to 1.0.0-alpha.227
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.149

## @lunora/studio [1.0.0-alpha.327](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.326...@lunora/studio@1.0.0-alpha.327) (2026-10-20)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.244
* **@lunora/client:** upgraded to 1.0.0-alpha.235
* **@lunora/react:** upgraded to 1.0.0-alpha.248
* **@lunora/wire:** upgraded to 1.0.0-alpha.2
* **@lunora/runtime:** upgraded to 1.0.0-alpha.226
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.148

## @lunora/studio [1.0.0-alpha.326](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.325...@lunora/studio@1.0.0-alpha.326) (2026-10-20)

### Features

* **agent:** human-supplied secrets, sensitive-argument masking and usage metering ([#1251](https://github.com/anolilab/lunora/issues/1251)) ([85cb84b](https://github.com/anolilab/lunora/commit/85cb84b8afb23d7c3654d640eb2a5cd2492074df))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.243
* **@lunora/bindings:** upgraded to 1.0.0-alpha.128
* **@lunora/client:** upgraded to 1.0.0-alpha.234
* **@lunora/errors:** upgraded to 1.0.0-alpha.67
* **@lunora/react:** upgraded to 1.0.0-alpha.247
* **@lunora/mail:** upgraded to 1.0.0-alpha.119
* **@lunora/notify:** upgraded to 1.0.0-alpha.92
* **@lunora/platform:** upgraded to 1.0.0-alpha.72
* **@lunora/runtime:** upgraded to 1.0.0-alpha.225
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.147

## @lunora/studio [1.0.0-alpha.325](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.324...@lunora/studio@1.0.0-alpha.325) (2026-10-20)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.242
* **@lunora/bindings:** upgraded to 1.0.0-alpha.127
* **@lunora/client:** upgraded to 1.0.0-alpha.233
* **@lunora/errors:** upgraded to 1.0.0-alpha.66
* **@lunora/react:** upgraded to 1.0.0-alpha.246
* **@lunora/mail:** upgraded to 1.0.0-alpha.118
* **@lunora/notify:** upgraded to 1.0.0-alpha.91
* **@lunora/platform:** upgraded to 1.0.0-alpha.71
* **@lunora/runtime:** upgraded to 1.0.0-alpha.224
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.146

## @lunora/studio [1.0.0-alpha.324](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.323...@lunora/studio@1.0.0-alpha.324) (2026-10-20)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.232
* **@lunora/react:** upgraded to 1.0.0-alpha.245
* **@lunora/runtime:** upgraded to 1.0.0-alpha.223

## @lunora/studio [1.0.0-alpha.323](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.322...@lunora/studio@1.0.0-alpha.323) (2026-10-19)

### Features

* **errors:** add operator-only internal context and client-visible why ([#1260](https://github.com/anolilab/lunora/issues/1260)) ([0b5a07b](https://github.com/anolilab/lunora/commit/0b5a07b31729b5063ccabdc1e81efbbbab13be13))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.241
* **@lunora/bindings:** upgraded to 1.0.0-alpha.126
* **@lunora/client:** upgraded to 1.0.0-alpha.231
* **@lunora/errors:** upgraded to 1.0.0-alpha.65
* **@lunora/react:** upgraded to 1.0.0-alpha.244
* **@lunora/mail:** upgraded to 1.0.0-alpha.117
* **@lunora/notify:** upgraded to 1.0.0-alpha.90
* **@lunora/runtime:** upgraded to 1.0.0-alpha.222
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.145

## @lunora/studio [1.0.0-alpha.322](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.321...@lunora/studio@1.0.0-alpha.322) (2026-10-19)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.240
* **@lunora/bindings:** upgraded to 1.0.0-alpha.125
* **@lunora/client:** upgraded to 1.0.0-alpha.230
* **@lunora/errors:** upgraded to 1.0.0-alpha.64
* **@lunora/react:** upgraded to 1.0.0-alpha.243
* **@lunora/mail:** upgraded to 1.0.0-alpha.116
* **@lunora/notify:** upgraded to 1.0.0-alpha.89
* **@lunora/runtime:** upgraded to 1.0.0-alpha.221
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.144

## @lunora/studio [1.0.0-alpha.321](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.320...@lunora/studio@1.0.0-alpha.321) (2026-10-19)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.239

## @lunora/studio [1.0.0-alpha.320](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.319...@lunora/studio@1.0.0-alpha.320) (2026-10-19)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.238
* **@lunora/bindings:** upgraded to 1.0.0-alpha.124
* **@lunora/client:** upgraded to 1.0.0-alpha.229
* **@lunora/errors:** upgraded to 1.0.0-alpha.63
* **@lunora/react:** upgraded to 1.0.0-alpha.242
* **@lunora/mail:** upgraded to 1.0.0-alpha.115
* **@lunora/notify:** upgraded to 1.0.0-alpha.88
* **@lunora/platform:** upgraded to 1.0.0-alpha.70
* **@lunora/runtime:** upgraded to 1.0.0-alpha.220
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.143

## @lunora/studio [1.0.0-alpha.319](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.318...@lunora/studio@1.0.0-alpha.319) (2026-10-19)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.237

## @lunora/studio [1.0.0-alpha.318](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.317...@lunora/studio@1.0.0-alpha.318) (2026-10-18)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.236
* **@lunora/client:** upgraded to 1.0.0-alpha.228
* **@lunora/react:** upgraded to 1.0.0-alpha.241

## @lunora/studio [1.0.0-alpha.317](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.316...@lunora/studio@1.0.0-alpha.317) (2026-10-18)

### Features

* **workflow:** add restart action and rollingBack status ([#1249](https://github.com/anolilab/lunora/issues/1249)) ([01ec235](https://github.com/anolilab/lunora/commit/01ec2353b2d3cad8d26e32aff70fd42dd5590c96))


### Dependencies

* **@lunora/bindings:** upgraded to 1.0.0-alpha.123
* **@lunora/client:** upgraded to 1.0.0-alpha.227
* **@lunora/react:** upgraded to 1.0.0-alpha.240
* **@lunora/runtime:** upgraded to 1.0.0-alpha.219

## @lunora/studio [1.0.0-alpha.316](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.315...@lunora/studio@1.0.0-alpha.316) (2026-10-18)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.234
* **@lunora/client:** upgraded to 1.0.0-alpha.226
* **@lunora/react:** upgraded to 1.0.0-alpha.239
* **@lunora/runtime:** upgraded to 1.0.0-alpha.218
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.141

## @lunora/studio [1.0.0-alpha.315](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.314...@lunora/studio@1.0.0-alpha.315) (2026-10-18)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.233
* **@lunora/bindings:** upgraded to 1.0.0-alpha.122
* **@lunora/client:** upgraded to 1.0.0-alpha.225
* **@lunora/errors:** upgraded to 1.0.0-alpha.62
* **@lunora/react:** upgraded to 1.0.0-alpha.238
* **@lunora/mail:** upgraded to 1.0.0-alpha.114
* **@lunora/notify:** upgraded to 1.0.0-alpha.87
* **@lunora/platform:** upgraded to 1.0.0-alpha.69
* **@lunora/runtime:** upgraded to 1.0.0-alpha.217
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.140

## @lunora/studio [1.0.0-alpha.314](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.313...@lunora/studio@1.0.0-alpha.314) (2026-10-18)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.232
* **@lunora/bindings:** upgraded to 1.0.0-alpha.121
* **@lunora/client:** upgraded to 1.0.0-alpha.224
* **@lunora/errors:** upgraded to 1.0.0-alpha.61
* **@lunora/react:** upgraded to 1.0.0-alpha.237
* **@lunora/mail:** upgraded to 1.0.0-alpha.113
* **@lunora/notify:** upgraded to 1.0.0-alpha.86
* **@lunora/runtime:** upgraded to 1.0.0-alpha.216
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.139

## @lunora/studio [1.0.0-alpha.313](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.312...@lunora/studio@1.0.0-alpha.313) (2026-10-18)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.231
* **@lunora/bindings:** upgraded to 1.0.0-alpha.120
* **@lunora/client:** upgraded to 1.0.0-alpha.222
* **@lunora/errors:** upgraded to 1.0.0-alpha.60
* **@lunora/react:** upgraded to 1.0.0-alpha.236
* **@lunora/mail:** upgraded to 1.0.0-alpha.112
* **@lunora/notify:** upgraded to 1.0.0-alpha.85
* **@lunora/platform:** upgraded to 1.0.0-alpha.68
* **@lunora/runtime:** upgraded to 1.0.0-alpha.215
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.138

## @lunora/studio [1.0.0-alpha.312](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.311...@lunora/studio@1.0.0-alpha.312) (2026-10-18)

### Bug Fixes

* **do:** address review of the retired shape scan ([#1240](https://github.com/anolilab/lunora/issues/1240)) ([#1244](https://github.com/anolilab/lunora/issues/1244)) ([62fcfad](https://github.com/anolilab/lunora/commit/62fcfadfcca02f41c17f1e29a37d6faff5efaaed))
* **do:** stop scanning retired shapes after cleanup ([#1240](https://github.com/anolilab/lunora/issues/1240)) ([487d2ab](https://github.com/anolilab/lunora/commit/487d2abec6ad50c9fce2074689e322de8c0891e5))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.230
* **@lunora/bindings:** upgraded to 1.0.0-alpha.119
* **@lunora/client:** upgraded to 1.0.0-alpha.221
* **@lunora/react:** upgraded to 1.0.0-alpha.235
* **@lunora/platform:** upgraded to 1.0.0-alpha.67
* **@lunora/runtime:** upgraded to 1.0.0-alpha.214
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.137

## @lunora/studio [1.0.0-alpha.311](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.310...@lunora/studio@1.0.0-alpha.311) (2026-10-18)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.219
* **@lunora/react:** upgraded to 1.0.0-alpha.234
* **@lunora/runtime:** upgraded to 1.0.0-alpha.212

## @lunora/studio [1.0.0-alpha.310](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.309...@lunora/studio@1.0.0-alpha.310) (2026-10-18)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.228
* **@lunora/bindings:** upgraded to 1.0.0-alpha.118
* **@lunora/client:** upgraded to 1.0.0-alpha.218
* **@lunora/errors:** upgraded to 1.0.0-alpha.59
* **@lunora/react:** upgraded to 1.0.0-alpha.233
* **@lunora/mail:** upgraded to 1.0.0-alpha.111
* **@lunora/notify:** upgraded to 1.0.0-alpha.84
* **@lunora/runtime:** upgraded to 1.0.0-alpha.211
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.135

## @lunora/studio [1.0.0-alpha.309](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.308...@lunora/studio@1.0.0-alpha.309) (2026-10-17)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.227
* **@lunora/bindings:** upgraded to 1.0.0-alpha.117
* **@lunora/client:** upgraded to 1.0.0-alpha.217
* **@lunora/errors:** upgraded to 1.0.0-alpha.58
* **@lunora/react:** upgraded to 1.0.0-alpha.232
* **@lunora/mail:** upgraded to 1.0.0-alpha.110
* **@lunora/notify:** upgraded to 1.0.0-alpha.83
* **@lunora/runtime:** upgraded to 1.0.0-alpha.210
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.134

## @lunora/studio [1.0.0-alpha.308](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.307...@lunora/studio@1.0.0-alpha.308) (2026-10-17)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.226
* **@lunora/bindings:** upgraded to 1.0.0-alpha.116
* **@lunora/client:** upgraded to 1.0.0-alpha.216
* **@lunora/react:** upgraded to 1.0.0-alpha.231
* **@lunora/platform:** upgraded to 1.0.0-alpha.66
* **@lunora/runtime:** upgraded to 1.0.0-alpha.209
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.133

## @lunora/studio [1.0.0-alpha.307](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.306...@lunora/studio@1.0.0-alpha.307) (2026-10-16)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.225
* **@lunora/client:** upgraded to 1.0.0-alpha.215
* **@lunora/react:** upgraded to 1.0.0-alpha.230
* **@lunora/runtime:** upgraded to 1.0.0-alpha.208

## @lunora/studio [1.0.0-alpha.306](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.305...@lunora/studio@1.0.0-alpha.306) (2026-10-16)


### Dependencies

* **@lunora/react:** upgraded to 1.0.0-alpha.229

## @lunora/studio [1.0.0-alpha.305](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.304...@lunora/studio@1.0.0-alpha.305) (2026-10-16)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.223
* **@lunora/client:** upgraded to 1.0.0-alpha.214
* **@lunora/react:** upgraded to 1.0.0-alpha.228
* **@lunora/runtime:** upgraded to 1.0.0-alpha.206

## @lunora/studio [1.0.0-alpha.304](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.303...@lunora/studio@1.0.0-alpha.304) (2026-10-15)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.222
* **@lunora/react:** upgraded to 1.0.0-alpha.227

## @lunora/studio [1.0.0-alpha.303](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.302...@lunora/studio@1.0.0-alpha.303) (2026-10-15)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.221
* **@lunora/react:** upgraded to 1.0.0-alpha.226

## @lunora/studio [1.0.0-alpha.302](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.301...@lunora/studio@1.0.0-alpha.302) (2026-10-15)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.220
* **@lunora/client:** upgraded to 1.0.0-alpha.213
* **@lunora/react:** upgraded to 1.0.0-alpha.225
* **@lunora/runtime:** upgraded to 1.0.0-alpha.205
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.131

## @lunora/studio [1.0.0-alpha.301](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.300...@lunora/studio@1.0.0-alpha.301) (2026-10-15)

### Performance Improvements

* **wire:** publish the wire codec once instead of inlining it into every package ([#1198](https://github.com/anolilab/lunora/issues/1198)) ([7020e2c](https://github.com/anolilab/lunora/commit/7020e2cec53c3e5c0f28ab8e569b33ee0ae3a55b))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.219
* **@lunora/bindings:** upgraded to 1.0.0-alpha.114
* **@lunora/client:** upgraded to 1.0.0-alpha.212
* **@lunora/errors:** upgraded to 1.0.0-alpha.56
* **@lunora/react:** upgraded to 1.0.0-alpha.224
* **@lunora/wire:** upgraded to 1.0.0-alpha.1
* **@lunora/mail:** upgraded to 1.0.0-alpha.108
* **@lunora/notify:** upgraded to 1.0.0-alpha.81
* **@lunora/runtime:** upgraded to 1.0.0-alpha.204
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.130

## @lunora/studio [1.0.0-alpha.300](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.299...@lunora/studio@1.0.0-alpha.300) (2026-10-15)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.211
* **@lunora/react:** upgraded to 1.0.0-alpha.223
* **@lunora/runtime:** upgraded to 1.0.0-alpha.203

## @lunora/studio [1.0.0-alpha.299](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.298...@lunora/studio@1.0.0-alpha.299) (2026-10-15)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.217
* **@lunora/client:** upgraded to 1.0.0-alpha.209
* **@lunora/react:** upgraded to 1.0.0-alpha.222
* **@lunora/runtime:** upgraded to 1.0.0-alpha.201
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.129

## @lunora/studio [1.0.0-alpha.298](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.297...@lunora/studio@1.0.0-alpha.298) (2026-10-15)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.208
* **@lunora/react:** upgraded to 1.0.0-alpha.221
* **@lunora/runtime:** upgraded to 1.0.0-alpha.200

## @lunora/studio [1.0.0-alpha.297](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.296...@lunora/studio@1.0.0-alpha.297) (2026-10-15)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.216
* **@lunora/bindings:** upgraded to 1.0.0-alpha.112
* **@lunora/client:** upgraded to 1.0.0-alpha.207
* **@lunora/errors:** upgraded to 1.0.0-alpha.55
* **@lunora/react:** upgraded to 1.0.0-alpha.220
* **@lunora/mail:** upgraded to 1.0.0-alpha.107
* **@lunora/notify:** upgraded to 1.0.0-alpha.80
* **@lunora/runtime:** upgraded to 1.0.0-alpha.199
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.128

## @lunora/studio [1.0.0-alpha.296](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.295...@lunora/studio@1.0.0-alpha.296) (2026-10-14)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.206
* **@lunora/react:** upgraded to 1.0.0-alpha.219

## @lunora/studio [1.0.0-alpha.295](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.294...@lunora/studio@1.0.0-alpha.295) (2026-10-14)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.214
* **@lunora/bindings:** upgraded to 1.0.0-alpha.111
* **@lunora/client:** upgraded to 1.0.0-alpha.205
* **@lunora/react:** upgraded to 1.0.0-alpha.218
* **@lunora/platform:** upgraded to 1.0.0-alpha.64
* **@lunora/runtime:** upgraded to 1.0.0-alpha.198
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.127

## @lunora/studio [1.0.0-alpha.294](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.293...@lunora/studio@1.0.0-alpha.294) (2026-10-14)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.213
* **@lunora/bindings:** upgraded to 1.0.0-alpha.110
* **@lunora/client:** upgraded to 1.0.0-alpha.204
* **@lunora/react:** upgraded to 1.0.0-alpha.217
* **@lunora/platform:** upgraded to 1.0.0-alpha.63
* **@lunora/runtime:** upgraded to 1.0.0-alpha.197
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.126

## @lunora/studio [1.0.0-alpha.293](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.292...@lunora/studio@1.0.0-alpha.293) (2026-10-14)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.212
* **@lunora/bindings:** upgraded to 1.0.0-alpha.109
* **@lunora/client:** upgraded to 1.0.0-alpha.203
* **@lunora/react:** upgraded to 1.0.0-alpha.216
* **@lunora/platform:** upgraded to 1.0.0-alpha.62
* **@lunora/runtime:** upgraded to 1.0.0-alpha.196
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.125

## @lunora/studio [1.0.0-alpha.292](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.291...@lunora/studio@1.0.0-alpha.292) (2026-10-14)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.202
* **@lunora/react:** upgraded to 1.0.0-alpha.215
* **@lunora/runtime:** upgraded to 1.0.0-alpha.195

## @lunora/studio [1.0.0-alpha.291](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.290...@lunora/studio@1.0.0-alpha.291) (2026-10-14)

### ⚠ BREAKING CHANGES

* **server:** RelationDefinition, RelationDefinitionLike, RelationIR and AdvisorRelation are
now unions of the single-key relation and a through relation, which has no field, references or
onDelete. Code reading relation.field must narrow on relation.through first.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* docs(server): document many-to-many relations through a join table

Add a Many-to-many section to the relations page: the through declaration, the unique-index rule
checked at schema load, reads and predicates, delete behaviour inherited from the join table's own
foreign keys, and the connect/disconnect/set writes with their refusals. List the new advisor lint
and note the union types in the alpha upgrade guide.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* docs(plans): record the many-to-many relation execution

Mark plan 489 done, record the owner's decision and the answers to its open questions, and list
the gates, the bench and what is left open.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* test(d1): run the many-to-many cases on a real D1 binding

Run the shared through-relation conformance cases, including the 150-id wide ones, against a real D1
binding on workerd, and cover the masked join-key refusal. Refresh the API snapshots for the
relation unions, and record the final gates and what is left open in plan 489.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* test(server): pin read and write policies on a many-to-many join table

A read policy on the join table or the target hides a link from with, some and _count, and a write
policy on the join table refuses the insert a connect makes and the delete a disconnect makes, each
checked against the same call with no policy. Also cover the live-shape guard for a sharded or
memory join table, and refresh the plan's measured gates.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(server): close review findings on many-to-many relations

Bugs and security
- connect and set no longer fail with a unique conflict (or leak that a hidden link exists) when the
  join table's read policy hides the existing link; the insert treats the conflict as already linked
- disconnect needs a readable target, and set only releases links to targets the caller can read,
  matching a one-to-many
- the transaction gate fails closed: a writer that does not report an open transaction is refused,
  and the in-process runtime now reports its BEGIN/COMMIT span
- a join column the server stamps (serverDefault) no longer makes the join table unwritable
- from and to naming the same column is rejected at schema load and at codegen
- connect and disconnect of the same id in one write are rejected as ambiguous
- unindexed_relation_target also checks the join table's to column

Structure
- relation write info is a discriminated union (keyed or through) in the engine and the server
  mirror, which removes the throughOf cast and the scattered optional checks
- one replace diff, one attach step for loaders, one unique-pair predicate shared by the schema
  check and the advisor, and a non-escalating key reader instead of casts
- join-table schema rules move out of schema.ts; the schema snapshot's through variant drops its
  invented field

The plan is complete, so plans/489 is deleted and its README row moves to Shipped.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(shard-engine): bound the many-to-many reads and validate plugin joins

Reads
- the join-row hop of a many-to-many with/_count is bounded and fails closed past 10 000 rows for a
  page, instead of reading every link
- both hops of a some/every/none predicate read at most one row past maxRelationKeys, so a join
  table with many rows per key cannot be materialised before the cap is checked
- _count counts readable targets with one grouped count when the target shares the parent's store
  and only reads the rows for a cross-backend target

Schema
- a through relation declared by a plugin extension now merges: the join table's bare v.id targets
  resolve to their prefixed names, while a join that points at the wrong table is still rejected

Tests
- the through conformance cases move to shared/ so no package imports another package's tests
- cover the bounds with a stubbed store, the plugin merge, a namespaced extension through codegen,
  and the 100/101 bound-parameter cap on a real D1 binding

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(shard-engine): refuse relation predicates in shard-local shapes

A shard-local live shape cannot filter by a relation. Its seed and its per-flush membership probe
compile the predicate straight to SQL over the shape's own table, so the relation key matched
nothing and the shape seeded empty without an error; and a write that touched only the related
table (a join row, a child) produced no changed key on the shape's table, so it never re-probed.
The same-DO and .global() target cases were documented as allowed but never worked.

assertShapeShardable now refuses such a shape with SHAPE_RELATION_PREDICATE and the remedies
(denormalize, make the table .global(), or use a live query). A .global() shape is read through
the store's findMany, which resolves relations, and is unaffected.
* **server:** a shape whose predicate contains a relation operator (is, isNot, some, every,
none) on a non-global table is now rejected at subscribe with SHAPE_RELATION_PREDICATE instead of
silently replicating nothing.

Also namespace the v.id foreign keys of a plugin extension that name a sibling extension table,
at runtime and in codegen's IR, so the relation graph keeps their edges and generated ids point
at the prefixed tables.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(server): keep non-pair conflicts and nested ids in the review follow-ups

- connect and set treat a unique conflict on a join insert as "already linked" only when the
  (from, to) pair is the join table's sole uniqueness rule; with another unique index or column the
  conflict may be a different constraint, so it surfaces instead of reporting an unwritten link
- the plugin extension id retarget follows an id through object fields, record values and union
  members as well as optional and array, so no stale bare table name is left in the merged schema

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

### Features

* **server:** declare many-to-many relations through a join table ([#1146](https://github.com/anolilab/lunora/issues/1146)) ([585aa4a](https://github.com/anolilab/lunora/commit/585aa4a1645814e7fa851251a67785d8db25b9fd))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.211
* **@lunora/bindings:** upgraded to 1.0.0-alpha.108
* **@lunora/client:** upgraded to 1.0.0-alpha.201
* **@lunora/errors:** upgraded to 1.0.0-alpha.54
* **@lunora/react:** upgraded to 1.0.0-alpha.214
* **@lunora/mail:** upgraded to 1.0.0-alpha.106
* **@lunora/notify:** upgraded to 1.0.0-alpha.79
* **@lunora/runtime:** upgraded to 1.0.0-alpha.194
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.124

## @lunora/studio [1.0.0-alpha.290](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.289...@lunora/studio@1.0.0-alpha.290) (2026-10-13)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.210
* **@lunora/bindings:** upgraded to 1.0.0-alpha.107
* **@lunora/client:** upgraded to 1.0.0-alpha.200
* **@lunora/react:** upgraded to 1.0.0-alpha.213
* **@lunora/platform:** upgraded to 1.0.0-alpha.61
* **@lunora/runtime:** upgraded to 1.0.0-alpha.193
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.123

## @lunora/studio [1.0.0-alpha.289](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.288...@lunora/studio@1.0.0-alpha.289) (2026-10-12)

### Features

* **privacy:** add the @lunora/privacy data-rights package ([#1127](https://github.com/anolilab/lunora/issues/1127)) ([01ad496](https://github.com/anolilab/lunora/commit/01ad496fad562fbeddf3052e71ac6a3abeb38d0a))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.209
* **@lunora/bindings:** upgraded to 1.0.0-alpha.106
* **@lunora/client:** upgraded to 1.0.0-alpha.199
* **@lunora/errors:** upgraded to 1.0.0-alpha.53
* **@lunora/react:** upgraded to 1.0.0-alpha.212
* **@lunora/mail:** upgraded to 1.0.0-alpha.105
* **@lunora/notify:** upgraded to 1.0.0-alpha.78
* **@lunora/runtime:** upgraded to 1.0.0-alpha.192
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.122

## @lunora/studio [1.0.0-alpha.288](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.287...@lunora/studio@1.0.0-alpha.288) (2026-10-12)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.208
* **@lunora/bindings:** upgraded to 1.0.0-alpha.105
* **@lunora/client:** upgraded to 1.0.0-alpha.198
* **@lunora/react:** upgraded to 1.0.0-alpha.211
* **@lunora/platform:** upgraded to 1.0.0-alpha.60
* **@lunora/runtime:** upgraded to 1.0.0-alpha.191
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.121

## @lunora/studio [1.0.0-alpha.287](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.286...@lunora/studio@1.0.0-alpha.287) (2026-10-12)

### Bug Fixes

* close audit findings from the 2026-10-10 review ([#1129](https://github.com/anolilab/lunora/issues/1129)) ([9acca87](https://github.com/anolilab/lunora/commit/9acca8722e592f61060f872e1906af1e5f44fb62))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.207
* **@lunora/bindings:** upgraded to 1.0.0-alpha.104
* **@lunora/client:** upgraded to 1.0.0-alpha.197
* **@lunora/react:** upgraded to 1.0.0-alpha.210
* **@lunora/platform:** upgraded to 1.0.0-alpha.59
* **@lunora/runtime:** upgraded to 1.0.0-alpha.190
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.120

## @lunora/studio [1.0.0-alpha.286](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.285...@lunora/studio@1.0.0-alpha.286) (2026-10-11)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.196
* **@lunora/react:** upgraded to 1.0.0-alpha.209

## @lunora/studio [1.0.0-alpha.285](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.284...@lunora/studio@1.0.0-alpha.285) (2026-10-10)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.195
* **@lunora/react:** upgraded to 1.0.0-alpha.208

## @lunora/studio [1.0.0-alpha.284](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.283...@lunora/studio@1.0.0-alpha.284) (2026-10-10)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.206
* **@lunora/client:** upgraded to 1.0.0-alpha.194
* **@lunora/react:** upgraded to 1.0.0-alpha.207
* **@lunora/runtime:** upgraded to 1.0.0-alpha.189

## @lunora/studio [1.0.0-alpha.283](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.282...@lunora/studio@1.0.0-alpha.283) (2026-10-09)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.205
* **@lunora/client:** upgraded to 1.0.0-alpha.193
* **@lunora/react:** upgraded to 1.0.0-alpha.206
* **@lunora/runtime:** upgraded to 1.0.0-alpha.188

## @lunora/studio [1.0.0-alpha.282](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.281...@lunora/studio@1.0.0-alpha.282) (2026-10-09)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.204
* **@lunora/client:** upgraded to 1.0.0-alpha.192
* **@lunora/react:** upgraded to 1.0.0-alpha.205

## @lunora/studio [1.0.0-alpha.281](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.280...@lunora/studio@1.0.0-alpha.281) (2026-10-09)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.203

## @lunora/studio [1.0.0-alpha.280](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.279...@lunora/studio@1.0.0-alpha.280) (2026-10-09)


### Dependencies

* **@lunora/mail:** upgraded to 1.0.0-alpha.104

## @lunora/studio [1.0.0-alpha.279](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.278...@lunora/studio@1.0.0-alpha.279) (2026-10-09)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.202

## @lunora/studio [1.0.0-alpha.278](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.277...@lunora/studio@1.0.0-alpha.278) (2026-10-08)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.201
* **@lunora/bindings:** upgraded to 1.0.0-alpha.103
* **@lunora/client:** upgraded to 1.0.0-alpha.191
* **@lunora/react:** upgraded to 1.0.0-alpha.204
* **@lunora/platform:** upgraded to 1.0.0-alpha.58
* **@lunora/runtime:** upgraded to 1.0.0-alpha.187
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.119

## @lunora/studio [1.0.0-alpha.277](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.276...@lunora/studio@1.0.0-alpha.277) (2026-10-08)

### Bug Fixes

* **notify:** errors range, per-message urgency, channel secrets, SW hang ([#1043](https://github.com/anolilab/lunora/issues/1043)) ([f0e6b1c](https://github.com/anolilab/lunora/commit/f0e6b1cea73d9f5f05b793a1ebf79306e159c148))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.200
* **@lunora/bindings:** upgraded to 1.0.0-alpha.102
* **@lunora/client:** upgraded to 1.0.0-alpha.190
* **@lunora/errors:** upgraded to 1.0.0-alpha.52
* **@lunora/react:** upgraded to 1.0.0-alpha.203
* **@lunora/mail:** upgraded to 1.0.0-alpha.103
* **@lunora/notify:** upgraded to 1.0.0-alpha.77
* **@lunora/runtime:** upgraded to 1.0.0-alpha.186
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.118

## @lunora/studio [1.0.0-alpha.276](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.275...@lunora/studio@1.0.0-alpha.276) (2026-10-08)


### Dependencies

* **@lunora/mail:** upgraded to 1.0.0-alpha.102

## @lunora/studio [1.0.0-alpha.275](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.274...@lunora/studio@1.0.0-alpha.275) (2026-10-07)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.199

## @lunora/studio [1.0.0-alpha.274](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.273...@lunora/studio@1.0.0-alpha.274) (2026-10-07)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.198
* **@lunora/client:** upgraded to 1.0.0-alpha.189
* **@lunora/react:** upgraded to 1.0.0-alpha.202
* **@lunora/runtime:** upgraded to 1.0.0-alpha.185

## @lunora/studio [1.0.0-alpha.273](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.272...@lunora/studio@1.0.0-alpha.273) (2026-10-07)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.197
* **@lunora/react:** upgraded to 1.0.0-alpha.201

## @lunora/studio [1.0.0-alpha.272](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.271...@lunora/studio@1.0.0-alpha.272) (2026-10-07)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.196
* **@lunora/bindings:** upgraded to 1.0.0-alpha.100
* **@lunora/client:** upgraded to 1.0.0-alpha.188
* **@lunora/react:** upgraded to 1.0.0-alpha.200
* **@lunora/runtime:** upgraded to 1.0.0-alpha.184

## @lunora/studio [1.0.0-alpha.271](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.270...@lunora/studio@1.0.0-alpha.271) (2026-10-06)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.195
* **@lunora/bindings:** upgraded to 1.0.0-alpha.99
* **@lunora/client:** upgraded to 1.0.0-alpha.187
* **@lunora/react:** upgraded to 1.0.0-alpha.199
* **@lunora/platform:** upgraded to 1.0.0-alpha.57
* **@lunora/runtime:** upgraded to 1.0.0-alpha.183
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.116

## @lunora/studio [1.0.0-alpha.270](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.269...@lunora/studio@1.0.0-alpha.270) (2026-10-06)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.194
* **@lunora/client:** upgraded to 1.0.0-alpha.186
* **@lunora/react:** upgraded to 1.0.0-alpha.198
* **@lunora/runtime:** upgraded to 1.0.0-alpha.182
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.115

## @lunora/studio [1.0.0-alpha.269](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.268...@lunora/studio@1.0.0-alpha.269) (2026-10-06)

### Bug Fixes

* **payment:** lazy ctx.payments, context-aware authorize, multi-reference creem ([#1001](https://github.com/anolilab/lunora/issues/1001)) ([b7d6285](https://github.com/anolilab/lunora/commit/b7d6285cad41b9a6c8f64ef048362360a6c478d0))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.193
* **@lunora/client:** upgraded to 1.0.0-alpha.185
* **@lunora/react:** upgraded to 1.0.0-alpha.197
* **@lunora/runtime:** upgraded to 1.0.0-alpha.181
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.114

## @lunora/studio [1.0.0-alpha.268](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.267...@lunora/studio@1.0.0-alpha.268) (2026-10-06)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.192
* **@lunora/bindings:** upgraded to 1.0.0-alpha.98
* **@lunora/client:** upgraded to 1.0.0-alpha.184
* **@lunora/react:** upgraded to 1.0.0-alpha.196
* **@lunora/runtime:** upgraded to 1.0.0-alpha.180

## @lunora/studio [1.0.0-alpha.267](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.266...@lunora/studio@1.0.0-alpha.267) (2026-10-06)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.183
* **@lunora/react:** upgraded to 1.0.0-alpha.195
* **@lunora/runtime:** upgraded to 1.0.0-alpha.179

## @lunora/studio [1.0.0-alpha.266](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.265...@lunora/studio@1.0.0-alpha.266) (2026-10-05)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.181
* **@lunora/react:** upgraded to 1.0.0-alpha.193

## @lunora/studio [1.0.0-alpha.265](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.264...@lunora/studio@1.0.0-alpha.265) (2026-10-05)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.190
* **@lunora/client:** upgraded to 1.0.0-alpha.180
* **@lunora/react:** upgraded to 1.0.0-alpha.192
* **@lunora/mail:** upgraded to 1.0.0-alpha.99
* **@lunora/notify:** upgraded to 1.0.0-alpha.75
* **@lunora/runtime:** upgraded to 1.0.0-alpha.177
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.112
* **@lingui/core:** ^6.6.0 → ^6.9.0
* **@lingui/message-utils:** ^6.6.0 → ^6.9.0
* **@hugeicons/core-free-icons:** ^4.3.0 → ^4.3.5
* **tailwind-merge:** ^3.6.0 → ^3.7.0
* **motion:** ^13.2.0 → ^14.0.0
* **@tanstack/react-router:** ^1.170.32 → ^1.170.41
* **@tanstack/react-table:** ^9.2.4 → ^9.2.6
* **@tanstack/react-virtual:** ^3.14.10 → ^3.14.13
* **@xyflow/react:** ^12.11.6 → ^12.12.0

## @lunora/studio [1.0.0-alpha.264](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.263...@lunora/studio@1.0.0-alpha.264) (2026-10-05)

### Tests

* **studio:** give the capability-gate tests the route-load timeout ([#988](https://github.com/anolilab/lunora/issues/988)) ([dc3f719](https://github.com/anolilab/lunora/commit/dc3f719b41eda8d282418c9395a231fcadc9fdef))


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.179
* **@lunora/react:** upgraded to 1.0.0-alpha.191
* **@lunora/mail:** upgraded to 1.0.0-alpha.98
* **@lunora/notify:** upgraded to 1.0.0-alpha.74

## @lunora/studio [1.0.0-alpha.263](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.262...@lunora/studio@1.0.0-alpha.263) (2026-10-04)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.178
* **@lunora/react:** upgraded to 1.0.0-alpha.190
* **@lunora/mail:** upgraded to 1.0.0-alpha.97
* **@lunora/notify:** upgraded to 1.0.0-alpha.73

## @lunora/studio [1.0.0-alpha.262](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.261...@lunora/studio@1.0.0-alpha.262) (2026-10-04)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.177
* **@lunora/react:** upgraded to 1.0.0-alpha.189

## @lunora/studio [1.0.0-alpha.261](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.260...@lunora/studio@1.0.0-alpha.261) (2026-10-04)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.176
* **@lunora/react:** upgraded to 1.0.0-alpha.188

## @lunora/studio [1.0.0-alpha.260](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.259...@lunora/studio@1.0.0-alpha.260) (2026-10-03)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.175
* **@lunora/react:** upgraded to 1.0.0-alpha.187

## @lunora/studio [1.0.0-alpha.259](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.258...@lunora/studio@1.0.0-alpha.259) (2026-10-03)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.188
* **@lunora/react:** upgraded to 1.0.0-alpha.186

## @lunora/studio [1.0.0-alpha.258](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.257...@lunora/studio@1.0.0-alpha.258) (2026-10-03)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.187
* **@lunora/react:** upgraded to 1.0.0-alpha.185

## @lunora/studio [1.0.0-alpha.257](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.256...@lunora/studio@1.0.0-alpha.257) (2026-10-03)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.186
* **@lunora/bindings:** upgraded to 1.0.0-alpha.96
* **@lunora/client:** upgraded to 1.0.0-alpha.174
* **@lunora/react:** upgraded to 1.0.0-alpha.184
* **@lunora/platform:** upgraded to 1.0.0-alpha.55
* **@lunora/runtime:** upgraded to 1.0.0-alpha.176
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.111

## @lunora/studio [1.0.0-alpha.256](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.255...@lunora/studio@1.0.0-alpha.256) (2026-10-03)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.185
* **@lunora/bindings:** upgraded to 1.0.0-alpha.95
* **@lunora/client:** upgraded to 1.0.0-alpha.173
* **@lunora/react:** upgraded to 1.0.0-alpha.183
* **@lunora/platform:** upgraded to 1.0.0-alpha.54
* **@lunora/runtime:** upgraded to 1.0.0-alpha.175
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.110

## @lunora/studio [1.0.0-alpha.255](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.254...@lunora/studio@1.0.0-alpha.255) (2026-10-03)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.184
* **@lunora/client:** upgraded to 1.0.0-alpha.172
* **@lunora/react:** upgraded to 1.0.0-alpha.182
* **@lunora/runtime:** upgraded to 1.0.0-alpha.174

## @lunora/studio [1.0.0-alpha.254](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.253...@lunora/studio@1.0.0-alpha.254) (2026-10-03)

### ⚠ BREAKING CHANGES

* `@lunora/bindings/analytics` no longer exports `createAnalyticsSqlClient`,
`AnalyticsSqlError` or the `AnalyticsSqlClient`, `AnalyticsSqlConfig`, `AnalyticsSqlResult` and
`AnalyticsSqlColumnMeta` types, and the `ANALYTICS_SQL_ERROR` code is gone. Query with
`ctx.analyticsSql` or `createAnalyticsSql({ binding: createAnalyticsSqlRest(...) })` in the
Analytics SQL dialect; failures are `AnalyticsSqlQueryError` (`ANALYTICS_SQL_QUERY_ERROR`).

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* refactor(advisor): read ae metrics in the analytics sql dialect only

The quarantined Analytics Engine feeder speaks only the Analytics SQL dialect, the one
`ctx.analyticsSql` runs: `events.analyticsEngine."<dataset>"`, the SQL API's sample-weighted
`COUNT(*)`, and every value bound as a parameter - `$since`, `$event`, and `$group` when a group
is given. The `AnalyticsMetricsDialect` union, `dialectParts`, the `sqlString` literal escaper
and the hidden "were params passed" dialect switch are gone; the dataset, which names the table
and so cannot be a parameter, keeps its identifier guard.
* `AnalyticsMetricsOptions` requires `since` (an ISO-8601 lower `timestamp`
bound) and has no `dialect`; `AnalyticsMetricsSource.query` always receives `params`; the
`AnalyticsMetricsDialect` type is removed. Pass `ctx.analyticsSql` as the source.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* fix(studio): ask the host for usage panels by key, never with sql

The Analytics tab has one runner, `analyticsSqlQuery(panel)`, which receives a panel key
(`"volume"`, `"latency"`, `"hotShards"`) and resolves the rows. The host answers through an
admin-gated action that builds the statement server-side with `functionUsageQuery(panel)` and
runs it on `ctx.analyticsSql`. The old shape handed the host a SQL string to execute, which
invited an action that runs caller-supplied SQL against the whole account. The prop docs and the
not-wired message now say the action must be admin-only and take the key.

The panel drops the second (token-dialect) runner, the precedence between the two, the dataset
prop (now the server's choice) and `toPanelResult`: columns are `string[]`, read off the first
row's keys in SELECT order.
* `StudioProps.analyticsQuery` is removed and `analyticsSqlQuery` now has the
signature `(panel: FunctionUsagePanel) => Promise<AnalyticsSqlQueryResult>`.
`AnalyticsPanelProps` loses `dataset` and `runAnalyticsSql`, and its `runQuery` takes a panel
key.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* fix(config): report artifacts as unsupported in the alchemy translation

The Alchemy translator emits only D1, R2, KV and Queue resources, but an
artifacts[] binding was neither emitted nor listed in unsupported, so a
config using ctx.artifacts produced a Worker without env.ARTIFACTS and no
diagnostic. Raised by review on #941.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* docs(bindings): list the analytics-sql subpath in the readme table

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

### Features

* cloudflare analytics sql binding as ctx.analyticsSql ([#946](https://github.com/anolilab/lunora/issues/946)) ([9c931dd](https://github.com/anolilab/lunora/commit/9c931dd11bc3f6770dd893d5792b3b31627c0f7b))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.183
* **@lunora/bindings:** upgraded to 1.0.0-alpha.93
* **@lunora/client:** upgraded to 1.0.0-alpha.171
* **@lunora/errors:** upgraded to 1.0.0-alpha.50
* **@lunora/react:** upgraded to 1.0.0-alpha.181
* **@lunora/mail:** upgraded to 1.0.0-alpha.96
* **@lunora/notify:** upgraded to 1.0.0-alpha.72
* **@lunora/platform:** upgraded to 1.0.0-alpha.52
* **@lunora/runtime:** upgraded to 1.0.0-alpha.173
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.108

## @lunora/studio [1.0.0-alpha.253](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.252...@lunora/studio@1.0.0-alpha.253) (2026-10-03)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.182
* **@lunora/bindings:** upgraded to 1.0.0-alpha.92
* **@lunora/client:** upgraded to 1.0.0-alpha.170
* **@lunora/react:** upgraded to 1.0.0-alpha.180
* **@lunora/platform:** upgraded to 1.0.0-alpha.51
* **@lunora/runtime:** upgraded to 1.0.0-alpha.172
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.107

## @lunora/studio [1.0.0-alpha.252](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.251...@lunora/studio@1.0.0-alpha.252) (2026-10-02)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.181
* **@lunora/bindings:** upgraded to 1.0.0-alpha.91
* **@lunora/client:** upgraded to 1.0.0-alpha.169
* **@lunora/errors:** upgraded to 1.0.0-alpha.49
* **@lunora/react:** upgraded to 1.0.0-alpha.179
* **@lunora/mail:** upgraded to 1.0.0-alpha.95
* **@lunora/notify:** upgraded to 1.0.0-alpha.71
* **@lunora/platform:** upgraded to 1.0.0-alpha.50
* **@lunora/runtime:** upgraded to 1.0.0-alpha.171
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.106

## @lunora/studio [1.0.0-alpha.251](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.250...@lunora/studio@1.0.0-alpha.251) (2026-10-02)


### Dependencies

* **@lunora/react:** upgraded to 1.0.0-alpha.178

## @lunora/studio [1.0.0-alpha.250](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.249...@lunora/studio@1.0.0-alpha.250) (2026-10-02)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.180
* **@lunora/react:** upgraded to 1.0.0-alpha.177

## @lunora/studio [1.0.0-alpha.249](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.248...@lunora/studio@1.0.0-alpha.249) (2026-10-02)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.179
* **@lunora/bindings:** upgraded to 1.0.0-alpha.90
* **@lunora/client:** upgraded to 1.0.0-alpha.168
* **@lunora/react:** upgraded to 1.0.0-alpha.176
* **@lunora/platform:** upgraded to 1.0.0-alpha.49
* **@lunora/runtime:** upgraded to 1.0.0-alpha.170
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.105

## @lunora/studio [1.0.0-alpha.248](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.247...@lunora/studio@1.0.0-alpha.248) (2026-10-02)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.178
* **@lunora/react:** upgraded to 1.0.0-alpha.175

## @lunora/studio [1.0.0-alpha.247](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.246...@lunora/studio@1.0.0-alpha.247) (2026-10-02)

### Features

* **codegen:** typed service bindings to sibling workers ([#918](https://github.com/anolilab/lunora/issues/918)) ([e57cf93](https://github.com/anolilab/lunora/commit/e57cf930ea443c21b1d1d6abf2600d031f010c5c))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.177
* **@lunora/bindings:** upgraded to 1.0.0-alpha.89
* **@lunora/client:** upgraded to 1.0.0-alpha.167
* **@lunora/react:** upgraded to 1.0.0-alpha.174
* **@lunora/platform:** upgraded to 1.0.0-alpha.48
* **@lunora/runtime:** upgraded to 1.0.0-alpha.169
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.104

## @lunora/studio [1.0.0-alpha.246](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.245...@lunora/studio@1.0.0-alpha.246) (2026-10-01)

### Features

* **codegen:** modules, a call-graph manifest and an architecture view ([#917](https://github.com/anolilab/lunora/issues/917)) ([522a779](https://github.com/anolilab/lunora/commit/522a7799d183c20d1edeb8cbd8b72939eb847fb2))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.176
* **@lunora/client:** upgraded to 1.0.0-alpha.166
* **@lunora/react:** upgraded to 1.0.0-alpha.173
* **@lunora/runtime:** upgraded to 1.0.0-alpha.168

## @lunora/studio [1.0.0-alpha.245](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.244...@lunora/studio@1.0.0-alpha.245) (2026-10-01)

### Features

* **queue:** add pub/sub topics over cloudflare queues ([#916](https://github.com/anolilab/lunora/issues/916)) ([eba0175](https://github.com/anolilab/lunora/commit/eba0175f586e804555d0e0c485a3a93d73f15d1f))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.175
* **@lunora/bindings:** upgraded to 1.0.0-alpha.88
* **@lunora/client:** upgraded to 1.0.0-alpha.165
* **@lunora/react:** upgraded to 1.0.0-alpha.172
* **@lunora/platform:** upgraded to 1.0.0-alpha.47
* **@lunora/runtime:** upgraded to 1.0.0-alpha.167
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.103

## @lunora/studio [1.0.0-alpha.244](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.243...@lunora/studio@1.0.0-alpha.244) (2026-09-30)

### Features

* cloudflare parity 1/3 — workflows, containers, browser run, tracing, ai, bindings ([#914](https://github.com/anolilab/lunora/issues/914)) ([e5297a9](https://github.com/anolilab/lunora/commit/e5297a97527f0863457e234e739a554b466750d1))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.174
* **@lunora/bindings:** upgraded to 1.0.0-alpha.87
* **@lunora/client:** upgraded to 1.0.0-alpha.164
* **@lunora/errors:** upgraded to 1.0.0-alpha.48
* **@lunora/react:** upgraded to 1.0.0-alpha.171
* **@lunora/mail:** upgraded to 1.0.0-alpha.94
* **@lunora/notify:** upgraded to 1.0.0-alpha.70
* **@lunora/platform:** upgraded to 1.0.0-alpha.46
* **@lunora/runtime:** upgraded to 1.0.0-alpha.166
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.102

## @lunora/studio [1.0.0-alpha.243](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.242...@lunora/studio@1.0.0-alpha.243) (2026-09-30)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.173
* **@lunora/bindings:** upgraded to 1.0.0-alpha.86
* **@lunora/client:** upgraded to 1.0.0-alpha.163
* **@lunora/react:** upgraded to 1.0.0-alpha.170
* **@lunora/platform:** upgraded to 1.0.0-alpha.45
* **@lunora/runtime:** upgraded to 1.0.0-alpha.165
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.101

## @lunora/studio [1.0.0-alpha.242](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.241...@lunora/studio@1.0.0-alpha.242) (2026-09-30)

### ⚠ BREAKING CHANGES

* **ai:** `ctx.ai` is no longer present on query and mutation contexts at
runtime. Code reaching it through a cast from a query or mutation now gets
`undefined`; move the inference into an action.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* docs(platform): state ai gateway routing in the capability matrix

The `ai` rating now covers the `<provider>/<model>` and `dynamic/<route>` ids
`ctx.ai.model()` routes through AI Gateway: native on Cloudflare over the same
`AI` binding, and part of the existing `unsupported` rating on node and celld,
which have no gateway (or `env.AI` binding) to route through.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* feat(cli): add ai gateway provisioning and doctor checks

Add `lunora ai gateway`, which creates (or reuses) a Cloudflare AI Gateway over
the REST API (POST/GET /accounts/{account_id}/ai-gateway/gateways) and writes
LUNORA_AI_GATEWAY_ID + LUNORA_AI_GATEWAY_ACCOUNT_ID into the wrangler `vars`,
preserving comments. The id defaults to the worker name (--id overrides); log
collection is on by default (--no-logs turns it off); --dry-run makes no API
call and edits nothing. Credentials come from CLOUDFLARE_API_TOKEN and
CLOUDFLARE_ACCOUNT_ID (falling back to wrangler `account_id`).

`lunora doctor` gains three codes: ai-binding-missing (warn),
ai-gateway-token-unused (warn) and ai-gateway-default (info).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* feat(studio): add ai usage panel

New Observability page (tab `aiUsage`) showing what ctx.ai.model(...) calls cost:
total spend, input/output tokens and call count, a per-minute cost sparkline, breakdowns
by function path and by model, and the recent ai.generate / ai.stream calls linking
through to their trace.

Totals read the durable gen_ai.usage.{input_tokens,output_tokens,cost} counter series
from getMetricHistory: bucket `sum` is the tokens/USD spent, bucket `count` the calls
(one ctx.metrics.count per call). Calls = max(input count, output count) so a call
reporting both is not counted twice. Cost stays split by lunora.usage.cost.source;
estimated (or unlabelled) cost is always marked "Estimated" and never shown as
provider-reported. With no history yet, totals fall back to the live trace ring and
the page says they reset on hibernation.

The pure fold lives in features/ai-usage/ai-usage.ts with unit tests in the node
`unit` project.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* feat(ai): route provider slugs to a self-hosted proxy off cloudflare

LUNORA_AI_PROXY_URL (+ LUNORA_AI_PROXY_TOKEN) points ctx.ai at any
OpenAI-compatible proxy (LiteLLM, OpenRouter, your own). "<provider>/<model>"
slugs go there unchanged instead of AI Gateway, and no AI binding is needed, so
ctx.ai works on celld. @cf/... ids and ctx.ai.run still need the binding.

celld's `ai` capability moves from unsupported to emulated, so codegen emits
ctx.ai there again. lunora doctor skips the binding and default-gateway checks
when the proxy var is set.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* fix(ai): settle stream spans on cancel and share usage accounting

- Stream telemetry re-emits parts through a ReadableStream, so an ai.stream span closes on
  consumer cancel and fails on an upstream error; a TransformStream's flush never ran on
  either, leaving the span and its gen_ai.usage counters pending forever.
- recordUsage/modelIdOf live in usage.ts and are shared with defineRag, whose embeds now
  also count into ctx.metrics (RagContext.metrics), so RAG spend reaches the durable
  history. The duplicate EmbedSpan/EmbedTracer types are gone in favour of AiSpan/AiTracer.
- The binding path selects the gateway by LUNORA_AI_GATEWAY_ID alone; the account id is
  only needed for a bring-your-own provider's baseURL.
- No per-call slug metadata on top of an explicit gateway's own, which could exceed AI
  Gateway's 5-key limit and get the whole object rejected.
- createAi no longer throws without a binding, provider or proxy: it returns a facade whose
  calls throw one directed error (embeddings and ai.run included), so codegen always emits
  createAi and drops its aiStub.
- node rates ai as emulated through LUNORA_AI_PROXY_URL, like celld.
- Docs: unified-catalog providers are paid through Unified Billing on the run path; keys
  stored on the gateway apply only to gateway-path providers.
* **ai:** createAi({}) returns a throwing facade instead of throwing at construction.
Every ctx.ai app now bundles @ai-sdk/openai and @ai-sdk/anthropic.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* fix(cli): align ai doctor checks with the runtime

- ai-gateway-token-unused now fires whenever ctx.ai is used with LUNORA_AI_GATEWAY_TOKEN set:
  the Workers AI binding cannot send it, with or without a gateway id.
- The checks read top-level vars, env.<name>.vars and .dev.vars, so a proxy or gateway id
  set outside top-level vars no longer triggers a spurious finding.
- Binding inference runs once in runDoctor and feeds both the export and AI checks.
- WranglerConfig types the `ai` binding; the env var names live in one CLI module.
- `lunora ai gateway` reuses @lunora/config's applyModify (now exported from
  @lunora/config/cloudflare) and returns one failure shape from its resolvers.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* fix(studio): count cost-only ai calls and fold usage per model

- The history call count takes the largest series count per (function, model) pair and sums
  across pairs, so a call that reported only a cost is counted and two models' counts are
  never merged by max.
- One slice-based flow serves both the history and live halves.
- ai.embed spans (defineRag) show up in recent calls.
- formatUsd/formatTokens move to reports/metrics-format and use the renderer's locale.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* docs(platform-node): match the ai row to the emulated rating

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* fix(ai): refuse a proxy token over plain http

- LUNORA_AI_PROXY_TOKEN is never sent to a non-HTTPS LUNORA_AI_PROXY_URL off loopback; the
  proxy provider throws a directed error on use instead, as it does for an unparsable URL.
- `lunora ai gateway --dry-run` warns when the account id a real run needs is missing.
- doctor reads an unreadable .dev.vars as unset instead of aborting the run.
- The node `agents` note no longer claims `ai` is unsupported there.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* fix(ai): record stream usage that arrived before an upstream error

A stream that emitted its `finish` part and then errored lost that usage: the span failed
before recordUsage ran. The instrumented stream now settles once with its outcome and the
error, so usage is recorded first and the error is then rethrown to fail the span.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

### Features

* **ai:** AI Gateway model routing, per-function AI spend, and ctx.ai action-only ([#910](https://github.com/anolilab/lunora/issues/910)) ([f0e8623](https://github.com/anolilab/lunora/commit/f0e8623068b35d7c05bdb1b131761b95de768f9c))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.172
* **@lunora/bindings:** upgraded to 1.0.0-alpha.85
* **@lunora/client:** upgraded to 1.0.0-alpha.162
* **@lunora/react:** upgraded to 1.0.0-alpha.169
* **@lunora/platform:** upgraded to 1.0.0-alpha.44
* **@lunora/runtime:** upgraded to 1.0.0-alpha.164
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.100

## @lunora/studio [1.0.0-alpha.241](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.240...@lunora/studio@1.0.0-alpha.241) (2026-09-29)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.171
* **@lunora/bindings:** upgraded to 1.0.0-alpha.84
* **@lunora/client:** upgraded to 1.0.0-alpha.161
* **@lunora/react:** upgraded to 1.0.0-alpha.168
* **@lunora/platform:** upgraded to 1.0.0-alpha.43
* **@lunora/runtime:** upgraded to 1.0.0-alpha.163
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.99

## @lunora/studio [1.0.0-alpha.240](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.239...@lunora/studio@1.0.0-alpha.240) (2026-09-29)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.170
* **@lunora/bindings:** upgraded to 1.0.0-alpha.83
* **@lunora/client:** upgraded to 1.0.0-alpha.160
* **@lunora/react:** upgraded to 1.0.0-alpha.167
* **@lunora/runtime:** upgraded to 1.0.0-alpha.162
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.98

## @lunora/studio [1.0.0-alpha.239](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.238...@lunora/studio@1.0.0-alpha.239) (2026-09-29)

### Features

* **studio:** inline AI rewrite for the SQL console ([#508](https://github.com/anolilab/lunora/issues/508)) ([c50eebb](https://github.com/anolilab/lunora/commit/c50eebb04a768e3d6840b8274ee458360808bd0d))

## @lunora/studio [1.0.0-alpha.238](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.237...@lunora/studio@1.0.0-alpha.238) (2026-09-28)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.169
* **@lunora/bindings:** upgraded to 1.0.0-alpha.82
* **@lunora/client:** upgraded to 1.0.0-alpha.159
* **@lunora/react:** upgraded to 1.0.0-alpha.166
* **@lunora/platform:** upgraded to 1.0.0-alpha.42
* **@lunora/runtime:** upgraded to 1.0.0-alpha.161
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.97

## @lunora/studio [1.0.0-alpha.237](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.236...@lunora/studio@1.0.0-alpha.237) (2026-09-28)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.158
* **@lunora/react:** upgraded to 1.0.0-alpha.165

## @lunora/studio [1.0.0-alpha.236](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.235...@lunora/studio@1.0.0-alpha.236) (2026-09-27)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.168
* **@lunora/client:** upgraded to 1.0.0-alpha.157
* **@lunora/react:** upgraded to 1.0.0-alpha.164
* **@lunora/runtime:** upgraded to 1.0.0-alpha.160
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.96

## @lunora/studio [1.0.0-alpha.235](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.234...@lunora/studio@1.0.0-alpha.235) (2026-09-27)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.167
* **@lunora/bindings:** upgraded to 1.0.0-alpha.80
* **@lunora/client:** upgraded to 1.0.0-alpha.156
* **@lunora/errors:** upgraded to 1.0.0-alpha.46
* **@lunora/react:** upgraded to 1.0.0-alpha.163
* **@lunora/mail:** upgraded to 1.0.0-alpha.92
* **@lunora/notify:** upgraded to 1.0.0-alpha.68
* **@lunora/runtime:** upgraded to 1.0.0-alpha.159
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.95

## @lunora/studio [1.0.0-alpha.234](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.233...@lunora/studio@1.0.0-alpha.234) (2026-09-27)

### Code Refactoring

* **studio:** remove dead types, components and helpers ([#873](https://github.com/anolilab/lunora/issues/873)) ([8d06856](https://github.com/anolilab/lunora/commit/8d06856ff20a7e671df6d93ebd9ec4cfe64f6e66))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.166
* **@lunora/client:** upgraded to 1.0.0-alpha.155
* **@lunora/react:** upgraded to 1.0.0-alpha.162
* **@lunora/runtime:** upgraded to 1.0.0-alpha.158

## @lunora/studio [1.0.0-alpha.233](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.232...@lunora/studio@1.0.0-alpha.233) (2026-09-27)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.154
* **@lunora/react:** upgraded to 1.0.0-alpha.161

## @lunora/studio [1.0.0-alpha.232](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.231...@lunora/studio@1.0.0-alpha.232) (2026-09-27)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.153
* **@lunora/react:** upgraded to 1.0.0-alpha.160
* **@lunora/runtime:** upgraded to 1.0.0-alpha.157

## @lunora/studio [1.0.0-alpha.231](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.230...@lunora/studio@1.0.0-alpha.231) (2026-09-27)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.152
* **@lunora/react:** upgraded to 1.0.0-alpha.159

## @lunora/studio [1.0.0-alpha.230](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.229...@lunora/studio@1.0.0-alpha.230) (2026-09-27)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.151
* **@lunora/react:** upgraded to 1.0.0-alpha.158
* **@lunora/runtime:** upgraded to 1.0.0-alpha.156

## @lunora/studio [1.0.0-alpha.229](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.228...@lunora/studio@1.0.0-alpha.229) (2026-09-27)


### Dependencies

* **@lunora/react:** upgraded to 1.0.0-alpha.157

## @lunora/studio [1.0.0-alpha.228](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.227...@lunora/studio@1.0.0-alpha.228) (2026-09-27)

### Bug Fixes

* **studio:** guard more panels against results that outlive a selection change ([#862](https://github.com/anolilab/lunora/issues/862)) ([341c3a3](https://github.com/anolilab/lunora/commit/341c3a3a2dce28f6e4337e8f2aace8943c616e29))

## @lunora/studio [1.0.0-alpha.227](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.226...@lunora/studio@1.0.0-alpha.227) (2026-09-27)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.165
* **@lunora/bindings:** upgraded to 1.0.0-alpha.79
* **@lunora/client:** upgraded to 1.0.0-alpha.150
* **@lunora/errors:** upgraded to 1.0.0-alpha.45
* **@lunora/react:** upgraded to 1.0.0-alpha.156
* **@lunora/mail:** upgraded to 1.0.0-alpha.91
* **@lunora/notify:** upgraded to 1.0.0-alpha.67
* **@lunora/runtime:** upgraded to 1.0.0-alpha.155
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.94

## @lunora/studio [1.0.0-alpha.226](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.225...@lunora/studio@1.0.0-alpha.226) (2026-09-27)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.149
* **@lunora/react:** upgraded to 1.0.0-alpha.155

## @lunora/studio [1.0.0-alpha.225](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.224...@lunora/studio@1.0.0-alpha.225) (2026-09-27)

### Bug Fixes

* **studio:** guard panels against late results after a selection switch ([#858](https://github.com/anolilab/lunora/issues/858)) ([391765b](https://github.com/anolilab/lunora/commit/391765b5edff1dbfd9a71dfcc893fec26596f15f))


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.148
* **@lunora/react:** upgraded to 1.0.0-alpha.154
* **@lunora/runtime:** upgraded to 1.0.0-alpha.154

## @lunora/studio [1.0.0-alpha.224](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.223...@lunora/studio@1.0.0-alpha.224) (2026-09-26)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.147
* **@lunora/react:** upgraded to 1.0.0-alpha.153

## @lunora/studio [1.0.0-alpha.223](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.222...@lunora/studio@1.0.0-alpha.223) (2026-09-26)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.146
* **@lunora/react:** upgraded to 1.0.0-alpha.152

## @lunora/studio [1.0.0-alpha.222](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.221...@lunora/studio@1.0.0-alpha.222) (2026-09-26)

### ⚠ BREAKING CHANGES

* **studio:** DataBrowser and TableEditor take a canGenerateRows prop
(default false); `editable` alone no longer shows "Generate rows".
StudioFeaturesResult gains an optional `platform` field.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(studio): hold capability-gated pages until the host is known

The capability gate failed open while the studioFeatures payload was in
flight. The default flags carry no host, so a direct link to /pitr on a Node
worker mounted the lazy PITR panel and fired getPitrBookmark before the gate
could apply. useStudioFeatures now reports `settled`, and a tab with a
capability gate renders the route skeleton until the worker has answered (or
failed, which still means no capability gating).

The usage table and the capability table are now one TAB_GATES table in
app/tab-gates.tsx. gateTab returns hidden / pending / unavailable(reason) / ok,
and resolveNav applies it to the whole nav, which takes the inline loop out of
the shell. The nav tooltips come from one merged description map.

- Payload: `platform` is now `{ id, name, unsupported: string[] }`, the keys
  the target's matrix rates unsupported. This drops the level coercion and the
  mirrored level type. buildStudioFeatures takes the target and builds it.
- Reasons read "Mail delivery is not supported on Node." from a per-capability
  label, never a raw matrix key.
- storageRules is no longer capability-gated: it shows codegen metadata and
  asks the host for nothing.
- The studio's capability keys are a typed union, pinned against both shipped
  matrices by a test (@lunora/platform is a new devDependency).
- The studio docs describe the capability gate next to the usage-flag gate.
* **studio:** StudioFeaturesResult.platform is `{ id, name, unsupported }`
instead of a per-feature level map.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(studio): drop a superseded studio features answer

A client swap re-runs the features effect, and the earlier fetch could still
land afterwards and overwrite the newer host's capabilities. The effect now
aborts its own run on cleanup and only applies an answer that is still current.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(studio): drop the previous worker's features on a client swap

The features hook kept the last client's answer until the new client's
arrived, so tabs, routes and the command palette were gated on the wrong
host in between. The stored answer is now keyed on the client that gave it,
and a different client reads as unsettled at once.

The PITR panel also disables preview, restore and undo once the host answers
PITR_UNAVAILABLE (local Wrangler keeps no bookmarks), and stops polling for a
bookmark it will never get, instead of leaving controls that can only fail.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* test(studio): assert the disabled PITR controls without a cast

Read the disabled state through the attribute, so the test typechecks under
the studio test tsconfig without an element cast.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(studio): keep the PITR panel on the current host's answer

A bookmark read started against the previous client could land after the
new client's and overwrite the panel's bookmark and availability, re-enabling
controls the current host refuses. The mount read now aborts when the client
or shard changes and drops its answer.

A restore that answers PITR_UNAVAILABLE now disables the controls too:
restore support is checked on its own, so a host can serve bookmarks and
still refuse to arm one.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

### Features

* **studio:** gate pages on the worker's host capabilities ([#851](https://github.com/anolilab/lunora/issues/851)) ([52b9e70](https://github.com/anolilab/lunora/commit/52b9e70969577c197d2d27f207a77f5d96924131))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.164
* **@lunora/bindings:** upgraded to 1.0.0-alpha.78
* **@lunora/client:** upgraded to 1.0.0-alpha.145
* **@lunora/react:** upgraded to 1.0.0-alpha.151
* **@lunora/platform:** upgraded to 1.0.0-alpha.41
* **@lunora/runtime:** upgraded to 1.0.0-alpha.153
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.92

## @lunora/studio [1.0.0-alpha.221](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.220...@lunora/studio@1.0.0-alpha.221) (2026-09-26)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.144
* **@lunora/react:** upgraded to 1.0.0-alpha.150

## @lunora/studio [1.0.0-alpha.220](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.219...@lunora/studio@1.0.0-alpha.220) (2026-09-26)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.143
* **@lunora/react:** upgraded to 1.0.0-alpha.149
* **@lunora/mail:** upgraded to 1.0.0-alpha.90
* **@lunora/runtime:** upgraded to 1.0.0-alpha.152

## @lunora/studio [1.0.0-alpha.219](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.218...@lunora/studio@1.0.0-alpha.219) (2026-09-26)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.142
* **@lunora/react:** upgraded to 1.0.0-alpha.148

## @lunora/studio [1.0.0-alpha.218](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.217...@lunora/studio@1.0.0-alpha.218) (2026-09-26)

### Bug Fixes

* **studio:** bigint filter data loss, cross-shard commits, and panel defects ([#844](https://github.com/anolilab/lunora/issues/844)) ([41585c7](https://github.com/anolilab/lunora/commit/41585c7142c20932f2aefbb0fbc84fc52f7e7db8))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.163
* **@lunora/bindings:** upgraded to 1.0.0-alpha.77
* **@lunora/client:** upgraded to 1.0.0-alpha.141
* **@lunora/errors:** upgraded to 1.0.0-alpha.44
* **@lunora/react:** upgraded to 1.0.0-alpha.147
* **@lunora/mail:** upgraded to 1.0.0-alpha.89
* **@lunora/notify:** upgraded to 1.0.0-alpha.66
* **@lunora/runtime:** upgraded to 1.0.0-alpha.151
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.91

## @lunora/studio [1.0.0-alpha.217](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.216...@lunora/studio@1.0.0-alpha.217) (2026-09-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.161
* **@lunora/bindings:** upgraded to 1.0.0-alpha.76
* **@lunora/client:** upgraded to 1.0.0-alpha.139
* **@lunora/errors:** upgraded to 1.0.0-alpha.43
* **@lunora/react:** upgraded to 1.0.0-alpha.146
* **@lunora/mail:** upgraded to 1.0.0-alpha.88
* **@lunora/notify:** upgraded to 1.0.0-alpha.65
* **@lunora/runtime:** upgraded to 1.0.0-alpha.149
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.89

## @lunora/studio [1.0.0-alpha.216](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.215...@lunora/studio@1.0.0-alpha.216) (2026-09-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.160
* **@lunora/bindings:** upgraded to 1.0.0-alpha.75
* **@lunora/client:** upgraded to 1.0.0-alpha.138
* **@lunora/errors:** upgraded to 1.0.0-alpha.42
* **@lunora/react:** upgraded to 1.0.0-alpha.145
* **@lunora/mail:** upgraded to 1.0.0-alpha.87
* **@lunora/notify:** upgraded to 1.0.0-alpha.64
* **@lunora/runtime:** upgraded to 1.0.0-alpha.148
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.88

## @lunora/studio [1.0.0-alpha.215](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.214...@lunora/studio@1.0.0-alpha.215) (2026-09-26)


### Dependencies

* **@lunora/react:** upgraded to 1.0.0-alpha.144

## @lunora/studio [1.0.0-alpha.214](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.213...@lunora/studio@1.0.0-alpha.214) (2026-09-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.159
* **@lunora/client:** upgraded to 1.0.0-alpha.137
* **@lunora/react:** upgraded to 1.0.0-alpha.143
* **@lunora/runtime:** upgraded to 1.0.0-alpha.147

## @lunora/studio [1.0.0-alpha.213](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.212...@lunora/studio@1.0.0-alpha.213) (2026-09-25)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.158
* **@lunora/bindings:** upgraded to 1.0.0-alpha.74
* **@lunora/client:** upgraded to 1.0.0-alpha.136
* **@lunora/react:** upgraded to 1.0.0-alpha.142
* **@lunora/runtime:** upgraded to 1.0.0-alpha.146
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.87

## @lunora/studio [1.0.0-alpha.212](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.211...@lunora/studio@1.0.0-alpha.212) (2026-09-25)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.157
* **@lunora/client:** upgraded to 1.0.0-alpha.135
* **@lunora/react:** upgraded to 1.0.0-alpha.141
* **@lunora/runtime:** upgraded to 1.0.0-alpha.145
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.86

## @lunora/studio [1.0.0-alpha.211](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.210...@lunora/studio@1.0.0-alpha.211) (2026-09-25)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.156
* **@lunora/bindings:** upgraded to 1.0.0-alpha.73
* **@lunora/client:** upgraded to 1.0.0-alpha.134
* **@lunora/react:** upgraded to 1.0.0-alpha.140
* **@lunora/runtime:** upgraded to 1.0.0-alpha.144
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.85

## @lunora/studio [1.0.0-alpha.210](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.209...@lunora/studio@1.0.0-alpha.210) (2026-09-25)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.155
* **@lunora/client:** upgraded to 1.0.0-alpha.133
* **@lunora/react:** upgraded to 1.0.0-alpha.139
* **@lunora/runtime:** upgraded to 1.0.0-alpha.143
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.84

## @lunora/studio [1.0.0-alpha.209](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.208...@lunora/studio@1.0.0-alpha.209) (2026-09-25)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.154
* **@lunora/bindings:** upgraded to 1.0.0-alpha.72
* **@lunora/client:** upgraded to 1.0.0-alpha.132
* **@lunora/react:** upgraded to 1.0.0-alpha.138
* **@lunora/runtime:** upgraded to 1.0.0-alpha.142
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.83

## @lunora/studio [1.0.0-alpha.208](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.207...@lunora/studio@1.0.0-alpha.208) (2026-09-25)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.153
* **@lunora/bindings:** upgraded to 1.0.0-alpha.71
* **@lunora/client:** upgraded to 1.0.0-alpha.131
* **@lunora/react:** upgraded to 1.0.0-alpha.137
* **@lunora/runtime:** upgraded to 1.0.0-alpha.141
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.82

## @lunora/studio [1.0.0-alpha.207](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.206...@lunora/studio@1.0.0-alpha.207) (2026-09-25)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.152
* **@lunora/client:** upgraded to 1.0.0-alpha.130
* **@lunora/react:** upgraded to 1.0.0-alpha.136
* **@lunora/runtime:** upgraded to 1.0.0-alpha.140
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.81

## @lunora/studio [1.0.0-alpha.206](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.205...@lunora/studio@1.0.0-alpha.206) (2026-09-25)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.151
* **@lunora/bindings:** upgraded to 1.0.0-alpha.69
* **@lunora/client:** upgraded to 1.0.0-alpha.129
* **@lunora/react:** upgraded to 1.0.0-alpha.135
* **@lunora/runtime:** upgraded to 1.0.0-alpha.139
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.80

## @lunora/studio [1.0.0-alpha.205](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.204...@lunora/studio@1.0.0-alpha.205) (2026-09-24)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.150
* **@lunora/bindings:** upgraded to 1.0.0-alpha.68
* **@lunora/client:** upgraded to 1.0.0-alpha.128
* **@lunora/errors:** upgraded to 1.0.0-alpha.41
* **@lunora/react:** upgraded to 1.0.0-alpha.134
* **@lunora/mail:** upgraded to 1.0.0-alpha.86
* **@lunora/notify:** upgraded to 1.0.0-alpha.63
* **@lunora/runtime:** upgraded to 1.0.0-alpha.138
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.79

## @lunora/studio [1.0.0-alpha.204](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.203...@lunora/studio@1.0.0-alpha.204) (2026-09-24)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.149
* **@lunora/client:** upgraded to 1.0.0-alpha.127
* **@lunora/react:** upgraded to 1.0.0-alpha.133
* **@lunora/runtime:** upgraded to 1.0.0-alpha.137

## @lunora/studio [1.0.0-alpha.203](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.202...@lunora/studio@1.0.0-alpha.203) (2026-09-24)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.148
* **@lunora/bindings:** upgraded to 1.0.0-alpha.67
* **@lunora/client:** upgraded to 1.0.0-alpha.126
* **@lunora/errors:** upgraded to 1.0.0-alpha.40
* **@lunora/react:** upgraded to 1.0.0-alpha.132
* **@lunora/mail:** upgraded to 1.0.0-alpha.85
* **@lunora/notify:** upgraded to 1.0.0-alpha.62
* **@lunora/runtime:** upgraded to 1.0.0-alpha.136
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.78

## @lunora/studio [1.0.0-alpha.202](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.201...@lunora/studio@1.0.0-alpha.202) (2026-09-23)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.125
* **@lunora/react:** upgraded to 1.0.0-alpha.131

## @lunora/studio [1.0.0-alpha.201](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.200...@lunora/studio@1.0.0-alpha.201) (2026-09-23)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.146
* **@lunora/bindings:** upgraded to 1.0.0-alpha.66
* **@lunora/client:** upgraded to 1.0.0-alpha.124
* **@lunora/react:** upgraded to 1.0.0-alpha.130
* **@lunora/runtime:** upgraded to 1.0.0-alpha.135
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.77

## @lunora/studio [1.0.0-alpha.200](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.199...@lunora/studio@1.0.0-alpha.200) (2026-09-23)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.123
* **@lunora/react:** upgraded to 1.0.0-alpha.129
* **@lunora/runtime:** upgraded to 1.0.0-alpha.134

## @lunora/studio [1.0.0-alpha.199](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.198...@lunora/studio@1.0.0-alpha.199) (2026-09-23)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.122
* **@lunora/react:** upgraded to 1.0.0-alpha.128

## @lunora/studio [1.0.0-alpha.198](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.197...@lunora/studio@1.0.0-alpha.198) (2026-09-23)

### Bug Fixes

* **runtime:** restore the documented admin exemption on the WS upgrade, and 404 an unknown storage bucket ([#779](https://github.com/anolilab/lunora/issues/779)) ([b354595](https://github.com/anolilab/lunora/commit/b35459560b5606db18571fc9e9c822cbbdfe1eb8))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.145
* **@lunora/client:** upgraded to 1.0.0-alpha.121
* **@lunora/react:** upgraded to 1.0.0-alpha.127
* **@lunora/runtime:** upgraded to 1.0.0-alpha.133

## @lunora/studio [1.0.0-alpha.197](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.196...@lunora/studio@1.0.0-alpha.197) (2026-09-23)

### ⚠ BREAKING CHANGES

* **do:** `__lunora_admin__:deleteRows` and `__lunora_admin__:clearTable`
remove rows physically on a `.softDelete()` table instead of tombstoning them.

The suite missed this because the bulk harness' schema declared no
`softDeleteMode`, so the tombstone branch was never reached. It now carries a
`.softDelete()` table alongside the plain one, and the drain helper reports the
batch count — a spinning drain and a capped one report the same outcome, so the
round-trip count is what separates converged from spun.


Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

Co-authored-by: Claude Opus 5 <noreply@anthropic.com>

### Bug Fixes

* **do:** make the admin bulk delete converge on a soft-delete table ([#782](https://github.com/anolilab/lunora/issues/782)) ([d1fcf5f](https://github.com/anolilab/lunora/commit/d1fcf5f38677945df25d001fbb3f1a8081b0b8e5))


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.120
* **@lunora/react:** upgraded to 1.0.0-alpha.126

## @lunora/studio [1.0.0-alpha.196](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.195...@lunora/studio@1.0.0-alpha.196) (2026-09-23)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.144
* **@lunora/bindings:** upgraded to 1.0.0-alpha.65
* **@lunora/client:** upgraded to 1.0.0-alpha.119
* **@lunora/react:** upgraded to 1.0.0-alpha.125
* **@lunora/runtime:** upgraded to 1.0.0-alpha.132
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.76

## @lunora/studio [1.0.0-alpha.195](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.194...@lunora/studio@1.0.0-alpha.195) (2026-09-22)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.143
* **@lunora/client:** upgraded to 1.0.0-alpha.117
* **@lunora/react:** upgraded to 1.0.0-alpha.123
* **@lunora/runtime:** upgraded to 1.0.0-alpha.130
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.75

## @lunora/studio [1.0.0-alpha.194](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.193...@lunora/studio@1.0.0-alpha.194) (2026-09-22)


### Dependencies

* **@lunora/react:** upgraded to 1.0.0-alpha.122

## @lunora/studio [1.0.0-alpha.193](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.192...@lunora/studio@1.0.0-alpha.193) (2026-09-22)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.116
* **@lunora/react:** upgraded to 1.0.0-alpha.121
* **@lunora/runtime:** upgraded to 1.0.0-alpha.129

## @lunora/studio [1.0.0-alpha.192](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.191...@lunora/studio@1.0.0-alpha.192) (2026-09-22)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.115
* **@lunora/react:** upgraded to 1.0.0-alpha.120

## @lunora/studio [1.0.0-alpha.191](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.190...@lunora/studio@1.0.0-alpha.191) (2026-09-21)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.142
* **@lunora/client:** upgraded to 1.0.0-alpha.114
* **@lunora/react:** upgraded to 1.0.0-alpha.119
* **@lunora/runtime:** upgraded to 1.0.0-alpha.128

## @lunora/studio [1.0.0-alpha.190](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.189...@lunora/studio@1.0.0-alpha.190) (2026-09-21)

### Features

* **client:** poll live queries over HTTP when the socket will not open ([#760](https://github.com/anolilab/lunora/issues/760)) ([69c1469](https://github.com/anolilab/lunora/commit/69c1469e2e0aee906556f7743e84b42057d628d0))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.141
* **@lunora/client:** upgraded to 1.0.0-alpha.113
* **@lunora/react:** upgraded to 1.0.0-alpha.118
* **@lunora/runtime:** upgraded to 1.0.0-alpha.127
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.74

## @lunora/studio [1.0.0-alpha.189](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.188...@lunora/studio@1.0.0-alpha.189) (2026-09-19)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.140
* **@lunora/client:** upgraded to 1.0.0-alpha.112
* **@lunora/react:** upgraded to 1.0.0-alpha.117

## @lunora/studio [1.0.0-alpha.188](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.187...@lunora/studio@1.0.0-alpha.188) (2026-09-19)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.139
* **@lunora/client:** upgraded to 1.0.0-alpha.111
* **@lunora/react:** upgraded to 1.0.0-alpha.116
* **@lunora/runtime:** upgraded to 1.0.0-alpha.126
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.73

## @lunora/studio [1.0.0-alpha.187](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.186...@lunora/studio@1.0.0-alpha.187) (2026-09-13)

### ⚠ BREAKING CHANGES

* `createVectorSyncHook` no longer compensates a partial
fan-out with deletes — a partially applied write is left partial.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

* fix(studio): make the SQL export replayable

The data browser's `.sql` export targeted the grid's DISPLAY columns. A shard
table physically holds `(id, _creationTime, __doc__)` and the browser lifts
every `__doc__` field to a top-level column, so the dump named columns that do
not exist: replaying `notes.sql` answers `table notes has no column named
authorId`, and had SQLite accepted it the rows would have carried no `__doc__`
at all, which every read path fails on.

`toSql` now takes the page's `sqlColumns` — already reported alongside
`columns` for exactly this reason — and, when the table carries a `__doc__`,
targets the physical columns and re-assembles the blob from the lifted fields.
The SQL console keeps the literal column-for-column dump: its grid is an
arbitrary query's result set with no table behind it.

Proved end to end rather than on the statement text: the new suite writes rows
through `ctx.db`, exports the page, replays the dump into a fresh database and
reads a row back through `readTablePage` — the call the browser itself makes.
It fails on the old emitter at the replay, not at an assertion.

Still lossy in the way the CSV and JSON exports already are: a bigint field
re-assembles as its decimal string and a `v.bytes()` field as the
`<bytes: n B>` placeholder, because the grid holds the decoded value rather
than the sort-key projection the writer stores beside it.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

* chore(do): record deferAfterCommit in the api snapshot

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

### Bug Fixes

* two write-path defects — post-commit hooks and the SQL export ([#753](https://github.com/anolilab/lunora/issues/753)) ([4c2bb4a](https://github.com/anolilab/lunora/commit/4c2bb4af0b24cc988b6651f97001745799982f72))


### Dependencies

* **@lunora/bindings:** upgraded to 1.0.0-alpha.64
* **@lunora/client:** upgraded to 1.0.0-alpha.110
* **@lunora/react:** upgraded to 1.0.0-alpha.115
* **@lunora/runtime:** upgraded to 1.0.0-alpha.125

## @lunora/studio [1.0.0-alpha.186](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.185...@lunora/studio@1.0.0-alpha.186) (2026-09-13)

### Bug Fixes

* **codegen:** record table modifiers in the drift snapshot ([#751](https://github.com/anolilab/lunora/issues/751)) ([b8e9212](https://github.com/anolilab/lunora/commit/b8e92129ef721619405e1f4df274932fc28635a5))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.138
* **@lunora/bindings:** upgraded to 1.0.0-alpha.63
* **@lunora/client:** upgraded to 1.0.0-alpha.109
* **@lunora/errors:** upgraded to 1.0.0-alpha.39
* **@lunora/react:** upgraded to 1.0.0-alpha.114
* **@lunora/mail:** upgraded to 1.0.0-alpha.84
* **@lunora/notify:** upgraded to 1.0.0-alpha.60
* **@lunora/runtime:** upgraded to 1.0.0-alpha.124

## @lunora/studio [1.0.0-alpha.185](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.184...@lunora/studio@1.0.0-alpha.185) (2026-09-13)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.137
* **@lunora/bindings:** upgraded to 1.0.0-alpha.62
* **@lunora/client:** upgraded to 1.0.0-alpha.108
* **@lunora/errors:** upgraded to 1.0.0-alpha.38
* **@lunora/react:** upgraded to 1.0.0-alpha.113
* **@lunora/mail:** upgraded to 1.0.0-alpha.83
* **@lunora/notify:** upgraded to 1.0.0-alpha.59
* **@lunora/runtime:** upgraded to 1.0.0-alpha.123

## @lunora/studio [1.0.0-alpha.184](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.183...@lunora/studio@1.0.0-alpha.184) (2026-09-13)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.136
* **@lunora/bindings:** upgraded to 1.0.0-alpha.61
* **@lunora/client:** upgraded to 1.0.0-alpha.107
* **@lunora/errors:** upgraded to 1.0.0-alpha.37
* **@lunora/react:** upgraded to 1.0.0-alpha.112
* **@lunora/mail:** upgraded to 1.0.0-alpha.82
* **@lunora/notify:** upgraded to 1.0.0-alpha.58
* **@lunora/runtime:** upgraded to 1.0.0-alpha.122

## @lunora/studio [1.0.0-alpha.183](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.182...@lunora/studio@1.0.0-alpha.183) (2026-09-12)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.135
* **@lunora/client:** upgraded to 1.0.0-alpha.106
* **@lunora/react:** upgraded to 1.0.0-alpha.111
* **@lunora/runtime:** upgraded to 1.0.0-alpha.121

## @lunora/studio [1.0.0-alpha.182](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.181...@lunora/studio@1.0.0-alpha.182) (2026-09-12)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.134
* **@lunora/bindings:** upgraded to 1.0.0-alpha.60
* **@lunora/client:** upgraded to 1.0.0-alpha.105
* **@lunora/react:** upgraded to 1.0.0-alpha.110
* **@lunora/mail:** upgraded to 1.0.0-alpha.81
* **@lunora/runtime:** upgraded to 1.0.0-alpha.120

## @lunora/studio [1.0.0-alpha.181](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.180...@lunora/studio@1.0.0-alpha.181) (2026-09-12)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.133

## @lunora/studio [1.0.0-alpha.180](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.179...@lunora/studio@1.0.0-alpha.180) (2026-09-12)

### ⚠ BREAKING CHANGES

* **studio,do:** `TablePage` now carries `sqlColumns`, the table's physical
column names. A caller feeding columns to anything SQL-shaped wants that list,
not `columns`.


Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

Co-authored-by: Claude Opus 5 <noreply@anthropic.com>
* **studio,codegen:** `ColumnMeta` (`@lunora/shard-engine`, mirrored in `@lunora/studio`) gains
an optional `onDelete`, and the generated shard's `tableColumns` signature widens with it.
Regenerate with `lunora codegen`.


Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

Co-authored-by: Claude Opus 5 <noreply@anthropic.com>

### Bug Fixes

* **studio,codegen:** confirm only what a delete measured ([#728](https://github.com/anolilab/lunora/issues/728)) ([da7be59](https://github.com/anolilab/lunora/commit/da7be59f282403363115b82ae0937c18fb84034d))
* **studio,do:** make SQL surfaces report what the DB holds ([#729](https://github.com/anolilab/lunora/issues/729)) ([b756d58](https://github.com/anolilab/lunora/commit/b756d58859dce16ad1fd2d7050e6f97bb437cbfc))
* **studio,do:** probe the real path, guard a blank search ([#726](https://github.com/anolilab/lunora/issues/726)) ([ebeeba9](https://github.com/anolilab/lunora/commit/ebeeba9f8eff51b74d7b10d4246a54d92a315795))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.132
* **@lunora/bindings:** upgraded to 1.0.0-alpha.59
* **@lunora/client:** upgraded to 1.0.0-alpha.104
* **@lunora/react:** upgraded to 1.0.0-alpha.109
* **@lunora/runtime:** upgraded to 1.0.0-alpha.119

## @lunora/studio [1.0.0-alpha.179](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.178...@lunora/studio@1.0.0-alpha.179) (2026-09-12)


### Dependencies

* **@lunora/react:** upgraded to 1.0.0-alpha.108

## @lunora/studio [1.0.0-alpha.178](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.177...@lunora/studio@1.0.0-alpha.178) (2026-09-12)

### Documentation

* align package docs with the shipped api ([#706](https://github.com/anolilab/lunora/issues/706)) ([40c24b7](https://github.com/anolilab/lunora/commit/40c24b7218d1326ced4d73c8961c6e339d89f562))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.130
* **@lunora/client:** upgraded to 1.0.0-alpha.102
* **@lunora/react:** upgraded to 1.0.0-alpha.107
* **@lunora/notify:** upgraded to 1.0.0-alpha.57
* **@lunora/runtime:** upgraded to 1.0.0-alpha.117

## @lunora/studio [1.0.0-alpha.177](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.176...@lunora/studio@1.0.0-alpha.177) (2026-09-12)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.128
* **@lunora/bindings:** upgraded to 1.0.0-alpha.57
* **@lunora/client:** upgraded to 1.0.0-alpha.101
* **@lunora/errors:** upgraded to 1.0.0-alpha.36
* **@lunora/react:** upgraded to 1.0.0-alpha.106
* **@lunora/mail:** upgraded to 1.0.0-alpha.80
* **@lunora/notify:** upgraded to 1.0.0-alpha.55
* **@lunora/runtime:** upgraded to 1.0.0-alpha.116

## @lunora/studio [1.0.0-alpha.176](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.175...@lunora/studio@1.0.0-alpha.176) (2026-09-12)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.127
* **@lunora/client:** upgraded to 1.0.0-alpha.100
* **@lunora/react:** upgraded to 1.0.0-alpha.105
* **@lunora/mail:** upgraded to 1.0.0-alpha.79
* **@lunora/notify:** upgraded to 1.0.0-alpha.54
* **@lunora/runtime:** upgraded to 1.0.0-alpha.115

## @lunora/studio [1.0.0-alpha.175](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.174...@lunora/studio@1.0.0-alpha.175) (2026-09-11)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.126
* **@lunora/client:** upgraded to 1.0.0-alpha.99
* **@lunora/react:** upgraded to 1.0.0-alpha.104
* **@lunora/mail:** upgraded to 1.0.0-alpha.78
* **@lunora/notify:** upgraded to 1.0.0-alpha.53
* **@lunora/runtime:** upgraded to 1.0.0-alpha.114

## @lunora/studio [1.0.0-alpha.174](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.173...@lunora/studio@1.0.0-alpha.174) (2026-09-11)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.125
* **@lunora/client:** upgraded to 1.0.0-alpha.98
* **@lunora/react:** upgraded to 1.0.0-alpha.103
* **@lunora/mail:** upgraded to 1.0.0-alpha.77
* **@lunora/notify:** upgraded to 1.0.0-alpha.52
* **@lunora/runtime:** upgraded to 1.0.0-alpha.113

## @lunora/studio [1.0.0-alpha.173](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.172...@lunora/studio@1.0.0-alpha.173) (2026-09-10)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.124
* **@lunora/bindings:** upgraded to 1.0.0-alpha.56
* **@lunora/client:** upgraded to 1.0.0-alpha.97
* **@lunora/react:** upgraded to 1.0.0-alpha.102
* **@lunora/mail:** upgraded to 1.0.0-alpha.76
* **@lunora/notify:** upgraded to 1.0.0-alpha.51
* **@lunora/runtime:** upgraded to 1.0.0-alpha.112

## @lunora/studio [1.0.0-alpha.172](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.171...@lunora/studio@1.0.0-alpha.172) (2026-09-10)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.123
* **@lunora/client:** upgraded to 1.0.0-alpha.96
* **@lunora/react:** upgraded to 1.0.0-alpha.101
* **@lunora/mail:** upgraded to 1.0.0-alpha.75
* **@lunora/notify:** upgraded to 1.0.0-alpha.50
* **@lunora/runtime:** upgraded to 1.0.0-alpha.111

## @lunora/studio [1.0.0-alpha.171](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.170...@lunora/studio@1.0.0-alpha.171) (2026-09-08)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.122
* **@lunora/client:** upgraded to 1.0.0-alpha.95
* **@lunora/react:** upgraded to 1.0.0-alpha.100
* **@lunora/mail:** upgraded to 1.0.0-alpha.74
* **@lunora/notify:** upgraded to 1.0.0-alpha.49
* **@lunora/runtime:** upgraded to 1.0.0-alpha.110

## @lunora/studio [1.0.0-alpha.170](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.169...@lunora/studio@1.0.0-alpha.170) (2026-09-08)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.121
* **@lunora/client:** upgraded to 1.0.0-alpha.94
* **@lunora/react:** upgraded to 1.0.0-alpha.99
* **@lunora/mail:** upgraded to 1.0.0-alpha.73
* **@lunora/notify:** upgraded to 1.0.0-alpha.48
* **@lunora/runtime:** upgraded to 1.0.0-alpha.109

## @lunora/studio [1.0.0-alpha.169](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.168...@lunora/studio@1.0.0-alpha.169) (2026-09-08)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.120
* **@lunora/client:** upgraded to 1.0.0-alpha.93
* **@lunora/react:** upgraded to 1.0.0-alpha.98
* **@lunora/mail:** upgraded to 1.0.0-alpha.72
* **@lunora/notify:** upgraded to 1.0.0-alpha.47
* **@lunora/runtime:** upgraded to 1.0.0-alpha.108

## @lunora/studio [1.0.0-alpha.168](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.167...@lunora/studio@1.0.0-alpha.168) (2026-09-08)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.119
* **@lunora/bindings:** upgraded to 1.0.0-alpha.55
* **@lunora/client:** upgraded to 1.0.0-alpha.92
* **@lunora/react:** upgraded to 1.0.0-alpha.97
* **@lunora/mail:** upgraded to 1.0.0-alpha.71
* **@lunora/notify:** upgraded to 1.0.0-alpha.46
* **@lunora/runtime:** upgraded to 1.0.0-alpha.107

## @lunora/studio [1.0.0-alpha.167](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.166...@lunora/studio@1.0.0-alpha.167) (2026-09-08)

### Code Refactoring

* **studio:** port the data browser grid to TanStack Table v9 ([#660](https://github.com/anolilab/lunora/issues/660)) ([95caae0](https://github.com/anolilab/lunora/commit/95caae06f049aab7d3efc8cab276b03da9bdb2ba))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.118
* **@lunora/client:** upgraded to 1.0.0-alpha.91
* **@lunora/react:** upgraded to 1.0.0-alpha.96
* **@lunora/mail:** upgraded to 1.0.0-alpha.70
* **@lunora/notify:** upgraded to 1.0.0-alpha.45
* **@lunora/runtime:** upgraded to 1.0.0-alpha.106

## @lunora/studio [1.0.0-alpha.166](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.165...@lunora/studio@1.0.0-alpha.166) (2026-09-08)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.117
* **@lunora/client:** upgraded to 1.0.0-alpha.90
* **@lunora/react:** upgraded to 1.0.0-alpha.95
* **@lunora/mail:** upgraded to 1.0.0-alpha.69
* **@lunora/notify:** upgraded to 1.0.0-alpha.44
* **@lunora/runtime:** upgraded to 1.0.0-alpha.105

## @lunora/studio [1.0.0-alpha.165](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.164...@lunora/studio@1.0.0-alpha.165) (2026-09-07)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.116
* **@lunora/client:** upgraded to 1.0.0-alpha.89
* **@lunora/react:** upgraded to 1.0.0-alpha.94
* **@lunora/mail:** upgraded to 1.0.0-alpha.68
* **@lunora/notify:** upgraded to 1.0.0-alpha.43
* **@lunora/runtime:** upgraded to 1.0.0-alpha.104

## @lunora/studio [1.0.0-alpha.164](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.163...@lunora/studio@1.0.0-alpha.164) (2026-09-07)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.88
* **@lunora/react:** upgraded to 1.0.0-alpha.93
* **@lunora/runtime:** upgraded to 1.0.0-alpha.103

## @lunora/studio [1.0.0-alpha.163](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.162...@lunora/studio@1.0.0-alpha.163) (2026-09-07)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.115
* **@lunora/bindings:** upgraded to 1.0.0-alpha.54
* **@lunora/client:** upgraded to 1.0.0-alpha.87
* **@lunora/errors:** upgraded to 1.0.0-alpha.35
* **@lunora/react:** upgraded to 1.0.0-alpha.92
* **@lunora/mail:** upgraded to 1.0.0-alpha.67
* **@lunora/notify:** upgraded to 1.0.0-alpha.42
* **@lunora/runtime:** upgraded to 1.0.0-alpha.102

## @lunora/studio [1.0.0-alpha.162](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.161...@lunora/studio@1.0.0-alpha.162) (2026-09-07)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.86
* **@lunora/react:** upgraded to 1.0.0-alpha.91
* **@lunora/runtime:** upgraded to 1.0.0-alpha.101

## @lunora/studio [1.0.0-alpha.161](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.160...@lunora/studio@1.0.0-alpha.161) (2026-09-06)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.85
* **@lunora/react:** upgraded to 1.0.0-alpha.90
* **@lunora/runtime:** upgraded to 1.0.0-alpha.100

## @lunora/studio [1.0.0-alpha.160](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.159...@lunora/studio@1.0.0-alpha.160) (2026-09-06)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.114
* **@lunora/react:** upgraded to 1.0.0-alpha.89

## @lunora/studio [1.0.0-alpha.159](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.158...@lunora/studio@1.0.0-alpha.159) (2026-09-06)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.113
* **@lunora/client:** upgraded to 1.0.0-alpha.83
* **@lunora/react:** upgraded to 1.0.0-alpha.88
* **@lunora/runtime:** upgraded to 1.0.0-alpha.98

## @lunora/studio [1.0.0-alpha.158](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.157...@lunora/studio@1.0.0-alpha.158) (2026-09-06)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.112
* **@lunora/bindings:** upgraded to 1.0.0-alpha.52
* **@lunora/client:** upgraded to 1.0.0-alpha.82
* **@lunora/errors:** upgraded to 1.0.0-alpha.33
* **@lunora/react:** upgraded to 1.0.0-alpha.87
* **@lunora/mail:** upgraded to 1.0.0-alpha.65
* **@lunora/notify:** upgraded to 1.0.0-alpha.40
* **@lunora/runtime:** upgraded to 1.0.0-alpha.97

## @lunora/studio [1.0.0-alpha.157](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.156...@lunora/studio@1.0.0-alpha.157) (2026-09-05)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.111
* **@lunora/bindings:** upgraded to 1.0.0-alpha.51
* **@lunora/client:** upgraded to 1.0.0-alpha.81
* **@lunora/react:** upgraded to 1.0.0-alpha.86
* **@lunora/runtime:** upgraded to 1.0.0-alpha.96

## @lunora/studio [1.0.0-alpha.156](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.155...@lunora/studio@1.0.0-alpha.156) (2026-09-05)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.80
* **@lunora/react:** upgraded to 1.0.0-alpha.85
* **@lunora/runtime:** upgraded to 1.0.0-alpha.95

## @lunora/studio [1.0.0-alpha.155](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.154...@lunora/studio@1.0.0-alpha.155) (2026-09-05)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.110
* **@lunora/bindings:** upgraded to 1.0.0-alpha.50
* **@lunora/client:** upgraded to 1.0.0-alpha.79
* **@lunora/errors:** upgraded to 1.0.0-alpha.32
* **@lunora/react:** upgraded to 1.0.0-alpha.84
* **@lunora/mail:** upgraded to 1.0.0-alpha.64
* **@lunora/notify:** upgraded to 1.0.0-alpha.39
* **@lunora/runtime:** upgraded to 1.0.0-alpha.94

## @lunora/studio [1.0.0-alpha.154](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.153...@lunora/studio@1.0.0-alpha.154) (2026-09-05)

### Features

* **auth:** put sign-up invitations on the admin plane and in the studio ([#598](https://github.com/anolilab/lunora/issues/598)) ([4e5a38c](https://github.com/anolilab/lunora/commit/4e5a38cb48e5122c682c96dc1bc1c889d1604603)), closes [#602](https://github.com/anolilab/lunora/issues/602)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.78
* **@lunora/react:** upgraded to 1.0.0-alpha.83
* **@lunora/runtime:** upgraded to 1.0.0-alpha.93

## @lunora/studio [1.0.0-alpha.153](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.152...@lunora/studio@1.0.0-alpha.153) (2026-09-04)


### Dependencies

* **@lunora/bindings:** upgraded to 1.0.0-alpha.49
* **@lunora/client:** upgraded to 1.0.0-alpha.76
* **@lunora/react:** upgraded to 1.0.0-alpha.82
* **@lunora/mail:** upgraded to 1.0.0-alpha.63
* **@lunora/notify:** upgraded to 1.0.0-alpha.38
* **@lunora/runtime:** upgraded to 1.0.0-alpha.92

## @lunora/studio [1.0.0-alpha.152](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.151...@lunora/studio@1.0.0-alpha.152) (2026-09-04)


### Dependencies

* **@lunora/react:** upgraded to 1.0.0-alpha.81

## @lunora/studio [1.0.0-alpha.151](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.150...@lunora/studio@1.0.0-alpha.151) (2026-09-04)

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

* **@lunora/advisor:** upgraded to 1.0.0-alpha.109
* **@lunora/bindings:** upgraded to 1.0.0-alpha.48
* **@lunora/client:** upgraded to 1.0.0-alpha.75
* **@lunora/errors:** upgraded to 1.0.0-alpha.31
* **@lunora/react:** upgraded to 1.0.0-alpha.80
* **@lunora/mail:** upgraded to 1.0.0-alpha.62
* **@lunora/notify:** upgraded to 1.0.0-alpha.37
* **@lunora/runtime:** upgraded to 1.0.0-alpha.91

## @lunora/studio [1.0.0-alpha.150](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.149...@lunora/studio@1.0.0-alpha.150) (2026-09-03)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.74
* **@lunora/react:** upgraded to 1.0.0-alpha.79

## @lunora/studio [1.0.0-alpha.149](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.148...@lunora/studio@1.0.0-alpha.149) (2026-09-03)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.108
* **@lunora/notify:** upgraded to 1.0.0-alpha.36

## @lunora/studio [1.0.0-alpha.148](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.147...@lunora/studio@1.0.0-alpha.148) (2026-09-03)

### Bug Fixes

* audit rounds 14-16 ([#586](https://github.com/anolilab/lunora/issues/586)) ([6a09b74](https://github.com/anolilab/lunora/commit/6a09b746cfc9fb36f451c208b7a1c3eac16e56f4))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.107
* **@lunora/client:** upgraded to 1.0.0-alpha.73
* **@lunora/react:** upgraded to 1.0.0-alpha.78
* **@lunora/notify:** upgraded to 1.0.0-alpha.35
* **@lunora/runtime:** upgraded to 1.0.0-alpha.90

## @lunora/studio [1.0.0-alpha.147](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.146...@lunora/studio@1.0.0-alpha.147) (2026-09-03)

### ⚠ BREAKING CHANGES

* 34 public API changes across mail, storage, payment, replica,
studio, workflow, agent, codegen, cli and the shard runtime. The full list is in

### Bug Fixes

* audit rounds 7-11 ([#579](https://github.com/anolilab/lunora/issues/579)) ([224a42a](https://github.com/anolilab/lunora/commit/224a42a741f524e0110da55917c79fd08c90a885))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.106
* **@lunora/bindings:** upgraded to 1.0.0-alpha.47
* **@lunora/client:** upgraded to 1.0.0-alpha.72
* **@lunora/errors:** upgraded to 1.0.0-alpha.30
* **@lunora/react:** upgraded to 1.0.0-alpha.77
* **@lunora/mail:** upgraded to 1.0.0-alpha.61
* **@lunora/notify:** upgraded to 1.0.0-alpha.34
* **@lunora/runtime:** upgraded to 1.0.0-alpha.89

## @lunora/studio [1.0.0-alpha.146](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.145...@lunora/studio@1.0.0-alpha.146) (2026-09-02)


### Dependencies

* **@lunora/mail:** upgraded to 1.0.0-alpha.60

## @lunora/studio [1.0.0-alpha.145](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.144...@lunora/studio@1.0.0-alpha.145) (2026-09-02)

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

* **@lunora/advisor:** upgraded to 1.0.0-alpha.105
* **@lunora/bindings:** upgraded to 1.0.0-alpha.46
* **@lunora/client:** upgraded to 1.0.0-alpha.71
* **@lunora/errors:** upgraded to 1.0.0-alpha.29
* **@lunora/react:** upgraded to 1.0.0-alpha.76
* **@lunora/mail:** upgraded to 1.0.0-alpha.59
* **@lunora/notify:** upgraded to 1.0.0-alpha.33
* **@lunora/runtime:** upgraded to 1.0.0-alpha.88

## @lunora/studio [1.0.0-alpha.144](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.143...@lunora/studio@1.0.0-alpha.144) (2026-09-01)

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

* **@lunora/advisor:** upgraded to 1.0.0-alpha.104
* **@lunora/bindings:** upgraded to 1.0.0-alpha.45
* **@lunora/client:** upgraded to 1.0.0-alpha.70
* **@lunora/errors:** upgraded to 1.0.0-alpha.28
* **@lunora/react:** upgraded to 1.0.0-alpha.75
* **@lunora/mail:** upgraded to 1.0.0-alpha.58
* **@lunora/notify:** upgraded to 1.0.0-alpha.32
* **@lunora/runtime:** upgraded to 1.0.0-alpha.87

## @lunora/studio [1.0.0-alpha.143](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.142...@lunora/studio@1.0.0-alpha.143) (2026-09-01)

### ⚠ BREAKING CHANGES

* **shard-engine:** close round-3 audit findings across the data path, guards, mirrors and tests (#541)

### Bug Fixes

* **shard-engine:** close round-3 audit findings across the data path, guards, mirrors and tests ([#541](https://github.com/anolilab/lunora/issues/541)) ([dfc2d4d](https://github.com/anolilab/lunora/commit/dfc2d4d07bf8f67214122dc7f14d83a9b1533d07))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.103
* **@lunora/client:** upgraded to 1.0.0-alpha.69
* **@lunora/react:** upgraded to 1.0.0-alpha.74
* **@lunora/runtime:** upgraded to 1.0.0-alpha.86

## @lunora/studio [1.0.0-alpha.142](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.141...@lunora/studio@1.0.0-alpha.142) (2026-09-01)

### Features

* **studio:** set a column across matching rows ([#538](https://github.com/anolilab/lunora/issues/538)) ([2a2c9f2](https://github.com/anolilab/lunora/commit/2a2c9f229fe7affc314e9967f4c649b93c1b3559))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.102
* **@lunora/bindings:** upgraded to 1.0.0-alpha.44
* **@lunora/client:** upgraded to 1.0.0-alpha.68
* **@lunora/errors:** upgraded to 1.0.0-alpha.27
* **@lunora/react:** upgraded to 1.0.0-alpha.73
* **@lunora/mail:** upgraded to 1.0.0-alpha.57
* **@lunora/notify:** upgraded to 1.0.0-alpha.31
* **@lunora/runtime:** upgraded to 1.0.0-alpha.85

## @lunora/studio [1.0.0-alpha.141](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.140...@lunora/studio@1.0.0-alpha.141) (2026-08-31)

### Bug Fixes

* close the silent-success class across all 55 packages ([#536](https://github.com/anolilab/lunora/issues/536)) ([dad6b74](https://github.com/anolilab/lunora/commit/dad6b74b79dd336b13f0b922a6ab32d3345c9657))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.101
* **@lunora/bindings:** upgraded to 1.0.0-alpha.43
* **@lunora/client:** upgraded to 1.0.0-alpha.67
* **@lunora/react:** upgraded to 1.0.0-alpha.72
* **@lunora/mail:** upgraded to 1.0.0-alpha.56
* **@lunora/notify:** upgraded to 1.0.0-alpha.30
* **@lunora/runtime:** upgraded to 1.0.0-alpha.84

## @lunora/studio [1.0.0-alpha.140](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.139...@lunora/studio@1.0.0-alpha.140) (2026-08-30)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.66
* **@lunora/react:** upgraded to 1.0.0-alpha.71
* **@lunora/runtime:** upgraded to 1.0.0-alpha.83

## @lunora/studio [1.0.0-alpha.139](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.138...@lunora/studio@1.0.0-alpha.139) (2026-08-30)

### Documentation

* **sharding:** .global() adoption path; drop a runtime lint that never fired ([#528](https://github.com/anolilab/lunora/issues/528)) ([e390e3f](https://github.com/anolilab/lunora/commit/e390e3f94a7aa7efc031e95411ade96a059a4528))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.100
* **@lunora/client:** upgraded to 1.0.0-alpha.65
* **@lunora/react:** upgraded to 1.0.0-alpha.70
* **@lunora/runtime:** upgraded to 1.0.0-alpha.82

## @lunora/studio [1.0.0-alpha.138](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.137...@lunora/studio@1.0.0-alpha.138) (2026-08-29)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.64
* **@lunora/react:** upgraded to 1.0.0-alpha.69
* **@lunora/runtime:** upgraded to 1.0.0-alpha.81

## @lunora/studio [1.0.0-alpha.137](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.136...@lunora/studio@1.0.0-alpha.137) (2026-08-29)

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

### Bug Fixes

* **docs,studio:** repair the .shardBy() migration path and surface storage headroom ([#525](https://github.com/anolilab/lunora/issues/525)) ([4ab9650](https://github.com/anolilab/lunora/commit/4ab96509847eff5e1aaa77f3ef22cfce214fe818))

### Build System

* ship .mjs everywhere and make packem warnings fatal ([#526](https://github.com/anolilab/lunora/issues/526)) ([b3eaacc](https://github.com/anolilab/lunora/commit/b3eaacc5a31fe4634a5f4a6c59fda6fbbc8315e1))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.99
* **@lunora/bindings:** upgraded to 1.0.0-alpha.42
* **@lunora/client:** upgraded to 1.0.0-alpha.63
* **@lunora/errors:** upgraded to 1.0.0-alpha.26
* **@lunora/react:** upgraded to 1.0.0-alpha.68
* **@lunora/mail:** upgraded to 1.0.0-alpha.55
* **@lunora/notify:** upgraded to 1.0.0-alpha.28
* **@lunora/runtime:** upgraded to 1.0.0-alpha.80

## @lunora/studio [1.0.0-alpha.136](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.135...@lunora/studio@1.0.0-alpha.136) (2026-08-28)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.62
* **@lunora/react:** upgraded to 1.0.0-alpha.67

## @lunora/studio [1.0.0-alpha.135](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.134...@lunora/studio@1.0.0-alpha.135) (2026-08-28)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.98
* **@lunora/bindings:** upgraded to 1.0.0-alpha.41
* **@lunora/client:** upgraded to 1.0.0-alpha.61
* **@lunora/errors:** upgraded to 1.0.0-alpha.25
* **@lunora/react:** upgraded to 1.0.0-alpha.66
* **@lunora/mail:** upgraded to 1.0.0-alpha.54
* **@lunora/notify:** upgraded to 1.0.0-alpha.27
* **@lunora/runtime:** upgraded to 1.0.0-alpha.79

## @lunora/studio [1.0.0-alpha.134](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.133...@lunora/studio@1.0.0-alpha.134) (2026-08-28)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.97

## @lunora/studio [1.0.0-alpha.133](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.132...@lunora/studio@1.0.0-alpha.133) (2026-08-27)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.96
* **@lunora/bindings:** upgraded to 1.0.0-alpha.40
* **@lunora/runtime:** upgraded to 1.0.0-alpha.78

## @lunora/studio [1.0.0-alpha.132](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.131...@lunora/studio@1.0.0-alpha.132) (2026-08-27)

### Documentation

* repair 404 package links, and document .source() in the hyperdrive readme ([#501](https://github.com/anolilab/lunora/issues/501)) ([d519ac2](https://github.com/anolilab/lunora/commit/d519ac23f2bd8ddf5a10af5db11f141e8728babf))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.95

## @lunora/studio [1.0.0-alpha.131](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.130...@lunora/studio@1.0.0-alpha.131) (2026-08-27)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.94
* **@lunora/notify:** upgraded to 1.0.0-alpha.26
* **@lunora/runtime:** upgraded to 1.0.0-alpha.77

## @lunora/studio [1.0.0-alpha.130](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.129...@lunora/studio@1.0.0-alpha.130) (2026-08-26)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.60
* **@lunora/react:** upgraded to 1.0.0-alpha.65

## @lunora/studio [1.0.0-alpha.129](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.128...@lunora/studio@1.0.0-alpha.129) (2026-08-26)

### Bug Fixes

* **test:** budget vitest workers against vis's task concurrency ([#492](https://github.com/anolilab/lunora/issues/492)) ([fb0a676](https://github.com/anolilab/lunora/commit/fb0a676ccc8a5a58a4d87b0548aa2c5d93bdb0ab))

## @lunora/studio [1.0.0-alpha.128](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.127...@lunora/studio@1.0.0-alpha.128) (2026-08-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.93
* **@lunora/runtime:** upgraded to 1.0.0-alpha.76

## @lunora/studio [1.0.0-alpha.127](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.126...@lunora/studio@1.0.0-alpha.127) (2026-08-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.92

## @lunora/studio [1.0.0-alpha.126](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.125...@lunora/studio@1.0.0-alpha.126) (2026-08-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.91

## @lunora/studio [1.0.0-alpha.125](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.124...@lunora/studio@1.0.0-alpha.125) (2026-08-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.90
* **@lunora/bindings:** upgraded to 1.0.0-alpha.39
* **@lunora/client:** upgraded to 1.0.0-alpha.59
* **@lunora/errors:** upgraded to 1.0.0-alpha.24
* **@lunora/react:** upgraded to 1.0.0-alpha.64
* **@lunora/mail:** upgraded to 1.0.0-alpha.53
* **@lunora/notify:** upgraded to 1.0.0-alpha.25
* **@lunora/runtime:** upgraded to 1.0.0-alpha.75

## @lunora/studio [1.0.0-alpha.124](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.123...@lunora/studio@1.0.0-alpha.124) (2026-08-26)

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

* **@lunora/advisor:** upgraded to 1.0.0-alpha.89
* **@lunora/bindings:** upgraded to 1.0.0-alpha.38
* **@lunora/client:** upgraded to 1.0.0-alpha.58
* **@lunora/errors:** upgraded to 1.0.0-alpha.23
* **@lunora/react:** upgraded to 1.0.0-alpha.63
* **@lunora/mail:** upgraded to 1.0.0-alpha.52
* **@lunora/notify:** upgraded to 1.0.0-alpha.24
* **@lunora/runtime:** upgraded to 1.0.0-alpha.74

## @lunora/studio [1.0.0-alpha.123](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.122...@lunora/studio@1.0.0-alpha.123) (2026-08-25)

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

* **@lunora/advisor:** upgraded to 1.0.0-alpha.88
* **@lunora/bindings:** upgraded to 1.0.0-alpha.37
* **@lunora/notify:** upgraded to 1.0.0-alpha.23
* **@lunora/runtime:** upgraded to 1.0.0-alpha.73

## @lunora/studio [1.0.0-alpha.122](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.121...@lunora/studio@1.0.0-alpha.122) (2026-08-25)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.87
* **@lunora/bindings:** upgraded to 1.0.0-alpha.36
* **@lunora/runtime:** upgraded to 1.0.0-alpha.72

## @lunora/studio [1.0.0-alpha.121](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.120...@lunora/studio@1.0.0-alpha.121) (2026-08-25)

### Bug Fixes

* **studio:** route try-it to the worker ([#466](https://github.com/anolilab/lunora/issues/466)) ([d01a363](https://github.com/anolilab/lunora/commit/d01a3639ee52635df5f94d8190c56c9cd5c34e21))


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.57
* **@lunora/react:** upgraded to 1.0.0-alpha.62
* **@lunora/runtime:** upgraded to 1.0.0-alpha.71

## @lunora/studio [1.0.0-alpha.120](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.119...@lunora/studio@1.0.0-alpha.120) (2026-08-24)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.86
* **@lunora/bindings:** upgraded to 1.0.0-alpha.35
* **@lunora/runtime:** upgraded to 1.0.0-alpha.70

## @lunora/studio [1.0.0-alpha.119](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.118...@lunora/studio@1.0.0-alpha.119) (2026-08-23)

### Features

* **server:** close all four Convex primitive gaps — _commitSeq, untracked runQuery, .memory() + onShardInit, onQueryChange reactors ([#469](https://github.com/anolilab/lunora/issues/469)) ([75b0187](https://github.com/anolilab/lunora/commit/75b01872c06ae32f0174d2cc8385e78e373d9693))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.85
* **@lunora/bindings:** upgraded to 1.0.0-alpha.33
* **@lunora/client:** upgraded to 1.0.0-alpha.56
* **@lunora/react:** upgraded to 1.0.0-alpha.61
* **@lunora/notify:** upgraded to 1.0.0-alpha.22
* **@lunora/runtime:** upgraded to 1.0.0-alpha.69

## @lunora/studio [1.0.0-alpha.118](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.117...@lunora/studio@1.0.0-alpha.118) (2026-08-23)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.55
* **@lunora/react:** upgraded to 1.0.0-alpha.60

## @lunora/studio [1.0.0-alpha.117](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.116...@lunora/studio@1.0.0-alpha.117) (2026-08-22)


### Dependencies

* **@lunora/react:** upgraded to 1.0.0-alpha.59

## @lunora/studio [1.0.0-alpha.116](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.115...%40lunora%2Fstudio%401.0.0-alpha.116) (2026-08-19)

## @lunora/studio [1.0.0-alpha.115](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.114...%40lunora%2Fstudio%401.0.0-alpha.115) (2026-08-18)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.54
* **@lunora/react:** upgraded to 1.0.0-alpha.58

## @lunora/studio [1.0.0-alpha.114](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.113...%40lunora%2Fstudio%401.0.0-alpha.114) (2026-08-18)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.84
* **@lunora/bindings:** upgraded to 1.0.0-alpha.32
* **@lunora/client:** upgraded to 1.0.0-alpha.53
* **@lunora/react:** upgraded to 1.0.0-alpha.57
* **@lunora/mail:** upgraded to 1.0.0-alpha.51
* **@lunora/runtime:** upgraded to 1.0.0-alpha.67

## @lunora/studio [1.0.0-alpha.113](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.112...%40lunora%2Fstudio%401.0.0-alpha.113) (2026-08-18)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.83
* **@lunora/bindings:** upgraded to 1.0.0-alpha.31
* **@lunora/runtime:** upgraded to 1.0.0-alpha.66

## @lunora/studio [1.0.0-alpha.112](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.111...%40lunora%2Fstudio%401.0.0-alpha.112) (2026-08-18)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.82

## @lunora/studio [1.0.0-alpha.111](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.110...%40lunora%2Fstudio%401.0.0-alpha.111) (2026-08-18)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.52
* **@lunora/react:** upgraded to 1.0.0-alpha.56

## @lunora/studio [1.0.0-alpha.110](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.109...%40lunora%2Fstudio%401.0.0-alpha.110) (2026-08-15)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.81
* **@lunora/bindings:** upgraded to 1.0.0-alpha.30
* **@lunora/runtime:** upgraded to 1.0.0-alpha.65

## @lunora/studio [1.0.0-alpha.109](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.108...%40lunora%2Fstudio%401.0.0-alpha.109) (2026-08-14)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.80
* **@lunora/bindings:** upgraded to 1.0.0-alpha.29
* **@lunora/client:** upgraded to 1.0.0-alpha.51
* **@lunora/errors:** upgraded to 1.0.0-alpha.22
* **@lunora/react:** upgraded to 1.0.0-alpha.55
* **@lunora/mail:** upgraded to 1.0.0-alpha.50
* **@lunora/notify:** upgraded to 1.0.0-alpha.21
* **@lunora/runtime:** upgraded to 1.0.0-alpha.63

## @lunora/studio [1.0.0-alpha.108](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.107...%40lunora%2Fstudio%401.0.0-alpha.108) (2026-08-12)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.79
* **@lunora/client:** upgraded to 1.0.0-alpha.50
* **@lunora/react:** upgraded to 1.0.0-alpha.54
* **@lunora/mail:** upgraded to 1.0.0-alpha.49
* **@lunora/notify:** upgraded to 1.0.0-alpha.20

## @lunora/studio [1.0.0-alpha.107](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.106...%40lunora%2Fstudio%401.0.0-alpha.107) (2026-08-11)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.78
* **@lunora/client:** upgraded to 1.0.0-alpha.49
* **@lunora/react:** upgraded to 1.0.0-alpha.53
* **@lunora/runtime:** upgraded to 1.0.0-alpha.62

## @lunora/studio [1.0.0-alpha.106](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.105...%40lunora%2Fstudio%401.0.0-alpha.106) (2026-08-11)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.77
* **@lunora/client:** upgraded to 1.0.0-alpha.48
* **@lunora/react:** upgraded to 1.0.0-alpha.52

## @lunora/studio [1.0.0-alpha.105](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.104...%40lunora%2Fstudio%401.0.0-alpha.105) (2026-08-11)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.76
* **@lunora/bindings:** upgraded to 1.0.0-alpha.28
* **@lunora/client:** upgraded to 1.0.0-alpha.47
* **@lunora/errors:** upgraded to 1.0.0-alpha.21
* **@lunora/react:** upgraded to 1.0.0-alpha.51
* **@lunora/mail:** upgraded to 1.0.0-alpha.48
* **@lunora/notify:** upgraded to 1.0.0-alpha.19
* **@lunora/runtime:** upgraded to 1.0.0-alpha.61

## @lunora/studio [1.0.0-alpha.104](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.103...%40lunora%2Fstudio%401.0.0-alpha.104) (2026-08-10)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.75

## @lunora/studio [1.0.0-alpha.103](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.102...%40lunora%2Fstudio%401.0.0-alpha.103) (2026-08-10)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.74
* **@lunora/client:** upgraded to 1.0.0-alpha.46
* **@lunora/react:** upgraded to 1.0.0-alpha.50
* **@lunora/runtime:** upgraded to 1.0.0-alpha.60

## @lunora/studio [1.0.0-alpha.102](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.101...%40lunora%2Fstudio%401.0.0-alpha.102) (2026-08-09)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.73
* **@lunora/bindings:** upgraded to 1.0.0-alpha.25
* **@lunora/client:** upgraded to 1.0.0-alpha.45
* **@lunora/errors:** upgraded to 1.0.0-alpha.18
* **@lunora/react:** upgraded to 1.0.0-alpha.49
* **@lunora/mail:** upgraded to 1.0.0-alpha.45
* **@lunora/notify:** upgraded to 1.0.0-alpha.16
* **@lunora/runtime:** upgraded to 1.0.0-alpha.59

## @lunora/studio [1.0.0-alpha.101](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.100...%40lunora%2Fstudio%401.0.0-alpha.101) (2026-08-09)

## @lunora/studio [1.0.0-alpha.100](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.99...%40lunora%2Fstudio%401.0.0-alpha.100) (2026-08-09)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.72
* **@lunora/bindings:** upgraded to 1.0.0-alpha.24
* **@lunora/client:** upgraded to 1.0.0-alpha.44
* **@lunora/errors:** upgraded to 1.0.0-alpha.17
* **@lunora/react:** upgraded to 1.0.0-alpha.48
* **@lunora/mail:** upgraded to 1.0.0-alpha.44
* **@lunora/notify:** upgraded to 1.0.0-alpha.15
* **@lunora/runtime:** upgraded to 1.0.0-alpha.58

## @lunora/studio [1.0.0-alpha.99](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.98...%40lunora%2Fstudio%401.0.0-alpha.99) (2026-08-07)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.71
* **@lunora/bindings:** upgraded to 1.0.0-alpha.23
* **@lunora/runtime:** upgraded to 1.0.0-alpha.57

## @lunora/studio [1.0.0-alpha.98](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.97...%40lunora%2Fstudio%401.0.0-alpha.98) (2026-08-07)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.70
* **@lunora/client:** upgraded to 1.0.0-alpha.43
* **@lunora/react:** upgraded to 1.0.0-alpha.47
* **@lunora/notify:** upgraded to 1.0.0-alpha.14
* **@lunora/runtime:** upgraded to 1.0.0-alpha.56

## @lunora/studio [1.0.0-alpha.97](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.96...%40lunora%2Fstudio%401.0.0-alpha.97) (2026-08-07)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.69
* **@lunora/bindings:** upgraded to 1.0.0-alpha.22
* **@lunora/client:** upgraded to 1.0.0-alpha.42
* **@lunora/errors:** upgraded to 1.0.0-alpha.16
* **@lunora/react:** upgraded to 1.0.0-alpha.46
* **@lunora/mail:** upgraded to 1.0.0-alpha.43
* **@lunora/notify:** upgraded to 1.0.0-alpha.13
* **@lunora/runtime:** upgraded to 1.0.0-alpha.55

## @lunora/studio [1.0.0-alpha.96](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.95...%40lunora%2Fstudio%401.0.0-alpha.96) (2026-08-07)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.68
* **@lunora/bindings:** upgraded to 1.0.0-alpha.21
* **@lunora/client:** upgraded to 1.0.0-alpha.41
* **@lunora/errors:** upgraded to 1.0.0-alpha.15
* **@lunora/react:** upgraded to 1.0.0-alpha.45
* **@lunora/mail:** upgraded to 1.0.0-alpha.42
* **@lunora/notify:** upgraded to 1.0.0-alpha.12
* **@lunora/runtime:** upgraded to 1.0.0-alpha.54

## @lunora/studio [1.0.0-alpha.95](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.94...%40lunora%2Fstudio%401.0.0-alpha.95) (2026-08-04)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.67
* **@lunora/bindings:** upgraded to 1.0.0-alpha.20
* **@lunora/client:** upgraded to 1.0.0-alpha.40
* **@lunora/errors:** upgraded to 1.0.0-alpha.14
* **@lunora/react:** upgraded to 1.0.0-alpha.44
* **@lunora/mail:** upgraded to 1.0.0-alpha.41
* **@lunora/notify:** upgraded to 1.0.0-alpha.11
* **@lunora/runtime:** upgraded to 1.0.0-alpha.53

## @lunora/studio [1.0.0-alpha.94](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.93...%40lunora%2Fstudio%401.0.0-alpha.94) (2026-08-04)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.66

## @lunora/studio [1.0.0-alpha.93](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.92...%40lunora%2Fstudio%401.0.0-alpha.93) (2026-08-04)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.65

## @lunora/studio [1.0.0-alpha.92](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.91...%40lunora%2Fstudio%401.0.0-alpha.92) (2026-08-04)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.64
* **@lunora/bindings:** upgraded to 1.0.0-alpha.19
* **@lunora/client:** upgraded to 1.0.0-alpha.38
* **@lunora/errors:** upgraded to 1.0.0-alpha.13
* **@lunora/react:** upgraded to 1.0.0-alpha.42
* **@lunora/mail:** upgraded to 1.0.0-alpha.40
* **@lunora/notify:** upgraded to 1.0.0-alpha.10
* **@lunora/runtime:** upgraded to 1.0.0-alpha.52

## @lunora/studio [1.0.0-alpha.91](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.90...%40lunora%2Fstudio%401.0.0-alpha.91) (2026-08-04)

## @lunora/studio [1.0.0-alpha.90](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.89...%40lunora%2Fstudio%401.0.0-alpha.90) (2026-08-03)

## @lunora/studio [1.0.0-alpha.89](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.88...%40lunora%2Fstudio%401.0.0-alpha.89) (2026-08-03)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.63
* **@lunora/client:** upgraded to 1.0.0-alpha.37
* **@lunora/react:** upgraded to 1.0.0-alpha.41

## @lunora/studio [1.0.0-alpha.88](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.87...%40lunora%2Fstudio%401.0.0-alpha.88) (2026-08-03)

## @lunora/studio [1.0.0-alpha.87](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.86...%40lunora%2Fstudio%401.0.0-alpha.87) (2026-08-02)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.62
* **@lunora/bindings:** upgraded to 1.0.0-alpha.18
* **@lunora/runtime:** upgraded to 1.0.0-alpha.51

## @lunora/studio [1.0.0-alpha.86](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.85...%40lunora%2Fstudio%401.0.0-alpha.86) (2026-08-02)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.61
* **@lunora/client:** upgraded to 1.0.0-alpha.36
* **@lunora/react:** upgraded to 1.0.0-alpha.40
* **@lunora/runtime:** upgraded to 1.0.0-alpha.50

## @lunora/studio [1.0.0-alpha.85](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.84...%40lunora%2Fstudio%401.0.0-alpha.85) (2026-07-31)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.60
* **@lunora/client:** upgraded to 1.0.0-alpha.35
* **@lunora/react:** upgraded to 1.0.0-alpha.39
* **@lunora/runtime:** upgraded to 1.0.0-alpha.49

## @lunora/studio [1.0.0-alpha.84](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.83...%40lunora%2Fstudio%401.0.0-alpha.84) (2026-07-31)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.59
* **@lunora/bindings:** upgraded to 1.0.0-alpha.15
* **@lunora/client:** upgraded to 1.0.0-alpha.34
* **@lunora/errors:** upgraded to 1.0.0-alpha.10
* **@lunora/react:** upgraded to 1.0.0-alpha.38
* **@lunora/mail:** upgraded to 1.0.0-alpha.37
* **@lunora/notify:** upgraded to 1.0.0-alpha.7
* **@lunora/runtime:** upgraded to 1.0.0-alpha.48

## @lunora/studio [1.0.0-alpha.83](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.82...%40lunora%2Fstudio%401.0.0-alpha.83) (2026-07-31)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.58
* **@lunora/runtime:** upgraded to 1.0.0-alpha.47

## @lunora/studio [1.0.0-alpha.82](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.81...%40lunora%2Fstudio%401.0.0-alpha.82) (2026-07-30)

## @lunora/studio [1.0.0-alpha.81](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.80...%40lunora%2Fstudio%401.0.0-alpha.81) (2026-07-30)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.55

## @lunora/studio [1.0.0-alpha.80](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.79...%40lunora%2Fstudio%401.0.0-alpha.80) (2026-07-29)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.45

## @lunora/studio [1.0.0-alpha.79](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.78...%40lunora%2Fstudio%401.0.0-alpha.79) (2026-07-28)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.54
* **@lunora/bindings:** upgraded to 1.0.0-alpha.13
* **@lunora/client:** upgraded to 1.0.0-alpha.32
* **@lunora/errors:** upgraded to 1.0.0-alpha.9
* **@lunora/react:** upgraded to 1.0.0-alpha.36
* **@lunora/mail:** upgraded to 1.0.0-alpha.36
* **@lunora/notify:** upgraded to 1.0.0-alpha.5
* **@lunora/runtime:** upgraded to 1.0.0-alpha.44

## @lunora/studio [1.0.0-alpha.78](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.77...%40lunora%2Fstudio%401.0.0-alpha.78) (2026-07-28)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.53
* **@lunora/mail:** upgraded to 1.0.0-alpha.35
* **@lunora/runtime:** upgraded to 1.0.0-alpha.43

## @lunora/studio [1.0.0-alpha.77](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.76...%40lunora%2Fstudio%401.0.0-alpha.77) (2026-07-27)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.52
* **@lunora/mail:** upgraded to 1.0.0-alpha.34

## @lunora/studio [1.0.0-alpha.76](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.75...%40lunora%2Fstudio%401.0.0-alpha.76) (2026-07-27)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.51
* **@lunora/mail:** upgraded to 1.0.0-alpha.33

## @lunora/studio [1.0.0-alpha.75](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.74...%40lunora%2Fstudio%401.0.0-alpha.75) (2026-07-27)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.50
* **@lunora/bindings:** upgraded to 1.0.0-alpha.12
* **@lunora/mail:** upgraded to 1.0.0-alpha.32
* **@lunora/runtime:** upgraded to 1.0.0-alpha.42

## @lunora/studio [1.0.0-alpha.74](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.73...%40lunora%2Fstudio%401.0.0-alpha.74) (2026-07-27)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.49
* **@lunora/mail:** upgraded to 1.0.0-alpha.31

## @lunora/studio [1.0.0-alpha.73](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.72...%40lunora%2Fstudio%401.0.0-alpha.73) (2026-07-27)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.48
* **@lunora/mail:** upgraded to 1.0.0-alpha.30

## @lunora/studio [1.0.0-alpha.72](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.71...%40lunora%2Fstudio%401.0.0-alpha.72) (2026-07-27)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.47
* **@lunora/mail:** upgraded to 1.0.0-alpha.29
* **@lunora/runtime:** upgraded to 1.0.0-alpha.41

## @lunora/studio [1.0.0-alpha.71](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.70...%40lunora%2Fstudio%401.0.0-alpha.71) (2026-07-27)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.46
* **@lunora/mail:** upgraded to 1.0.0-alpha.28

## @lunora/studio [1.0.0-alpha.70](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.69...%40lunora%2Fstudio%401.0.0-alpha.70) (2026-07-27)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.45
* **@lunora/mail:** upgraded to 1.0.0-alpha.27

## @lunora/studio [1.0.0-alpha.69](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.68...%40lunora%2Fstudio%401.0.0-alpha.69) (2026-07-27)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.44
* **@lunora/mail:** upgraded to 1.0.0-alpha.26

## @lunora/studio [1.0.0-alpha.68](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.67...%40lunora%2Fstudio%401.0.0-alpha.68) (2026-07-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.43
* **@lunora/mail:** upgraded to 1.0.0-alpha.25

## @lunora/studio [1.0.0-alpha.67](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.66...%40lunora%2Fstudio%401.0.0-alpha.67) (2026-07-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.42
* **@lunora/mail:** upgraded to 1.0.0-alpha.24

## @lunora/studio [1.0.0-alpha.66](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.65...%40lunora%2Fstudio%401.0.0-alpha.66) (2026-07-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.41
* **@lunora/mail:** upgraded to 1.0.0-alpha.23

## @lunora/studio [1.0.0-alpha.65](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.64...%40lunora%2Fstudio%401.0.0-alpha.65) (2026-07-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.40
* **@lunora/mail:** upgraded to 1.0.0-alpha.22

## @lunora/studio [1.0.0-alpha.64](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.63...%40lunora%2Fstudio%401.0.0-alpha.64) (2026-07-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.39
* **@lunora/client:** upgraded to 1.0.0-alpha.31
* **@lunora/react:** upgraded to 1.0.0-alpha.35
* **@lunora/mail:** upgraded to 1.0.0-alpha.21
* **@lunora/notify:** upgraded to 1.0.0-alpha.4
* **@lunora/runtime:** upgraded to 1.0.0-alpha.40

## @lunora/studio [1.0.0-alpha.63](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.62...%40lunora%2Fstudio%401.0.0-alpha.63) (2026-07-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.38
* **@lunora/mail:** upgraded to 1.0.0-alpha.20

## @lunora/studio [1.0.0-alpha.62](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.61...%40lunora%2Fstudio%401.0.0-alpha.62) (2026-07-25)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.37
* **@lunora/client:** upgraded to 1.0.0-alpha.30
* **@lunora/react:** upgraded to 1.0.0-alpha.34
* **@lunora/mail:** upgraded to 1.0.0-alpha.19

## @lunora/studio [1.0.0-alpha.61](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.60...%40lunora%2Fstudio%401.0.0-alpha.61) (2026-07-25)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.36
* **@lunora/runtime:** upgraded to 1.0.0-alpha.39

## @lunora/studio [1.0.0-alpha.60](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.59...%40lunora%2Fstudio%401.0.0-alpha.60) (2026-07-25)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.35
* **@lunora/client:** upgraded to 1.0.0-alpha.29
* **@lunora/react:** upgraded to 1.0.0-alpha.33
* **@lunora/runtime:** upgraded to 1.0.0-alpha.38

## @lunora/studio [1.0.0-alpha.59](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.58...%40lunora%2Fstudio%401.0.0-alpha.59) (2026-07-25)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.34
* **@lunora/bindings:** upgraded to 1.0.0-alpha.11
* **@lunora/client:** upgraded to 1.0.0-alpha.28
* **@lunora/errors:** upgraded to 1.0.0-alpha.8
* **@lunora/react:** upgraded to 1.0.0-alpha.32
* **@lunora/mail:** upgraded to 1.0.0-alpha.18
* **@lunora/notify:** upgraded to 1.0.0-alpha.3
* **@lunora/runtime:** upgraded to 1.0.0-alpha.37

## @lunora/studio [1.0.0-alpha.58](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.57...%40lunora%2Fstudio%401.0.0-alpha.58) (2026-07-23)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.33
* **@lunora/client:** upgraded to 1.0.0-alpha.27
* **@lunora/react:** upgraded to 1.0.0-alpha.31
* **@lunora/notify:** upgraded to 1.0.0-alpha.1
* **@lunora/runtime:** upgraded to 1.0.0-alpha.35

## @lunora/studio [1.0.0-alpha.57](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.56...%40lunora%2Fstudio%401.0.0-alpha.57) (2026-07-21)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.26
* **@lunora/react:** upgraded to 1.0.0-alpha.30

## @lunora/studio [1.0.0-alpha.56](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.55...%40lunora%2Fstudio%401.0.0-alpha.56) (2026-07-21)

## @lunora/studio [1.0.0-alpha.55](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.54...%40lunora%2Fstudio%401.0.0-alpha.55) (2026-07-21)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.32

## @lunora/studio [1.0.0-alpha.54](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.53...%40lunora%2Fstudio%401.0.0-alpha.54) (2026-07-20)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.31
* **@lunora/bindings:** upgraded to 1.0.0-alpha.9
* **@lunora/client:** upgraded to 1.0.0-alpha.25
* **@lunora/errors:** upgraded to 1.0.0-alpha.6
* **@lunora/react:** upgraded to 1.0.0-alpha.29
* **@lunora/mail:** upgraded to 1.0.0-alpha.16

## @lunora/studio [1.0.0-alpha.53](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.52...%40lunora%2Fstudio%401.0.0-alpha.53) (2026-07-19)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.30
* **@lunora/client:** upgraded to 1.0.0-alpha.24
* **@lunora/react:** upgraded to 1.0.0-alpha.28

## @lunora/studio [1.0.0-alpha.52](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.51...%40lunora%2Fstudio%401.0.0-alpha.52) (2026-07-18)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.29

## @lunora/studio [1.0.0-alpha.51](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.50...%40lunora%2Fstudio%401.0.0-alpha.51) (2026-07-17)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.28
* **@lunora/bindings:** upgraded to 1.0.0-alpha.8
* **@lunora/client:** upgraded to 1.0.0-alpha.23
* **@lunora/errors:** upgraded to 1.0.0-alpha.5
* **@lunora/react:** upgraded to 1.0.0-alpha.27
* **@lunora/mail:** upgraded to 1.0.0-alpha.15

## @lunora/studio [1.0.0-alpha.50](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.49...%40lunora%2Fstudio%401.0.0-alpha.50) (2026-07-13)

## @lunora/studio [1.0.0-alpha.49](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.48...%40lunora%2Fstudio%401.0.0-alpha.49) (2026-07-13)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.27
* **@lunora/react:** upgraded to 1.0.0-alpha.25

## @lunora/studio [1.0.0-alpha.48](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.47...%40lunora%2Fstudio%401.0.0-alpha.48) (2026-07-12)


### Dependencies

* **@lunora/react:** upgraded to 1.0.0-alpha.24

## @lunora/studio [1.0.0-alpha.47](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.46...%40lunora%2Fstudio%401.0.0-alpha.47) (2026-07-11)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.26
* **@lunora/bindings:** upgraded to 1.0.0-alpha.7
* **@lunora/client:** upgraded to 1.0.0-alpha.21
* **@lunora/errors:** upgraded to 1.0.0-alpha.4
* **@lunora/react:** upgraded to 1.0.0-alpha.23
* **@lunora/mail:** upgraded to 1.0.0-alpha.14

## @lunora/studio [1.0.0-alpha.46](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.45...%40lunora%2Fstudio%401.0.0-alpha.46) (2026-07-10)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.25

## @lunora/studio [1.0.0-alpha.45](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.44...%40lunora%2Fstudio%401.0.0-alpha.45) (2026-07-08)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.24
* **@lunora/bindings:** upgraded to 1.0.0-alpha.6
* **@lunora/client:** upgraded to 1.0.0-alpha.20
* **@lunora/errors:** upgraded to 1.0.0-alpha.3
* **@lunora/react:** upgraded to 1.0.0-alpha.22
* **@lunora/mail:** upgraded to 1.0.0-alpha.13

## @lunora/studio [1.0.0-alpha.44](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.43...%40lunora%2Fstudio%401.0.0-alpha.44) (2026-07-08)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.23

## @lunora/studio [1.0.0-alpha.43](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.42...%40lunora%2Fstudio%401.0.0-alpha.43) (2026-07-07)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.22

## @lunora/studio [1.0.0-alpha.42](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.41...%40lunora%2Fstudio%401.0.0-alpha.42) (2026-07-06)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.21

## @lunora/studio [1.0.0-alpha.41](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.40...%40lunora%2Fstudio%401.0.0-alpha.41) (2026-07-04)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.20
* **@lunora/bindings:** upgraded to 1.0.0-alpha.5
* **@lunora/client:** upgraded to 1.0.0-alpha.19
* **@lunora/errors:** upgraded to 1.0.0-alpha.2
* **@lunora/react:** upgraded to 1.0.0-alpha.21
* **@lunora/mail:** upgraded to 1.0.0-alpha.12

## @lunora/studio [1.0.0-alpha.40](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.39...%40lunora%2Fstudio%401.0.0-alpha.40) (2026-07-04)


### Dependencies

* **@lunora/mail:** upgraded to 1.0.0-alpha.11

## @lunora/studio [1.0.0-alpha.39](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.38...%40lunora%2Fstudio%401.0.0-alpha.39) (2026-07-04)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.19
* **@lunora/mail:** upgraded to 1.0.0-alpha.10

## @lunora/studio [1.0.0-alpha.38](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.37...%40lunora%2Fstudio%401.0.0-alpha.38) (2026-07-04)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.18
* **@lunora/react:** upgraded to 1.0.0-alpha.20
* **@lunora/mail:** upgraded to 1.0.0-alpha.9

## @lunora/studio [1.0.0-alpha.37](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.36...%40lunora%2Fstudio%401.0.0-alpha.37) (2026-07-04)


### Dependencies

* **@lunora/mail:** upgraded to 1.0.0-alpha.8

## @lunora/studio [1.0.0-alpha.36](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.35...%40lunora%2Fstudio%401.0.0-alpha.36) (2026-07-04)


### Dependencies

* **@lunora/mail:** upgraded to 1.0.0-alpha.7

## @lunora/studio [1.0.0-alpha.35](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.34...%40lunora%2Fstudio%401.0.0-alpha.35) (2026-07-04)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.18

## @lunora/studio [1.0.0-alpha.34](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.33...%40lunora%2Fstudio%401.0.0-alpha.34) (2026-07-03)

## @lunora/studio [1.0.0-alpha.33](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.32...%40lunora%2Fstudio%401.0.0-alpha.33) (2026-07-03)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.17

## @lunora/studio [1.0.0-alpha.32](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.31...%40lunora%2Fstudio%401.0.0-alpha.32) (2026-07-03)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.16
* **@lunora/bindings:** upgraded to 1.0.0-alpha.4
* **@lunora/client:** upgraded to 1.0.0-alpha.17
* **@lunora/errors:** upgraded to 1.0.0-alpha.1
* **@lunora/react:** upgraded to 1.0.0-alpha.19
* **@lunora/mail:** upgraded to 1.0.0-alpha.6

## @lunora/studio [1.0.0-alpha.31](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.30...%40lunora%2Fstudio%401.0.0-alpha.31) (2026-07-03)

## @lunora/studio [1.0.0-alpha.30](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.29...%40lunora%2Fstudio%401.0.0-alpha.30) (2026-07-03)

## @lunora/studio [1.0.0-alpha.29](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.28...%40lunora%2Fstudio%401.0.0-alpha.29) (2026-07-03)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.16
* **@lunora/react:** upgraded to 1.0.0-alpha.18

## @lunora/studio [1.0.0-alpha.28](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.27...%40lunora%2Fstudio%401.0.0-alpha.28) (2026-07-03)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.15

## @lunora/studio [1.0.0-alpha.27](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.26...%40lunora%2Fstudio%401.0.0-alpha.27) (2026-07-02)


### Dependencies

* **@lunora/bindings:** upgraded to 1.0.0-alpha.3
* **@lunora/client:** upgraded to 1.0.0-alpha.15
* **@lunora/react:** upgraded to 1.0.0-alpha.17

## @lunora/studio [1.0.0-alpha.26](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.25...%40lunora%2Fstudio%401.0.0-alpha.26) (2026-07-02)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.14
* **@lunora/bindings:** upgraded to 1.0.0-alpha.2
* **@lunora/client:** upgraded to 1.0.0-alpha.14
* **@lunora/react:** upgraded to 1.0.0-alpha.16
* **@lunora/mail:** upgraded to 1.0.0-alpha.5

## @lunora/studio [1.0.0-alpha.25](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.24...%40lunora%2Fstudio%401.0.0-alpha.25) (2026-07-02)

## @lunora/studio [1.0.0-alpha.24](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.23...%40lunora%2Fstudio%401.0.0-alpha.24) (2026-07-02)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.13

## @lunora/studio [1.0.0-alpha.23](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.22...%40lunora%2Fstudio%401.0.0-alpha.23) (2026-07-02)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.12
* **@lunora/client:** upgraded to 1.0.0-alpha.13
* **@lunora/react:** upgraded to 1.0.0-alpha.15

## @lunora/studio [1.0.0-alpha.22](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.21...%40lunora%2Fstudio%401.0.0-alpha.22) (2026-07-02)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.11
* **@lunora/client:** upgraded to 1.0.0-alpha.12
* **@lunora/react:** upgraded to 1.0.0-alpha.14

## @lunora/studio [1.0.0-alpha.21](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.20...%40lunora%2Fstudio%401.0.0-alpha.21) (2026-07-01)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.11
* **@lunora/react:** upgraded to 1.0.0-alpha.13

## @lunora/studio [1.0.0-alpha.20](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.19...%40lunora%2Fstudio%401.0.0-alpha.20) (2026-07-01)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.10

## @lunora/studio [1.0.0-alpha.19](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.18...%40lunora%2Fstudio%401.0.0-alpha.19) (2026-06-30)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.10
* **@lunora/react:** upgraded to 1.0.0-alpha.12

## @lunora/studio [1.0.0-alpha.18](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.17...%40lunora%2Fstudio%401.0.0-alpha.18) (2026-06-30)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.9
* **@lunora/react:** upgraded to 1.0.0-alpha.11

## @lunora/studio [1.0.0-alpha.17](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.16...%40lunora%2Fstudio%401.0.0-alpha.17) (2026-06-30)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.9
* **@lunora/client:** upgraded to 1.0.0-alpha.8
* **@lunora/react:** upgraded to 1.0.0-alpha.10

## @lunora/studio [1.0.0-alpha.16](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.15...%40lunora%2Fstudio%401.0.0-alpha.16) (2026-06-30)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.7
* **@lunora/react:** upgraded to 1.0.0-alpha.9

## @lunora/studio [1.0.0-alpha.15](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.14...%40lunora%2Fstudio%401.0.0-alpha.15) (2026-06-30)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.6
* **@lunora/react:** upgraded to 1.0.0-alpha.8

## @lunora/studio [1.0.0-alpha.14](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.13...%40lunora%2Fstudio%401.0.0-alpha.14) (2026-06-30)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.8
* **@lunora/client:** upgraded to 1.0.0-alpha.5
* **@lunora/react:** upgraded to 1.0.0-alpha.7

## @lunora/studio [1.0.0-alpha.13](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.12...%40lunora%2Fstudio%401.0.0-alpha.13) (2026-06-29)

## @lunora/studio [1.0.0-alpha.12](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.11...%40lunora%2Fstudio%401.0.0-alpha.12) (2026-06-29)


### Dependencies

* **@lunora/react:** upgraded to 1.0.0-alpha.6

## @lunora/studio [1.0.0-alpha.11](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.10...%40lunora%2Fstudio%401.0.0-alpha.11) (2026-06-29)


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.4
* **@lunora/react:** upgraded to 1.0.0-alpha.5

## @lunora/studio [1.0.0-alpha.10](https://github.com/anolilab/lunora/compare/%40lunora%2Fstudio%401.0.0-alpha.9...%40lunora%2Fstudio%401.0.0-alpha.10) (2026-06-29)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.7
* **@lunora/mail:** upgraded to 1.0.0-alpha.4

## @lunora/studio [1.0.0-alpha.9](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.8...@lunora/studio@1.0.0-alpha.9) (2026-06-28)

### Bug Fixes

* **studio:** stop infinite render loops in admin panels ([#43](https://github.com/anolilab/lunora/issues/43)) ([f87b3b9](https://github.com/anolilab/lunora/commit/f87b3b9e34efc654870acde49b0ba460c2a5514d))

## @lunora/studio [1.0.0-alpha.8](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.7...@lunora/studio@1.0.0-alpha.8) (2026-06-27)

### Features

* **queue:** add queues, pipelines, secrets bindings + studio queues page ([#30](https://github.com/anolilab/lunora/issues/30)) ([131460c](https://github.com/anolilab/lunora/commit/131460c5826f2ef600fa0ef81248ede91835dd0c)), closes [#29](https://github.com/anolilab/lunora/issues/29) [#31](https://github.com/anolilab/lunora/issues/31) [visulima#714](https://github.com/visulima/visulima/issues/714)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.6
* **@lunora/bindings:** upgraded to 1.0.0-alpha.1
* **@lunora/client:** upgraded to 1.0.0-alpha.3
* **@lunora/react:** upgraded to 1.0.0-alpha.4
* **@lunora/mail:** upgraded to 1.0.0-alpha.3

## @lunora/studio [1.0.0-alpha.7](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.6...@lunora/studio@1.0.0-alpha.7) (2026-06-27)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.5
* **@lunora/mail:** upgraded to 1.0.0-alpha.2

## @lunora/studio [1.0.0-alpha.6](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.5...@lunora/studio@1.0.0-alpha.6) (2026-06-27)

### Miscellaneous Chores

* update our og pacakge image ([63e6811](https://github.com/anolilab/lunora/commit/63e6811e2dfb94bc2cc38c05292b527e884660b5))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.4

## @lunora/studio [1.0.0-alpha.5](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.4...@lunora/studio@1.0.0-alpha.5) (2026-06-25)

### Features

* **studio:** gate the studio behind a token login ([9901b86](https://github.com/anolilab/lunora/commit/9901b863dcb4f051c3e7733354a82e75f14d6fa0))

## @lunora/studio [1.0.0-alpha.4](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.3...@lunora/studio@1.0.0-alpha.4) (2026-06-25)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.3

## @lunora/studio [1.0.0-alpha.3](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.2...@lunora/studio@1.0.0-alpha.3) (2026-06-24)

### Miscellaneous Chores

* **deps:** wire fallow into every package ([896a81d](https://github.com/anolilab/lunora/commit/896a81d39a064293234bba3b734cde1036e81a67))

### Code Refactoring

* remove dead code flagged by fallow ([be57eca](https://github.com/anolilab/lunora/commit/be57ecaf4d6f3bc95d7b1a5876305dfb2af80e45))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.2
* **@lunora/client:** upgraded to 1.0.0-alpha.2
* **@lunora/react:** upgraded to 1.0.0-alpha.3

## @lunora/studio [1.0.0-alpha.2](https://github.com/anolilab/lunora/compare/@lunora/studio@1.0.0-alpha.1...@lunora/studio@1.0.0-alpha.2) (2026-06-22)


### Dependencies

* **@lunora/react:** upgraded to 1.0.0-alpha.2

## @lunora/studio 1.0.0-alpha.1 (2026-06-21)

### Features

* publish all packages publicly for the initial alpha release ([91781b4](https://github.com/anolilab/lunora/commit/91781b485bf7a9891805c6851fe393de5f87ef40))

### Miscellaneous Chores

* lunora start ([786b573](https://github.com/anolilab/lunora/commit/786b5735d986bca4df64ccf642273a085bf7d574))
* normalize package.json key order ([d7a25f0](https://github.com/anolilab/lunora/commit/d7a25f00e0f665dd113ad17e98081b9bd69a1989))

### Tests

* **studio:** mark column-name fixtures as non-secrets ([daefee2](https://github.com/anolilab/lunora/commit/daefee2df1ba206be10c866bfd2207eecf298c2f))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.1
* **@lunora/analytics:** upgraded to 1.0.0-alpha.1
* **@lunora/client:** upgraded to 1.0.0-alpha.1
* **@lunora/react:** upgraded to 1.0.0-alpha.1
* **@lunora/mail:** upgraded to 1.0.0-alpha.1
