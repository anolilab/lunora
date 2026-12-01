# Implementation Plans

What is planned, in flight, or kept as a reference design. **A plan file is deleted
once it ships**; the record lives in git history and in the PR that landed it. The
full wave-by-wave log (waves 1–22 and the parity passes, every shipped and rejected
plan) was retired on 2026-10-06 — read it at
[`f01e4ff5:plans/README.md`](https://github.com/anolilab/lunora/blob/f01e4ff55da15f8bcef232f4c9b237487f7798aa/plans/README.md).

Status values: TODO | IN PROGRESS | DONE | BLOCKED (one-line reason) | REJECTED.

New plans start from [`TEMPLATE.md`](./TEMPLATE.md). Its **Platform parity**
section is mandatory for anything that adds or changes a `ctx.*` surface, a
provider binding, or a deploy/runtime capability: state the mapping per target
(`native` | `emulated` | `unsupported`) or the explicit non-support. Codegen reads
that matrix, so a row left unstated ships a surface that silently does nothing on
the target it was never mapped for.

When a plan ships: delete its file and remove its row here in the same change.

## In progress

| Plan                                                        | Title                                                           | Remaining                                                                                                                                                                  |
| ----------------------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [460](./460-cloudflare-artifacts.md)                        | Cloudflare Artifacts as an action-only `ctx.artifacts`          | A–D shipped (#926 + D deploy check); live probes remain (need Workers Paid)                                                                                                |
| [463](./463-experimental-graduation.md)                     | Graduate the experimental tier to stable                        | A shipped (#1002), B1 `payment` graduated (#1001); remaining packages                                                                                                      |
| [166](./166-enterprise-auth-saml-scim.md)                   | Enterprise auth: SAML SSO + SCIM                                | Phase 1a (OIDC SSO + SCIM Users) shipped; Phase 1b SAML gated                                                                                                              |
| [464](./464-replay-conflict-resolution.md)                  | Replayed offline writes that conflict                           | Phase A shipped (docs + test); Phase B waits on a real app needing a merge the handler can't express                                                                       |
| [468](./468-gdpr-package.md)                                | `@lunora/privacy`: data-subject rights (export, erasure, holds) | Built end to end; example covers download, retention and expiry; open: legal and tax review (§10)                                                                          |
| [364](./364-studio-conversational-assistant.md)             | Conversational assistant for the Studio                         | W1–W4, W6–W10 and W12 shipped (assistant reachable studio-wide, server-side data-sharing ladder, hardened markdown); W5 (streaming) blocked — needs its own transport plan |
| [458](./458-cloud-celld-vps-target.md)                      | Lunora Cloud manages a customer VPS (`celld-vps` target)        | Control plane, hostd and install path landed on PR #85; live-box gates open                                                                                                |
| [365](./365-cloud-spend-guardrails-and-anomaly-research.md) | Cloud spend guardrails, anomaly alerting, recursion protection  | W0–W8 shipped (code); live checks in §4b open                                                                                                                              |

## Open (TODO)

| Plan                                                   | Title                                                                  | Notes                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------------------ | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [532](./532-privacy-status-and-c15t-consent.md)        | `@lunora/privacy`: close the open status items; read consent from c15t | WS A, B, C, I done (privacy PR); WS D–H superseded by plan 695                                                                                                                                                                                                                                                                            |
| [695](./695-c15t-compatible-consent-server.md)         | `@lunora/privacy` consent module: a c15t 3.3.0-compatible consent API  | TODO: WS 0 done (fixtures and harness in `695-fixtures/`, `tests/consent-c15t-capture/`); WS A–E done in `packages/privacy/src/consent*.ts` (D: `/init` and the policy packs; E: `isValid` and the type filter, the `givenAt` clamp is an open decision); next WS F (Studio); legal answer on retention blocks the privacy dataset (WS H) |
| [552](./552-post-release-install-smoke.md)             | Install the published packages after a release                         | PLAN ONLY: needs npm and a release to verify                                                                                                                                                                                                                                                                                              |
| [554](./554-file-level-eslint-disables.md)             | Move file-level `eslint-disable` blocks into the lint config           | Disables removed from `packages/*/src` (#1615–#1626); the guard against new ones is PR #1648                                                                                                                                                                                                                                              |
| [530](./530-vite-startup-ts-morph-graph.md)            | Keep ts-morph out of the Vite and cloudflare config-load graph         | BLOCKED: owner picks lazy codegen (~130 files) or async `lunora()` (public API change)                                                                                                                                                                                                                                                    |
| [466](./466-local-replica-client-wiring.md)            | Wire `@lunora/replica` into every client                               | decisions D1–D6 open; Phase 0 first                                                                                                                                                                                                                                                                                                       |
| [467](./467-client-split-remaining-clusters.md)        | Finish splitting `lunora-client.ts`                                    | replay engine, frame handlers, admin surface; decisions D1–D3                                                                                                                                                                                                                                                                             |
| [480](./480-scheduler-remove-id-less-complete-shim.md) | Require the job id on `/complete` so a completion frees its own slot   | PARTIAL: worker completions carry owner and attempt and free only their own slot (#1655); the operator's id-less `/pool/release` still frees the oldest dispatched slot                                                                                                                                                                   |
| [135](./135-stable-1.0-roadmap.md)                     | Road to stable 1.0.0                                                   | umbrella; phase/exit-criteria tracker for `alpha → main`                                                                                                                                                                                                                                                                                  |
| [306](./306-pluggable-queue-drivers.md)                | Pluggable queue-driver package                                         | P2                                                                                                                                                                                                                                                                                                                                        |
| [332](./332-payment-conformance-spike.md)              | Spike: what a payment-provider conformance suite asserts               | spike; deliverable is a decision                                                                                                                                                                                                                                                                                                          |
| [490](./490-lazy-function-registry.md)                 | Lazy function registry: Worker startup CPU scales with procedure count | PARTIAL: lazy registry shipped opt-in (#1236), smoke-load (eager too); §9 budget open                                                                                                                                                                                                                                                     |
| [168](./168-cross-shard-transactions-spike.md)         | Cross-shard transaction story                                          | spike; decision first                                                                                                                                                                                                                                                                                                                     |
| [078](./078-custom-scalar-types.md)                    | Custom scalar types (`v.custom`)                                       | not shipped                                                                                                                                                                                                                                                                                                                               |
| [089](./089-promise-pipelining-batch.md)               | Promise pipelining over the batch transport                            | draft, design-only                                                                                                                                                                                                                                                                                                                        |
| [160](./160-adapter-voice-agent-consolidation.md)      | Consolidate the voice/agent surface across the 5 adapters              | deferred                                                                                                                                                                                                                                                                                                                                  |
| [033](./033-stream.md)                                 | Cloudflare Stream (video)                                              | P3, deferred                                                                                                                                                                                                                                                                                                                              |
| [037](./037-realtime-calls-webrtc.md)                  | Cloudflare Realtime / Calls (WebRTC)                                   | P3, deferred                                                                                                                                                                                                                                                                                                                              |
| [133](./133-live-cdc-and-do-consumes-do.md)            | Live CDC ingest + DO-consumes-DO shape                                 | P3, demand-gated                                                                                                                                                                                                                                                                                                                          |
| [169](./169-collab-crdt.md)                            | `@lunora/collab` (CRDT / collaborative editing)                        | demand-gated                                                                                                                                                                                                                                                                                                                              |
| [453](./453-embedded-runtime.md)                       | In-process runtime as an embedded (browser / device) target            | phase 1 shipped; rest demand-gated                                                                                                                                                                                                                                                                                                        |
| [454](./454-saas-kit.md)                               | Ship a Lunora SaaS Kit (`templates/saas`) composed from the registry   | P2; composition plan                                                                                                                                                                                                                                                                                                                      |

## Shipped

Plans whose files were deleted on this branch. The commit column is the change that
landed the plan; a follow-up commit that completed it is listed after the first.

| Plan | Title                                                                       | Commit               |
| ---- | --------------------------------------------------------------------------- | -------------------- |
| 609  | A row delta names its table only when the query read exactly one            | #1595                |
| 555  | Reconcile versions pinned differently across pnpm catalogs                  | #1590                |
| 553  | Measure, then stop rebuilding the production build cold per CI job          | #1591                |
| 549  | Run celld, MySQL, SDK conformance and SaaS e2e in the nightly               | #1537                |
| 489  | Many-to-many relations through a join table                                 | #1146                |
| 479  | Make `createPayment`'s `authorize` required (default-deny)                  | 360c4f27c            |
| 483  | Make the `.dev.vars` create exclusive on the final path                     | 58e11f997, 88b7c1997 |
| 484  | Flag `v.any()` public args reached through an alias, destructure, or helper | e942bdb5f, 88b7c1997 |
| 485  | Stop presence `setData` heartbeats before mount or on the server            | c52580876, 7ac090ea7 |
| 486  | Gate raw data-read and observability MCP tools behind scopes                | ed2a1abe3, 88b7c1997 |
| 487  | Never send the master admin token in a WebSocket URL                        | 5e89bec39            |
| 481  | Cap presence by distinct user and bound the sweep read                      | #1129 (9acca8722)    |
| 488  | Serve the Node scheduler dispatch route for queue and topic handlers        | #1129 (9acca8722)    |
| 531  | Typed live topics; E (auto-mount the routes) was the last workstream        | #1314 (45f31b678)    |
| 445  | Pending-approvals inbox for the HITL surface (reference design)             | #1255 (5ee5072b2)    |

## Audit 2026-11-20 — executor plans

Written by the improve skill. Plans 611–623 were written against a stale base (`093c5e41f` /
`4a7c48bfd`) and first numbered 536–548; they were renumbered because `alpha` already uses 536–610,
and their branches were rebuilt on `origin/alpha` `f3a9ccf45`. Plans 624–635 were written against
`f3a9ccf45`. These files use the executor hand-off layout (self-contained context, a verification
command per step, STOP conditions), not `TEMPLATE.md`.

| Plan                                                          | Title                                                                   | Priority | Effort | Status                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------- | ----------------------------------------------------------------------- | -------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [618](./618-lint-enforce-export-and-disable-rules.md)         | ESLint enforces the export-shape and eslint-disable conventions         | P3       | M      | PARTIAL: the export conversions landed (#1539); the guard script is PR #1648; rule enforcement in ESLint waits on an owner decision, see the plan file                                                                                                                                             |
| [628](./628-workflow-rest-create-instance-params.md)          | Workflows REST client `params` encoding                                 | P2       | S      | NOT CHANGED: Cloudflare's API reference documents `params` as a JSON-encoded string (current code), wrangler 4.156.2 sends a JSON value. Needs one live `createInstance` call to settle                                                                                                            |
| [655](./655-admin-import-export-app-auth-tables-root-only.md) | App-declared auth tables are root-only on export and import             | P2       | S      | NOT REPRODUCED: tables from `authTables(...)` are not in the worker's table list and already move only through the root-gated auth section. Unverified lead left open: a named token's `/apply` of `globalChanges` for a non-`.global()` table (the D1 writer's `insert` has no `.global()` check) |
| [665](./665-review-follow-up-decided-designs.md)              | Review follow-up: decided designs for the open items on PRs #1634–#1662 | P1       | L      | Merged on PRs #1634–#1662, except the guard item on PR #1648. Not confirmed on `alpha`: the enqueue-time cursor of #1654 (it needed a client option)                                                                                                                                               |

Found and awaiting an owner decision (no plan yet):

- **Push subscription ids are a non-cryptographic hash of a client-supplied endpoint** (`packages/notify/src/subscriptions/normalize.ts`, FNV-1a): a crafted endpoint could collide with and overwrite an _unowned_ subscription if the attacker learns its id. Low confidence; a fix re-keys a persisted primary key.
- **Dev only: a failed `postcodegen` hook still lets the client load unfinished `_generated/` output** (`packages/vite/src/codegen-plugin.ts` ~838): Vite's own watcher reloads the files the early return was meant to hold back.
- **`init` passes `yes: true` to `registry add` even for a custom `--registry-from` source** (`packages/cli/src/commands/init/handler.ts` ~1384): skips the confirmation, though the user named the source. Not investigated.
- **Frames handled after a server-started socket teardown** (`shard-do.ts` connect branch never checks `closingSockets`): `onConnect` may run for a socket already gone. Low confidence; depends on workerd delivering frames after a server close.

Considered and rejected in this audit, so they are not re-reported:

- **API keys carry the owner's full role into RLS**: the docs state a key acts as its owner; a design decision, not a defect.
- **Client per-mutation subscription scans** (`lunora-client.ts` `baselineCursorFor`, `shardInUse`): microseconds at thousands of subscriptions.
- **vite advisory GHSA-587h-7wmj-h5pm**: reachable only through `apps/docs` at build time.
- **`deploy --migrate` runs migrations after the Worker is live**: deliberate, migrations go through the live Worker's admin RPC.
- **`shard-do.ts` split**: deferred by plan 135 (TECH-01).
- **`wipeShard()` / hard `deleteAll` skip soft-deleted rows**: fixed on alpha by #1540 before this audit's plans ran.
- **Signed-URL serve gate checks only `.valid`**: fixed on alpha by #1542 (`authorizeSignedGet`).
- **MCP agent tools accept a caller-supplied thread key**: documented behaviour ("reuse to continue a conversation") behind an opt-in env flag and a single client identity.
- **`connectWebSocket().send` drops a pre-open message**: documented as transient by design; only the example was wrong (plan 632).

Not audited: `shard-engine/src/introspect.ts` beyond its over-fetch paths, the per-function MCP server,
six of the eight non-JS SDKs beyond the read in plan 634, `packages/db` internals, payment provider
adapters, and the studio UI.

## Audit 2026-11-11

Findings audited at `5ed1688b6`, re-verified and planned against `4a7c48bfd` (`origin/alpha`).
Plans 536–551 and 556–610 shipped and their files are deleted, except the rows in the table
below. 552 is plan-only: it cannot be verified without npm and a release.

**Considered and rejected.**

- `.js` relative imports under `examples/*/lunora` and `templates/*/lunora`: possibly deliberate
  (that code is consumed by the app's own toolchain, and codegen emits `.js` there); not planned
  without the owner confirming the rule applies outside `packages/`.
- Gating the fallow dead-code check in CI: a policy decision with an unknown backlog, not a defect.
- Payment reconcile conditional write (listed under "Audit 2026-10-19"): fixed by `7f9d45540`
  (#1272), which guards the reconcile upsert on the row revision (`upsertRevisioned` + `patchIf`
  in `packages/payment/src/database-store.ts:310-347`). Entry removed.

## Audit 2026-11-11 — plans and pull requests

Findings are numbered as in [`audit-2026-11-11-findings.md`](./audit-2026-11-11-findings.md); issue #1527 tracks the non-security rows. Rows whose pull request merged are removed with their plan files.

| Plan | Finding                                                                 | PR          | State                                                    |
| ---- | ----------------------------------------------------------------------- | ----------- | -------------------------------------------------------- |
| 549  | 14                                                                      | #1537       | merged; plan file deleted                                |
| 552  | 15                                                                      | —           | plan only                                                |
| 553  | 16                                                                      | #1591       | merged; plan file deleted                                |
| 554  | 17                                                                      | #1615–#1626 | disables removed; the guard against new ones is PR #1648 |
| 555  | 19                                                                      | #1590       | merged; plan file deleted                                |
| 592  | 54                                                                      | —           | rejected: an empty allowlist allows nothing at runtime   |
| 594  | 56                                                                      | —           | rejected: the type system already refuses the pattern    |
| 606  | investigate: alert-policy pagination                                    | —           | rejected: the Cloudflare list endpoint is not paginated  |
| 609  | found during the audit: row deltas carry the first table the query read | #1595       | merged; plan file deleted                                |

## Audit 2026-10-19 — still open after PR #1272

Full table with evidence in [issue #1271](https://github.com/anolilab/lunora/issues/1271);
direction findings in [#1274](https://github.com/anolilab/lunora/issues/1274). Plans
532–535 and the second revision of #1272 fixed the rest. Recorded here so the next
audit does not re-report them:

- **ShardDO has no caller secret** (`do/src/shard-do.ts:14818-14845`): safe by host topology; add `LUNORA_SHARD_SECRET` like the registry/event-log secrets if a host ever exposes shard RPC on a socket.
- **Relay hub** (`shard-engine/src/relay-hub.ts`): cohort registry has no refcount and pins the op-log floor (`:1165-1170, 796-814, 566-570`); sibling HMAC signs bytes only, no seq/target binding, no key rotation (`sibling-channel.ts:45-67`); owner promotion latch is in-memory and counts owner-local sockets (`:605, 737-751`). M each, protocol design.
- **Persisted bearer fingerprint** (`len:fnv1a32:djb2`, `@lunora/client` and all 8 SDKs): offline oracle for low-entropy tokens; reference client moves first.
- **SDK vendoring path untested** (`cli/src/commands/sdk/vendor.ts:210-273`): `generated-check.sh` always passes `--from`.
- **RAG lexical join O(corpus)** (`ai/src/rag/sql-lexical-store.ts:216`), **`payments.check` ledger fold** (`payment/src/database-store.ts:299`), **`payment_events` / scheduler `dead:` retention** (needs a window: age, count, and how refund-claim rows are identified). The agent history read is bounded to the newest 200 messages when no compaction is set.
- **Studio edit runs codegen twice** (`config/src/studio-host/schema-edit-handler.ts:155`): the endpoint returns the synchronous run's diagnostics, so one owner must hand them back. **Codegen fixpoint re-infers everything per pass** (`codegen/src/run-codegen.ts:208`), **watcher refreshes the whole program** (`codegen-project.ts:117`).
- **Request log writes every successful dispatch** (`do/src/shard-do.ts:11663`): `LUNORA_REQUEST_LOG_SAMPLE` defaults to 1.0; metrics now flush every 8 dispatches. Decide a production sample default.
- **Studio chart `<style>` from config strings** (`studio/src/components/evilcharts/ui/chart.tsx:169`): confirm no SQL alias can reach it.

## Perf audit 2026-11-28

Speed and memory in the CLI, codegen and bundler plugins, the Worker request path, the Durable Object
and data layer, and the Node host. Plans 690 to 698 shipped; so did the fourth wave (#1769 to #1774), the fifth (#1777 to #1779) the sixth (#1781 to #1784, #1787) and the seventh (plans 717 to 731 and 733: #1790 to #1806). No performance plan is waiting. All findings with their measurements are in
[`audit-2026-11-28-perf-findings.md`](./audit-2026-11-28-perf-findings.md); rows without a plan there are
the backlog. celld is out of scope.

## Perf audit 2026-10-16 — measured and rejected

Recorded with numbers so a later audit does not re-report them.

- **Closed: plan 529**, RLS `patchMany` policy overhead. About 0.5 ms per 100 rows under a workerd DO, under the 5 ms gate. The plan's premise was wrong: the extra read is a point lookup.
- Subscription push fingerprint: ~1.2 ms encode per push at 1k rows, ~280 KB retained per subscription. No row-version contract exists, and delta framing parses the serialized baseline.
- `ts-morph` Project reuse: ~0.06 ms per Project, so nothing to save. The real CLI cost was module loading (772 → 169 modules), addressed by the CLI PR.
- Rate-limit DB `idCache`: built per call in `dbRateLimit`, so it does not grow across requests.
- D1 statement cache: already a bounded LRU.
- Pipeline `hashRow` and mask `hash` stringify: not on request paths.

Review PRs from this round, not yet merged: #1220 (history snapshot size cap), #1221 (reconcile
customer memo), #1222 (top-k fan-out selection), #1224 (CLI lazy modules, config light path).

## Reference designs

Design docs and spike findings that gate unbuilt follow-on work. Delete one when the
follow-on ships or is rejected.

| Doc                                                 | Subject                                                                                                                                             |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| [052](./052-streaming-hook-design.md)               | Typed HTTP-SSE stream consumer (adapter parity, reconnect, POST bodies)                                                                             |
| [137](./137-release-train-rehearsal.md)             | Release-train rehearsal, feeds 135 Phase 3                                                                                                          |
| [162](./162-phase0-crosstabsync-design.md)          | crossTabSync subscribe relay (CLIENT-01)                                                                                                            |
| [234](./234-node-host-findings.md)                  | Node host findings                                                                                                                                  |
| [237](./237-admin-auth-hooks-design.md)             | Reactive admin/organization auth hooks; remaining adapters open                                                                                     |
| [238](./238-vector-reader-design.md)                | `.withVectorIndex()` reader; codegen wiring + `define-rag` open                                                                                     |
| [241](./241-inapp-inbox-design.md)                  | In-app inbox read half; D1 backend open                                                                                                             |
| [247](./247-event-store-design.md)                  | `defineEventStore`; not ratified                                                                                                                    |
| [333](./333-query-snapshot-coherence.md)            | Snapshot coherence for query subscriptions                                                                                                          |
| [334](./334-mutation-determinism.md)                | Determinism: ctx.random, ctx.fetch refusal shipped; research open                                                                                   |
| [386](./386-queue-workpool-observability-design.md) | Observability for the Queues-backed workpool                                                                                                        |
| [622](./622-create-worker-split-spike.md)           | Split `createWorker` into context-taking modules: spike and one extraction shipped (#1646); §4 keeps the order and risks for the remaining clusters |

## Lunora Cloud hardening wave (baseline `origin/feat/cloud-platform-dx` @ `1d8f444fe`, 2026-10-11)

Findings from a read-only review of `apps/cloud` against the tenant-facing runtime surface. Each plan states its
own evidence and gate. Open questions are decided in each plan's §9.

| Plan | Title                                                                                                  | Status                                                                                                                                                       |
| ---- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 475  | [Dispatcher fails closed without a control plane](475-dispatcher-fail-closed-without-control-plane.md) | PARTIAL — fail-closed shipped (#1122); workstream C (drill) and the staging/prod control-plane hosts open (H)                                                |
| 476  | [Plan survives a control-plane outage](476-dispatcher-plan-survives-control-plane-outage.md)           | PARTIAL — staleness bound shipped (#1122); no KV namespace bound, workstream E not run (H)                                                                   |
| 477  | [Per-project egress allowlist](477-tenant-egress-allowlist.md)                                         | BLOCKED — Workers for Platforms not enabled on the Lunora account; probe cannot run (M–L)                                                                    |
| 478  | [Cookie scope and platform response headers](478-platform-hostname-cookie-and-response-headers.md)     | PARTIAL — `__Host-` cookies and response headers shipped (#1125); sign-in migration notice, opt-in CSP, staging rerun, Safari check, PSL submission open (M) |
| 479  | [Rollback boundary and release invariants](479-rollback-boundary-and-release-invariants.md)            | PARTIAL — workstream A shipped (#1122); B, C, D open (S–M)                                                                                                   |
| 480  | [Service bindings and org connectors on WfP](480-cloud-service-bindings-and-org-connectors.md)         | PARTIAL — BYO service binding verified; WfP blocked on account access (L)                                                                                    |
| 481  | [Tenant Workflows on every target](481-tenant-workflows-on-every-target.md)                            | PARTIAL — BYO workflows shipped (#1126); celld probe not run, workstreams D (capability tests) and E (cloud docs) not started; WfP blocked (M / L)           |
| 457  | [Services: typed service bindings to sibling Workers](457-service-bindings.md)                         | SHIPPED except §12 — restored; declaration snapshot landed in #1024; Studio card, celld fleet deploy and neore-v2 migration remain                           |
| 482  | [Production app access gate (decision)](482-production-app-access-gate-decision.md)                    | DECIDED — option A now; SSO and groups with plan 166                                                                                                         |
