## @lunora/platform-node [1.0.0-alpha.248](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.247...@lunora/platform-node@1.0.0-alpha.248) (2026-12-22)

- fix(platform-node)!: make workflows wake, time out and roll back as on Cloudflare (#2071)

## @lunora/platform-node [1.0.0-alpha.247](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.246...@lunora/platform-node@1.0.0-alpha.247) (2026-12-22)

- release every package

## @lunora/platform-node [1.0.0-alpha.246](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.245...@lunora/platform-node@1.0.0-alpha.246) (2026-12-22)

- feat(server): let a global table live in a named D1 database (#2066)

## @lunora/platform-node [1.0.0-alpha.245](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.244...@lunora/platform-node@1.0.0-alpha.245) (2026-12-22)

- feat(server): let a service call prove which app is calling (#2063)

## @lunora/platform-node [1.0.0-alpha.244](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.243...@lunora/platform-node@1.0.0-alpha.244) (2026-12-21)

- perf(platform): index sockets by tag on node, list only expired secrets in the sweep (#2056)

## @lunora/platform-node [1.0.0-alpha.243](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.242...@lunora/platform-node@1.0.0-alpha.243) (2026-12-20)

- fix(live): stop a client choosing its replay window and fix the retained-topic replay path (#2007)

## @lunora/platform-node [1.0.0-alpha.242](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.241...@lunora/platform-node@1.0.0-alpha.242) (2026-12-20)

- refactor(do)!: take a topic's retention from the worker's subscribe call (#2000)

## @lunora/platform-node [1.0.0-alpha.241](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.240...@lunora/platform-node@1.0.0-alpha.241) (2026-12-20)

- feat(live): keep recent messages on opt-in topics (#1988)

## @lunora/platform-node [1.0.0-alpha.240](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.239...@lunora/platform-node@1.0.0-alpha.240) (2026-12-20)

- feat(do): evaluate alert rules on the shard alarm and list them in Studio (#1993)

## @lunora/platform-node [1.0.0-alpha.239](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.238...@lunora/platform-node@1.0.0-alpha.239) (2026-12-19)

- feat(live)!: add ctx.live.revoke to end a user's open subscriptions (#1968)

## @lunora/platform-node [1.0.0-alpha.238](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.237...@lunora/platform-node@1.0.0-alpha.238) (2026-12-16)

- feat(server): add typed application events (#1898)

## @lunora/platform-node [1.0.0-alpha.237](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.236...@lunora/platform-node@1.0.0-alpha.237) (2026-12-09)

- feat(docs): markdown docs pages, a public roadmap, and 404s for unknown pages (#1870)

## @lunora/platform-node [1.0.0-alpha.236](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.235...@lunora/platform-node@1.0.0-alpha.236) (2026-12-06)

- feat(workflow): reject bad workflow params before the run starts (#1854)

## @lunora/platform-node [1.0.0-alpha.235](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.234...@lunora/platform-node@1.0.0-alpha.235) (2026-12-04)

- feat(payment)!: gate the dev provider on the shared dev rule (#1841)

## @lunora/platform-node [1.0.0-alpha.234](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.233...@lunora/platform-node@1.0.0-alpha.234) (2026-12-01)

- deps(test)!: update vitest to 5 and CodSpeed to 6 (#1804)

## @lunora/platform-node [1.0.0-alpha.233](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.232...@lunora/platform-node@1.0.0-alpha.233) (2026-12-01)

- fix(do): wait for an open mutation before a subscription refresh (#1792)

## @lunora/platform-node [1.0.0-alpha.232](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.231...@lunora/platform-node@1.0.0-alpha.232) (2026-11-30)

- fix(platform-node): let queries wait for an open mutation instead of failing with 503 (#1784)

## @lunora/platform-node [1.0.0-alpha.231](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.230...@lunora/platform-node@1.0.0-alpha.231) (2026-11-30)

- perf(platform-node)!: close idle shards beyond a configurable cap (#1774)

## @lunora/platform-node [1.0.0-alpha.230](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.229...@lunora/platform-node@1.0.0-alpha.230) (2026-11-30)

- fix(platform-node): write a shard's buffered telemetry before closing it (#1771)

## @lunora/platform-node [1.0.0-alpha.229](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.228...@lunora/platform-node@1.0.0-alpha.229) (2026-11-29)

- perf(platform-node): stop a scheduled-job backlog from stalling start-up (#1769)

## @lunora/platform-node [1.0.0-alpha.228](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.227...@lunora/platform-node@1.0.0-alpha.228) (2026-11-29)

- perf(do)!: write successful request-log rows in batches (#1758)

## @lunora/platform-node [1.0.0-alpha.227](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.226...@lunora/platform-node@1.0.0-alpha.227) (2026-11-29)

- perf(platform-node): restore backpressure, cap frames, range-scan kv, drain queues (#1757)

## @lunora/platform-node [1.0.0-alpha.226](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.225...@lunora/platform-node@1.0.0-alpha.226) (2026-11-27)

- fix(scheduler)!: scope a fixed dedupKey by user and function (#1722)

## @lunora/platform-node [1.0.0-alpha.225](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.224...@lunora/platform-node@1.0.0-alpha.225) (2026-11-23)

- fix(scheduler): run a job scheduled under an id that already fired (#1652)

## @lunora/platform-node [1.0.0-alpha.224](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.223...@lunora/platform-node@1.0.0-alpha.224) (2026-11-22)

- Republish with the internal dependency ranges the release commit declares. These tarballs were packed from the manifest read before the version step, so they shipped older floors (an existing lockfile could keep a sibling that lacks what the code imports) and some exact pins such as `@lunora/platform@1.0.0-alpha.80` (installs hold a second copy). The release tool now publishes the versioned manifest (#1666).

## @lunora/platform-node [1.0.0-alpha.223](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.222...@lunora/platform-node@1.0.0-alpha.223) (2026-11-20)

- feat(cloud)!: lunora cloud control plane on workers for platforms (#85)

## @lunora/platform-node [1.0.0-alpha.222](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.221...@lunora/platform-node@1.0.0-alpha.222) (2026-11-20)

- feat(cli): run lunora dev on the Node target (#1551) (#1621)

## @lunora/platform-node [1.0.0-alpha.221](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.220...@lunora/platform-node@1.0.0-alpha.221) (2026-11-20)

- feat(platform-node): deliver mail on the Node target (#1551) (#1624)

## @lunora/platform-node [1.0.0-alpha.220](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.219...@lunora/platform-node@1.0.0-alpha.220) (2026-11-18)

- feat(cli): deploy a Node app as a container (#1551) (#1625)

## @lunora/platform-node [1.0.0-alpha.219](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.218...@lunora/platform-node@1.0.0-alpha.219) (2026-11-18)

- feat(platform-node): run crons, secrets and Hyperdrive on the Node target (#1551) (#1618)

## @lunora/platform-node [1.0.0-alpha.218](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.217...@lunora/platform-node@1.0.0-alpha.218) (2026-11-14)

- security(scheduler): sign the timestamp and forwarded identity on dispatch (#1541)

## @lunora/platform-node [1.0.0-alpha.217](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.216...@lunora/platform-node@1.0.0-alpha.217) (2026-11-03)

- fix(ci): mark test fixtures so the secrets scan passes (#1470)

## @lunora/platform-node 1.0.0-alpha.217 (2026-11-03)

- Updated dependency @lunora/sql-store@1.0.0-alpha.234
- Updated dependency @lunora/workflow@1.0.0-alpha.111
- Updated dependency @lunora/d1@1.0.0-alpha.233
- Updated dependency @lunora/runtime@1.0.0-alpha.276

## @lunora/platform-node [1.0.0-alpha.216](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.215...@lunora/platform-node@1.0.0-alpha.216) (2026-11-03)

### Build System

* **typecheck:** check lint:types with tsrs instead of tsc ([#1450](https://github.com/anolilab/lunora/issues/1450)) ([34dab36](https://github.com/anolilab/lunora/commit/34dab36db2d19fdfa95dcedf470994fa660002b4))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.232
* **@lunora/runtime:** upgraded to 1.0.0-alpha.275
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.233
* **@lunora/do:** upgraded to 1.0.0-alpha.280
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.186

## @lunora/platform-node [1.0.0-alpha.215](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.214...@lunora/platform-node@1.0.0-alpha.215) (2026-11-03)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.231
* **@lunora/platform:** upgraded to 1.0.0-alpha.80
* **@lunora/queue:** upgraded to 1.0.0-alpha.143
* **@lunora/runtime:** upgraded to 1.0.0-alpha.274
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.232
* **@lunora/do:** upgraded to 1.0.0-alpha.279
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.123
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.185
* **@lunora/storage:** upgraded to 1.0.0-alpha.171

## @lunora/platform-node [1.0.0-alpha.214](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.213...@lunora/platform-node@1.0.0-alpha.214) (2026-11-02)

### Bug Fixes

* **agent:** run agent tools on the shard the run started from ([#1416](https://github.com/anolilab/lunora/issues/1416)) ([2a2d233](https://github.com/anolilab/lunora/commit/2a2d233dc53973fffb5d4df2ccbf0755d52a7923))


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.273

## @lunora/platform-node [1.0.0-alpha.213](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.212...@lunora/platform-node@1.0.0-alpha.213) (2026-11-02)

### Features

* **runtime:** named, revocable admin tokens ([#1402](https://github.com/anolilab/lunora/issues/1402)) ([6efd702](https://github.com/anolilab/lunora/commit/6efd70285fcfe0dd5525b298494bca771c3f6a8c))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.278

## @lunora/platform-node [1.0.0-alpha.212](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.211...@lunora/platform-node@1.0.0-alpha.212) (2026-11-02)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.230
* **@lunora/errors:** upgraded to 1.0.0-alpha.84
* **@lunora/queue:** upgraded to 1.0.0-alpha.141
* **@lunora/runtime:** upgraded to 1.0.0-alpha.271
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.231
* **@lunora/workflow:** upgraded to 1.0.0-alpha.109
* **@lunora/do:** upgraded to 1.0.0-alpha.276
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.121
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.183
* **@lunora/storage:** upgraded to 1.0.0-alpha.169

## @lunora/platform-node [1.0.0-alpha.211](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.210...@lunora/platform-node@1.0.0-alpha.211) (2026-11-02)

### Features

* **scheduler:** add retry.forever and an outbox admin surface ([#1378](https://github.com/anolilab/lunora/issues/1378)) ([b83a9ea](https://github.com/anolilab/lunora/commit/b83a9eacccb29b90981f4b55c30066ef4636e2a2))
* **shard-engine,do:** read-byte cap, near-limit and unawaited-work warnings, scheduler lag ([#1398](https://github.com/anolilab/lunora/issues/1398)) ([19a42b8](https://github.com/anolilab/lunora/commit/19a42b8c9adf9ecf99b85eab27ceb954a2310687))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.229
* **@lunora/errors:** upgraded to 1.0.0-alpha.83
* **@lunora/platform:** upgraded to 1.0.0-alpha.78
* **@lunora/queue:** upgraded to 1.0.0-alpha.140
* **@lunora/runtime:** upgraded to 1.0.0-alpha.270
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.230
* **@lunora/workflow:** upgraded to 1.0.0-alpha.108
* **@lunora/do:** upgraded to 1.0.0-alpha.275
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.120
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.182
* **@lunora/storage:** upgraded to 1.0.0-alpha.168

## @lunora/platform-node [1.0.0-alpha.210](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.209...@lunora/platform-node@1.0.0-alpha.210) (2026-11-02)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.228
* **@lunora/errors:** upgraded to 1.0.0-alpha.82
* **@lunora/queue:** upgraded to 1.0.0-alpha.139
* **@lunora/runtime:** upgraded to 1.0.0-alpha.269
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.229
* **@lunora/workflow:** upgraded to 1.0.0-alpha.107
* **@lunora/do:** upgraded to 1.0.0-alpha.274
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.119
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.181
* **@lunora/storage:** upgraded to 1.0.0-alpha.167

## @lunora/platform-node [1.0.0-alpha.209](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.208...@lunora/platform-node@1.0.0-alpha.209) (2026-11-01)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.268

## @lunora/platform-node [1.0.0-alpha.208](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.207...@lunora/platform-node@1.0.0-alpha.208) (2026-10-31)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.227
* **@lunora/errors:** upgraded to 1.0.0-alpha.81
* **@lunora/queue:** upgraded to 1.0.0-alpha.138
* **@lunora/runtime:** upgraded to 1.0.0-alpha.267
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.228
* **@lunora/workflow:** upgraded to 1.0.0-alpha.106
* **@lunora/do:** upgraded to 1.0.0-alpha.273
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.118
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.180
* **@lunora/storage:** upgraded to 1.0.0-alpha.166

## @lunora/platform-node [1.0.0-alpha.207](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.206...@lunora/platform-node@1.0.0-alpha.207) (2026-10-31)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.226
* **@lunora/runtime:** upgraded to 1.0.0-alpha.266
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.227
* **@lunora/do:** upgraded to 1.0.0-alpha.272
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.179

## @lunora/platform-node [1.0.0-alpha.206](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.205...@lunora/platform-node@1.0.0-alpha.206) (2026-10-31)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.265
* **@lunora/workflow:** upgraded to 1.0.0-alpha.105

## @lunora/platform-node [1.0.0-alpha.205](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.204...@lunora/platform-node@1.0.0-alpha.205) (2026-10-31)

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
* **sql-store:** atomic .global() writes, statement deadlines, fewer round trips ([#1395](https://github.com/anolilab/lunora/issues/1395)) ([1d7524c](https://github.com/anolilab/lunora/commit/1d7524c8bc1a2b3b5bec345cfab861c4bd310f68))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.225
* **@lunora/errors:** upgraded to 1.0.0-alpha.80
* **@lunora/platform:** upgraded to 1.0.0-alpha.77
* **@lunora/queue:** upgraded to 1.0.0-alpha.137
* **@lunora/runtime:** upgraded to 1.0.0-alpha.264
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.226
* **@lunora/workflow:** upgraded to 1.0.0-alpha.104
* **@lunora/do:** upgraded to 1.0.0-alpha.271
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.117
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.178
* **@lunora/storage:** upgraded to 1.0.0-alpha.165

## @lunora/platform-node [1.0.0-alpha.204](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.203...@lunora/platform-node@1.0.0-alpha.204) (2026-10-31)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.263
* **@lunora/do:** upgraded to 1.0.0-alpha.270

## @lunora/platform-node [1.0.0-alpha.203](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.202...@lunora/platform-node@1.0.0-alpha.203) (2026-10-30)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.262

## @lunora/platform-node [1.0.0-alpha.202](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.201...@lunora/platform-node@1.0.0-alpha.202) (2026-10-30)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.224

## @lunora/platform-node [1.0.0-alpha.201](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.200...@lunora/platform-node@1.0.0-alpha.201) (2026-10-30)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.223
* **@lunora/runtime:** upgraded to 1.0.0-alpha.259
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.224
* **@lunora/do:** upgraded to 1.0.0-alpha.267
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.175

## @lunora/platform-node [1.0.0-alpha.200](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.199...@lunora/platform-node@1.0.0-alpha.200) (2026-10-30)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.258
* **@lunora/do:** upgraded to 1.0.0-alpha.266

## @lunora/platform-node [1.0.0-alpha.199](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.198...@lunora/platform-node@1.0.0-alpha.199) (2026-10-30)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.222
* **@lunora/queue:** upgraded to 1.0.0-alpha.134
* **@lunora/runtime:** upgraded to 1.0.0-alpha.257
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.223
* **@lunora/workflow:** upgraded to 1.0.0-alpha.101
* **@lunora/do:** upgraded to 1.0.0-alpha.265
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.174

## @lunora/platform-node [1.0.0-alpha.197](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.196...@lunora/platform-node@1.0.0-alpha.197) (2026-10-30)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.220
* **@lunora/runtime:** upgraded to 1.0.0-alpha.255
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.221
* **@lunora/do:** upgraded to 1.0.0-alpha.263
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.172

## @lunora/platform-node [1.0.0-alpha.196](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.195...@lunora/platform-node@1.0.0-alpha.196) (2026-10-29)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.219
* **@lunora/runtime:** upgraded to 1.0.0-alpha.254
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.220
* **@lunora/do:** upgraded to 1.0.0-alpha.262
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.171

## @lunora/platform-node [1.0.0-alpha.195](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.194...@lunora/platform-node@1.0.0-alpha.195) (2026-10-29)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.218
* **@lunora/platform:** upgraded to 1.0.0-alpha.76
* **@lunora/queue:** upgraded to 1.0.0-alpha.132
* **@lunora/runtime:** upgraded to 1.0.0-alpha.253
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.219
* **@lunora/do:** upgraded to 1.0.0-alpha.261
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.113
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.170
* **@lunora/storage:** upgraded to 1.0.0-alpha.161

## @lunora/platform-node [1.0.0-alpha.194](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.193...@lunora/platform-node@1.0.0-alpha.194) (2026-10-29)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.217
* **@lunora/runtime:** upgraded to 1.0.0-alpha.252
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.218
* **@lunora/do:** upgraded to 1.0.0-alpha.260
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.169

## @lunora/platform-node [1.0.0-alpha.193](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.192...@lunora/platform-node@1.0.0-alpha.193) (2026-10-29)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.216
* **@lunora/runtime:** upgraded to 1.0.0-alpha.251
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.217
* **@lunora/do:** upgraded to 1.0.0-alpha.259
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.168

## @lunora/platform-node [1.0.0-alpha.192](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.191...@lunora/platform-node@1.0.0-alpha.192) (2026-10-29)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.215
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.216

## @lunora/platform-node [1.0.0-alpha.191](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.190...@lunora/platform-node@1.0.0-alpha.191) (2026-10-28)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.250
* **@lunora/do:** upgraded to 1.0.0-alpha.258

## @lunora/platform-node [1.0.0-alpha.190](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.189...@lunora/platform-node@1.0.0-alpha.190) (2026-10-28)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.249
* **@lunora/workflow:** upgraded to 1.0.0-alpha.99
* **@lunora/do:** upgraded to 1.0.0-alpha.257

## @lunora/platform-node [1.0.0-alpha.189](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.188...@lunora/platform-node@1.0.0-alpha.189) (2026-10-28)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.214
* **@lunora/runtime:** upgraded to 1.0.0-alpha.248
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.215
* **@lunora/do:** upgraded to 1.0.0-alpha.256
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.167
* **@lunora/storage:** upgraded to 1.0.0-alpha.160

## @lunora/platform-node [1.0.0-alpha.188](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.187...@lunora/platform-node@1.0.0-alpha.188) (2026-10-27)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.213
* **@lunora/runtime:** upgraded to 1.0.0-alpha.246
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.214
* **@lunora/do:** upgraded to 1.0.0-alpha.254
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.165
* **@lunora/storage:** upgraded to 1.0.0-alpha.158

## @lunora/platform-node [1.0.0-alpha.187](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.186...@lunora/platform-node@1.0.0-alpha.187) (2026-10-27)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.212
* **@lunora/errors:** upgraded to 1.0.0-alpha.73
* **@lunora/queue:** upgraded to 1.0.0-alpha.130
* **@lunora/runtime:** upgraded to 1.0.0-alpha.245
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.213
* **@lunora/workflow:** upgraded to 1.0.0-alpha.97
* **@lunora/do:** upgraded to 1.0.0-alpha.253
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.111
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.164
* **@lunora/storage:** upgraded to 1.0.0-alpha.157

## @lunora/platform-node [1.0.0-alpha.186](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.185...@lunora/platform-node@1.0.0-alpha.186) (2026-10-27)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.244
* **@lunora/do:** upgraded to 1.0.0-alpha.252

## @lunora/platform-node [1.0.0-alpha.185](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.184...@lunora/platform-node@1.0.0-alpha.185) (2026-10-26)

### Features

* **server:** require the table for ctx.db by-id reads and writes ([#1344](https://github.com/anolilab/lunora/issues/1344)) ([97244c5](https://github.com/anolilab/lunora/commit/97244c5eae27fb0c9ab19a71e7e0b50b02b13782))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.211
* **@lunora/runtime:** upgraded to 1.0.0-alpha.243
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.212
* **@lunora/do:** upgraded to 1.0.0-alpha.251
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.163

## @lunora/platform-node [1.0.0-alpha.184](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.183...@lunora/platform-node@1.0.0-alpha.184) (2026-10-26)


### Dependencies

* **@lunora/storage:** upgraded to 1.0.0-alpha.156
* **@visulima/workflow:** 3.0.0 → 4.0.0

## @lunora/platform-node [1.0.0-alpha.183](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.182...@lunora/platform-node@1.0.0-alpha.183) (2026-10-26)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.210
* **@lunora/errors:** upgraded to 1.0.0-alpha.72
* **@lunora/queue:** upgraded to 1.0.0-alpha.129
* **@lunora/runtime:** upgraded to 1.0.0-alpha.242
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.211
* **@lunora/workflow:** upgraded to 1.0.0-alpha.96
* **@lunora/do:** upgraded to 1.0.0-alpha.250
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.110
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.162
* **@lunora/storage:** upgraded to 1.0.0-alpha.155

## @lunora/platform-node [1.0.0-alpha.182](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.181...@lunora/platform-node@1.0.0-alpha.182) (2026-10-26)

### Features

* **server:** require the table in ctx.db.get(table, id) ([#1342](https://github.com/anolilab/lunora/issues/1342)) ([92cca06](https://github.com/anolilab/lunora/commit/92cca0604d33fc93db2ad49530572e8b99508f3b))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.209
* **@lunora/runtime:** upgraded to 1.0.0-alpha.241
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.210
* **@lunora/do:** upgraded to 1.0.0-alpha.249
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.161

## @lunora/platform-node [1.0.0-alpha.181](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.180...@lunora/platform-node@1.0.0-alpha.181) (2026-10-26)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.208
* **@lunora/runtime:** upgraded to 1.0.0-alpha.240
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.209
* **@lunora/do:** upgraded to 1.0.0-alpha.248
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.160

## @lunora/platform-node [1.0.0-alpha.180](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.179...@lunora/platform-node@1.0.0-alpha.180) (2026-10-26)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.207
* **@lunora/errors:** upgraded to 1.0.0-alpha.71
* **@lunora/queue:** upgraded to 1.0.0-alpha.128
* **@lunora/runtime:** upgraded to 1.0.0-alpha.239
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.208
* **@lunora/workflow:** upgraded to 1.0.0-alpha.95
* **@lunora/do:** upgraded to 1.0.0-alpha.247
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.109
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.159
* **@lunora/storage:** upgraded to 1.0.0-alpha.154

## @lunora/platform-node [1.0.0-alpha.179](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.178...@lunora/platform-node@1.0.0-alpha.179) (2026-10-25)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.206
* **@lunora/platform:** upgraded to 1.0.0-alpha.75
* **@lunora/queue:** upgraded to 1.0.0-alpha.127
* **@lunora/runtime:** upgraded to 1.0.0-alpha.238
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.207
* **@lunora/do:** upgraded to 1.0.0-alpha.246
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.108
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.158
* **@lunora/storage:** upgraded to 1.0.0-alpha.153

## @lunora/platform-node [1.0.0-alpha.178](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.177...@lunora/platform-node@1.0.0-alpha.178) (2026-10-25)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.237
* **@lunora/do:** upgraded to 1.0.0-alpha.245

## @lunora/platform-node [1.0.0-alpha.177](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.176...@lunora/platform-node@1.0.0-alpha.177) (2026-10-25)

### Bug Fixes

* bug, security and perf fixes from the 2026-10-19 audit ([#1272](https://github.com/anolilab/lunora/issues/1272)) ([7f9d455](https://github.com/anolilab/lunora/commit/7f9d455405fc23686ee253a404b7e231dc5bb702))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.205
* **@lunora/errors:** upgraded to 1.0.0-alpha.70
* **@lunora/queue:** upgraded to 1.0.0-alpha.126
* **@lunora/runtime:** upgraded to 1.0.0-alpha.236
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.206
* **@lunora/workflow:** upgraded to 1.0.0-alpha.94
* **@lunora/do:** upgraded to 1.0.0-alpha.244
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.107
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.157
* **@lunora/storage:** upgraded to 1.0.0-alpha.152

## @lunora/platform-node [1.0.0-alpha.176](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.175...@lunora/platform-node@1.0.0-alpha.176) (2026-10-24)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.204
* **@lunora/errors:** upgraded to 1.0.0-alpha.69
* **@lunora/queue:** upgraded to 1.0.0-alpha.125
* **@lunora/runtime:** upgraded to 1.0.0-alpha.235
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.205
* **@lunora/workflow:** upgraded to 1.0.0-alpha.93
* **@lunora/do:** upgraded to 1.0.0-alpha.243
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.106
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.156
* **@lunora/storage:** upgraded to 1.0.0-alpha.151

## @lunora/platform-node [1.0.0-alpha.175](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.174...@lunora/platform-node@1.0.0-alpha.175) (2026-10-23)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.203
* **@lunora/runtime:** upgraded to 1.0.0-alpha.234
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.204
* **@lunora/do:** upgraded to 1.0.0-alpha.242
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.155

## @lunora/platform-node [1.0.0-alpha.174](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.173...@lunora/platform-node@1.0.0-alpha.174) (2026-10-23)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.233

## @lunora/platform-node [1.0.0-alpha.173](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.172...@lunora/platform-node@1.0.0-alpha.173) (2026-10-22)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.202
* **@lunora/runtime:** upgraded to 1.0.0-alpha.232
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.203
* **@lunora/do:** upgraded to 1.0.0-alpha.241
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.154

## @lunora/platform-node [1.0.0-alpha.172](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.171...@lunora/platform-node@1.0.0-alpha.172) (2026-10-22)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.201
* **@lunora/runtime:** upgraded to 1.0.0-alpha.231
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.202
* **@lunora/do:** upgraded to 1.0.0-alpha.240
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.153

## @lunora/platform-node [1.0.0-alpha.171](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.170...@lunora/platform-node@1.0.0-alpha.171) (2026-10-22)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.200
* **@lunora/platform:** upgraded to 1.0.0-alpha.74
* **@lunora/queue:** upgraded to 1.0.0-alpha.124
* **@lunora/runtime:** upgraded to 1.0.0-alpha.230
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.201
* **@lunora/do:** upgraded to 1.0.0-alpha.239
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.105
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.152
* **@lunora/storage:** upgraded to 1.0.0-alpha.150

## @lunora/platform-node [1.0.0-alpha.170](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.169...@lunora/platform-node@1.0.0-alpha.170) (2026-10-22)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.199
* **@lunora/runtime:** upgraded to 1.0.0-alpha.229
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.200
* **@lunora/do:** upgraded to 1.0.0-alpha.238
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.151

## @lunora/platform-node [1.0.0-alpha.169](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.168...@lunora/platform-node@1.0.0-alpha.169) (2026-10-20)

### Bug Fixes

* **shard-engine,studio:** relay frame validation, bounded SQL console, safer run-as and export ([#1277](https://github.com/anolilab/lunora/issues/1277)) ([0805d3a](https://github.com/anolilab/lunora/commit/0805d3a06b5cce0c8e1221a2ed9c3f1c14196756))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.198
* **@lunora/errors:** upgraded to 1.0.0-alpha.68
* **@lunora/queue:** upgraded to 1.0.0-alpha.123
* **@lunora/runtime:** upgraded to 1.0.0-alpha.228
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.199
* **@lunora/workflow:** upgraded to 1.0.0-alpha.92
* **@lunora/do:** upgraded to 1.0.0-alpha.237
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.104
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.150
* **@lunora/storage:** upgraded to 1.0.0-alpha.149

## @lunora/platform-node [1.0.0-alpha.168](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.167...@lunora/platform-node@1.0.0-alpha.168) (2026-10-20)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.197
* **@lunora/platform:** upgraded to 1.0.0-alpha.73
* **@lunora/queue:** upgraded to 1.0.0-alpha.122
* **@lunora/runtime:** upgraded to 1.0.0-alpha.227
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.198
* **@lunora/do:** upgraded to 1.0.0-alpha.236
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.103
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.149
* **@lunora/storage:** upgraded to 1.0.0-alpha.148

## @lunora/platform-node [1.0.0-alpha.167](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.166...@lunora/platform-node@1.0.0-alpha.167) (2026-10-20)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.196
* **@lunora/queue:** upgraded to 1.0.0-alpha.121
* **@lunora/runtime:** upgraded to 1.0.0-alpha.226
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.197
* **@lunora/workflow:** upgraded to 1.0.0-alpha.91
* **@lunora/do:** upgraded to 1.0.0-alpha.235
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.148

## @lunora/platform-node [1.0.0-alpha.166](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.165...@lunora/platform-node@1.0.0-alpha.166) (2026-10-20)

### Features

* **agent:** human-supplied secrets, sensitive-argument masking and usage metering ([#1251](https://github.com/anolilab/lunora/issues/1251)) ([85cb84b](https://github.com/anolilab/lunora/commit/85cb84b8afb23d7c3654d640eb2a5cd2492074df))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.195
* **@lunora/errors:** upgraded to 1.0.0-alpha.67
* **@lunora/platform:** upgraded to 1.0.0-alpha.72
* **@lunora/queue:** upgraded to 1.0.0-alpha.120
* **@lunora/runtime:** upgraded to 1.0.0-alpha.225
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.196
* **@lunora/workflow:** upgraded to 1.0.0-alpha.90
* **@lunora/do:** upgraded to 1.0.0-alpha.234
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.102
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.147
* **@lunora/storage:** upgraded to 1.0.0-alpha.147

## @lunora/platform-node [1.0.0-alpha.165](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.164...@lunora/platform-node@1.0.0-alpha.165) (2026-10-20)

### Features

* **platform:** enforce socket tag budget on every host ([#1254](https://github.com/anolilab/lunora/issues/1254)) ([867cead](https://github.com/anolilab/lunora/commit/867ceadbe10778d8acbdd9389f51cbfbcd4e8216))

### Bug Fixes

* **client:** bound transport waits and keep offline writes durable ([#1263](https://github.com/anolilab/lunora/issues/1263)) ([5d96e85](https://github.com/anolilab/lunora/commit/5d96e85219342f400a6c11b3d3195f418588278d))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.194
* **@lunora/errors:** upgraded to 1.0.0-alpha.66
* **@lunora/platform:** upgraded to 1.0.0-alpha.71
* **@lunora/queue:** upgraded to 1.0.0-alpha.119
* **@lunora/runtime:** upgraded to 1.0.0-alpha.224
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.195
* **@lunora/workflow:** upgraded to 1.0.0-alpha.89
* **@lunora/do:** upgraded to 1.0.0-alpha.233
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.101
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.146
* **@lunora/storage:** upgraded to 1.0.0-alpha.146

## @lunora/platform-node [1.0.0-alpha.164](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.163...@lunora/platform-node@1.0.0-alpha.164) (2026-10-20)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.223

## @lunora/platform-node [1.0.0-alpha.163](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.162...@lunora/platform-node@1.0.0-alpha.163) (2026-10-19)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.193
* **@lunora/errors:** upgraded to 1.0.0-alpha.65
* **@lunora/queue:** upgraded to 1.0.0-alpha.118
* **@lunora/runtime:** upgraded to 1.0.0-alpha.222
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.194
* **@lunora/workflow:** upgraded to 1.0.0-alpha.88
* **@lunora/do:** upgraded to 1.0.0-alpha.232
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.100
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.145
* **@lunora/storage:** upgraded to 1.0.0-alpha.145

## @lunora/platform-node [1.0.0-alpha.162](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.161...@lunora/platform-node@1.0.0-alpha.162) (2026-10-19)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.192
* **@lunora/errors:** upgraded to 1.0.0-alpha.64
* **@lunora/queue:** upgraded to 1.0.0-alpha.117
* **@lunora/runtime:** upgraded to 1.0.0-alpha.221
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.193
* **@lunora/workflow:** upgraded to 1.0.0-alpha.87
* **@lunora/do:** upgraded to 1.0.0-alpha.231
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.99
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.144
* **@lunora/storage:** upgraded to 1.0.0-alpha.144

## @lunora/platform-node [1.0.0-alpha.161](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.160...@lunora/platform-node@1.0.0-alpha.161) (2026-10-19)

### Features

* **live:** typed live topics with declared names, keys and payloads ([#1267](https://github.com/anolilab/lunora/issues/1267)) ([507658e](https://github.com/anolilab/lunora/commit/507658e10fe346d9f213c61e01450e6ca75b92ef))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.191
* **@lunora/errors:** upgraded to 1.0.0-alpha.63
* **@lunora/platform:** upgraded to 1.0.0-alpha.70
* **@lunora/queue:** upgraded to 1.0.0-alpha.116
* **@lunora/runtime:** upgraded to 1.0.0-alpha.220
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.192
* **@lunora/workflow:** upgraded to 1.0.0-alpha.86
* **@lunora/do:** upgraded to 1.0.0-alpha.230
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.98
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.143
* **@lunora/storage:** upgraded to 1.0.0-alpha.143

## @lunora/platform-node [1.0.0-alpha.160](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.159...@lunora/platform-node@1.0.0-alpha.160) (2026-10-18)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.219

## @lunora/platform-node [1.0.0-alpha.159](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.158...@lunora/platform-node@1.0.0-alpha.159) (2026-10-18)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.190
* **@lunora/runtime:** upgraded to 1.0.0-alpha.218
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.191
* **@lunora/do:** upgraded to 1.0.0-alpha.228
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.141

## @lunora/platform-node [1.0.0-alpha.158](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.157...@lunora/platform-node@1.0.0-alpha.158) (2026-10-18)

### ⚠ BREAKING CHANGES

* **server:** SocketHost requires newPair and upgradeResponse.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(do): keep a route's queued frames when it fails after commit

A route handler whose writes committed and then failed in a deferred step lost
every frame it had queued, though the writes stayed durable. The route path now
absorbs a committed failure the way a room event does: it is logged and the
queued send and broadcast frames still go out. A failure before the commit still
drops them.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(platform-node): find the upgrade marker by a header token

The worker rebuilds every response that is not a 101, so a marker looked up by
object identity was never found, and every Node upgrade through createWorker was
answered with a 200 and closed. The marker now carries a one-time token header,
which the rebuild keeps. An unclaimed marker expires after 30 s and abandons its
pair, so the shard hears the close.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(platform-node): log a synchronous webSocketMessage throw

A message hook that threw synchronously escaped the socket listener before the
rejection handler existed, so the failure was never logged. The hook now runs
inside an async function, so a synchronous throw and a rejection take the same
log path.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* fix(do): drop a route frame that arrives after its close

A frame delivered after a socket's close had been delivered was still dispatched to
the route handler, which then ran after teardown had cleared the socket's identity,
so it saw an empty connection id and anonymous identity. Such a frame is now
refused. The identity a queued event runs under is read when the event is queued,
so a later attachment change cannot reach a handler already in the chain.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* fix(do): refuse route sockets under delivery authorization

A defineWebSocket route upgrade was accepted under delivery authorization, and its
mutations ran per frame, while the broadcasts those mutations produce were
dropped. The upgrade is now refused with 501 NOT_IMPLEMENTED, as the other unsupported
delivery modes are, and the frame dispatch refuses any route socket that predates
the mode, close included.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* fix(codegen): emit defineWebSocket routes statically in lazy mode

With lazyFunctions on, LUNORA_FUNCTIONS holds only stubs, so the LUNORA_SOCKETS map built
by walking it was empty and every defineWebSocket route was ignored. Discovery now records
each route's literal path and auth on its FunctionIR, and lazy mode emits the map
from those values, as the room registry does. A path that is not a string literal, an
auth that is not a literal boolean, or two routes on one path is a codegen error.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* fix(codegen): refuse defineWebSocket routes with delivery authorization

The shard refuses a route upgrade under delivery authorization, so an app that declares
both could never serve the route. Codegen now reports that combination as a build-time
error on every target, as it already does for defineLiveStream.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* docs(errors): regenerate the error code reference

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* docs(platform-node): match the typed websockets capability note

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(do): refuse anonymous frames on auth routes

The upgrade checks a route's auth requirement once, when the socket is
accepted. A socket opened on a public route keeps an anonymous attachment
after the route is changed to require a session, and its inbound frames
still reached the route's mutation. Check the requirement again per frame,
so such a socket is refused every frame, as its broadcasts already are.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(do): forward a live control call to relays once

A merge left the relay forwarding block in handleLiveSocketControl twice.
When no relay held the connection, the first fan-out found nothing and the
identical second one asked every relay again, so a subscribe could run on a
second round trip the caller never made. Keep one forwarding attempt.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(do): bind route sockets to their accepting handler

A route socket recorded only its URL path, and both its frames and its
close resolved that path against the current registrations. After a
deployment reassigned the path, an open socket dispatched its messages and
its onClose to a handler that never accepted it. Record the accepting
function on the attachment, resolve a route socket only through that
function, and fail closed for a socket that predates the record.

The same change fixes the expired-credential drop, which closes a socket
without delivering the close back to webSocketClose. A route's onClose now
runs when the drop starts, and a close the host later delivers does not run
it again.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(runtime): keep route upgrades on the owner shard

With a promoted shard, the worker spread every new WebSocket upgrade across
the shard's relays. A defineWebSocket route's handler runs on the Durable
Object that accepted the socket, so a relay ran the route's mutation
against its own storage instead of the owner's. Route upgrades now stay on
the owner. The shared subscription socket still spreads to relays, and a
route upgrade still carries the shard binding the owner's relay hub uses.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(codegen): carry socket paths into lazy builds

Three gaps made defineWebSocket routes unreachable or unbuildable in lazy
mode. The worker's route set is read off the function stubs, and the lazy
stubs carried a route's lifecycle but not its path, so no upgrade was
forwarded to the shard. Stubs now carry socketPath and auth.

Discovery accepted any string-literal path, including ones the worker could
never match or that sit under the framework prefix. It now applies the
defineWebSocket path rule and refuses others with SOCKET_PATH_INVALID.

The lazy LUNORA_SOCKETS emitter treated two export names of one
defineWebSocket call as two routes and refused the build. Each route now
records the call it came from, so aliases of one call collapse to one entry
while distinct calls on one path still fail.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(client): keep route sockets on relative urls and bounced sockets quiet

Three socket URL and credential fixes in the client.

A relative socket url (a same-origin wsUrl) threw on connect, because the
URL builders parsed it as absolute. They now parse against a placeholder
base and serialise back in the form given.

Credential rotation closed the old socket but left it as the connection's
current socket, so its late frames still reached the route's handler. The
bounce now detaches the socket first and arms the reconnect itself, so a
bounced socket delivers nothing under the old credential.

The scheduled-jobs admin socket goes back to the shard origin, as before,
instead of following a custom wsUrl's path and query.

The connectWebSocket docs no longer describe wsToken as a user credential
for route sockets; a private route needs the session cookie.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(platform-node): survive a reset and a shutdown during an upgrade

An upgrade waits on the worker's fetch, which can run a route's onOpen. In
that window the raw socket had no 'error' listener, so a client reset (or a
write to a socket it had already reset) was an unhandled error that ended
the process. The socket now has an error listener that destroys it; the
close that follows aborts the fetch and abandons the pair.

close() terminated only upgraded clients. A raw socket still awaiting its
fetch was in neither set, so a fetch that never settled held the server
open. Pending upgrade sockets are now tracked and destroyed on close.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* chore(api): record the route socket fields in the api snapshots

The route-binding and path-validation fixes add an internal socket function
field to the shard attachment, an origin to the codegen function IR, and the
SOCKET_PATH_INVALID error code. Snapshot regenerated with api:update.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(do): correct the socket test fixture and discovered route type

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(client): keep the host of a protocol-relative socket url

A `wsUrl` such as `//edge.example/_lunora/ws` was serialised as a bare path, so custom route
sockets opened against the page's origin instead of the configured host.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(client): guard a route's onMessage like its other callbacks

A throwing `onMessage`, or a frame `decodeWire` rejects, now goes through the same guard as
`onOpen`/`onClose` and is logged as a route handler failure. Before, it surfaced only as a
generic frame handler error one layer down.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(platform-node): let socket close handlers finish before disposal

`NodeHttpServer.close()` resolved once the HTTP server closed, without waiting for the terminated
WebSockets to fire their close events, so a registry closed right after it could dispose a shard's
database while a route's close handler was still writing. `close()` now waits for those events. The
socket host tracks close handlers still running (`drain()`), and the registry disposes a shard only
once they settle.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(client): clear the connect timer of a bounced socket

A credential rotation that bounced a socket still connecting left that attempt's connect timeout
armed. When it fired, it cleared the replacement attempt's timer handle, so the replacement's own
timeout later force-closed a socket that had already opened.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(platform-node): cancel a refusal body once its client has gone

A refused upgrade's response body was read to the end with `arrayBuffer()`, so a streaming refusal
kept being consumed after the client disconnected. The body is now read through a reader that the
socket's close cancels.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(do): match a mixed-case Upgrade under delivery authorization

The delivery-authorization branch of `fetch()` compared `Upgrade` to `websocket` exactly, so an
upgrade sending `WebSocket` fell through to a 501. A route socket that sends a frame that is not
valid JSON is now logged before the frame is dropped.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(platform-node): contain a synchronous throw from a socket handler

A close or message handler registered on `inbound` directly could throw inside a `ws` event or the
upgrade marker timer, where nothing caught it. A close throw is now treated as a rejection, so the
socket is still released, and a message throw is logged.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* docs(server): drop the re-export step from the defineWebSocket example

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* perf(do): decide the route topic check once per whisper fan-out

The local whisper fan-out called the route-topic check for every member, though only a route topic
needs it. The prefix test now runs once per fan-out, so an ordinary whisper adds no call per socket.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(do): encode a route frame when socket.send is called

Queued route frames held a structured clone of the payload, which turned a class instance into a
plain object, so the wire encoder never refused it and the client got a lossy copy. The frame is
now encoded at the call: it carries the payload as it was then, and an unencodable value throws
inside the handler, as a room broadcast would.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(platform-node): cap the body relayed for a refused upgrade

A refused upgrade read the response body whole before writing it, so a large or endless body was
buffered per pending connection. At most 64 KiB is relayed now; past that the body is cancelled.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(client): reset a route socket backoff only once it is stable

An accepted route upgrade reset the reconnect backoff at once, but the shard can drop the socket
right after (an expired identity), so such a socket reconnected at the initial delay forever. The
backoff now resets after the socket stays open for the stability window, as the main connection
does. Closing a route socket that throws no longer stops the other teardowns or the reconnect.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

### Features

* **server:** typed custom WebSocket routes (defineWebSocket) ([#1219](https://github.com/anolilab/lunora/issues/1219)) ([47705c1](https://github.com/anolilab/lunora/commit/47705c19e8bd9600d133ad6b9874e9ef61fcd685))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.189
* **@lunora/errors:** upgraded to 1.0.0-alpha.62
* **@lunora/platform:** upgraded to 1.0.0-alpha.69
* **@lunora/queue:** upgraded to 1.0.0-alpha.115
* **@lunora/runtime:** upgraded to 1.0.0-alpha.217
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.190
* **@lunora/workflow:** upgraded to 1.0.0-alpha.84
* **@lunora/do:** upgraded to 1.0.0-alpha.227
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.97
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.140
* **@lunora/storage:** upgraded to 1.0.0-alpha.142

## @lunora/platform-node [1.0.0-alpha.157](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.156...@lunora/platform-node@1.0.0-alpha.157) (2026-10-18)

### Bug Fixes

* harden live stream delivery on the server and node host ([#1247](https://github.com/anolilab/lunora/issues/1247)) ([0074c55](https://github.com/anolilab/lunora/commit/0074c55e1a7910f89b6d4b2b4275b4dbe8113edf))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.188
* **@lunora/errors:** upgraded to 1.0.0-alpha.61
* **@lunora/queue:** upgraded to 1.0.0-alpha.114
* **@lunora/runtime:** upgraded to 1.0.0-alpha.216
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.189
* **@lunora/workflow:** upgraded to 1.0.0-alpha.83
* **@lunora/do:** upgraded to 1.0.0-alpha.226
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.96
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.139
* **@lunora/storage:** upgraded to 1.0.0-alpha.141

## @lunora/platform-node [1.0.0-alpha.156](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.155...@lunora/platform-node@1.0.0-alpha.156) (2026-10-18)

### ⚠ BREAKING CHANGES

* **server:** createNodeHttpServer rejects a non-loopback host without an
origin option, and no longer caps request bodies at 1 MiB.

Co-authored-by: Claude Opus 5.5 <noreply@anthropic.com>

### Features

* **server:** live topic streams over one SSE connection ([#1218](https://github.com/anolilab/lunora/issues/1218)) ([59056ea](https://github.com/anolilab/lunora/commit/59056ea6c5d23de1bd5633a7da3ac680eb622344))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.187
* **@lunora/errors:** upgraded to 1.0.0-alpha.60
* **@lunora/platform:** upgraded to 1.0.0-alpha.68
* **@lunora/queue:** upgraded to 1.0.0-alpha.113
* **@lunora/runtime:** upgraded to 1.0.0-alpha.215
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.188
* **@lunora/workflow:** upgraded to 1.0.0-alpha.82
* **@lunora/do:** upgraded to 1.0.0-alpha.225
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.95
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.138
* **@lunora/storage:** upgraded to 1.0.0-alpha.140

## @lunora/platform-node [1.0.0-alpha.155](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.154...@lunora/platform-node@1.0.0-alpha.155) (2026-10-18)

### Bug Fixes

* **do:** address review of delivery authorization ([#1235](https://github.com/anolilab/lunora/issues/1235)) ([#1238](https://github.com/anolilab/lunora/issues/1238)) ([d73863b](https://github.com/anolilab/lunora/commit/d73863bd1e442675a751453284d5498ec4383a87))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.186
* **@lunora/platform:** upgraded to 1.0.0-alpha.67
* **@lunora/queue:** upgraded to 1.0.0-alpha.112
* **@lunora/runtime:** upgraded to 1.0.0-alpha.214
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.187
* **@lunora/do:** upgraded to 1.0.0-alpha.224
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.94
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.137
* **@lunora/storage:** upgraded to 1.0.0-alpha.139

## @lunora/platform-node [1.0.0-alpha.154](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.153...@lunora/platform-node@1.0.0-alpha.154) (2026-10-18)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.212
* **@lunora/do:** upgraded to 1.0.0-alpha.222

## @lunora/platform-node [1.0.0-alpha.153](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.152...@lunora/platform-node@1.0.0-alpha.153) (2026-10-18)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.185
* **@lunora/errors:** upgraded to 1.0.0-alpha.59
* **@lunora/queue:** upgraded to 1.0.0-alpha.111
* **@lunora/runtime:** upgraded to 1.0.0-alpha.211
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.186
* **@lunora/workflow:** upgraded to 1.0.0-alpha.81
* **@lunora/do:** upgraded to 1.0.0-alpha.221
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.93
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.135
* **@lunora/storage:** upgraded to 1.0.0-alpha.138

## @lunora/platform-node [1.0.0-alpha.152](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.151...@lunora/platform-node@1.0.0-alpha.152) (2026-10-17)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.184
* **@lunora/errors:** upgraded to 1.0.0-alpha.58
* **@lunora/queue:** upgraded to 1.0.0-alpha.110
* **@lunora/runtime:** upgraded to 1.0.0-alpha.210
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.185
* **@lunora/workflow:** upgraded to 1.0.0-alpha.80
* **@lunora/do:** upgraded to 1.0.0-alpha.220
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.92
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.134
* **@lunora/storage:** upgraded to 1.0.0-alpha.137

## @lunora/platform-node [1.0.0-alpha.151](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.150...@lunora/platform-node@1.0.0-alpha.151) (2026-10-17)

### Features

* **server:** typed rooms (defineRoom) over the whisper transport ([#1217](https://github.com/anolilab/lunora/issues/1217)) ([51f66b8](https://github.com/anolilab/lunora/commit/51f66b8d940ea4f876ff2380225d172a95265922))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.183
* **@lunora/platform:** upgraded to 1.0.0-alpha.66
* **@lunora/queue:** upgraded to 1.0.0-alpha.109
* **@lunora/runtime:** upgraded to 1.0.0-alpha.209
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.184
* **@lunora/do:** upgraded to 1.0.0-alpha.219
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.91
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.133
* **@lunora/storage:** upgraded to 1.0.0-alpha.136

## @lunora/platform-node [1.0.0-alpha.150](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.149...@lunora/platform-node@1.0.0-alpha.150) (2026-10-16)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.208

## @lunora/platform-node [1.0.0-alpha.149](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.148...@lunora/platform-node@1.0.0-alpha.149) (2026-10-16)

### Features

* **ai:** toMarkdown and image generation ([#1215](https://github.com/anolilab/lunora/issues/1215)) ([d75e414](https://github.com/anolilab/lunora/commit/d75e4147c1b4bf5ce605f367bda8b4c31576fbd8))

## @lunora/platform-node [1.0.0-alpha.148](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.147...@lunora/platform-node@1.0.0-alpha.148) (2026-10-16)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.206

## @lunora/platform-node [1.0.0-alpha.147](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.146...@lunora/platform-node@1.0.0-alpha.147) (2026-10-15)


### Dependencies

* **@visulima/cron-parser:** 1.1.0 → 2.0.0

## @lunora/platform-node [1.0.0-alpha.146](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.145...@lunora/platform-node@1.0.0-alpha.146) (2026-10-15)

### Performance Improvements

* **scheduler:** parse cron expressions with @visulima/cron-parser ([#1213](https://github.com/anolilab/lunora/issues/1213)) ([32fffb3](https://github.com/anolilab/lunora/commit/32fffb368a1ed443b61577a69cc7d2981eb0eaca))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.182
* **@lunora/runtime:** upgraded to 1.0.0-alpha.205
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.183
* **@lunora/do:** upgraded to 1.0.0-alpha.217
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.131

## @lunora/platform-node [1.0.0-alpha.145](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.144...@lunora/platform-node@1.0.0-alpha.145) (2026-10-15)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.181
* **@lunora/errors:** upgraded to 1.0.0-alpha.56
* **@lunora/queue:** upgraded to 1.0.0-alpha.107
* **@lunora/runtime:** upgraded to 1.0.0-alpha.204
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.182
* **@lunora/workflow:** upgraded to 1.0.0-alpha.78
* **@lunora/do:** upgraded to 1.0.0-alpha.216
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.89
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.130
* **@lunora/storage:** upgraded to 1.0.0-alpha.134

## @lunora/platform-node [1.0.0-alpha.144](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.143...@lunora/platform-node@1.0.0-alpha.144) (2026-10-15)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.203

## @lunora/platform-node [1.0.0-alpha.143](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.142...@lunora/platform-node@1.0.0-alpha.143) (2026-10-15)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.202

## @lunora/platform-node [1.0.0-alpha.142](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.141...@lunora/platform-node@1.0.0-alpha.142) (2026-10-15)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.180
* **@lunora/runtime:** upgraded to 1.0.0-alpha.201
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.181
* **@lunora/do:** upgraded to 1.0.0-alpha.215
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.129

## @lunora/platform-node [1.0.0-alpha.141](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.140...@lunora/platform-node@1.0.0-alpha.141) (2026-10-15)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.200
* **@lunora/do:** upgraded to 1.0.0-alpha.214

## @lunora/platform-node [1.0.0-alpha.140](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.139...@lunora/platform-node@1.0.0-alpha.140) (2026-10-15)

### Performance Improvements

* **platform-node:** bound the r2 list walk to the prefix and page ([#1194](https://github.com/anolilab/lunora/issues/1194)) ([70b7aa7](https://github.com/anolilab/lunora/commit/70b7aa74554ea34d1d824face7e4cb0ca1147cba))

## @lunora/platform-node [1.0.0-alpha.139](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.138...@lunora/platform-node@1.0.0-alpha.139) (2026-10-15)

### Performance Improvements

* **platform-node:** cache prepared statements in the shard host ([#1184](https://github.com/anolilab/lunora/issues/1184)) ([e5dddc1](https://github.com/anolilab/lunora/commit/e5dddc145f48847024d5e49ae7b46b2f632ef41b))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.179
* **@lunora/errors:** upgraded to 1.0.0-alpha.55
* **@lunora/queue:** upgraded to 1.0.0-alpha.106
* **@lunora/runtime:** upgraded to 1.0.0-alpha.199
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.180
* **@lunora/workflow:** upgraded to 1.0.0-alpha.77
* **@lunora/do:** upgraded to 1.0.0-alpha.213
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.88
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.128
* **@lunora/storage:** upgraded to 1.0.0-alpha.133

## @lunora/platform-node [1.0.0-alpha.138](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.137...@lunora/platform-node@1.0.0-alpha.138) (2026-10-14)

### Bug Fixes

* **do:** count only sub-floor alarm re-arms and test the schedule budget end to end ([#1163](https://github.com/anolilab/lunora/issues/1163)) ([b311984](https://github.com/anolilab/lunora/commit/b3119847198238f39f7492fa121bd22bfa60dea6))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.178
* **@lunora/platform:** upgraded to 1.0.0-alpha.64
* **@lunora/queue:** upgraded to 1.0.0-alpha.105
* **@lunora/runtime:** upgraded to 1.0.0-alpha.198
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.179
* **@lunora/do:** upgraded to 1.0.0-alpha.211
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.87
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.127
* **@lunora/storage:** upgraded to 1.0.0-alpha.132

## @lunora/platform-node [1.0.0-alpha.137](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.136...@lunora/platform-node@1.0.0-alpha.137) (2026-10-14)

### Features

* **do:** budget ctx.scheduler creations per target ([#1155](https://github.com/anolilab/lunora/issues/1155)) ([f8e657f](https://github.com/anolilab/lunora/commit/f8e657fe502da3a13159fda7b6da01fd831c2bc1))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.177
* **@lunora/platform:** upgraded to 1.0.0-alpha.63
* **@lunora/queue:** upgraded to 1.0.0-alpha.104
* **@lunora/runtime:** upgraded to 1.0.0-alpha.197
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.178
* **@lunora/do:** upgraded to 1.0.0-alpha.210
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.86
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.126
* **@lunora/storage:** upgraded to 1.0.0-alpha.131

## @lunora/platform-node [1.0.0-alpha.136](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.135...@lunora/platform-node@1.0.0-alpha.136) (2026-10-14)

### Features

* **do:** cap a shard's self-re-arming poll alarm ([#1151](https://github.com/anolilab/lunora/issues/1151)) ([183f13d](https://github.com/anolilab/lunora/commit/183f13d533c041823842ea860c80174aaa0c4a34))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.176
* **@lunora/platform:** upgraded to 1.0.0-alpha.62
* **@lunora/queue:** upgraded to 1.0.0-alpha.103
* **@lunora/runtime:** upgraded to 1.0.0-alpha.196
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.177
* **@lunora/do:** upgraded to 1.0.0-alpha.209
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.85
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.125
* **@lunora/storage:** upgraded to 1.0.0-alpha.130

## @lunora/platform-node [1.0.0-alpha.135](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.134...@lunora/platform-node@1.0.0-alpha.135) (2026-10-14)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.175
* **@lunora/runtime:** upgraded to 1.0.0-alpha.195
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.176
* **@lunora/do:** upgraded to 1.0.0-alpha.208

## @lunora/platform-node [1.0.0-alpha.134](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.133...@lunora/platform-node@1.0.0-alpha.134) (2026-10-14)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.174
* **@lunora/errors:** upgraded to 1.0.0-alpha.54
* **@lunora/queue:** upgraded to 1.0.0-alpha.102
* **@lunora/runtime:** upgraded to 1.0.0-alpha.194
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.175
* **@lunora/workflow:** upgraded to 1.0.0-alpha.76
* **@lunora/do:** upgraded to 1.0.0-alpha.207
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.84
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.124
* **@lunora/storage:** upgraded to 1.0.0-alpha.129

## @lunora/platform-node [1.0.0-alpha.133](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.132...@lunora/platform-node@1.0.0-alpha.133) (2026-10-13)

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

* **@lunora/d1:** upgraded to 1.0.0-alpha.173
* **@lunora/platform:** upgraded to 1.0.0-alpha.61
* **@lunora/queue:** upgraded to 1.0.0-alpha.101
* **@lunora/runtime:** upgraded to 1.0.0-alpha.193
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.174
* **@lunora/do:** upgraded to 1.0.0-alpha.206
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.83
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.123
* **@lunora/storage:** upgraded to 1.0.0-alpha.128

## @lunora/platform-node [1.0.0-alpha.132](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.131...@lunora/platform-node@1.0.0-alpha.132) (2026-10-12)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.172
* **@lunora/errors:** upgraded to 1.0.0-alpha.53
* **@lunora/queue:** upgraded to 1.0.0-alpha.100
* **@lunora/runtime:** upgraded to 1.0.0-alpha.192
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.173
* **@lunora/workflow:** upgraded to 1.0.0-alpha.75
* **@lunora/do:** upgraded to 1.0.0-alpha.205
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.82
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.122
* **@lunora/storage:** upgraded to 1.0.0-alpha.127

## @lunora/platform-node [1.0.0-alpha.131](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.130...@lunora/platform-node@1.0.0-alpha.131) (2026-10-12)

### Bug Fixes

* **ratelimit:** make the D1-backed consume atomic with ctx.db.patchIf ([#1133](https://github.com/anolilab/lunora/issues/1133)) ([e137141](https://github.com/anolilab/lunora/commit/e137141443492eca6a7485341f4e6f8486864089))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.171
* **@lunora/platform:** upgraded to 1.0.0-alpha.60
* **@lunora/queue:** upgraded to 1.0.0-alpha.99
* **@lunora/runtime:** upgraded to 1.0.0-alpha.191
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.172
* **@lunora/do:** upgraded to 1.0.0-alpha.204
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.81
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.121
* **@lunora/storage:** upgraded to 1.0.0-alpha.126

## @lunora/platform-node [1.0.0-alpha.130](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.129...@lunora/platform-node@1.0.0-alpha.130) (2026-10-12)

### Bug Fixes

* close audit findings from the 2026-10-10 review ([#1129](https://github.com/anolilab/lunora/issues/1129)) ([9acca87](https://github.com/anolilab/lunora/commit/9acca8722e592f61060f872e1906af1e5f44fb62))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.170
* **@lunora/platform:** upgraded to 1.0.0-alpha.59
* **@lunora/queue:** upgraded to 1.0.0-alpha.98
* **@lunora/runtime:** upgraded to 1.0.0-alpha.190
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.171
* **@lunora/do:** upgraded to 1.0.0-alpha.203
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.80
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.120
* **@lunora/storage:** upgraded to 1.0.0-alpha.125

## @lunora/platform-node [1.0.0-alpha.129](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.128...@lunora/platform-node@1.0.0-alpha.129) (2026-10-11)

### Features

* **platform-node:** add on-demand node profiler ([#1095](https://github.com/anolilab/lunora/issues/1095)) ([b8f2cdd](https://github.com/anolilab/lunora/commit/b8f2cdd84476bb9dfa99b52bfb9cd4851f0825cb))

## @lunora/platform-node [1.0.0-alpha.128](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.127...@lunora/platform-node@1.0.0-alpha.128) (2026-10-10)


### Dependencies

* **@lunora/workflow:** upgraded to 1.0.0-alpha.74
* **@lunora/do:** upgraded to 1.0.0-alpha.202
* **@lunora/runtime:** upgraded to 1.0.0-alpha.189

## @lunora/platform-node [1.0.0-alpha.127](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.126...@lunora/platform-node@1.0.0-alpha.127) (2026-10-09)

### ⚠ BREAKING CHANGES

* **workflow:** createBatch takes the object form and reports per-instance errors (#1087)

### Bug Fixes

* **workflow:** createBatch takes the object form and reports per-instance errors ([#1087](https://github.com/anolilab/lunora/issues/1087)) ([295acc3](https://github.com/anolilab/lunora/commit/295acc39bceeb2f9506a85643002d367f2814064))


### Dependencies

* **@lunora/workflow:** upgraded to 1.0.0-alpha.73
* **@lunora/runtime:** upgraded to 1.0.0-alpha.188

## @lunora/platform-node [1.0.0-alpha.126](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.125...@lunora/platform-node@1.0.0-alpha.126) (2026-10-08)

### Bug Fixes

* **queue:** route renamed queues, add maxConcurrency, type ctx.queues ([#1041](https://github.com/anolilab/lunora/issues/1041)) ([57c6a86](https://github.com/anolilab/lunora/commit/57c6a867ca68630d8662fe78196c4afa6cf35517))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.169
* **@lunora/platform:** upgraded to 1.0.0-alpha.58
* **@lunora/queue:** upgraded to 1.0.0-alpha.97
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.170
* **@lunora/do:** upgraded to 1.0.0-alpha.201
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.79
* **@lunora/runtime:** upgraded to 1.0.0-alpha.187
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.119
* **@lunora/storage:** upgraded to 1.0.0-alpha.122

## @lunora/platform-node [1.0.0-alpha.125](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.124...@lunora/platform-node@1.0.0-alpha.125) (2026-10-08)

### Bug Fixes

* **notify:** errors range, per-message urgency, channel secrets, SW hang ([#1043](https://github.com/anolilab/lunora/issues/1043)) ([f0e6b1c](https://github.com/anolilab/lunora/commit/f0e6b1cea73d9f5f05b793a1ebf79306e159c148))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.168
* **@lunora/errors:** upgraded to 1.0.0-alpha.52
* **@lunora/queue:** upgraded to 1.0.0-alpha.96
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.169
* **@lunora/workflow:** upgraded to 1.0.0-alpha.72
* **@lunora/do:** upgraded to 1.0.0-alpha.200
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.78
* **@lunora/runtime:** upgraded to 1.0.0-alpha.186
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.118
* **@lunora/storage:** upgraded to 1.0.0-alpha.121

## @lunora/platform-node [1.0.0-alpha.124](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.123...@lunora/platform-node@1.0.0-alpha.124) (2026-10-07)


### Dependencies

* **@lunora/queue:** upgraded to 1.0.0-alpha.94
* **@lunora/runtime:** upgraded to 1.0.0-alpha.184

## @lunora/platform-node [1.0.0-alpha.123](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.122...@lunora/platform-node@1.0.0-alpha.123) (2026-10-06)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.167
* **@lunora/platform:** upgraded to 1.0.0-alpha.57
* **@lunora/queue:** upgraded to 1.0.0-alpha.93
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.168
* **@lunora/do:** upgraded to 1.0.0-alpha.199
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.76
* **@lunora/runtime:** upgraded to 1.0.0-alpha.183
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.116
* **@lunora/storage:** upgraded to 1.0.0-alpha.118

## @lunora/platform-node [1.0.0-alpha.122](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.121...@lunora/platform-node@1.0.0-alpha.122) (2026-10-06)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.166
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.167
* **@lunora/do:** upgraded to 1.0.0-alpha.198
* **@lunora/runtime:** upgraded to 1.0.0-alpha.182
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.115

## @lunora/platform-node [1.0.0-alpha.121](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.120...@lunora/platform-node@1.0.0-alpha.121) (2026-10-06)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.165
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.166
* **@lunora/do:** upgraded to 1.0.0-alpha.197
* **@lunora/runtime:** upgraded to 1.0.0-alpha.181
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.114

## @lunora/platform-node [1.0.0-alpha.120](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.119...@lunora/platform-node@1.0.0-alpha.120) (2026-10-06)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.164
* **@lunora/runtime:** upgraded to 1.0.0-alpha.180

## @lunora/platform-node [1.0.0-alpha.119](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.118...@lunora/platform-node@1.0.0-alpha.119) (2026-10-05)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.163
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.164
* **@lunora/do:** upgraded to 1.0.0-alpha.194
* **@lunora/runtime:** upgraded to 1.0.0-alpha.177
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.112
* **cron-parser:** 5.10.0 → 5.10.1

## @lunora/platform-node [1.0.0-alpha.118](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.117...@lunora/platform-node@1.0.0-alpha.118) (2026-10-03)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.162
* **@lunora/platform:** upgraded to 1.0.0-alpha.55
* **@lunora/queue:** upgraded to 1.0.0-alpha.91
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.163
* **@lunora/do:** upgraded to 1.0.0-alpha.193
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.74
* **@lunora/runtime:** upgraded to 1.0.0-alpha.176
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.111
* **@lunora/storage:** upgraded to 1.0.0-alpha.106

## @lunora/platform-node [1.0.0-alpha.117](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.116...@lunora/platform-node@1.0.0-alpha.117) (2026-10-03)

### Features

* **storage:** resumable uploads over the r2 binding ([#948](https://github.com/anolilab/lunora/issues/948)) ([8189220](https://github.com/anolilab/lunora/commit/8189220610b21af0827acf9575c6ccd60c611e00)), closes [#937](https://github.com/anolilab/lunora/issues/937)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.161
* **@lunora/platform:** upgraded to 1.0.0-alpha.54
* **@lunora/queue:** upgraded to 1.0.0-alpha.90
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.162
* **@lunora/do:** upgraded to 1.0.0-alpha.192
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.73
* **@lunora/runtime:** upgraded to 1.0.0-alpha.175
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.110
* **@lunora/storage:** upgraded to 1.0.0-alpha.104

## @lunora/platform-node [1.0.0-alpha.116](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.115...@lunora/platform-node@1.0.0-alpha.116) (2026-10-03)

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

* **@lunora/d1:** upgraded to 1.0.0-alpha.160
* **@lunora/errors:** upgraded to 1.0.0-alpha.50
* **@lunora/platform:** upgraded to 1.0.0-alpha.52
* **@lunora/queue:** upgraded to 1.0.0-alpha.88
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.161
* **@lunora/workflow:** upgraded to 1.0.0-alpha.71
* **@lunora/do:** upgraded to 1.0.0-alpha.190
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.71
* **@lunora/runtime:** upgraded to 1.0.0-alpha.173
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.108
* **@lunora/storage:** upgraded to 1.0.0-alpha.101

## @lunora/platform-node [1.0.0-alpha.115](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.114...@lunora/platform-node@1.0.0-alpha.115) (2026-10-03)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.159
* **@lunora/platform:** upgraded to 1.0.0-alpha.51
* **@lunora/queue:** upgraded to 1.0.0-alpha.87
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.160
* **@lunora/do:** upgraded to 1.0.0-alpha.189
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.70
* **@lunora/runtime:** upgraded to 1.0.0-alpha.172
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.107
* **@lunora/storage:** upgraded to 1.0.0-alpha.100

## @lunora/platform-node [1.0.0-alpha.114](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.113...@lunora/platform-node@1.0.0-alpha.114) (2026-10-02)

### Features

* cloudflare changelog 2026-10-01/02 parity ([#923](https://github.com/anolilab/lunora/issues/923)) ([23287d9](https://github.com/anolilab/lunora/commit/23287d97c0e041e35d7a000b5b0fbce79fbbb732))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.158
* **@lunora/errors:** upgraded to 1.0.0-alpha.49
* **@lunora/platform:** upgraded to 1.0.0-alpha.50
* **@lunora/queue:** upgraded to 1.0.0-alpha.86
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.159
* **@lunora/workflow:** upgraded to 1.0.0-alpha.70
* **@lunora/do:** upgraded to 1.0.0-alpha.188
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.69
* **@lunora/runtime:** upgraded to 1.0.0-alpha.171
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.106
* **@lunora/storage:** upgraded to 1.0.0-alpha.99

## @lunora/platform-node [1.0.0-alpha.113](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.112...@lunora/platform-node@1.0.0-alpha.113) (2026-10-02)

### Features

* **container:** Sandbox SDK 1.0 parity (spawn, terminal, files, backups, mounts) ([#932](https://github.com/anolilab/lunora/issues/932)) ([207b674](https://github.com/anolilab/lunora/commit/207b674982f2f2e722d0bad529acc88d09cc2f41))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.157
* **@lunora/platform:** upgraded to 1.0.0-alpha.49
* **@lunora/queue:** upgraded to 1.0.0-alpha.85
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.158
* **@lunora/do:** upgraded to 1.0.0-alpha.187
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.68
* **@lunora/runtime:** upgraded to 1.0.0-alpha.170
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.105
* **@lunora/storage:** upgraded to 1.0.0-alpha.97

## @lunora/platform-node [1.0.0-alpha.112](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.111...@lunora/platform-node@1.0.0-alpha.112) (2026-10-02)

### Features

* **codegen:** typed service bindings to sibling workers ([#918](https://github.com/anolilab/lunora/issues/918)) ([e57cf93](https://github.com/anolilab/lunora/commit/e57cf930ea443c21b1d1d6abf2600d031f010c5c))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.156
* **@lunora/platform:** upgraded to 1.0.0-alpha.48
* **@lunora/queue:** upgraded to 1.0.0-alpha.84
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.157
* **@lunora/do:** upgraded to 1.0.0-alpha.186
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.67
* **@lunora/runtime:** upgraded to 1.0.0-alpha.169
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.104
* **@lunora/storage:** upgraded to 1.0.0-alpha.96

## @lunora/platform-node [1.0.0-alpha.111](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.110...@lunora/platform-node@1.0.0-alpha.111) (2026-10-01)


### Dependencies

* **@lunora/queue:** upgraded to 1.0.0-alpha.83
* **@lunora/runtime:** upgraded to 1.0.0-alpha.168

## @lunora/platform-node [1.0.0-alpha.110](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.109...@lunora/platform-node@1.0.0-alpha.110) (2026-10-01)

### Features

* **queue:** add pub/sub topics over cloudflare queues ([#916](https://github.com/anolilab/lunora/issues/916)) ([eba0175](https://github.com/anolilab/lunora/commit/eba0175f586e804555d0e0c485a3a93d73f15d1f))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.155
* **@lunora/platform:** upgraded to 1.0.0-alpha.47
* **@lunora/queue:** upgraded to 1.0.0-alpha.82
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.156
* **@lunora/do:** upgraded to 1.0.0-alpha.185
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.66
* **@lunora/runtime:** upgraded to 1.0.0-alpha.167
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.103
* **@lunora/storage:** upgraded to 1.0.0-alpha.95

## @lunora/platform-node [1.0.0-alpha.109](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.108...@lunora/platform-node@1.0.0-alpha.109) (2026-09-30)

### Features

* cloudflare parity 1/3 — workflows, containers, browser run, tracing, ai, bindings ([#914](https://github.com/anolilab/lunora/issues/914)) ([e5297a9](https://github.com/anolilab/lunora/commit/e5297a97527f0863457e234e739a554b466750d1))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.154
* **@lunora/errors:** upgraded to 1.0.0-alpha.48
* **@lunora/platform:** upgraded to 1.0.0-alpha.46
* **@lunora/queue:** upgraded to 1.0.0-alpha.81
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.155
* **@lunora/workflow:** upgraded to 1.0.0-alpha.69
* **@lunora/do:** upgraded to 1.0.0-alpha.184
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.65
* **@lunora/runtime:** upgraded to 1.0.0-alpha.166
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.102
* **@lunora/storage:** upgraded to 1.0.0-alpha.94

## @lunora/platform-node [1.0.0-alpha.108](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.107...@lunora/platform-node@1.0.0-alpha.108) (2026-09-30)

### ⚠ BREAKING CHANGES

* `EmitAppOptions.tableNames` is replaced by `tables`
(`{ name, shardMode }[]`).

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* fix(runtime): resolve the shard registry stub per call

createDynamicShardRegistry cached its registry stub for its lifetime, and
the generated worker builds its options once per isolate. workerd refuses
I/O on a stub created during a different request, so every request after
the first failed with "Cannot perform I/O on behalf of a different request".

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* feat(do): register written .shardBy() tables with the shard registry

A Durable Object namespace cannot be enumerated, so cross-shard export,
CDC sync and migrations only reach the shards ShardRegistryDO lists, and
nothing ever registered one. After a write flushes, ShardDO now registers
its key for each `.shardBy()` table it touched, once per table per
instance, through a `shardRegistry()` hook the generated subclass
overrides. The stub is pinned to the DO's own jurisdiction (via the new
shard-engine `stubByName`, split out of `siblingStub`). A failed
registration is logged and retried on the next write, never thrown at a
caller whose write already committed.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* feat(codegen): wire the shard registry into generated apps

For a schema with `.shardBy()` tables, codegen now emits:

- `.shardRegistry((env) => env.SHARD_REGISTRY)` on the app builder, which
  feeds the namespace to the shard (so it registers what it writes) and
  gives the worker a coordinator over `createDynamicShardRegistry`, so
  export, CDC sync and migrations reach every registered shard;
- `_generated/shardRegistry.ts`, re-exporting `ShardRegistryDO`.

As with the scheduler module, the file's existence drives the rest:
`@lunora/vite` composes `.shardRegistry(...)` and star-re-exports the class
into `virtual:lunora/worker`, and `@lunora/config` maps `ShardRegistryDO`
to `SHARD_REGISTRY` so `lunora dev` reconciles the binding and migration.
The default registry's refusal now names `.shardRegistry(...)`.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* feat(templates): bind the shard registry in every .shardBy() starter

All 14 templates shard `messages` by `channelId`, so a fresh app's
`lunora export` and backups refused it. Each now binds SHARD_REGISTRY to
ShardRegistryDO in its v1 migration; hand-written entries declare
`.shardRegistry(...)` and export the class, while `virtual:lunora/worker`
templates get both from the composed entry. The playground is wired the
same way, with the class added in a v2 migration.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* docs(docs): document the shard registry

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* fix(do): keep replicas and relays out of the shard registry

A read replica (`<owner>::replica::<region>`) or relay is a ShardDO in the
same namespace, and a replica's CDC apply flushes like any write, so it
registered itself as a shard. It refuses admin RPCs with 421, so every
later export, backup and migration of that table failed with a 502.

Registration now also runs past the response (deferPastResponse) instead
of on the write's tail, claims each table before the round trip so
concurrent first writes send one request, bounds the request with a 5s
timeout, and backs off 30s after a failure. The /register call moves into
shard-registry-do next to the route it targets.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* fix(runtime): settle the export fan-out before committing a status

Export now runs its shard-local fan-out (prepareExportRows) before it
builds the Response, so a failed shard answers 502 and a `.shardBy()`
table the default registry cannot list answers 400, instead of a 200
whose body ends early. That replaces the separate discovery pre-check.

The default registry answers a root (or undeclared) table with the
default shard itself rather than an empty list, because fan-out, rank and
shard traffic have no empty-list fallback and reached no shard at all.
Its refusal now names the unbound SHARD_REGISTRY case. `requireCoordinator`
in the orchestration routes became `assertAdminPost`, which is all it did.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* fix(cli): only blame the dev server for an unreachable local worker

adminFetch now adds the "is the dev server running?" hint only for a
loopback target, and rethrows anything that is not a network TypeError
(an abort, a timeout) as it is. It takes the admin commands' own init
shape, so the call sites lose their casts, and backup's PITR/prune legs
use it too. The six `typeof fetchImpl` guards it made unreachable are
gone. `lunora import` now says no batch was acknowledged, not that no
row was written, and keeps the resume advice.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* refactor(codegen): one isShardByTable check and a fragment module

`isShardByTable` in ir.ts replaces four spellings of the `.shardBy()`
check. The shard registry's config field, constant and override move into
`emitShardRegistryFragments` (shard-bindings), which brings shard.ts back
under 1k lines. `EmitAppOptions.tables` is `Pick<TableIR, ...>` and
`emitShardRegistry` takes the table list instead of two booleans.
Orphaned and inaccurate comments in emit-app are fixed. Config derives the
composed entry's framework DOs from one module-to-class map.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* docs: state the shard-registry mapping on every host

Node and celld capability notes now say where fan-out shard keys come
from (the Node host's own registry; ShardRegistryDO on celld). Templates
and the playground export ShardRegistryDO from the generated
shardRegistry module the docs show, and analog/nuxt forward it from their
server module. The sharding docs note that a key is never removed and
that the 30s delay applies to every worker.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* feat: prune empty shards from the shard registry

A shard key stayed registered after its shard emptied, so every export,
backup, CDC sync and migration kept visiting it. `lunora shards prune`
(POST /_lunora/admin/shard-registry/prune) asks every registered shard to
release the `.shardBy()` tables it holds no rows of.

The shard decides, through a new `__lunora_admin__:releaseShardRegistration`
RPC: its emptiness check and unregister run on the same chain as its own
registrations, and clearing the table's claim means a write that lands
mid-prune registers again after the unregister. A caller-side probe then
delete could hide a shard written in between. An unreachable shard keeps
its entries and the route answers 207 (the CLI exits 1); `--dry-run`
reports without touching the registry. A caching registry is invalidated
for the released tables, via a new optional `ShardRegistry.invalidate`.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* fix: green the lint and template-entry CI jobs

- playground: order the `ShardRegistryDO` re-export the way
  perfectionist/sort-exports wants.
- vis-templates: the Nitro entry test swapped only the first
  `"./lunora/server"` specifier, and the analog/nuxt entries now re-export
  `ShardRegistryDO` from it too. Swap every occurrence, stub the class,
  and assert the entry exports it.
- do: skip the registry step entirely on a shard with no registry, so a
  write flush there does no extra promise work.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

### Bug Fixes

* make admin data commands work on builder and sharded apps ([#912](https://github.com/anolilab/lunora/issues/912)) ([39c9f8c](https://github.com/anolilab/lunora/commit/39c9f8ce03f5c6ab1b0ccaca8a7e3254b227b02b))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.153
* **@lunora/platform:** upgraded to 1.0.0-alpha.45
* **@lunora/queue:** upgraded to 1.0.0-alpha.80
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.154
* **@lunora/do:** upgraded to 1.0.0-alpha.183
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.64
* **@lunora/runtime:** upgraded to 1.0.0-alpha.165
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.101
* **@lunora/storage:** upgraded to 1.0.0-alpha.93

## @lunora/platform-node [1.0.0-alpha.107](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.106...@lunora/platform-node@1.0.0-alpha.107) (2026-09-30)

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

* **@lunora/d1:** upgraded to 1.0.0-alpha.152
* **@lunora/platform:** upgraded to 1.0.0-alpha.44
* **@lunora/queue:** upgraded to 1.0.0-alpha.79
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.153
* **@lunora/do:** upgraded to 1.0.0-alpha.182
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.63
* **@lunora/runtime:** upgraded to 1.0.0-alpha.164
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.100
* **@lunora/storage:** upgraded to 1.0.0-alpha.92

## @lunora/platform-node [1.0.0-alpha.106](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.105...@lunora/platform-node@1.0.0-alpha.106) (2026-09-29)

### Features

* **platform-celld:** add celld as a platform host ([#359](https://github.com/anolilab/lunora/issues/359)) ([6391cbc](https://github.com/anolilab/lunora/commit/6391cbc295c64e0ffbab2eddf17eb36faa513767))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.151
* **@lunora/platform:** upgraded to 1.0.0-alpha.43
* **@lunora/queue:** upgraded to 1.0.0-alpha.78
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.152
* **@lunora/do:** upgraded to 1.0.0-alpha.181
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.62
* **@lunora/runtime:** upgraded to 1.0.0-alpha.163
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.99
* **@lunora/storage:** upgraded to 1.0.0-alpha.91

## @lunora/platform-node [1.0.0-alpha.105](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.104...@lunora/platform-node@1.0.0-alpha.105) (2026-09-29)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.150
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.151
* **@lunora/do:** upgraded to 1.0.0-alpha.180
* **@lunora/runtime:** upgraded to 1.0.0-alpha.162
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.98

## @lunora/platform-node [1.0.0-alpha.104](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.103...@lunora/platform-node@1.0.0-alpha.104) (2026-09-28)

### Features

* **storage:** sign registry item urls against the request origin ([#904](https://github.com/anolilab/lunora/issues/904)) ([9a93310](https://github.com/anolilab/lunora/commit/9a9331038d9ca92c71dee82e17feb89ff58f0d0c))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.149
* **@lunora/platform:** upgraded to 1.0.0-alpha.42
* **@lunora/queue:** upgraded to 1.0.0-alpha.77
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.150
* **@lunora/do:** upgraded to 1.0.0-alpha.178
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.61
* **@lunora/runtime:** upgraded to 1.0.0-alpha.161
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.97
* **@lunora/storage:** upgraded to 1.0.0-alpha.90

## @lunora/platform-node [1.0.0-alpha.103](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.102...@lunora/platform-node@1.0.0-alpha.103) (2026-09-28)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.148
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.149

## @lunora/platform-node [1.0.0-alpha.102](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.101...@lunora/platform-node@1.0.0-alpha.102) (2026-09-27)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.147
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.148
* **@lunora/do:** upgraded to 1.0.0-alpha.177
* **@lunora/runtime:** upgraded to 1.0.0-alpha.160
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.96

## @lunora/platform-node [1.0.0-alpha.101](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.100...@lunora/platform-node@1.0.0-alpha.101) (2026-09-27)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.146
* **@lunora/errors:** upgraded to 1.0.0-alpha.46
* **@lunora/queue:** upgraded to 1.0.0-alpha.75
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.147
* **@lunora/workflow:** upgraded to 1.0.0-alpha.68
* **@lunora/do:** upgraded to 1.0.0-alpha.176
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.59
* **@lunora/runtime:** upgraded to 1.0.0-alpha.159
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.95
* **@lunora/storage:** upgraded to 1.0.0-alpha.88

## @lunora/platform-node [1.0.0-alpha.100](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.99...@lunora/platform-node@1.0.0-alpha.100) (2026-09-27)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.145
* **@lunora/errors:** upgraded to 1.0.0-alpha.45
* **@lunora/queue:** upgraded to 1.0.0-alpha.74
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.146
* **@lunora/workflow:** upgraded to 1.0.0-alpha.67
* **@lunora/do:** upgraded to 1.0.0-alpha.174
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.58
* **@lunora/runtime:** upgraded to 1.0.0-alpha.155
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.94
* **@lunora/storage:** upgraded to 1.0.0-alpha.86

## @lunora/platform-node [1.0.0-alpha.99](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.98...@lunora/platform-node@1.0.0-alpha.99) (2026-09-27)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.144
* **@lunora/do:** upgraded to 1.0.0-alpha.173
* **@lunora/runtime:** upgraded to 1.0.0-alpha.154

## @lunora/platform-node [1.0.0-alpha.98](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.97...@lunora/platform-node@1.0.0-alpha.98) (2026-09-26)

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

* **@lunora/d1:** upgraded to 1.0.0-alpha.143
* **@lunora/platform:** upgraded to 1.0.0-alpha.41
* **@lunora/queue:** upgraded to 1.0.0-alpha.73
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.145
* **@lunora/do:** upgraded to 1.0.0-alpha.172
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.57
* **@lunora/runtime:** upgraded to 1.0.0-alpha.153
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.92
* **@lunora/storage:** upgraded to 1.0.0-alpha.85

## @lunora/platform-node [1.0.0-alpha.97](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.96...@lunora/platform-node@1.0.0-alpha.97) (2026-09-26)

### ⚠ BREAKING CHANGES

* **auth:** the per-table copy report replaces `skipped` with `unchanged`,
`updated`, `deleted` and `conflicts`.

Tests (workerd, each failing on the previous implementation and against a
sabotaged variant): copy order; a resume refused after a mid-copy sign-up; a
colliding row failing its page; purge refused after a reused rowid, an update
and a delete, each then carried by the next copy; the rollback, password reset,
session revoke and re-pin sequence ending in a verified purge; the per-call
fetch budget; missing indexes; the step, table and cause on failure; the source
serving requests again after a purge.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* docs(auth): say the auth copy is a snapshot reconciled by fingerprint

The "Pinning auth and voice" steps claimed the copy could not miss a write
and that `skipped` was 0 unless forced; neither held. The page now says:

- the copy captures a snapshot, and updates or deletes made on the un-pinned
  object afterwards are reconciled only through the fingerprint check
- the un-pinned object can still take writes during a gradual rollout or after
  a rollback
- both refusals run on every call, including collisions with plugin state the
  pinned object created on its own
- one call copies at most 16 pages and `done: true` means every table matches
- the report fields, and the purge refusals: incomplete copy vs source changed

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(codegen): gate only DO-backed auth on a jurisdiction move

Codegen refused a voice-only app that declared `.jurisdiction()` until it
added `{ pinAuthAndVoice: true }`, although nothing is at risk there. A
VoiceSessionDO keeps no storage: it holds the live socket and the utterance in
progress, and every transcript turn is an agent-thread row in the shards, which
the jurisdiction already pins. Pinning voice only drops the sessions live at the
deploy.

The JURISDICTION_MOVE gate now fires only for DO-backed auth, whose pinned
object does start empty until its rows are copied. A voice-only app passes
codegen and its voice namespaces are pinned through the worker's jurisdiction,
as they already were at runtime.

The acknowledgement is renamed `pinAuthAndVoice` -> `pinAuth` (and the IR field
`jurisdictionPinsAuthAndVoice` -> `jurisdictionPinsAuth`). It no longer
governs voice, and a name that says it does would tell a voice-only app it
needs it. On the pre-release branch that is a straight rename: the schema
option, the codegen discovery, the IR and emit option, the error hints, the
runtime message, the capability note and the docs all change here, with no
alias.

The JURISDICTION_MOVE hint and the "Pinning auth and voice" docs now describe
voice as pinned automatically and the acknowledgement as auth-only; the errors
reference is regenerated.
* **auth:** `.jurisdiction(j, { pinAuthAndVoice: true })` is now
`.jurisdiction(j, { pinAuth: true })`. The codegen IR field and `emitApp`
option `jurisdictionPinsAuthAndVoice` are now `jurisdictionPinsAuth`.

Tests (failing on the previous code first): a voice-only app with a
jurisdiction passes codegen and its generated worker carries the jurisdiction
and the voice agents; DO-backed auth is still refused without the
acknowledgement, and accepted with it.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* perf(auth): fingerprint the auth copy once per pass and stream it

The change check scanned the copied prefix of every table on every copy
call: the source digested each table up to its cursor, the target read its
whole record back, and the user check loaded every copied and every pinned
user key into memory. One call moves at most 1,600 rows, so a large table
needed many calls, each scanning a prefix that grew toward the whole table:
quadratic, and holding full tables in isolate memory.

- Fingerprints now run once per pass: only on the call that reaches the end of
  every table (and in purge). A table found changed there is marked for a
  re-scan (`rescan` op), and the next call reconciles it. Resuming a partial
  pass no longer re-reads what was already copied; a re-run after a finished
  copy still checks, since it reaches the end at once.
- Fingerprints stream from the SQL cursor, one row in memory at a time.
- The user check looks only at user rows above a stored `rowid` watermark
  and matches keys in SQL (`json_array`), so each call checks the sign-ups
  since the last one instead of the whole table.
- `status` computes the target's fingerprints only when asked.

A node:sqlite suite covers the move on the default run as well, which the
auth package's coverage floor needs now that the module is larger.

Test (workerd): a copy over several calls fingerprints on one call only; it
fails with a fingerprint added to every call.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* chore(api): regenerate the auth and errors snapshots after merging alpha

The merge kept this branch's side of `api-snapshots/auth.api.md` and
`errors.api.md` whole and dropped the entries alpha added (the session-sync
client plugin and IDENTITY_MISMATCH). Regenerated from a fresh build so both
sides are present; `api:check` passes.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(auth): refuse to copy from an un-pinned auth object after its purge

After a purge the un-pinned object materialises its schema again on its next
request, so a rollback to a build without the pin re-creates its tables empty.
A copy from it then read every table as fully deleted: the fingerprint check
marked them changed, the re-scan swept every row the pinned object still held
unchanged from the copy, and those users were deleted with no source left to
restore them from.

The purge now writes a tombstone (`__lunora_auth_purged__`) in the same
transaction as the drop. Every source-side step (manifest, page, fingerprints,
purge) refuses with the new AUTH_MOVE_SOURCE_PURGED (409) while it exists, and
the tombstone is excluded from the tables a copy or purge sees.

The purge also left the audit table's single-flight "already created" cache
pointing at the dropped table, so the first audit read after a purge failed
with "no such table". The object takes a fresh audit executor on purge.

Test (workerd, failing without the tombstone): copy, purge, the un-pinned object
serves again and takes a sign-up; copy and purge both refuse, and the pinned
object keeps every copied user and account.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

### Features

* **auth:** copy DO-backed auth into its jurisdiction-pinned object ([#841](https://github.com/anolilab/lunora/issues/841)) ([ea1a3d4](https://github.com/anolilab/lunora/commit/ea1a3d40ff7fc084d3340d2d75c2bfb2f2bb1300))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.142
* **@lunora/errors:** upgraded to 1.0.0-alpha.44
* **@lunora/platform:** upgraded to 1.0.0-alpha.40
* **@lunora/queue:** upgraded to 1.0.0-alpha.72
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.144
* **@lunora/workflow:** upgraded to 1.0.0-alpha.66
* **@lunora/do:** upgraded to 1.0.0-alpha.171
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.56
* **@lunora/runtime:** upgraded to 1.0.0-alpha.151
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.91
* **@lunora/storage:** upgraded to 1.0.0-alpha.84

## @lunora/platform-node [1.0.0-alpha.96](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.95...@lunora/platform-node@1.0.0-alpha.96) (2026-09-26)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.141
* **@lunora/errors:** upgraded to 1.0.0-alpha.43
* **@lunora/queue:** upgraded to 1.0.0-alpha.71
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.143
* **@lunora/workflow:** upgraded to 1.0.0-alpha.65
* **@lunora/do:** upgraded to 1.0.0-alpha.169
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.55
* **@lunora/runtime:** upgraded to 1.0.0-alpha.149
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.89
* **@lunora/storage:** upgraded to 1.0.0-alpha.83

## @lunora/platform-node [1.0.0-alpha.95](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.94...@lunora/platform-node@1.0.0-alpha.95) (2026-09-26)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.140
* **@lunora/errors:** upgraded to 1.0.0-alpha.42
* **@lunora/queue:** upgraded to 1.0.0-alpha.70
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.142
* **@lunora/workflow:** upgraded to 1.0.0-alpha.64
* **@lunora/do:** upgraded to 1.0.0-alpha.168
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.54
* **@lunora/runtime:** upgraded to 1.0.0-alpha.148
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.88
* **@lunora/storage:** upgraded to 1.0.0-alpha.82

## @lunora/platform-node [1.0.0-alpha.94](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.93...@lunora/platform-node@1.0.0-alpha.94) (2026-09-26)


### Dependencies

* **@lunora/workflow:** upgraded to 1.0.0-alpha.63
* **@lunora/runtime:** upgraded to 1.0.0-alpha.147

## @lunora/platform-node [1.0.0-alpha.93](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.92...@lunora/platform-node@1.0.0-alpha.93) (2026-09-25)

### ⚠ BREAKING CHANGES

* **queue,scheduler,workflow:** retryDeclinedMessage is now async and its message needs
`ack`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(workflow): end a decline wait before the step's timeout

A step's ctx.run waits out a DISPATCH_IN_PROGRESS decline in place for up to
the claim ceiling (15 minutes). A step whose timeout is shorter than that (the
engine default is 10 minutes) had the attempt timed out under the wait, and
the abandoned wait kept re-dispatching next to the retry.

Inside ctx.runStep the wait now reads the timeout from the config the engine
hands the attempt (Cloudflare's default when it names none), stops two seconds
before it, and rethrows the decline, so the attempt is charged once, to the
decline, and the next attempt picks the wait up. A rollback is bounded the
same way by its own config. A ctx.run in a raw ctx.step.do cannot see its
step's timeout and stays bounded by the claim alone; the docs say so.

On the real Workflows engine, with a 6s step timeout and eight declines, the
unfixed wait dispatched from attempt 1 after attempt 2 had begun.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* security(queue,scheduler): authenticate a re-enqueued copy's claimed id

A push consumer derives each message's replay-dedup ids from its id. The copy
it re-enqueues on a last-delivery decline carries the replaced message's id,
and the consumer unwrapped any body with that envelope's shape. A queue body
is app data, often forwarded from outside (a webhook ingest doing
send(await request.json())), so whoever controlled a body could choose the id
its calls ran under: be answered with another live message's cached results,
pre-fill that message's dedup slots so its calls were skipped, or, through
failure attribution, get that message acked and dropped in a shared batch.
The broker-assigned id could not be forged before; the envelope made it
forgeable. The scheduler's `requeuedFrom` marker had the same hole for a job
sent to the workpool queue by hand.

A copy is now accepted only with an HMAC-SHA256 over its claimed id and
payload, keyed by the admin token the consumer already holds to dispatch
(WebCrypto, so workerd and Node alike; domain-separated per package). Any
other body, including one that copies the envelope's shape or carries a MAC
under a different key, is delivered as-is under the broker's id.

- @lunora/queue: the envelope holds the id, the body as the JSON text of its
  wire encoding (so the MAC covers exact bytes and bigint/Date/bytes survive)
  and the MAC; it is sent as JSON. A copy that would exceed the 128 KB message
  limit, or a body with no wire encoding, is not sent: the delayed retry and
  the log stay. ctx.queues send/sendBatch refuse the reserved key. A
  dead-lettered copy is readable JSON.
- @lunora/scheduler: createQueueConsumer takes `requeue: { queue, secret }`
  in place of `queue`; `requeuedFrom` is honoured only with a valid
  `requeueMac`, and both fields are stripped before a QueueDispatch sees the
  job. QueueJob no longer declares `requeuedFrom`.
- @lunora/dispatch: signRequeue / verifyRequeue; DEFAULT_DISPATCH_TIMEOUT_MS is
  exported for the workflow wait.

Re-proved on the real workerd broker with the delay patched to 1s: deliveries
1-3 declined, the signed copy delivered as attempt 1 under the original id,
body and dedup id. A forged envelope sent straight through the binding is
delivered as-is under the broker's id.
* **queue,scheduler,workflow:** createQueueConsumer's `queue` option is now
`requeue: { queue, secret }`, and QueueJob drops `requeuedFrom`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(workflow): bound a rollback's decline wait by its own timeout

The previous commit said a rollback's wait was bounded by its own config. It
was bounded by `rollbackContext.ctx.config`, and on the local Workflows engine
that is the FORWARD step's config: a step with `timeout: "1 hour"` and
`rollbackConfig: { timeout: "7 seconds" }` handed its rollback
`ctx.config.timeout === "1 hour"`. So a rollback shorter than its step still
had its wait outlive the attempt, and one longer gave up early and reported a
compensation failed that would have completed. The rollback now reads
`step.rollbackConfig` (Cloudflare's 10-minute default when unset), and a
workerd test pins what the engine hands a rollback.

A re-check can find the claim gone and run the call, which could take the
runner's whole 30s and overrun the step timeout. Under a deadline each
re-check now gets no more timeoutMs than is left, and the wait ends while at
least a second remains.

The "Uncaught (in promise)" lines the timed workerd test prints are the engine
logging each failed step attempt: a plain throw in a raw step.do with no Lunora
code on the path prints the same line.

The Node host does not enforce step timeouts; its capability note and the
workflow docs now say the bound charges an attempt there that the host would
not have ended.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(workflow): give a decline back when a late pause overran its bound

The decline wait bounded each pause by the claim ceiling and the step deadline, but a timer
can fire late. On resuming past either bound it started another dispatch anyway, with a zero
or negative timeout, instead of returning the decline. It now re-checks both bounds after the
pause and rethrows the decline when either has passed.

The Node workflow note said rollbackConfig is ignored; the adapter ignores its retries, but
@lunora/workflow reads rollbackConfig.timeout to end a rollback's decline wait.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(workflow): end a decline wait only on a real overrun, not timer jitter

The previous change rethrew a decline whenever the time left after a pause was under the
one-dispatch margin. The pause is sized to leave exactly that margin, so ordinary timer jitter
tripped it: the final re-check before a step's timeout was skipped and the attempt was spent
early. It now gives the decline back only when the pause actually ran past the claim ceiling
or the deadline.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

### Bug Fixes

* **queue,scheduler,workflow:** close the last-delivery and step-timeout decline edges ([#829](https://github.com/anolilab/lunora/issues/829)) ([f3caafc](https://github.com/anolilab/lunora/commit/f3caafcab18a41ad84799a40dfbc197e4fa5f5b2))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.139
* **@lunora/platform:** upgraded to 1.0.0-alpha.39
* **@lunora/queue:** upgraded to 1.0.0-alpha.69
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.141
* **@lunora/workflow:** upgraded to 1.0.0-alpha.62
* **@lunora/do:** upgraded to 1.0.0-alpha.166
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.53
* **@lunora/runtime:** upgraded to 1.0.0-alpha.146
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.87
* **@lunora/storage:** upgraded to 1.0.0-alpha.81

## @lunora/platform-node [1.0.0-alpha.92](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.91...@lunora/platform-node@1.0.0-alpha.92) (2026-09-25)


### Dependencies

* **@lunora/queue:** upgraded to 1.0.0-alpha.68

## @lunora/platform-node [1.0.0-alpha.91](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.90...@lunora/platform-node@1.0.0-alpha.91) (2026-09-25)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.138
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.140
* **@lunora/do:** upgraded to 1.0.0-alpha.165
* **@lunora/runtime:** upgraded to 1.0.0-alpha.145
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.86

## @lunora/platform-node [1.0.0-alpha.90](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.89...@lunora/platform-node@1.0.0-alpha.90) (2026-09-25)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.137
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.139

## @lunora/platform-node [1.0.0-alpha.89](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.88...@lunora/platform-node@1.0.0-alpha.89) (2026-09-25)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.136
* **@lunora/platform:** upgraded to 1.0.0-alpha.38
* **@lunora/queue:** upgraded to 1.0.0-alpha.67
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.138
* **@lunora/do:** upgraded to 1.0.0-alpha.164
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.52
* **@lunora/runtime:** upgraded to 1.0.0-alpha.144
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.85
* **@lunora/storage:** upgraded to 1.0.0-alpha.80

## @lunora/platform-node [1.0.0-alpha.88](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.87...@lunora/platform-node@1.0.0-alpha.88) (2026-09-25)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.135
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.137
* **@lunora/do:** upgraded to 1.0.0-alpha.163
* **@lunora/runtime:** upgraded to 1.0.0-alpha.143
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.84

## @lunora/platform-node [1.0.0-alpha.87](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.86...@lunora/platform-node@1.0.0-alpha.87) (2026-09-25)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.134
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.136

## @lunora/platform-node [1.0.0-alpha.86](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.85...@lunora/platform-node@1.0.0-alpha.86) (2026-09-25)

### Features

* **vectors:** re-embed a table when its declared model changes ([#820](https://github.com/anolilab/lunora/issues/820)) ([ddbafa6](https://github.com/anolilab/lunora/commit/ddbafa6c35bf9b3d9ae68ed3db115465da876d38))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.133
* **@lunora/platform:** upgraded to 1.0.0-alpha.37
* **@lunora/queue:** upgraded to 1.0.0-alpha.66
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.135
* **@lunora/do:** upgraded to 1.0.0-alpha.162
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.51
* **@lunora/runtime:** upgraded to 1.0.0-alpha.142
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.83
* **@lunora/storage:** upgraded to 1.0.0-alpha.79

## @lunora/platform-node [1.0.0-alpha.85](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.84...@lunora/platform-node@1.0.0-alpha.85) (2026-09-25)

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

* **@lunora/d1:** upgraded to 1.0.0-alpha.132
* **@lunora/platform:** upgraded to 1.0.0-alpha.36
* **@lunora/queue:** upgraded to 1.0.0-alpha.65
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.134
* **@lunora/do:** upgraded to 1.0.0-alpha.161
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.50
* **@lunora/runtime:** upgraded to 1.0.0-alpha.141
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.82
* **@lunora/storage:** upgraded to 1.0.0-alpha.78

## @lunora/platform-node [1.0.0-alpha.84](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.83...@lunora/platform-node@1.0.0-alpha.84) (2026-09-25)

### ⚠ BREAKING CHANGES

* **queue,workflow:** the id formats changed. An instance in flight when this
deploys re-derives new ids on its next replay: a ctx.run that already applied
under the old id can apply once more, and a parent that already spawned
children re-spawns them under the new child ids (the old children still run
and finish, but the parent now joins the new ones).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(queue,workflow): stop dispatch declines spending retry budgets

A shard answers `409 DISPATCH_IN_PROGRESS` when a dispatch id is already
running: the caller's own earlier attempt is still executing. The decline is
retryable, so the queue consumer rethrew the batch and a workflow step threw,
and both runtimes charged it as a failed attempt. That is reachable with
defaults: `ctx.run` gives up after 30s with a retryable 503 while the shard
keeps running the action, and every redelivery during that run meets the
claim. With the default zero retry_delay a `maxRetries: 3` queue spent its
whole budget on declines within seconds and dropped the message (no DLQ) while
the action was still running; on the real broker a message saw attempts 1, 2
and 3 inside two seconds and was gone. A workflow step at the engine's default
retries errored the instance for any action over about five and a half
minutes; on the real engine three declines against `limit: 2` errored it.

Both now bound declines by the shard claim's fifteen-minute ceiling, exported
from @lunora/dispatch as DISPATCH_CLAIM_CEILING_MS (pinned equal to
@lunora/do's IN_FLIGHT_CLAIM_CEILING_MS) alongside `isDispatchDecline`:

- Queues have no uncounted retry, so a declined message is retried with
  `delaySeconds` equal to the ceiling. The claim cannot outlive that delay, so
  one claim costs at most one attempt; the next delivery is served the
  finished result or runs the call if the first attempt died. It is never
  acked. A decline on a message's last delivery cannot be saved by a delay;
  that case is retried anyway and logged, naming the DLQ-or-drop outcome.
  The scheduler's queue workpool consumer had the same flaw and gets the
  same delayed retry.
- A workflow waits a decline out inside the call: the same id is re-dispatched
  after 1s doubling to 30s pauses until it is served, for at most the ceiling
  since the first decline, then the decline is rethrown to the engine's
  ordinary retry. A step `timeout` shorter than the wait (Cloudflare's default
  is ten minutes) can still charge one attempt.

The guarantee stays at-least-once in both: a decline is never treated as done.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* docs(platform): state the dispatch gap in the Node queues rating

The Node `queues` note rated the host "emulated" without saying that
message.run and ctx.run POST to /_lunora/scheduler/dispatch, which
@lunora/platform-node serves no HTTP for, so a queue handler that calls a
Lunora function fails at runtime. The `workflows` note already disclosed the
same gap for ctx.run; the two now agree. The platform-node docs table is
updated in step (lint:node-capabilities-docs).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* docs(queue,workflow): document dispatch declines and the dedup window

The workflow docs still said two concurrent action dispatches of one id "can
both miss the cache and both run". The shard's in-flight claim now declines
the second with 409 DISPATCH_IN_PROGRESS; the section says so, including the
fifteen-minute ceiling past which a still-running handler can be run over.

Both pages now describe what a decline costs: a workflow waits it out inside
the call without spending the step's retries, and a queue retries the message
after the claim ceiling so a slow call costs at most one attempt, with the
last-delivery case called out. The queue page also gains what it never
stated: message.run's replay-dedup ids expire with the shard's 24-hour dedup
window, so a redelivery later than that re-applies its calls. The workflow
page documents the workflow-scoped id format, and the queue page notes that
reconcile now keeps an existing consumer's tuning in step with defineQueue.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* chore(api): accept the dispatch and workflow surface changes

@lunora/dispatch exports DISPATCH_CLAIM_CEILING_MS and isDispatchDecline;
createRunStep's deps take dedupNamespace in place of instanceId.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(config): retune queue consumers in place and report them apart

Retuning an existing consumer rewrote the whole `queues` node through one
applyModify, which drops every comment inside it, reorders producers and
consumers and expands one-line entries. Retuning happens on every tuning
drift, and the consumers that drift are the hand-tuned ones that carry
comments. Each drifted field is now written at its own path
(`queues.consumers[i].<key>`); the whole-block write remains only for
appending a missing producer or consumer.

A retune was also pushed into `added`, so `lunora deploy` logged a
max_retries change as "provisioned bindings". ReconcileBindingsResult gains
an `updated` list, and the deploy command and the Vite plugin log it on its
own line.

The five tuning `if` blocks become a CONSUMER_TUNING_KEYS table, which also
lets QueueConsumerEntry declare its keys instead of an index signature.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(dispatch): recognise claim declines by a shard-set header

isDispatchDecline trusted the `DISPATCH_IN_PROGRESS` code, which the shard
echoes from any handler-thrown LunoraError. An action forwarding a nested
decline therefore made its workflow caller re-run it for fifteen minutes and
parked its queue message for fifteen. The shard's claim path now sets
`x-lunora-dispatch-declined: 1` on its decline, a header no handler can set on
the dispatch response; the runner carries it onto the rebuilt error and
isDispatchDecline requires it. SchedulerDO's uncharged re-arm keys on the same
header, so a handler-thrown error with that code is charged as the failure it
is.

The claim ceiling, the code and the header name live in
shared/dispatch-claim.ts, inlined into @lunora/do, @lunora/dispatch and
@lunora/scheduler, replacing two hand-kept 900_000 literals and the
cross-package equality test that `test:affected` would not have rerun.

One decline policy, owned by @lunora/dispatch: retryDeclinedMessage retries
past the ceiling (DISPATCH_DECLINE_RETRY_DELAY_SECONDS) and logs a decline on
a message's last delivery. @lunora/queue and the scheduler's queue workpool
both call it, so the workpool gains the last-delivery log;
QueueConsumerOptions takes an optional `maxRetries` to recognise that
delivery. Also: a declaredMaxRetries helper in the queue consumer and a
private isDispatchFailure brand check in the runner.

The queue capture record's deadLettered comment now also states that
reconcile never removes an option taken out of defineQueue and never writes
`env.<name>` blocks.

Cleanup alongside: wait-out-decline.ts is renamed wait-out-declines.ts after
its export; the workerd test workers mark their fake declines with the header,
the queue one passes the decline env and fetch to every batch (smokeQueue
makes no dispatch), and the workflow one installs its origin routing once at
module scope.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* docs(queue): state what reconcile leaves alone and what a decline costs

Reconcile keeps declared tuning in step but never removes an option taken
out of defineQueue and never writes `env.<name>` blocks; the page now says
both. It also says plainly that a declined message waits the full fifteen
minutes even when the action behind it finishes seconds later, since the
consumer cannot see it finish.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* chore(api): accept the decline policy and reconcile surface changes

@lunora/dispatch exports retryDeclinedMessage, DeclinedMessageLike,
DISPATCH_DECLINE_RETRY_DELAY_SECONDS and DEFAULT_QUEUE_MAX_RETRIES;
ReconcileBindingsResult gains `updated`; QueueConsumerOptions gains
`maxRetries`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

### Bug Fixes

* **queue,workflow:** dispatch declines, workflow-scoped dedup ids, queue tuning deploy ([#817](https://github.com/anolilab/lunora/issues/817)) ([7c90b21](https://github.com/anolilab/lunora/commit/7c90b21d9218452dc8f04be13d39ab23463efebb))
* **search:** key fts5 companions by a rowid map and guard backfills ([#819](https://github.com/anolilab/lunora/issues/819)) ([8d57122](https://github.com/anolilab/lunora/commit/8d5712261cb2d5dc051b7db0f061c376fb995304))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.131
* **@lunora/queue:** upgraded to 1.0.0-alpha.64
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.133
* **@lunora/workflow:** upgraded to 1.0.0-alpha.61
* **@lunora/do:** upgraded to 1.0.0-alpha.160
* **@lunora/runtime:** upgraded to 1.0.0-alpha.140
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.81

## @lunora/platform-node [1.0.0-alpha.83](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.82...@lunora/platform-node@1.0.0-alpha.83) (2026-09-25)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.130
* **@lunora/platform:** upgraded to 1.0.0-alpha.34
* **@lunora/queue:** upgraded to 1.0.0-alpha.63
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.132
* **@lunora/do:** upgraded to 1.0.0-alpha.159
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.49
* **@lunora/runtime:** upgraded to 1.0.0-alpha.139
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.80
* **@lunora/storage:** upgraded to 1.0.0-alpha.77

## @lunora/platform-node [1.0.0-alpha.82](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.81...@lunora/platform-node@1.0.0-alpha.82) (2026-09-24)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.129
* **@lunora/errors:** upgraded to 1.0.0-alpha.41
* **@lunora/queue:** upgraded to 1.0.0-alpha.62
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.131
* **@lunora/workflow:** upgraded to 1.0.0-alpha.60
* **@lunora/do:** upgraded to 1.0.0-alpha.158
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.48
* **@lunora/runtime:** upgraded to 1.0.0-alpha.138
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.79
* **@lunora/storage:** upgraded to 1.0.0-alpha.76

## @lunora/platform-node [1.0.0-alpha.81](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.80...@lunora/platform-node@1.0.0-alpha.81) (2026-09-24)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.128
* **@lunora/errors:** upgraded to 1.0.0-alpha.40
* **@lunora/queue:** upgraded to 1.0.0-alpha.61
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.130
* **@lunora/workflow:** upgraded to 1.0.0-alpha.59
* **@lunora/do:** upgraded to 1.0.0-alpha.157
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.47
* **@lunora/runtime:** upgraded to 1.0.0-alpha.136
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.78
* **@lunora/storage:** upgraded to 1.0.0-alpha.75

## @lunora/platform-node [1.0.0-alpha.80](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.79...@lunora/platform-node@1.0.0-alpha.80) (2026-09-23)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.127
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.129

## @lunora/platform-node [1.0.0-alpha.79](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.78...@lunora/platform-node@1.0.0-alpha.79) (2026-09-23)

### ⚠ BREAKING CHANGES

* `SpanEvent` gains an optional `sampled` field; a sink that
enumerates the shape must accept it.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

* fix(do): fold the ctx.db summary tally onto the dispatch root span

`instrumentDatabase: "summary"` is the default whenever a sink is configured. It
counted every `ctx.db` call on the hot path and then threw the tally away for
the commonest handler shape there is — one that reads `ctx.db` and nothing else:

- the dispatch `finally` recorded the root span only when the handler had also
  touched `ctx.trace` or `ctx.span`, so a db-only dispatch minted no span at
  all; and
- even when a root span WAS recorded, `recordDispatchRootSpan` built the
  attribute bag only inside the `collector !== undefined` branch, so the
  counters were dropped again unless the handler had opened `ctx.span`.

A non-empty tally now counts as root-span content (`hasRootSpanContent`, shared
by the dispatch and trigger gates so they cannot drift), and the attributes are
assembled whether or not a wide event exists. A dispatch that ran no queries and
recorded nothing still mints nothing, so the bounded span ring keeps its
"traces worth looking at" property.

No new export traffic: `exportWideEvent` still requires a `ctx.span` collector,
so this adds no `lunora.dispatch` log record.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

* fix(container): keep an errored span when the head decision dropped its trace

The container gated span export on `parent?.sampled !== false` alone, with no
error re-check — so a failure inside a head-sampled-out trace was the one thing
that never reached the collector. That is the exact case the tail bias exists
for, and the worker and the shard both apply it.

`emitSpan` now calls `shouldExportTrace` from `shared/sampling`, the same
decision the worker's `emitRpcEvent` and the shard's dispatch `finally` take, so
there is one implementation of head-verdict-plus-tail-bias rather than three
spellings of it. The toggle comes from a new `alwaysSampleErrors` option
falling back to `LUNORA_SAMPLE_ERRORS` (`"0"` turns it off), mirroring how the
shard reads `x-lunora-sample-errors` so all three tiers default to keep.

Scoped per span, and documented as such: a container is a long-running process
with no dispatch boundary to re-decide at, so a span that already settled `ok`
before a sibling failed is not retro-exported. That matches what the worker does
with its own dispatch events.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

* feat(platform): rate the telemetry surfaces that need a host primitive

No telemetry surface carried a `PlatformCapabilities` rating, so the two that
genuinely depend on platform-injected request metadata degraded silently off
Cloudflare with nothing recording that they would.

Three keys, each rated on both targets with the reasoning in its docblock:

- `edgeRequestMetadata` — `request.cf`. Both the
  `trustInboundTraceContext: "mtls"` trust signal and the OTLP placement
  resource detector read it directly, and a host that injects none turns the
  first into "never trust" and the second into "not Cloudflare".
- `hostTraceFusion` — the sink's `fuseCloudflareTraces` opt-in, the one
  telemetry surface that reaches past `ShardHost` into a provider API
  (`cloudflare:workers`' `tracing.enterSpan`).
- `logArchive` — reading the durable `ctx.log` archive back, which needs an
  Iceberg catalog over the object store and an SQL engine to query it, not just
  a bucket.

All three are advisory by nature, recorded as such in the module doc: each is
configured through a `createWorker` argument or an `ObservabilitySink` field,
neither of which codegen reads, so there is no app-side declaration to gate on.
The rest of the pipeline (`ctx.log`, `ctx.trace`, `ctx.span`, `ctx.metrics`,
traced `ctx.fetch`, W3C propagation) deliberately gets no key — it is sink
callbacks over the `fetch` global and needs no host primitive.

Where that silence actually bit, the diagnostic now lands at the only tier that
can observe it: a dropped inbound trace under a named trust signal whose
metadata bag is absent from the request warns once, naming the signal, instead
of being silenced along with the deliberate `true`/`false` answers.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

* docs(observability): state what sampling covers on the batch and container paths

The sampling page claimed a trace is kept or dropped whole across every tier,
which the batch dispatch path and the container exporter did not do. Both now
do, so the page says so explicitly rather than leaving the reader to assume it:
a batch rides one verdict, and a container applies the tail bias with the one
honest limit its lack of a dispatch boundary imposes.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

* feat(container): propagate the dispatch's tail-bias toggle to the container tier

A container previously learned the tail-bias verdict only from its own
`LUNORA_SAMPLE_ERRORS` env var, so it agreed with the worker and the shard
because their defaults coincided rather than because it had been told. An
operator who set `sampling.alwaysSampleErrors: false` on `createWorker` got a
container that kept exporting errored spans of dropped traces.

The verdict now travels the whole way, beside the `traceparent` it belongs
with:

- the shard reads `x-lunora-sample-errors` once into a request-scoped field and
  exposes it as `getCurrentSampleErrors()` — in the same `RequestScope` as
  `traceparent`, since re-pinning one but not the other would send a parked
  request's verdict to the container;
- codegen emits it as the fifth argument to `createContainerContext`, which
  stamps the header onto every outbound container request (`get` / `any` /
  `pool` / `.port()` / `exec`);
- `createContainerTelemetry` gains a `request` option that reads both halves off
  the inbound request, so a container handler does not have to know which header
  carries what.

Absent stays distinguishable from `"0"`: a dispatch that propagated no verdict
(an alarm, a subscription re-run, a non-Lunora caller) omits the header and
leaves the container on its own configuration, rather than being told "off".
The env fallback is kept for the case it still serves — a one-shot container
started with a fixed context and no request to read — and the precedence
(explicit option, then request, then env, then tier default) is stated once, at
the point of resolution.

The header name moves to `shared/sampling.ts`, next to the decision it belongs
to, rather than being spelled out at each of the four sites that now use it.

Internally the container client carries one `OutboundTraceContext` object
instead of threading a bare `traceparent` positional through six helpers, so a
future addition cannot be forwarded by some paths and dropped by others.
* `createContainerContext` takes a fifth `sampleErrors`
parameter. Generated code passes it; a hand-written caller that omits it keeps
the previous behaviour.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

* fix(runtime): mint a span id per shard in a batched dispatch

The batch built its sub-request headers ONCE, outside the per-shard fan-out, so
`injectTraceContext` stamped a single span id into a `traceparent` that every
shard then received.

Each shard runs its own dispatch and adopts the id it is handed as that
dispatch's root (`resolveTraceAnchor` takes the inbound `parentSpanId`), then
stamps it onto its `lunora.dispatch` wide event, every `ctx.log` record, and the
parent of every `ctx.trace` child. Two shards in one batch therefore put
unrelated work on the wire under a single `(traceId, spanId)`, and a collector
resolves that inconsistently — merge, last-write, or duplicate.

The header bag is now built inside the loop with a span id minted per shard, and
each entry event parents to the span its OWN shard received rather than to the
batch root. That also groups a batch's waterfall by the hop that actually
carried each entry instead of flattening every entry under one bar.

This is the rule the per-entry ids already followed, one level up and across
processes: the comment on `entryTraceFields` describing why entries may not
share an id applies just as much to the `traceparent`, and that is the one that
mints spans in another process.

The regression test asserts uniqueness over the whole batch's id set rather than
comparing ids pairwise, across a three-shard fixture — a pairwise check written
against two shards passes while a third collides.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

* docs(platform): qualify when the Node log archive fails closed

The Node `logArchive` note read as though the admin route always answers
`LOG_ARCHIVE_NOT_CONFIGURED` on this host. It does not: the route is registered
here like anywhere else, and that code is returned only while the `logArchive`
table or the R2 SQL credentials are absent. Configure both and the route stops
failing closed — it builds an R2 SQL client and queries Cloudflare's API over
the network, which is not this host serving the archive.

The rating is unchanged and still honest; what was wrong was the reason given
for it.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

### Bug Fixes

* five defects in the trace/metric export path ([#794](https://github.com/anolilab/lunora/issues/794)) ([ee1c1a7](https://github.com/anolilab/lunora/commit/ee1c1a7f15e5ee1178a9bf1f0fb8420283e7f004))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.126
* **@lunora/platform:** upgraded to 1.0.0-alpha.33
* **@lunora/queue:** upgraded to 1.0.0-alpha.60
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.128
* **@lunora/do:** upgraded to 1.0.0-alpha.156
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.46
* **@lunora/runtime:** upgraded to 1.0.0-alpha.135
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.77
* **@lunora/storage:** upgraded to 1.0.0-alpha.74

## @lunora/platform-node [1.0.0-alpha.78](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.77...@lunora/platform-node@1.0.0-alpha.78) (2026-09-23)


### Dependencies

* **@lunora/workflow:** upgraded to 1.0.0-alpha.58
* **@lunora/do:** upgraded to 1.0.0-alpha.155
* **@lunora/runtime:** upgraded to 1.0.0-alpha.134

## @lunora/platform-node [1.0.0-alpha.77](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.76...@lunora/platform-node@1.0.0-alpha.77) (2026-09-23)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.125
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.127
* **@lunora/do:** upgraded to 1.0.0-alpha.152
* **@lunora/runtime:** upgraded to 1.0.0-alpha.132
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.76

## @lunora/platform-node [1.0.0-alpha.76](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.75...@lunora/platform-node@1.0.0-alpha.76) (2026-09-22)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.124
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.126
* **@lunora/do:** upgraded to 1.0.0-alpha.150
* **@lunora/runtime:** upgraded to 1.0.0-alpha.130
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.75

## @lunora/platform-node [1.0.0-alpha.75](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.74...@lunora/platform-node@1.0.0-alpha.75) (2026-09-22)


### Dependencies

* **@lunora/workflow:** upgraded to 1.0.0-alpha.57
* **@lunora/runtime:** upgraded to 1.0.0-alpha.129

## @lunora/platform-node [1.0.0-alpha.74](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.73...@lunora/platform-node@1.0.0-alpha.74) (2026-09-21)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.123
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.125
* **@lunora/workflow:** upgraded to 1.0.0-alpha.56
* **@lunora/do:** upgraded to 1.0.0-alpha.148
* **@lunora/runtime:** upgraded to 1.0.0-alpha.127
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.74

## @lunora/platform-node [1.0.0-alpha.73](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.72...@lunora/platform-node@1.0.0-alpha.73) (2026-09-19)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.122
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.124
* **@lunora/do:** upgraded to 1.0.0-alpha.146
* **@lunora/runtime:** upgraded to 1.0.0-alpha.126
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.73

## @lunora/platform-node [1.0.0-alpha.72](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.71...@lunora/platform-node@1.0.0-alpha.72) (2026-09-13)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.121
* **@lunora/errors:** upgraded to 1.0.0-alpha.39
* **@lunora/queue:** upgraded to 1.0.0-alpha.59
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.123
* **@lunora/workflow:** upgraded to 1.0.0-alpha.55
* **@lunora/do:** upgraded to 1.0.0-alpha.144
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.45
* **@lunora/runtime:** upgraded to 1.0.0-alpha.124
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.72
* **@lunora/storage:** upgraded to 1.0.0-alpha.73

## @lunora/platform-node [1.0.0-alpha.71](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.70...@lunora/platform-node@1.0.0-alpha.71) (2026-09-13)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.120
* **@lunora/errors:** upgraded to 1.0.0-alpha.38
* **@lunora/queue:** upgraded to 1.0.0-alpha.58
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.122
* **@lunora/workflow:** upgraded to 1.0.0-alpha.54
* **@lunora/do:** upgraded to 1.0.0-alpha.143
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.44
* **@lunora/runtime:** upgraded to 1.0.0-alpha.123
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.71
* **@lunora/storage:** upgraded to 1.0.0-alpha.72

## @lunora/platform-node [1.0.0-alpha.70](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.69...@lunora/platform-node@1.0.0-alpha.70) (2026-09-13)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.119
* **@lunora/errors:** upgraded to 1.0.0-alpha.37
* **@lunora/queue:** upgraded to 1.0.0-alpha.57
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.121
* **@lunora/workflow:** upgraded to 1.0.0-alpha.53
* **@lunora/do:** upgraded to 1.0.0-alpha.142
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.43
* **@lunora/runtime:** upgraded to 1.0.0-alpha.122
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.70
* **@lunora/storage:** upgraded to 1.0.0-alpha.71

## @lunora/platform-node [1.0.0-alpha.69](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.68...@lunora/platform-node@1.0.0-alpha.69) (2026-09-12)

### Bug Fixes

* **platform-node:** apply the limits R2 and Queues apply ([#741](https://github.com/anolilab/lunora/issues/741)) ([c0d69f5](https://github.com/anolilab/lunora/commit/c0d69f553adb22336bc4d53a7755cec71fe0a15f))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.118
* **@lunora/platform:** upgraded to 1.0.0-alpha.32
* **@lunora/queue:** upgraded to 1.0.0-alpha.56
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.119
* **@lunora/do:** upgraded to 1.0.0-alpha.140
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.42
* **@lunora/runtime:** upgraded to 1.0.0-alpha.120
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.68
* **@lunora/storage:** upgraded to 1.0.0-alpha.70

## @lunora/platform-node [1.0.0-alpha.68](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.67...@lunora/platform-node@1.0.0-alpha.68) (2026-09-12)

### ⚠ BREAKING CHANGES

* **studio,do:** `TablePage` now carries `sqlColumns`, the table's physical
column names. A caller feeding columns to anything SQL-shaped wants that list,
not `columns`.


Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

Co-authored-by: Claude Opus 5 <noreply@anthropic.com>

### Bug Fixes

* **platform-node:** emulate workflow step retries and rollbacks ([#719](https://github.com/anolilab/lunora/issues/719)) ([80c71da](https://github.com/anolilab/lunora/commit/80c71dab952e8718ca92306aff2799834e2d722d))
* **studio,do:** make SQL surfaces report what the DB holds ([#729](https://github.com/anolilab/lunora/issues/729)) ([b756d58](https://github.com/anolilab/lunora/commit/b756d58859dce16ad1fd2d7050e6f97bb437cbfc))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.117
* **@lunora/platform:** upgraded to 1.0.0-alpha.31
* **@lunora/queue:** upgraded to 1.0.0-alpha.55
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.118
* **@lunora/do:** upgraded to 1.0.0-alpha.138
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.41
* **@lunora/runtime:** upgraded to 1.0.0-alpha.119
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.66
* **@lunora/storage:** upgraded to 1.0.0-alpha.69

## @lunora/platform-node [1.0.0-alpha.67](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.66...@lunora/platform-node@1.0.0-alpha.67) (2026-09-12)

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

* **@lunora/d1:** upgraded to 1.0.0-alpha.116
* **@lunora/errors:** upgraded to 1.0.0-alpha.36
* **@lunora/platform:** upgraded to 1.0.0-alpha.30
* **@lunora/queue:** upgraded to 1.0.0-alpha.54
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.116
* **@lunora/workflow:** upgraded to 1.0.0-alpha.51
* **@lunora/do:** upgraded to 1.0.0-alpha.136
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.40
* **@lunora/runtime:** upgraded to 1.0.0-alpha.116
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.64
* **@lunora/storage:** upgraded to 1.0.0-alpha.68

## @lunora/platform-node [1.0.0-alpha.66](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.65...@lunora/platform-node@1.0.0-alpha.66) (2026-09-12)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.135
* **@lunora/runtime:** upgraded to 1.0.0-alpha.115
* **@lunora/storage:** upgraded to 1.0.0-alpha.67

## @lunora/platform-node [1.0.0-alpha.65](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.64...@lunora/platform-node@1.0.0-alpha.65) (2026-09-11)

### Bug Fixes

* **platform-node:** serialize writes on one lock ([#696](https://github.com/anolilab/lunora/issues/696)) ([00c3c35](https://github.com/anolilab/lunora/commit/00c3c35d59d5aca62e05846a9ee739dc278db878))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.134
* **@lunora/runtime:** upgraded to 1.0.0-alpha.114
* **@lunora/storage:** upgraded to 1.0.0-alpha.66

## @lunora/platform-node [1.0.0-alpha.64](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.63...@lunora/platform-node@1.0.0-alpha.64) (2026-09-11)


### Dependencies

* **@lunora/workflow:** upgraded to 1.0.0-alpha.50
* **@lunora/do:** upgraded to 1.0.0-alpha.133
* **@lunora/runtime:** upgraded to 1.0.0-alpha.113
* **@lunora/storage:** upgraded to 1.0.0-alpha.65

## @lunora/platform-node [1.0.0-alpha.63](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.62...@lunora/platform-node@1.0.0-alpha.63) (2026-09-10)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.115
* **@lunora/platform:** upgraded to 1.0.0-alpha.29
* **@lunora/queue:** upgraded to 1.0.0-alpha.53
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.115
* **@lunora/do:** upgraded to 1.0.0-alpha.132
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.39
* **@lunora/runtime:** upgraded to 1.0.0-alpha.112
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.63
* **@lunora/storage:** upgraded to 1.0.0-alpha.64

## @lunora/platform-node [1.0.0-alpha.62](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.61...@lunora/platform-node@1.0.0-alpha.62) (2026-09-10)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.131
* **@lunora/runtime:** upgraded to 1.0.0-alpha.111
* **@lunora/storage:** upgraded to 1.0.0-alpha.63

## @lunora/platform-node [1.0.0-alpha.61](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.60...@lunora/platform-node@1.0.0-alpha.61) (2026-09-08)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.130
* **@lunora/runtime:** upgraded to 1.0.0-alpha.110
* **@lunora/storage:** upgraded to 1.0.0-alpha.62

## @lunora/platform-node [1.0.0-alpha.60](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.59...@lunora/platform-node@1.0.0-alpha.60) (2026-09-08)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.129
* **@lunora/runtime:** upgraded to 1.0.0-alpha.109
* **@lunora/storage:** upgraded to 1.0.0-alpha.61

## @lunora/platform-node [1.0.0-alpha.59](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.58...@lunora/platform-node@1.0.0-alpha.59) (2026-09-08)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.128
* **@lunora/runtime:** upgraded to 1.0.0-alpha.108
* **@lunora/storage:** upgraded to 1.0.0-alpha.60

## @lunora/platform-node [1.0.0-alpha.58](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.57...@lunora/platform-node@1.0.0-alpha.58) (2026-09-08)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.114
* **@lunora/platform:** upgraded to 1.0.0-alpha.28
* **@lunora/queue:** upgraded to 1.0.0-alpha.52
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.114
* **@lunora/do:** upgraded to 1.0.0-alpha.127
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.38
* **@lunora/runtime:** upgraded to 1.0.0-alpha.107
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.62
* **@lunora/storage:** upgraded to 1.0.0-alpha.59

## @lunora/platform-node [1.0.0-alpha.57](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.56...@lunora/platform-node@1.0.0-alpha.57) (2026-09-08)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.126
* **@lunora/runtime:** upgraded to 1.0.0-alpha.106
* **@lunora/storage:** upgraded to 1.0.0-alpha.58

## @lunora/platform-node [1.0.0-alpha.56](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.55...@lunora/platform-node@1.0.0-alpha.56) (2026-09-08)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.125
* **@lunora/runtime:** upgraded to 1.0.0-alpha.105
* **@lunora/storage:** upgraded to 1.0.0-alpha.57

## @lunora/platform-node [1.0.0-alpha.55](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.54...@lunora/platform-node@1.0.0-alpha.55) (2026-09-07)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.124
* **@lunora/runtime:** upgraded to 1.0.0-alpha.104
* **@lunora/storage:** upgraded to 1.0.0-alpha.56

## @lunora/platform-node [1.0.0-alpha.54](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.53...@lunora/platform-node@1.0.0-alpha.54) (2026-09-07)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.113
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.113
* **@lunora/do:** upgraded to 1.0.0-alpha.123
* **@lunora/runtime:** upgraded to 1.0.0-alpha.103
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.61

## @lunora/platform-node [1.0.0-alpha.53](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.52...@lunora/platform-node@1.0.0-alpha.53) (2026-09-07)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.112
* **@lunora/errors:** upgraded to 1.0.0-alpha.35
* **@lunora/queue:** upgraded to 1.0.0-alpha.51
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.112
* **@lunora/workflow:** upgraded to 1.0.0-alpha.49
* **@lunora/do:** upgraded to 1.0.0-alpha.122
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.37
* **@lunora/runtime:** upgraded to 1.0.0-alpha.102
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.60
* **@lunora/storage:** upgraded to 1.0.0-alpha.55

## @lunora/platform-node [1.0.0-alpha.52](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.51...@lunora/platform-node@1.0.0-alpha.52) (2026-09-06)


### Dependencies

* **@lunora/queue:** upgraded to 1.0.0-alpha.50

## @lunora/platform-node [1.0.0-alpha.51](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.50...@lunora/platform-node@1.0.0-alpha.51) (2026-09-06)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.111
* **@lunora/errors:** upgraded to 1.0.0-alpha.33
* **@lunora/queue:** upgraded to 1.0.0-alpha.48
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.111
* **@lunora/workflow:** upgraded to 1.0.0-alpha.47
* **@lunora/do:** upgraded to 1.0.0-alpha.121
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.35
* **@lunora/runtime:** upgraded to 1.0.0-alpha.97
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.58
* **@lunora/storage:** upgraded to 1.0.0-alpha.53

## @lunora/platform-node [1.0.0-alpha.50](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.49...@lunora/platform-node@1.0.0-alpha.50) (2026-09-05)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.110
* **@lunora/platform:** upgraded to 1.0.0-alpha.27
* **@lunora/queue:** upgraded to 1.0.0-alpha.47
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.110
* **@lunora/do:** upgraded to 1.0.0-alpha.120
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.34
* **@lunora/runtime:** upgraded to 1.0.0-alpha.96
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.57
* **@lunora/storage:** upgraded to 1.0.0-alpha.52

## @lunora/platform-node [1.0.0-alpha.49](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.48...@lunora/platform-node@1.0.0-alpha.49) (2026-09-05)

### Bug Fixes

* **auth,sql-store,codegen:** stop the auth migrator killing the isolate, and the global sweep re-running per request ([#613](https://github.com/anolilab/lunora/issues/613)) ([f170c82](https://github.com/anolilab/lunora/commit/f170c82b07857dad3053660d558a513e484309e8)), closes [#599](https://github.com/anolilab/lunora/issues/599) [#601](https://github.com/anolilab/lunora/issues/601) [#600](https://github.com/anolilab/lunora/issues/600) [#601](https://github.com/anolilab/lunora/issues/601)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.109
* **@lunora/errors:** upgraded to 1.0.0-alpha.32
* **@lunora/queue:** upgraded to 1.0.0-alpha.46
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.109
* **@lunora/workflow:** upgraded to 1.0.0-alpha.46
* **@lunora/do:** upgraded to 1.0.0-alpha.118
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.33
* **@lunora/runtime:** upgraded to 1.0.0-alpha.94
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.56
* **@lunora/storage:** upgraded to 1.0.0-alpha.51

## @lunora/platform-node [1.0.0-alpha.48](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.47...@lunora/platform-node@1.0.0-alpha.48) (2026-09-04)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.108

## @lunora/platform-node [1.0.0-alpha.47](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.46...@lunora/platform-node@1.0.0-alpha.47) (2026-09-04)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.107
* **@lunora/workflow:** upgraded to 1.0.0-alpha.45
* **@lunora/runtime:** upgraded to 1.0.0-alpha.92

## @lunora/platform-node [1.0.0-alpha.46](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.45...@lunora/platform-node@1.0.0-alpha.46) (2026-09-04)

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

* **@lunora/d1:** upgraded to 1.0.0-alpha.106
* **@lunora/errors:** upgraded to 1.0.0-alpha.31
* **@lunora/platform:** upgraded to 1.0.0-alpha.26
* **@lunora/queue:** upgraded to 1.0.0-alpha.45
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.108
* **@lunora/workflow:** upgraded to 1.0.0-alpha.44
* **@lunora/do:** upgraded to 1.0.0-alpha.117
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.32
* **@lunora/runtime:** upgraded to 1.0.0-alpha.91
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.55
* **@lunora/storage:** upgraded to 1.0.0-alpha.50

## @lunora/platform-node [1.0.0-alpha.45](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.44...@lunora/platform-node@1.0.0-alpha.45) (2026-09-03)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.105
* **@lunora/queue:** upgraded to 1.0.0-alpha.44
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.107
* **@lunora/do:** upgraded to 1.0.0-alpha.116
* **@lunora/runtime:** upgraded to 1.0.0-alpha.90
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.54
* **@lunora/storage:** upgraded to 1.0.0-alpha.49

## @lunora/platform-node [1.0.0-alpha.44](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.43...@lunora/platform-node@1.0.0-alpha.44) (2026-09-03)

### ⚠ BREAKING CHANGES

* 34 public API changes across mail, storage, payment, replica,
studio, workflow, agent, codegen, cli and the shard runtime. The full list is in

### Bug Fixes

* audit rounds 7-11 ([#579](https://github.com/anolilab/lunora/issues/579)) ([224a42a](https://github.com/anolilab/lunora/commit/224a42a741f524e0110da55917c79fd08c90a885))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.104
* **@lunora/errors:** upgraded to 1.0.0-alpha.30
* **@lunora/platform:** upgraded to 1.0.0-alpha.25
* **@lunora/queue:** upgraded to 1.0.0-alpha.43
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.106
* **@lunora/workflow:** upgraded to 1.0.0-alpha.43
* **@lunora/do:** upgraded to 1.0.0-alpha.115
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.31
* **@lunora/runtime:** upgraded to 1.0.0-alpha.89
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.53
* **@lunora/storage:** upgraded to 1.0.0-alpha.48

## @lunora/platform-node [1.0.0-alpha.43](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.42...@lunora/platform-node@1.0.0-alpha.43) (2026-09-02)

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

* **@lunora/d1:** upgraded to 1.0.0-alpha.103
* **@lunora/errors:** upgraded to 1.0.0-alpha.29
* **@lunora/platform:** upgraded to 1.0.0-alpha.24
* **@lunora/queue:** upgraded to 1.0.0-alpha.42
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.105
* **@lunora/workflow:** upgraded to 1.0.0-alpha.42
* **@lunora/do:** upgraded to 1.0.0-alpha.114
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.30
* **@lunora/runtime:** upgraded to 1.0.0-alpha.88
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.52
* **@lunora/storage:** upgraded to 1.0.0-alpha.47

## @lunora/platform-node [1.0.0-alpha.42](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.41...@lunora/platform-node@1.0.0-alpha.42) (2026-09-01)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.102
* **@lunora/errors:** upgraded to 1.0.0-alpha.28
* **@lunora/queue:** upgraded to 1.0.0-alpha.41
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.104
* **@lunora/workflow:** upgraded to 1.0.0-alpha.41
* **@lunora/do:** upgraded to 1.0.0-alpha.113
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.29
* **@lunora/runtime:** upgraded to 1.0.0-alpha.87
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.51
* **@lunora/storage:** upgraded to 1.0.0-alpha.46

## @lunora/platform-node [1.0.0-alpha.41](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.40...@lunora/platform-node@1.0.0-alpha.41) (2026-09-01)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.101
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.103
* **@lunora/workflow:** upgraded to 1.0.0-alpha.40
* **@lunora/do:** upgraded to 1.0.0-alpha.112
* **@lunora/runtime:** upgraded to 1.0.0-alpha.86
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.50

## @lunora/platform-node [1.0.0-alpha.40](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.39...@lunora/platform-node@1.0.0-alpha.40) (2026-09-01)

### ⚠ BREAKING CHANGES

* `ctx.scheduler.runAfter` and `runAt` resolve the bare job id
instead of `{ id, scheduledFor }`. Four gates — the type, the docs, the
platform contract and the generated surface — already said `Promise<string>`;
only `@lunora/scheduler` resolved an object, and the install is a cast, so
nothing caught the disagreement. `scheduler-host.ts` assembles the platform
contract's `ScheduledJob` from the instant it already computed, so no
information is lost. The one in-repo call site is updated.

`@lunora/ai`'s default model and embedding model were settable only through
options codegen does not thread, so an app could not change either. Both now
read `LUNORA_AI_DEFAULT_MODEL` / `LUNORA_AI_DEFAULT_EMBEDDING_MODEL` from
`env`, the seam codegen does thread, mirroring the existing
`LUNORA_AI_GATEWAY_*` convention; explicit options still win.

`SocketHost.idFor` is kept but its doc no longer claims the engine uses it to
reassociate a rehydrated socket — per-socket state is keyed on the handle
object and durable identity is the engine's own `connectionId`. It is the
conformance suite's identity oracle in 8 legs, which is a real consumer.

* fix(codegen): scan the worker entry so the security lints can fire

Five ERROR-level advisor lints could never fire. `listLunoraSourceFiles`
recurses only `lunora/`, but `createBrowser`, `createPayment` and
`createInboundEmailHandler` are called from the worker entry under `src/`,
so `discoverConfigCalls` found nothing and every lint keyed on it returned
clean regardless of the code. `mail_inbound_dispatch_without_verify`,
`payment_create_without_authorize`, `browser_allow_private_targets`,
`export_sink_misconfigured` and `browser_user_url_without_allowlist`'s
suppression arm are now live.

The fix is a second, explicitly-scoped walk rather than widening the
existing one: `listLunoraSourceFiles` also feeds `refreshCodegenProject`'s
add/remove reconciliation, which drops Project files under `lunoraDirectory`
that vanished from disk, so widening it globally would have changed that set
too. Only `config-calls.ts` and `export-sinks.ts` are switched over.

`apps/playground`'s inbound email handler declares no `verify`, so it now
produces a real ERROR advisory — which is the point, but it will surprise a
gate until it is fixed.

Also inert: the umbrella's `lunorash/flags/flagship` specifier was not in the
flagship provider set, so an app importing through the umbrella got no
binding inference; and `fsTool` never registered the sandbox dispatcher, so
declaring it produced an app whose tool had nothing to dispatch to.

`constraint_validator` is kept — `runAdvisor`, the lint and
`AdvisorTableSample` are all public API and the README's example is a caller
passing its own samples. What was false was the claim that the studio feeds
it: `LintContext.tableSamples` said the studio "reads up to the configured
row cap from each table via readTablePage", which nothing does. Building a
feeder needs a bounded-sample admin read that does not exist, so the docs now
state there is no shipped feeder rather than implying one.

The generated Drizzle schemas were documented nowhere despite
`@lunora/server/drizzle` existing as a published subpath whose own docs point
at them; they now have a section explaining the global/shard split.

* fix(templates): stop scaffolding insecure cookies and a shared rate-limit bucket

`templates/expo` set `AUTH_URL: "http://localhost:8787"` in wrangler's
`vars`, which is baked into the deployed Worker. better-auth derives
`useSecureCookies` from that URL, so every project scaffolded from this
template shipped session cookies without `Secure` in production. The value
moved to `.dev.vars.example`; unset, better-auth resolves per request and the
weak-secret guard throws. The README was actively instructing users to put it
in `vars`.

All 12 non-expo templates keyed their rate limiter
`(ctx) => ctx.auth.userId ?? "anon"`, so every unauthenticated caller shared
one bucket — one client could exhaust it for all of them. Now
`ctx.auth.userId ?? ctx.ip ?? "anon"`, verbatim from the advisor lint that
prescribes it. The hand-rolled inline limiter is replaced by the copy-in
`lunora/ratelimit/schema.ts`, whose `limits` map was previously dead config:
its only key was never read, so tuning it did nothing.

`templates/expo` had no `imports` map, so `lunora registry add` produced
files importing `#lunora/_generated/server.js` that could not resolve.

In examples: `auth-playground`'s document list claimed membership isolation
in a comment while reading every row for an organization the caller merely
named; the index now pins the equality prefix to the session's own ownerId.
A procedure context deliberately carries no raw Headers, so `getActiveMember`
is unreachable from a query — the doc says so and points at the httpAction
recipe rather than implying a check that cannot happen.

`blog`'s cron was documented but never wired: no `crons.ts`, no trigger, and
`scheduled()` was never exported, so it would have fired into nothing even
once declared. Its `drafts.save` patched any id the client sent, which is an
IDOR; it now re-reads and checks the author, returning an indistinguishable
NOT_FOUND. Its bare `Error` throws were becoming redacted 500s rather than
the 401s they read as. The unused `users` table carrying a `passwordHash`
column is gone — shipping a second, empty credential store teaches worse
than losing the `.global()` demo, and the README now points at `team-chat`
for that.

* fix(playground): take the message author from the verified identity

`lunora/mutators.ts` accepted `userId` as an argument and wrote it verbatim
as the author, so any caller could post as any user. It is publicly
dispatchable — codegen registers `mutators:sendMessage` and exposes it on the
`api` proxy — so this was not a local-only path. Fixed with the framework's
existing control, `owner: "userId"` on `defineMutator`, which requires a
verified identity, rejects a mismatched argument, and overwrites the column
before the authoritative impl runs.

The same path also bypassed `messages.send`'s rate limit and its 4096-char
cap by pushing an identical row through a second entry point; both now match.

`apps/studio` read `VITE_LUNORA_ADMIN_TOKEN` unconditionally, so a production
build inlined an admin bearer token into a shipped bundle. The neighbouring
`baseUrl` was already gated on `import.meta.env.PROD`; the token now sits
behind `import.meta.env.DEV`, which is statically false in a production
build, so the variable is never read and cannot be inlined.

The signed-upload content-type check ran only when the URL had pinned one,
so an unpinned URL accepted any content type — the guard is unconditional
now, and the e2e helper forwards `contentType` so it can still mint a usable
pinned PUT.

`seedKv` stays a public action deliberately. Making it internal was
considered and would have stranded it with no caller at all: the internal
gate reads `x-lunora-system`, set only by scheduler/cron/queue dispatch,
while the Studio runner and `lunora run --as` both re-enter through the
ordinary RPC path. It takes no caller input — fixed values at six fixed keys
— so the exposure is resetting demo data. The docstring records why, and
warns that a seeder writing caller-supplied keys must not copy the shape.

Deletes a 443-line throwaway spike the file itself labelled as such.

* docs: make the non-callable examples callable and correct the wrong claims

Nineteen snippets across the concept docs used the object form
`query({ args, handler })`, which is not callable — the same page set's
migration guide says so explicitly. Every one is now the chainable builder
form the code actually exposes.

The Hyperdrive recipes assigned `ctx.sql = …`, which does not work: the
facade is wired by codegen from the app's config, not assigned in a handler.
The caching page hand-rolled 110 lines of cache bookkeeping that
`defineActionCache` does in three.

Corrections where the prose was simply false: the payment integration
claimed 12 tables where it creates 5; the read-replica page described
fallback behaviour the implementation does not have; and the offline-first
page contradicted the `.meta()` documentation this round introduced.

`packages/hyperdrive`'s README documented "Tagged-template queries" and
"Unsafe / raw queries" sections for APIs that do not exist —
`fromPostgresJs()` returns a `SqlClient` whose only member is `query(text,
params)`; `.unsafe()` belongs to the raw postgres.js client it wraps.

`sdks/python`'s `stable_stringify` docstring was the last copy of the
"code-point order" claim; the sort is UTF-16 code-unit order, which its own
`_utf16_sort_key` already implemented correctly.

* fix(examples): sort the expo manifest after adding the imports map

The `imports` map that lets `lunora registry add` resolve
`#lunora/_generated/server.js` was inserted in the wrong position.
Key order is enforced by one CI job that nothing else covers.

* style(client): satisfy the lint rules the new code tripped

Mostly mechanical, but two are real changes rather than suppressions.

The deferred-close WebSocket double added for the teardown regression test
duplicated the shared one except for a single method, which sonarjs
correctly flagged twice. The shared double now takes a `deferClose` flag and
the copy is gone. Verified the test still fails with the teardown fix
reverted, so the consolidation kept its diagnostic power.

The offline-flush barrier chained off `.then()` without returning a value.
It is a sequencing barrier with nothing to pass along, so it is an async
IIFE now — no rule to satisfy, and it reads as what it is.

The stream drain discarded its chunks into an unused binding; it collects
them and asserts the torn-down stream yielded none, which is the property
the test is actually about.

The remaining jsdoc/no-secrets disables follow the convention already used
in `@lunora/advisor` and `@lunora/codegen`: intentional bullet lists, and
back-ticked identifiers in prose that the entropy heuristic reads as
credentials.

* docs(scheduler): correct the three places still destructuring the old return

`runAfter`/`runAt` resolve the bare job id now, so `const { id } = await
ctx.scheduler.runAfter(...)` binds `undefined`. The package README and the
`lunora-setup-scheduler` CLI skill both taught exactly that, and the skill
also stated the old `{ id, scheduledFor }` shape in prose.

These are the siblings of the call site that was already fixed —
`docs/index.mdx` was updated with the signature change and its neighbours
were not.

* style(server): drop the now-redundant casts on the middleware context

`validateArgs` already returns `Record<string, unknown>`, so the two
`parsed as Record<string, unknown>` assertions at the `withCallContext`
call sites became unnecessary once it took `parsed` directly.

* fix(client): model the browser's asynchronous close in the shared socket double

The double dispatched `close` synchronously inside `close()`, which no browser
does. That hid a whole class of teardown-ordering bug from all 148 tests using
it: `teardownConnection` clears `conn.socket` AFTER calling `close()`, so a
same-tick event still found the identity guard satisfied and reached
`handleDisconnect`. The teardown regression test added earlier in this branch
had to opt into deferred close to see its own bug — which left the unfaithful
behaviour as the default for everything else.

Deferred close is now the only behaviour. Flipping it turned four tests red,
and all four were the double's fault rather than the code's: `readyState` must
flip synchronously (a browser sets it before returning from `close()`) while
only the EVENT is deferred. Fixed there; 783 pass.

Verified the teardown regression test still fails with its fix reverted, so
consolidating on one double did not cost it its teeth.

Also from review:

- `resolveRunnableTargetOrThrow` was written twice — once in the CLI, once in
  the Vite plugin — with two hand-written messages that would drift. The
  predicate is a property of the driver registry, not of either tool, so
  `isRunnableTarget`/`runnableTargetIds` now live in `@lunora/config` beside
  `resolveTargetOrThrow`, whose own docblock already argued the Vite plugin
  needs the same guard. Both callers keep their own wording; neither keeps its
  own logic.

- `check-project-json-targets.js` floored only its TOTAL count, so a declared
  workspace group that exists but holds no members passed vacuously while its
  two sibling checks failed. Floored per group, on member directories rather
  than on `project.json` files — not every member has one, by design.

- `WORKER_ENTRY_ROOTS` claimed to mirror `@lunora/config`'s
  `WORKER_ENTRY_FALLBACKS` and does not. Kept separate deliberately — one picks
  THE entry file, the other decides what a security lint may see, and equal
  lists would be wrong for one of the two jobs — but the comment now says that
  instead of inviting the reader to assume equality.

- Two `{@link}` targets are qualified, which removes the need for the
  `jsdoc/no-undefined-types` half of a suppression.

* fix(client): restore follower subscribe, and reset backoff on a frame-less socket

Two regressions this branch introduced, both found by review.

**`crossTabSync` was broken for every follower tab.** `subscribe()` was added
to the leader-only guard on the reasoning that a follower's subscribe "reached
the server only when the leader happened to hold the same
`(fn, args, shardKey)`". That is not an accident — it is the mechanism. The
follower's registration is what puts a `SubscriptionState` in
`this.subscriptions`, and `onSubscriptionData` drops any broadcast whose key it
cannot find there. Guarding it did not make a silent failure loud; it made the
leader's entire broadcast path dead code and threw `NOT_IMPLEMENTED`
synchronously out of every `useQuery`, `useInfiniteQuery`, `@lunora/db`
collection and svelte `query` in every non-leader tab.

`subscribeShape`, `whisper*`, `setConnectionContext` and
`acquireConnectionContext` genuinely have no relay path and keep their throws.

The existing follower tests could not catch this: each calls `subscribe()`
without any other tab announcing leadership, so the client is still inside its
startup claim window and the guard never fires. The new test establishes the
leader FIRST, then subscribes, then asserts the broadcast is delivered —
re-adding the guard turns it red.

**A socket that receives no JSON frame never reset its reconnect backoff.**
Moving the reset off `onOpen` was right (an upgrade is accepted before the
credential is read, so resetting there turns a lapsed token into a storm), but
"first non-error frame" is unreachable for some clients: the server sends no ack
for the `connect` envelope, and the keepalive pong is a plain string answered by
the runtime without waking the DO, so `JSON.parse` rejects it before the reset.
A whisper sender, a presence-only client, or any `ensureSocket` warm-up with no
active subscription therefore doubled its delay on every blip with nothing ever
resetting it, parking a healthy connection at the 30s cap.

Surviving a 5s window is now the second proof of acceptance — a rejected
credential closes 4001 well inside it, and that path clears the timer. The test
covers both directions: a socket held open past the window reconnects at the
initial delay again, and one closed at 100ms does not.

**`apps/playground` could not build.** The worker-entry scan added earlier in
this branch makes `mail_inbound_dispatch_without_verify` fire on an inbound
handler that really does dispatch spoofable mail into a function running with
the admin bearer and RLS off. `vite build` fails unconditionally on an
ERROR-level advisory, and `lint:types` fails under CI only — which is why the
pre-flight gate run reported green. Added the `verify` gate the lint asks for:
DMARC pass, or SPF and DKIM both passing. Fails closed, since a `null` verdict
means the receiving MX stamped no `Authentication-Results` header at all.

* fix(codegen): type the emitted scheduler config so the compiler guards the install

The scheduler return type had drifted from `Promise<string>` across four gates
with nothing failing, and the fix earlier in this branch corrected the type
while leaving the mechanism intact: the emitted config field was
`(env) => unknown`, which forced `as SchedulerLike` at all four use sites and
made the compiler blind to exactly this class of drift. The field now carries
`SchedulerLike`, the casts are gone, and the next disagreement is a build
error. Golden fixtures and all 13 example `_generated` trees regenerated.

Also from review:

- The registry's new auth and target guards threw bare `Error`, which the
  templates commit in this same branch identified as becoming a redacted 500.
  An unauthenticated caller was told the server had faulted. They are coded
  now: `UNAUTHORIZED` for the auth gate, `BAD_REQUEST` for a malformed or
  non-`https:` URL, `FORBIDDEN` for a host outside the allowlist. The
  missing-binding throws stay bare — a misconfigured deployment IS a 500.

- `@lunora/container` telemetry is batched now, so nothing leaves the process
  until a timer elapses or `flush()` drains it. Every emit used to be its own
  POST, so an existing job that exits promptly without flushing went from
  reporting everything to reporting nothing. `flush()` is documented as
  required rather than as an optimisation, including the oldest-first drop at
  the item cap.

- `examples/auth-playground` memoised the init PROMISE, so one failed
  cold-start migration was replayed to every later request for the isolate's
  life with no path back. Cleared on failure so the next request retries.

- The SDK port-discovery gates treated every directory under `sdks/` except
  `smoke` as a port, so a stray `node_modules` or `.venv` would have failed
  both permanently on a difference that is not a missing port. Anchored on the
  README every real port ships. Demonstrated both ways: a stray directory no
  longer trips it, a genuine new port still does.

- `discoverSandboxUsage` drove its scan from `TOOL_FLAGS` but kept a
  hand-written conjunction for the early break; that is the third flag waiting
  to be forgotten, so it reads the table too.

- `registry/tsconfig.json`'s exclusion rationale had grown to a ~1,100-character
  JSON string — unwrappable, unreadable in review, unlintable. Moved to
  `registry/TYPECHECK.md` with a pointer left behind.

- Noted in `withCallContext`'s JSDoc that every builder procedure now receives a
  cloned context, not only those declaring `.meta()`.

* revert(codegen): keep the scheduler config field untyped, and record why

Typing the emitted `scheduler?: (env) => …` field as `SchedulerLike` — so the
compiler would guard the seam the `Promise<string>` drift slipped through —
does not compile. `@lunora/scheduler`'s public `Scheduler.runAfter`/`runAt` are
generic with a REQUIRED `args`, while `SchedulerLike` takes it optional, so a
function needing three parameters is not assignable to one callable with two.
Every app that calls `createScheduler` directly fails, `apps/playground` and
`examples/blog` among them.

So the `as SchedulerLike` cast was not a loose annotation over two agreeing
shapes; it was hiding a real incompatibility between the scheduler package's
public type and what the DO accepts. Reconciling those two signatures is the
fix, and it is an API change to `@lunora/scheduler` rather than a cast removal.

Reverted to `unknown`, with the exact cause written at the field so the next
reader learns why the cast is there instead of rediscovering it. The
`Promise<string>` correction itself stands — that was the actual defect.

Adds `isRunnableTarget` / `runnableTargetIds` to the `@lunora/config` snapshot.

* fix(client): keep the framework-called follower surfaces inert instead of throwing

A second review pass over the fixes the first one prompted. Its highest finding
is the same shape the branch keeps producing: the earlier commit un-guarded
`subscribe` because a follower's registration is what the leader's broadcast is
matched against, and stopped there. `acquireConnectionContext` and
`subscribeShape` are not app-level calls — all five `usePresence` adapters
(react, vue, svelte, solid, angular) call the first from a component effect, and
`@lunora/db`'s shape-backed `createCollection` calls the second from its sync
path. Neither is something an app can opt out of, so the guard threw
`NOT_IMPLEMENTED` out of an effect and unwound the entire tab to an error
boundary. Before this branch presence merely failed to update.

Both are inert on a follower now. The loud throw is kept for `whisper`,
`whisperSubscribe` and `setConnectionContext`, which no first-party package
calls — those are app code, which can handle a failure.

`@lunora/agent`'s inbound handler had the same call-site-vs-layer problem with
a security edge: it built `createInboundEmailHandler` with no `verify` and
`AgentEmailTarget` gave apps no way to add one, while its own header instructs
mappers not to trust `email.from`. A claimed message starts a durable run whose
tools execute RLS-bypassed, so the gate now runs before any mapper — the same
fail-closed DKIM/SPF/DMARC check the playground got. The advisor lint could
never have caught this: it scans user projects, not this repo's sources.

Also from the pass:

- `runnableTargetIds` repeated the predicate `isRunnableTarget` defines, five
  lines below it, in the commit whose purpose was removing that duplication.
  Both moved to `driver-registry.ts`, beside the registry they query rather than
  in the module that reads `lunora.json`, and `isRunnableTarget` answers `false`
  for an unregistered id instead of throwing.
- Three registry JSON files had every em dash rewritten to `—` and their
  arrays exploded by a serializer that was not the repo's Prettier, mangling
  user-facing `description` copy. Restored.
- The emitted `scheduler?:` docblock carried a ~600-character maintainer
  post-mortem into every user's `_generated/shard.ts`. One sentence there now;
  the explanation lives in `emit.ts` where maintainers read it.
- The SDK README marker added last round NARROWED the gate it was meant to
  protect: a new port shipping without a README was invisible to discovery AND
  absent from the list, so no drift fired. Replaced with an explicit ignore
  list — a non-port directory costs one deliberate line, anything else fails.
- `examples/auth-playground` still memoised a rejected promise if `buildAuth`
  threw, one line above the fix for exactly that.
- The browser item echoed the rejected hostname back to the caller, letting an
  authenticated caller enumerate `ALLOWED_RENDER_HOSTS` by probing. Logged
  server-side, generic to the client.
- `clearConnectionTimers` replaces three copies of the same clear block across
  two teardown paths, so a fourth timer cannot be half-remembered.
- Comment trimming where the prior review's "rationale as changelog" note
  applied again, and a `jsdoc/check-indentation` suppression deleted by removing
  the list that needed it.

* perf(server): skip the per-call context clone when no middleware can read it

CodSpeed flagged 15 regressed benchmarks on this branch, all in
`packages/server`, with `N=0: no .use (dispatch floor)` down 21.5% — a
procedure with no middleware at all. That is the tell: `withCallContext`
was cloning the dispatch context on every call, where the previous
`withMeta` cloned only when `.meta()` was declared.

`ctx.args` and `ctx.meta` exist for `.use()` steps to read; a handler already
receives `args` as its own parameter. So a procedure with no middleware and no
meta is handed the dispatch context unchanged.

Measured locally rather than inferred from the instruction-count delta:

  N=0 dispatch floor   3.06M -> 4.37M ops/s   (1.43x)
  empty args           3.06M -> 4.43M ops/s   (1.44x)
  single id arg        2.71M -> 4.04M ops/s   (1.49x)

Procedures that DO declare middleware still pay the clone, and that cost is
real — it is what makes `ctx.args` reach a `.use()` step, which is what fixed
`emailGateMiddleware` and `verifyTurnstileMiddleware` throwing FORBIDDEN on
every call. Prototype delegation would avoid the property copy, but
`@lunora/auth`'s own docs teach `next({ ctx: { ...ctx, … } })`, and a spread
drops inherited properties — so the full clone is required for correctness.

* test(vite): cover the runnable-target guard

Codecov put `packages/vite/src/index.ts` at 66% patch coverage: the guard
that stops `vite build --target node` running the Cloudflare pipeline had no
test at all. Verified the two positive cases fail with the guard reverted.

* ci: keep CodeRabbit under its file cap so it reviews the code at all

CodeRabbit skipped this PR entirely — "116 files, 16 over the limit of 100" —
so a change touching every package got no automated review. The cap counts
files that survive `path_filters`, and 44 of those were markdown.

Excluded two kinds that cost review budget without earning it:

- `**/CHANGELOG.md` — semantic-release writes them; reviewing generated
  release notes is noise.
- `**/docs/**` — the long-form prose docs under `packages/*/docs/` and
  `apps/docs/src/content/`.

That brings the reviewable set to 92. READMEs stay in deliberately: they are
what a user reads first, and a wrong snippet there costs the most — this
branch fixed several.

The trade is explicit. Prose review is worth less than code review, and the
previous setting bought neither: over the cap, CodeRabbit reviews nothing.
* `useFlag`, `useFlags`, `createFlag`, `createFlags` and `flag`/
`flags` no longer take a targeting `context`, and `FlagContext` is no longer
exported. Any call passing one was passing a value the server discarded.

`react-native.api.md` drifts too: it re-exports `@lunora/react` wholesale, so it
carried a `FlagContext` row nothing would think to look for.

* refactor(runtime): stop exporting four symbols nothing outside them uses

Audited as "dead exports". Only one was dead code; the other three have live
in-file callers, so it was the EXPORT that was unused, not the function — and
deleting them would have broken working paths. `readShardKey` is the only thing
that reads `?shardKey=` / `x-lunora-shard-key` for REST dispatch;
`exportShardTable` is what `exportShardRows` delegates to per table;
`hydrateDocsById` is the `IN (...)` hydration that keeps `computeRankPage` off
an N+1. All three are now module-private.

`DEFAULT_LOG_LIMIT` was genuinely dead: a public alias of the module-private
`DEFAULT_LIMIT = 500` that nothing read except one `{@link}`. Deleted, and the
`PipelineLogQuery.limit` doc states the default literally instead of linking a
symbol that no longer exists.

Also removes an unreachable diagnostic in the advisor command. It printed
"advisor evidence unavailable — codegen ran with linting disabled" when
`advisorContext` was undefined, which requires `CodegenOptions.lint` to be set —
and that option is set at 47 call sites, every one of them inside codegen's own
tests. No production caller passes it, so the branch could not run. Deleted
rather than given a `--no-lint` flag to justify it: a user running `lunora
advisor` wants the advisor evidence by definition. The option stays for library
callers.

* fix(codegen): gate `.commitOrdered()` against the target's capability matrix

`commitOrderedTables` was rated in every platform capability matrix and read by
nothing. A host rating it `unsupported` emitted the full `.commitOrdered()`
surface with no diagnostic and silently dropped the ordering guarantee — which
is the only thing that feature is.

Promoted to a real `PlatformSignals` entry, read off the same IR that already
feeds `globalTables`, so an unsupported rating now emits
`platform_unsupported_feature` at codegen time. The test fails without the
signal key wired in.

`@lunora/platform`'s docblock called this "the outstanding case"; it now records
that it was promoted, and that `memoryTables`, `objectStorageBackups` and
`objectStorageCdcArchive` remain unpromoted instances of the same shape — rated
in every matrix, consulted by nothing.

* fix(examples): re-bless the five schema baselines that reported deploy drift

`feedback-board`, `team-chat`, `kanban-board`, `chess` and `tanstack-start` all
call `.extend(ratelimit.extension)` but their committed
`lunora/.lunora-schema.json` had no `ratelimit_buckets`, so `lunora deploy`
reported drift on each. Refreshed through the documented path.

Two of them carried more than the ratelimit drift, and re-blessing accepts it:
`kanban-board` had a required `tasks.status`, `chess` had `games.drawOfferedBy`
and `lobbies.guestId` widening `string -> union`. Both were pre-existing and
breaking; naming them here beats letting them ride in silently.

`--update-schema-baseline` was reported as crashing with "Cannot read properties
of undefined (reading 'filter')". It does not, under any condition that could be
constructed — a refactor wrapped every reconcile step in try/catch, so a
TypeError there now surfaces as a warning rather than killing the command, and
the likely original home (`DeployDriver.provision`) is dead code no CLI path
calls. No speculative fix. What the path did lack was any coverage at all, so it
now has an end-to-end test: capture a baseline, age it into breaking drift,
assert `prepare` blocks, assert the flag re-blesses it. Neutering the flag turns
it red.

The rate-limit copy-in paths taught two names for one thing: `registry/ratelimit`
called its only bucket `default` while all 13 templates and all 9 example
schemas use operation-shaped names. Reconciled on `send`. `lunora init`'s overlay
was a third copy — and was internally inconsistent, emitting `default` while the
`LUNORA_MESSAGES` it writes alongside declared `send`.

`.lunora-schema.json` is now Prettier-ignored. `serializeSchemaSnapshot` writes
2-space and Prettier rewrites it to 4, so every re-bless produced a file that
failed `lint:prettier` until someone ran `--write`. The serializer owns that
format and cannot change: its exact output is the input to `hashSchemaSnapshot`,
which is a schema version's identity in the DO's `__lunora_schema_history`
ledger. Ignoring is safe because that hash is taken from the re-serialized
object, never from the file's bytes.

Docs: `plans/README.md` described a deleted playground prototype as a live spike
deliverable, and `protocol/README.md` documented the wire grammar without the
two fixture-schema additions that now drive all eight SDK suites — `reencoded`
(for shapes that are legitimately not fixed points of `encode(decode(x)) == x`)
and `rejected[]`. Two claims those additions falsified are corrected with them.

### Bug Fixes

* close the round-2 package audit findings across registry, protocol, client and CI ([#539](https://github.com/anolilab/lunora/issues/539)) ([e3dd702](https://github.com/anolilab/lunora/commit/e3dd70282af1aff606fe03a4ebd29c33d0029ce5)), closes [#540](https://github.com/anolilab/lunora/issues/540)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.100
* **@lunora/errors:** upgraded to 1.0.0-alpha.27
* **@lunora/platform:** upgraded to 1.0.0-alpha.23
* **@lunora/queue:** upgraded to 1.0.0-alpha.40
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.102
* **@lunora/workflow:** upgraded to 1.0.0-alpha.39
* **@lunora/do:** upgraded to 1.0.0-alpha.111
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.28
* **@lunora/runtime:** upgraded to 1.0.0-alpha.85
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.49
* **@lunora/storage:** upgraded to 1.0.0-alpha.45

## @lunora/platform-node [1.0.0-alpha.39](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.38...@lunora/platform-node@1.0.0-alpha.39) (2026-08-31)

### Bug Fixes

* close the silent-success class across all 55 packages ([#536](https://github.com/anolilab/lunora/issues/536)) ([dad6b74](https://github.com/anolilab/lunora/commit/dad6b74b79dd336b13f0b922a6ab32d3345c9657))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.99
* **@lunora/platform:** upgraded to 1.0.0-alpha.22
* **@lunora/queue:** upgraded to 1.0.0-alpha.39
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.101
* **@lunora/do:** upgraded to 1.0.0-alpha.110
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.27
* **@lunora/runtime:** upgraded to 1.0.0-alpha.84
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.48
* **@lunora/storage:** upgraded to 1.0.0-alpha.44

## @lunora/platform-node [1.0.0-alpha.38](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.37...@lunora/platform-node@1.0.0-alpha.38) (2026-08-30)


### Dependencies

* **@lunora/workflow:** upgraded to 1.0.0-alpha.38
* **@lunora/runtime:** upgraded to 1.0.0-alpha.82

## @lunora/platform-node [1.0.0-alpha.37](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.36...@lunora/platform-node@1.0.0-alpha.37) (2026-08-29)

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

* **@lunora/d1:** upgraded to 1.0.0-alpha.98
* **@lunora/errors:** upgraded to 1.0.0-alpha.26
* **@lunora/platform:** upgraded to 1.0.0-alpha.21
* **@lunora/queue:** upgraded to 1.0.0-alpha.38
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.100
* **@lunora/workflow:** upgraded to 1.0.0-alpha.37
* **@lunora/do:** upgraded to 1.0.0-alpha.109
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.26
* **@lunora/runtime:** upgraded to 1.0.0-alpha.80
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.47
* **@lunora/storage:** upgraded to 1.0.0-alpha.43

## @lunora/platform-node [1.0.0-alpha.36](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.35...@lunora/platform-node@1.0.0-alpha.36) (2026-08-28)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.97
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.99

## @lunora/platform-node [1.0.0-alpha.35](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.34...@lunora/platform-node@1.0.0-alpha.35) (2026-08-28)

### Bug Fixes

* close nine copied-helper divergences across eight packages ([#522](https://github.com/anolilab/lunora/issues/522)) ([a2455bb](https://github.com/anolilab/lunora/commit/a2455bb0f58b9873633504c3f1e9bfeb44a5870e))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.96
* **@lunora/errors:** upgraded to 1.0.0-alpha.25
* **@lunora/platform:** upgraded to 1.0.0-alpha.20
* **@lunora/queue:** upgraded to 1.0.0-alpha.37
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.98
* **@lunora/workflow:** upgraded to 1.0.0-alpha.36
* **@lunora/do:** upgraded to 1.0.0-alpha.108
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.25
* **@lunora/runtime:** upgraded to 1.0.0-alpha.79
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.46
* **@lunora/storage:** upgraded to 1.0.0-alpha.42

## @lunora/platform-node [1.0.0-alpha.34](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.33...@lunora/platform-node@1.0.0-alpha.34) (2026-08-28)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.95
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.97
* **@lunora/do:** upgraded to 1.0.0-alpha.107
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.45

## @lunora/platform-node [1.0.0-alpha.33](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.32...@lunora/platform-node@1.0.0-alpha.33) (2026-08-27)

### Features

* **do:** archive trimmed changelog rows to R2 ([#507](https://github.com/anolilab/lunora/issues/507)) ([9daef2e](https://github.com/anolilab/lunora/commit/9daef2eb4b4fa2ec7163390e3155c32d5e814294))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.94
* **@lunora/platform:** upgraded to 1.0.0-alpha.19
* **@lunora/queue:** upgraded to 1.0.0-alpha.36
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.96
* **@lunora/do:** upgraded to 1.0.0-alpha.106
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.24
* **@lunora/runtime:** upgraded to 1.0.0-alpha.78
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.44
* **@lunora/storage:** upgraded to 1.0.0-alpha.41

## @lunora/platform-node [1.0.0-alpha.32](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.31...@lunora/platform-node@1.0.0-alpha.32) (2026-08-27)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.93
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.95
* **@lunora/do:** upgraded to 1.0.0-alpha.105
* **@lunora/runtime:** upgraded to 1.0.0-alpha.77
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.43
* **@lunora/storage:** upgraded to 1.0.0-alpha.40

## @lunora/platform-node [1.0.0-alpha.31](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.30...@lunora/platform-node@1.0.0-alpha.31) (2026-08-27)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.92
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.94
* **@lunora/do:** upgraded to 1.0.0-alpha.103
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.42

## @lunora/platform-node [1.0.0-alpha.30](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.29...@lunora/platform-node@1.0.0-alpha.30) (2026-08-26)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.91
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.93
* **@lunora/do:** upgraded to 1.0.0-alpha.102
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.41

## @lunora/platform-node [1.0.0-alpha.29](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.28...@lunora/platform-node@1.0.0-alpha.29) (2026-08-26)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.90
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.92
* **@lunora/workflow:** upgraded to 1.0.0-alpha.35
* **@lunora/do:** upgraded to 1.0.0-alpha.101
* **@lunora/runtime:** upgraded to 1.0.0-alpha.76
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.40

## @lunora/platform-node [1.0.0-alpha.28](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.27...@lunora/platform-node@1.0.0-alpha.28) (2026-08-26)


### Dependencies

* **@lunora/workflow:** upgraded to 1.0.0-alpha.34

## @lunora/platform-node [1.0.0-alpha.27](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.26...@lunora/platform-node@1.0.0-alpha.27) (2026-08-26)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.89
* **@lunora/errors:** upgraded to 1.0.0-alpha.24
* **@lunora/platform:** upgraded to 1.0.0-alpha.18
* **@lunora/queue:** upgraded to 1.0.0-alpha.35
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.91
* **@lunora/workflow:** upgraded to 1.0.0-alpha.33
* **@lunora/do:** upgraded to 1.0.0-alpha.100
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.23
* **@lunora/runtime:** upgraded to 1.0.0-alpha.75
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.39
* **@lunora/storage:** upgraded to 1.0.0-alpha.38

## @lunora/platform-node [1.0.0-alpha.26](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.25...@lunora/platform-node@1.0.0-alpha.26) (2026-08-26)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.88
* **@lunora/errors:** upgraded to 1.0.0-alpha.23
* **@lunora/queue:** upgraded to 1.0.0-alpha.34
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.90
* **@lunora/workflow:** upgraded to 1.0.0-alpha.32
* **@lunora/do:** upgraded to 1.0.0-alpha.99
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.22
* **@lunora/runtime:** upgraded to 1.0.0-alpha.74
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.38
* **@lunora/storage:** upgraded to 1.0.0-alpha.37

## @lunora/platform-node [1.0.0-alpha.25](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.24...@lunora/platform-node@1.0.0-alpha.25) (2026-08-25)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.87
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.89
* **@lunora/do:** upgraded to 1.0.0-alpha.98
* **@lunora/runtime:** upgraded to 1.0.0-alpha.73
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.37

## @lunora/platform-node [1.0.0-alpha.24](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.23...@lunora/platform-node@1.0.0-alpha.24) (2026-08-25)

### ⚠ BREAKING CHANGES

* **runtime:** `serveStorageObject`'s structural storage parameter now
requires `head` alongside `download`. `@lunora/storage` provides it (with
its own fallback to a 0-length ranged `get()` on a binding with no HEAD);
a hand-rolled double must add it.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01EjmVJXmP8D1Amh6t49vS4T

* refactor(shared): extract memoizePromise, stop poisoning the HMAC key cache

Three lazily-built async singletons had each hand-rolled the same keyed
memo: look the key up, store the PROMISE so concurrent callers coalesce
onto one run, drop the entry if it rejects. `shared/promise-memo.ts` is
the one definition; `@lunora/mcp`'s per-tool charge middleware,
`@lunora/x402`'s per-procedure one, and the per-secret HMAC key cache now
use it.

It also fixes two bugs the copies had between them.

`shared/hmac-url.ts` never evicted on rejection at all, so a single failed
`crypto.subtle.importKey` stayed in the map and every later verify against
that secret was served the original failure for the isolate's whole life.

The two that did evict deleted whatever sat under the key at rejection
time, not necessarily their own entry. A slow first attempt failing after
a healthy retry had taken the slot would delete that retry. The shared
helper compares identity before deleting, so an entry can only ever evict
itself.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01EjmVJXmP8D1Amh6t49vS4T

* feat(runtime): store the declared REST cache policy at the edge

`.expose({ rest: true, cache })` emitted `Cache-Control` and `Vary` and
stopped there. A response a Worker GENERATES is not stored by the colo
cache on its own, so the declared policy bought browser revalidation and
nothing else — every request still paid a shard dispatch. `caches.default`
was used exactly zero times in the repo.

`rest-edge-cache` adds the missing half: a `match` before dispatch and a
`waitUntil`-deferred `put` after, wrapped in the guards that make storing
a procedure-backed response safe rather than a cross-user leak.

- Only a genuinely anonymous, effective-`public` exchange is stored,
  reusing the credential check the header path already applies. A
  declared-`private` policy is never stored: it is caller-specific by
  definition and this cache is shared by everyone hitting the colo.
- `Vary` is enforced in the KEY. Cloudflare's cache honours `Vary` for
  `Accept-Encoding` only, so a body that varies on `x-lunora-shard-key`
  would otherwise be handed to a caller with a different key. Every
  varying header's value is folded into the stored URL, which turns the
  hazard into a miss.
- The lookup runs after the rate-limit gate, the order a CDN uses: a hit
  still costs a Worker invocation and is still the caller's request, so it
  is metered — it just skips the shard.
- A cache read or write that rejects is treated as a miss, never as a
  failed request.

`@lunora/platform` gains the `HttpCacheLike` contract and rates `httpCache`
in both matrices: `native` on Cloudflare, `unsupported` on Node, where the
surface degrades to emitting `Cache-Control` alone.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01EjmVJXmP8D1Amh6t49vS4T

* fix(runtime): let createWorker reach the REST edge cache, and test the wiring

`buildRestRoutes` took an `edgeCache` dep that `createWorker` never
forwarded, so the documented opt-out was unreachable for anyone going
through the normal entry point — and nothing could inject a double either,
which is why the gap survived review. `restEdgeCache` now plumbs through,
mirroring `restRateLimit`. It is forwarded when PRESENT rather than when
truthy, since `null` is the meaningful opt-out value.

The unit tests covered `rest-edge-cache`'s store/lookup decisions in
isolation but nothing exercised what the route does with them. Added, at
the `createWorker` level where a shard spy can count dispatches:

- a second identical request is served from the cache with NO second shard
  dispatch (this is the whole feature, and it was unasserted)
- a credentialed caller stores nothing and dispatches every time
- the rate-limit gate is consulted BEFORE the cache, so a warm entry does
  not hand a limited caller a free body
- `restEdgeCache: null` keeps the declared `Cache-Control` on the wire
  while storing nothing
- an endpoint with no declared policy is never stored

Plus `defaultHttpCache` (absent `caches`, present, and a throwing accessor),
and one for `serveStorageObject`'s 206 headers coming from the head rather
than the ranged read — a deliberate choice that no test pinned, so nothing
would have caught it flipping.

Each new assertion was mutation-checked: reverting the plumbing, moving the
lookup ahead of the limiter, and swapping the 206 header source each fail
exactly the test that claims to cover them.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01EjmVJXmP8D1Amh6t49vS4T

* fix(runtime): keep paid and per-caller responses out of the edge cache

The edge cache sat upstream of the x402 charge gate, which runs inside
`invokeExposed`. A hit returned before dispatch, so it ran neither the
challenge nor the settlement — and `x-payment` was in no credential list,
so a payer read as anonymous and their 200 was stored. Every later caller
in that colo got the paid body free, together with the payer's
`X-PAYMENT-RESPONSE` receipt, for the whole `maxAge`.

`x-payment` is now a credential header, so a paid exchange is `private` on
the header path and unstorable on the cache path by the same derivation. A
response carrying a settlement receipt is refused separately — a second
lock on a money path.

That derivation is now singular. `effectiveRestScope` is the one answer to
"may a shared cache have this", called by both halves; the store no longer
re-derives scope and credentials for itself, where gaining a credential
source on one side alone would have silently stored a per-caller body.

Also closed, all of them reachable without an attacker:

- `__lunora_vary` was documented as reserved but nothing reserved it. It
  reached the procedure as an argument while `set` overwrote it in the key,
  making it the one query key a caller could vary without varying the key.
  It is now excluded from args and deleted before the key is built.
- A shard response's `x-d1-bookmark` / `x-lunora-shard-key` were stored and
  replayed, so a caller holding a newer bookmark could adopt a stale one and
  lose read-your-writes. Both are dropped from the stored copy.
- `applyRestCache` merges the procedure's own `Vary` into the emitted
  header, but the key folds only the policy's names, so a response could
  advertise more than the key fenced. Storing now requires the advertised
  set to be fenced; `Vary: *` never stores.
- The store path evaluated the key and `clone()` as arguments, outside its
  `.catch`. A policy with a malformed `vary` (`"Accept Language"`) made
  `Headers.get` throw and turned every request to that endpoint into a 500 —
  for a policy that emitted a valid `Vary` header before. Both paths now
  degrade to a miss, as the read path already did.
- `X-Lunora-Edge-Cache` is CORS-exposed, so the browser clients the docs
  point at it can actually read it.

Structurally, the two `undefined`-threading functions become one per-route
builder: what a policy decides on its own is decided once at construction,
and a route that can never edge-cache has no cache code path at all. Only
the cache handle stays late-bound, since `caches.default` cannot be read at
construction time in workerd. The seven exports with no consumers are gone
from the package surface rather than frozen in two snapshots.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_017M3tmDNVKV9Dq3GSVTcvYL

* fix(storage): make head serializable, declared, and stubbed

Three ways the new body-free read did not survive contact with a caller.

`head()` returned `download()`'s `withSha256` Proxy. That Proxy exists to
keep R2's native body accessors alive, and its own docblock says why it must
not be used for a body-free read: a Proxy over a non-extensible host object
cannot advertise the synthetic checksum fields as own keys, so
`JSON.stringify` drops them. A head result is exactly what a query returns,
so `sha256`/`sha256Base64` vanished on the wire. It now uses the same
`toListObject` projection `list()` does. The test could not catch it — it
asserted by property access, which the get trap serves, against an
extensible object literal — so it now round-trips through JSON against a
`preventExtensions`'d double.

`ctx.storage.head` was documented in the capability table and the file-storage
guide but declared on neither `ReadOnlyStorage` nor `Storage`, so calling it
was a type error. It is declared now, returning `StorageObjectHead` — the
richer public mirror an HTTP layer needs, keeping the validator, the base64
digest and `uploaded` as a `Date`.

Codegen's `storageStub` did not list `head`, so an app with no storage
configured met `TypeError: context.storage.head is not a function` on any
ranged request instead of the "no storage configured" message every other
operation gives.

Separately: a `Range` that cannot produce a 206 anyway — absent, multi-range,
malformed — no longer pays for a metadata read it then discards, which also
closes the window where the object could vanish between the two reads and
turn a 200 into a 404. The full-object answer is decidable from the header
alone.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_017M3tmDNVKV9Dq3GSVTcvYL

* refactor(shared): bound memoizePromise by size, not by callback

`onInsert` was an extension point with one consumer, on a helper whose whole
justification is that three call sites were the same shape. The thing that
one consumer did with it — `evictOldestEntry(map, capacity)` — is what
`evict-oldest`'s contract already assumes: "every caller inserts exactly one
entry immediately after calling". A `maxEntries` bound makes that structural
instead of a promise each caller keeps, with no closure per call.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_017M3tmDNVKV9Dq3GSVTcvYL

### Features

* **runtime:** store the declared REST cache policy at the edge ([#476](https://github.com/anolilab/lunora/issues/476)) ([9ababee](https://github.com/anolilab/lunora/commit/9ababeebc68cd74adfef5d923cfa9e1d70f0f690))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.86
* **@lunora/platform:** upgraded to 1.0.0-alpha.17
* **@lunora/queue:** upgraded to 1.0.0-alpha.33
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.88
* **@lunora/do:** upgraded to 1.0.0-alpha.97
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.21
* **@lunora/runtime:** upgraded to 1.0.0-alpha.72
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.36
* **@lunora/storage:** upgraded to 1.0.0-alpha.36

## @lunora/platform-node [1.0.0-alpha.23](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.22...@lunora/platform-node@1.0.0-alpha.23) (2026-08-25)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.85
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.87
* **@lunora/do:** upgraded to 1.0.0-alpha.96
* **@lunora/runtime:** upgraded to 1.0.0-alpha.71
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.35

## @lunora/platform-node [1.0.0-alpha.22](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.21...@lunora/platform-node@1.0.0-alpha.22) (2026-08-24)

### Bug Fixes

* **bindings:** gate ctx.images, bound sql fetches ([#448](https://github.com/anolilab/lunora/issues/448)) ([a6bf09e](https://github.com/anolilab/lunora/commit/a6bf09e0d1348af5deda061d63164cc47a9059e9))


### Dependencies

* **@lunora/workflow:** upgraded to 1.0.0-alpha.31
* **@lunora/do:** upgraded to 1.0.0-alpha.95
* **@lunora/runtime:** upgraded to 1.0.0-alpha.70
* **@lunora/storage:** upgraded to 1.0.0-alpha.35

## @lunora/platform-node [1.0.0-alpha.21](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.20...@lunora/platform-node@1.0.0-alpha.21) (2026-08-24)


### Dependencies

* **@lunora/queue:** upgraded to 1.0.0-alpha.32
* **@lunora/do:** upgraded to 1.0.0-alpha.94

## @lunora/platform-node [1.0.0-alpha.20](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.19...@lunora/platform-node@1.0.0-alpha.20) (2026-08-23)

### Features

* **server:** close all four Convex primitive gaps — _commitSeq, untracked runQuery, .memory() + onShardInit, onQueryChange reactors ([#469](https://github.com/anolilab/lunora/issues/469)) ([75b0187](https://github.com/anolilab/lunora/commit/75b01872c06ae32f0174d2cc8385e78e373d9693))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.84
* **@lunora/platform:** upgraded to 1.0.0-alpha.15
* **@lunora/queue:** upgraded to 1.0.0-alpha.31
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.86
* **@lunora/do:** upgraded to 1.0.0-alpha.93
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.20
* **@lunora/runtime:** upgraded to 1.0.0-alpha.69
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.34
* **@lunora/storage:** upgraded to 1.0.0-alpha.34

## @lunora/platform-node [1.0.0-alpha.19](https://github.com/anolilab/lunora/compare/@lunora/platform-node@1.0.0-alpha.18...@lunora/platform-node@1.0.0-alpha.19) (2026-08-21)

### Bug Fixes

* **platform-node:** index sockets by raw handle ([#465](https://github.com/anolilab/lunora/issues/465)) ([eb2968e](https://github.com/anolilab/lunora/commit/eb2968eae2b4826419fba497a8e742453c071aac))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.83
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.85
* **@lunora/do:** upgraded to 1.0.0-alpha.92
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.33

## @lunora/platform-node [1.0.0-alpha.18](https://github.com/anolilab/lunora/compare/%40lunora%2Fplatform-node%401.0.0-alpha.17...%40lunora%2Fplatform-node%401.0.0-alpha.18) (2026-08-19)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.82
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.84
* **@lunora/do:** upgraded to 1.0.0-alpha.91
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.32

## @lunora/platform-node [1.0.0-alpha.17](https://github.com/anolilab/lunora/compare/%40lunora%2Fplatform-node%401.0.0-alpha.16...%40lunora%2Fplatform-node%401.0.0-alpha.17) (2026-08-18)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.81
* **@lunora/platform:** upgraded to 1.0.0-alpha.14
* **@lunora/queue:** upgraded to 1.0.0-alpha.30
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.83
* **@lunora/do:** upgraded to 1.0.0-alpha.90
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.19
* **@lunora/runtime:** upgraded to 1.0.0-alpha.67
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.31
* **@lunora/storage:** upgraded to 1.0.0-alpha.33

## @lunora/platform-node [1.0.0-alpha.16](https://github.com/anolilab/lunora/compare/%40lunora%2Fplatform-node%401.0.0-alpha.15...%40lunora%2Fplatform-node%401.0.0-alpha.16) (2026-08-18)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.80
* **@lunora/platform:** upgraded to 1.0.0-alpha.13
* **@lunora/queue:** upgraded to 1.0.0-alpha.29
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.82
* **@lunora/do:** upgraded to 1.0.0-alpha.89
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.18
* **@lunora/runtime:** upgraded to 1.0.0-alpha.66
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.30
* **@lunora/storage:** upgraded to 1.0.0-alpha.32

## @lunora/platform-node [1.0.0-alpha.15](https://github.com/anolilab/lunora/compare/%40lunora%2Fplatform-node%401.0.0-alpha.14...%40lunora%2Fplatform-node%401.0.0-alpha.15) (2026-08-18)


### Dependencies

* **@lunora/workflow:** upgraded to 1.0.0-alpha.30

## @lunora/platform-node [1.0.0-alpha.14](https://github.com/anolilab/lunora/compare/%40lunora%2Fplatform-node%401.0.0-alpha.13...%40lunora%2Fplatform-node%401.0.0-alpha.14) (2026-08-15)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.79
* **@lunora/platform:** upgraded to 1.0.0-alpha.12
* **@lunora/queue:** upgraded to 1.0.0-alpha.28
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.81
* **@lunora/do:** upgraded to 1.0.0-alpha.88
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.17
* **@lunora/runtime:** upgraded to 1.0.0-alpha.65
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.29
* **@lunora/storage:** upgraded to 1.0.0-alpha.31

## @lunora/platform-node [1.0.0-alpha.13](https://github.com/anolilab/lunora/compare/%40lunora%2Fplatform-node%401.0.0-alpha.12...%40lunora%2Fplatform-node%401.0.0-alpha.13) (2026-08-14)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.78
* **@lunora/errors:** upgraded to 1.0.0-alpha.22
* **@lunora/platform:** upgraded to 1.0.0-alpha.11
* **@lunora/queue:** upgraded to 1.0.0-alpha.27
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.80
* **@lunora/workflow:** upgraded to 1.0.0-alpha.29
* **@lunora/do:** upgraded to 1.0.0-alpha.86
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.16
* **@lunora/runtime:** upgraded to 1.0.0-alpha.63
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.28
* **@lunora/storage:** upgraded to 1.0.0-alpha.30

## @lunora/platform-node [1.0.0-alpha.12](https://github.com/anolilab/lunora/compare/%40lunora%2Fplatform-node%401.0.0-alpha.11...%40lunora%2Fplatform-node%401.0.0-alpha.12) (2026-08-12)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.85
* **@lunora/storage:** upgraded to 1.0.0-alpha.29

## @lunora/platform-node [1.0.0-alpha.11](https://github.com/anolilab/lunora/compare/%40lunora%2Fplatform-node%401.0.0-alpha.10...%40lunora%2Fplatform-node%401.0.0-alpha.11) (2026-08-11)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.77
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.79
* **@lunora/workflow:** upgraded to 1.0.0-alpha.28
* **@lunora/do:** upgraded to 1.0.0-alpha.84
* **@lunora/runtime:** upgraded to 1.0.0-alpha.62
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.27

## @lunora/platform-node [1.0.0-alpha.10](https://github.com/anolilab/lunora/compare/%40lunora%2Fplatform-node%401.0.0-alpha.9...%40lunora%2Fplatform-node%401.0.0-alpha.10) (2026-08-11)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.76
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.78
* **@lunora/do:** upgraded to 1.0.0-alpha.83
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.26

## @lunora/platform-node [1.0.0-alpha.9](https://github.com/anolilab/lunora/compare/%40lunora%2Fplatform-node%401.0.0-alpha.8...%40lunora%2Fplatform-node%401.0.0-alpha.9) (2026-08-11)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.75
* **@lunora/errors:** upgraded to 1.0.0-alpha.21
* **@lunora/platform:** upgraded to 1.0.0-alpha.10
* **@lunora/queue:** upgraded to 1.0.0-alpha.26
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.77
* **@lunora/workflow:** upgraded to 1.0.0-alpha.27
* **@lunora/do:** upgraded to 1.0.0-alpha.82
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.15
* **@lunora/runtime:** upgraded to 1.0.0-alpha.61
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.25
* **@lunora/storage:** upgraded to 1.0.0-alpha.28

## @lunora/platform-node [1.0.0-alpha.8](https://github.com/anolilab/lunora/compare/%40lunora%2Fplatform-node%401.0.0-alpha.7...%40lunora%2Fplatform-node%401.0.0-alpha.8) (2026-08-11)

## @lunora/platform-node [1.0.0-alpha.7](https://github.com/anolilab/lunora/compare/%40lunora%2Fplatform-node%401.0.0-alpha.6...%40lunora%2Fplatform-node%401.0.0-alpha.7) (2026-08-10)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.74
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.76
* **@lunora/do:** upgraded to 1.0.0-alpha.81
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.24

## @lunora/platform-node [1.0.0-alpha.6](https://github.com/anolilab/lunora/compare/%40lunora%2Fplatform-node%401.0.0-alpha.5...%40lunora%2Fplatform-node%401.0.0-alpha.6) (2026-08-10)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.73
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.75
* **@lunora/do:** upgraded to 1.0.0-alpha.80
* **@lunora/runtime:** upgraded to 1.0.0-alpha.60
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.23

## @lunora/platform-node [1.0.0-alpha.5](https://github.com/anolilab/lunora/compare/%40lunora%2Fplatform-node%401.0.0-alpha.4...%40lunora%2Fplatform-node%401.0.0-alpha.5) (2026-08-09)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.72
* **@lunora/errors:** upgraded to 1.0.0-alpha.18
* **@lunora/queue:** upgraded to 1.0.0-alpha.23
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.74
* **@lunora/workflow:** upgraded to 1.0.0-alpha.25
* **@lunora/do:** upgraded to 1.0.0-alpha.79
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.12
* **@lunora/runtime:** upgraded to 1.0.0-alpha.59
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.20
* **@lunora/storage:** upgraded to 1.0.0-alpha.25

## @lunora/platform-node [1.0.0-alpha.4](https://github.com/anolilab/lunora/compare/%40lunora%2Fplatform-node%401.0.0-alpha.3...%40lunora%2Fplatform-node%401.0.0-alpha.4) (2026-08-09)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.71
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.73
* **@lunora/do:** upgraded to 1.0.0-alpha.77
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.19

## @lunora/platform-node [1.0.0-alpha.3](https://github.com/anolilab/lunora/compare/%40lunora%2Fplatform-node%401.0.0-alpha.2...%40lunora%2Fplatform-node%401.0.0-alpha.3) (2026-08-09)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.70
* **@lunora/errors:** upgraded to 1.0.0-alpha.17
* **@lunora/platform:** upgraded to 1.0.0-alpha.8
* **@lunora/queue:** upgraded to 1.0.0-alpha.22
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.72
* **@lunora/workflow:** upgraded to 1.0.0-alpha.24
* **@lunora/do:** upgraded to 1.0.0-alpha.76
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.11
* **@lunora/runtime:** upgraded to 1.0.0-alpha.58
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.18
* **@lunora/storage:** upgraded to 1.0.0-alpha.24

## @lunora/platform-node [1.0.0-alpha.2](https://github.com/anolilab/lunora/compare/%40lunora%2Fplatform-node%401.0.0-alpha.1...%40lunora%2Fplatform-node%401.0.0-alpha.2) (2026-08-08)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.69
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.71
* **@lunora/do:** upgraded to 1.0.0-alpha.75
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.17

## @lunora/platform-node 1.0.0-alpha.1 (2026-08-07)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.68
* **@lunora/platform:** upgraded to 1.0.0-alpha.7
* **@lunora/queue:** upgraded to 1.0.0-alpha.21
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.70
* **@lunora/do:** upgraded to 1.0.0-alpha.73
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.10
* **@lunora/runtime:** upgraded to 1.0.0-alpha.57
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.16
* **@lunora/storage:** upgraded to 1.0.0-alpha.23
