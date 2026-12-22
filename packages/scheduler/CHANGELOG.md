## @lunora/scheduler [1.0.0-alpha.182](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.181...@lunora/scheduler@1.0.0-alpha.182) (2026-12-22)

- release every package

## @lunora/scheduler [1.0.0-alpha.181](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.180...@lunora/scheduler@1.0.0-alpha.181) (2026-12-16)

- feat(server): add typed application events (#1898)

## @lunora/scheduler [1.0.0-alpha.180](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.179...@lunora/scheduler@1.0.0-alpha.180) (2026-12-16)

- feat(runtime)!: follow declared jurisdiction in clients (#1890)

## @lunora/scheduler [1.0.0-alpha.179](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.178...@lunora/scheduler@1.0.0-alpha.179) (2026-12-15)

- fix(runtime): skip jurisdiction pin in local dev (#1889)

## @lunora/scheduler [1.0.0-alpha.178](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.177...@lunora/scheduler@1.0.0-alpha.178) (2026-12-06)

- feat(workflow): reject bad workflow params before the run starts (#1854)

## @lunora/scheduler [1.0.0-alpha.177](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.176...@lunora/scheduler@1.0.0-alpha.177) (2026-12-05)

- fix: make silent failures loud across packages (#1846)

## @lunora/scheduler [1.0.0-alpha.176](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.175...@lunora/scheduler@1.0.0-alpha.176) (2026-12-01)

- deps(test)!: update vitest to 5 and CodSpeed to 6 (#1804)

## @lunora/scheduler [1.0.0-alpha.175](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.174...@lunora/scheduler@1.0.0-alpha.175) (2026-11-27)

- fix(scheduler)!: scope a fixed dedupKey by user and function (#1722)

## @lunora/scheduler [1.0.0-alpha.174](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.173...@lunora/scheduler@1.0.0-alpha.174) (2026-11-24)

- fix(scheduler): stop a workpool exceeding its concurrency cap (#1655)

## @lunora/scheduler [1.0.0-alpha.173](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.172...@lunora/scheduler@1.0.0-alpha.173) (2026-11-23)

- fix(scheduler): run a job scheduled under an id that already fired (#1652)

## @lunora/scheduler [1.0.0-alpha.172](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.171...@lunora/scheduler@1.0.0-alpha.172) (2026-11-22)

- Republish with the internal dependency ranges the release commit declares. These tarballs were packed from the manifest read before the version step, so they shipped older floors (an existing lockfile could keep a sibling that lacks what the code imports) and some exact pins such as `@lunora/platform@1.0.0-alpha.80` (installs hold a second copy). The release tool now publishes the versioned manifest (#1666).

## @lunora/scheduler [1.0.0-alpha.171](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.170...@lunora/scheduler@1.0.0-alpha.171) (2026-11-18)

- feat(platform-node): run crons, secrets and Hyperdrive on the Node target (#1551) (#1618)

## @lunora/scheduler [1.0.0-alpha.170](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.169...@lunora/scheduler@1.0.0-alpha.170) (2026-11-14)

- security(scheduler): sign the timestamp and forwarded identity on dispatch (#1541)

## @lunora/scheduler [1.0.0-alpha.169](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.168...@lunora/scheduler@1.0.0-alpha.169) (2026-11-03)

- fix: resolve open review defects across agent, client, codegen and SDKs (#1460)

## @lunora/scheduler 1.0.0-alpha.169 (2026-11-03)

- fix: resolve open review defects across agent, client, codegen and SDKs (#1460)

## @lunora/scheduler [1.0.0-alpha.168](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.167...@lunora/scheduler@1.0.0-alpha.168) (2026-11-03)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.80

## @lunora/scheduler [1.0.0-alpha.167](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.166...@lunora/scheduler@1.0.0-alpha.167) (2026-11-02)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.85
* **@lunora/platform:** upgraded to 1.0.0-alpha.79

## @lunora/scheduler [1.0.0-alpha.166](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.165...@lunora/scheduler@1.0.0-alpha.166) (2026-11-02)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.84

## @lunora/scheduler [1.0.0-alpha.165](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.164...@lunora/scheduler@1.0.0-alpha.165) (2026-11-02)

### Features

* **scheduler:** add retry.forever and an outbox admin surface ([#1378](https://github.com/anolilab/lunora/issues/1378)) ([b83a9ea](https://github.com/anolilab/lunora/commit/b83a9eacccb29b90981f4b55c30066ef4636e2a2))
* **shard-engine,do:** read-byte cap, near-limit and unawaited-work warnings, scheduler lag ([#1398](https://github.com/anolilab/lunora/issues/1398)) ([19a42b8](https://github.com/anolilab/lunora/commit/19a42b8c9adf9ecf99b85eab27ceb954a2310687))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.83
* **@lunora/platform:** upgraded to 1.0.0-alpha.78

## @lunora/scheduler [1.0.0-alpha.164](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.163...@lunora/scheduler@1.0.0-alpha.164) (2026-11-02)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.82

## @lunora/scheduler [1.0.0-alpha.163](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.162...@lunora/scheduler@1.0.0-alpha.163) (2026-10-31)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.81

## @lunora/scheduler [1.0.0-alpha.162](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.161...@lunora/scheduler@1.0.0-alpha.162) (2026-10-31)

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

* **@lunora/errors:** upgraded to 1.0.0-alpha.80
* **@lunora/platform:** upgraded to 1.0.0-alpha.77

## @lunora/scheduler [1.0.0-alpha.161](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.160...@lunora/scheduler@1.0.0-alpha.161) (2026-10-30)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.79

## @lunora/scheduler [1.0.0-alpha.160](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.159...@lunora/scheduler@1.0.0-alpha.160) (2026-10-30)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.78
* **@lunora/wire:** upgraded to 1.0.0-alpha.6

## @lunora/scheduler [1.0.0-alpha.159](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.158...@lunora/scheduler@1.0.0-alpha.159) (2026-10-30)

### Performance Improvements

* **wire:** skip decodeWire on tagless json text ([#1384](https://github.com/anolilab/lunora/issues/1384)) ([ec9dd3d](https://github.com/anolilab/lunora/commit/ec9dd3de697df597b24cbea981ea25a1a2c8fcea))


### Dependencies

* **@lunora/wire:** upgraded to 1.0.0-alpha.5

## @lunora/scheduler [1.0.0-alpha.157](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.156...@lunora/scheduler@1.0.0-alpha.157) (2026-10-29)

### Bug Fixes

* **registry:** scope presence rooms to the caller's tenant ([#1419](https://github.com/anolilab/lunora/issues/1419)) ([cb3a4f5](https://github.com/anolilab/lunora/commit/cb3a4f567aa9c06956a136d1d03968065dd574e2))

## @lunora/scheduler [1.0.0-alpha.156](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.155...@lunora/scheduler@1.0.0-alpha.156) (2026-10-29)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.76

## @lunora/scheduler [1.0.0-alpha.155](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.154...@lunora/scheduler@1.0.0-alpha.155) (2026-10-28)

### Performance Improvements

* single-pass email render, cached scheduler hmac key, linear notify grouping ([#1382](https://github.com/anolilab/lunora/issues/1382)) ([7ac5bb2](https://github.com/anolilab/lunora/commit/7ac5bb2bb9e839ed4da1c2667031c880531cc02e))

## @lunora/scheduler [1.0.0-alpha.154](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.153...@lunora/scheduler@1.0.0-alpha.154) (2026-10-28)

### Miscellaneous Chores

* **deps:** link @lunora/wire from the workspace again ([#1379](https://github.com/anolilab/lunora/issues/1379)) ([2de853f](https://github.com/anolilab/lunora/commit/2de853f620e92153da77c2fda4419c7355b92c42))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.74

## @lunora/scheduler [1.0.0-alpha.153](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.152...@lunora/scheduler@1.0.0-alpha.153) (2026-10-27)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.73

## @lunora/scheduler [1.0.0-alpha.152](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.151...@lunora/scheduler@1.0.0-alpha.152) (2026-10-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.72

## @lunora/scheduler [1.0.0-alpha.151](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.150...@lunora/scheduler@1.0.0-alpha.151) (2026-10-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.71

## @lunora/scheduler [1.0.0-alpha.150](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.149...@lunora/scheduler@1.0.0-alpha.150) (2026-10-25)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.75

## @lunora/scheduler [1.0.0-alpha.149](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.148...@lunora/scheduler@1.0.0-alpha.149) (2026-10-25)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.70

## @lunora/scheduler [1.0.0-alpha.148](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.147...@lunora/scheduler@1.0.0-alpha.148) (2026-10-24)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.69

## @lunora/scheduler [1.0.0-alpha.147](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.146...@lunora/scheduler@1.0.0-alpha.147) (2026-10-22)

### Performance Improvements

* hot-path fixes from the performance sweep ([#1305](https://github.com/anolilab/lunora/issues/1305)) ([4e4ec66](https://github.com/anolilab/lunora/commit/4e4ec66a0040990581ad6bdc22e44c58b36714af))

## @lunora/scheduler [1.0.0-alpha.146](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.145...@lunora/scheduler@1.0.0-alpha.146) (2026-10-22)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.74

## @lunora/scheduler [1.0.0-alpha.145](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.144...@lunora/scheduler@1.0.0-alpha.145) (2026-10-20)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.68

## @lunora/scheduler [1.0.0-alpha.144](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.143...@lunora/scheduler@1.0.0-alpha.144) (2026-10-20)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.73

## @lunora/scheduler [1.0.0-alpha.143](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.142...@lunora/scheduler@1.0.0-alpha.143) (2026-10-20)


### Dependencies

* **@lunora/wire:** upgraded to 1.0.0-alpha.2

## @lunora/scheduler [1.0.0-alpha.142](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.141...@lunora/scheduler@1.0.0-alpha.142) (2026-10-20)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.67
* **@lunora/platform:** upgraded to 1.0.0-alpha.72

## @lunora/scheduler [1.0.0-alpha.141](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.140...@lunora/scheduler@1.0.0-alpha.141) (2026-10-20)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.66
* **@lunora/platform:** upgraded to 1.0.0-alpha.71

## @lunora/scheduler [1.0.0-alpha.140](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.139...@lunora/scheduler@1.0.0-alpha.140) (2026-10-19)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.65

## @lunora/scheduler [1.0.0-alpha.139](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.138...@lunora/scheduler@1.0.0-alpha.139) (2026-10-19)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.64

## @lunora/scheduler [1.0.0-alpha.138](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.137...@lunora/scheduler@1.0.0-alpha.138) (2026-10-19)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.63
* **@lunora/platform:** upgraded to 1.0.0-alpha.70

## @lunora/scheduler [1.0.0-alpha.137](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.136...@lunora/scheduler@1.0.0-alpha.137) (2026-10-18)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.62
* **@lunora/platform:** upgraded to 1.0.0-alpha.69

## @lunora/scheduler [1.0.0-alpha.136](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.135...@lunora/scheduler@1.0.0-alpha.136) (2026-10-18)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.61

## @lunora/scheduler [1.0.0-alpha.135](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.134...@lunora/scheduler@1.0.0-alpha.135) (2026-10-18)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.60
* **@lunora/platform:** upgraded to 1.0.0-alpha.68

## @lunora/scheduler [1.0.0-alpha.134](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.133...@lunora/scheduler@1.0.0-alpha.134) (2026-10-18)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.67

## @lunora/scheduler [1.0.0-alpha.133](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.132...@lunora/scheduler@1.0.0-alpha.133) (2026-10-18)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.59

## @lunora/scheduler [1.0.0-alpha.132](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.131...@lunora/scheduler@1.0.0-alpha.132) (2026-10-17)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.58

## @lunora/scheduler [1.0.0-alpha.131](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.130...@lunora/scheduler@1.0.0-alpha.131) (2026-10-17)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.66

## @lunora/scheduler [1.0.0-alpha.130](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.129...@lunora/scheduler@1.0.0-alpha.130) (2026-10-16)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.57
* **@lunora/platform:** upgraded to 1.0.0-alpha.65

## @lunora/scheduler [1.0.0-alpha.129](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.128...@lunora/scheduler@1.0.0-alpha.129) (2026-10-15)


### Dependencies

* **@visulima/cron-parser:** 1.1.0 → 2.0.0

## @lunora/scheduler [1.0.0-alpha.128](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.127...@lunora/scheduler@1.0.0-alpha.128) (2026-10-15)

### Performance Improvements

* **scheduler:** parse cron expressions with @visulima/cron-parser ([#1213](https://github.com/anolilab/lunora/issues/1213)) ([32fffb3](https://github.com/anolilab/lunora/commit/32fffb368a1ed443b61577a69cc7d2981eb0eaca))

## @lunora/scheduler [1.0.0-alpha.127](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.126...@lunora/scheduler@1.0.0-alpha.127) (2026-10-15)

### Performance Improvements

* **wire:** publish the wire codec once instead of inlining it into every package ([#1198](https://github.com/anolilab/lunora/issues/1198)) ([7020e2c](https://github.com/anolilab/lunora/commit/7020e2cec53c3e5c0f28ab8e569b33ee0ae3a55b))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.56
* **@lunora/wire:** upgraded to 1.0.0-alpha.1

## @lunora/scheduler [1.0.0-alpha.126](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.125...@lunora/scheduler@1.0.0-alpha.126) (2026-10-15)

### Performance Improvements

* **scheduler:** validate cron grammar without cron-parser on the runtime path ([#1174](https://github.com/anolilab/lunora/issues/1174)) ([ce7110e](https://github.com/anolilab/lunora/commit/ce7110eb9e0cac6c059c2c600e8045ade44147cd))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.55

## @lunora/scheduler [1.0.0-alpha.125](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.124...@lunora/scheduler@1.0.0-alpha.125) (2026-10-14)

### Performance Improvements

* **scheduler:** read due job headers concurrently in the alarm tick ([#1170](https://github.com/anolilab/lunora/issues/1170)) ([cb8a74c](https://github.com/anolilab/lunora/commit/cb8a74c1ecc275c00a71d768ade545df6bac3b28))

## @lunora/scheduler [1.0.0-alpha.124](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.123...@lunora/scheduler@1.0.0-alpha.124) (2026-10-14)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.64

## @lunora/scheduler [1.0.0-alpha.123](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.122...@lunora/scheduler@1.0.0-alpha.123) (2026-10-14)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.63

## @lunora/scheduler [1.0.0-alpha.122](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.121...@lunora/scheduler@1.0.0-alpha.122) (2026-10-14)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.62

## @lunora/scheduler [1.0.0-alpha.121](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.120...@lunora/scheduler@1.0.0-alpha.121) (2026-10-14)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.54

## @lunora/scheduler [1.0.0-alpha.120](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.119...@lunora/scheduler@1.0.0-alpha.120) (2026-10-13)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.61

## @lunora/scheduler [1.0.0-alpha.119](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.118...@lunora/scheduler@1.0.0-alpha.119) (2026-10-12)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.53

## @lunora/scheduler [1.0.0-alpha.118](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.117...@lunora/scheduler@1.0.0-alpha.118) (2026-10-12)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.60

## @lunora/scheduler [1.0.0-alpha.117](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.116...@lunora/scheduler@1.0.0-alpha.117) (2026-10-12)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.59

## @lunora/scheduler [1.0.0-alpha.116](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.115...@lunora/scheduler@1.0.0-alpha.116) (2026-10-08)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.58

## @lunora/scheduler [1.0.0-alpha.115](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.114...@lunora/scheduler@1.0.0-alpha.115) (2026-10-08)

### Bug Fixes

* **notify:** errors range, per-message urgency, channel secrets, SW hang ([#1043](https://github.com/anolilab/lunora/issues/1043)) ([f0e6b1c](https://github.com/anolilab/lunora/commit/f0e6b1cea73d9f5f05b793a1ebf79306e159c148))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.52

## @lunora/scheduler [1.0.0-alpha.114](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.113...@lunora/scheduler@1.0.0-alpha.114) (2026-10-07)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.51

## @lunora/scheduler [1.0.0-alpha.113](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.112...@lunora/scheduler@1.0.0-alpha.113) (2026-10-07)

### ⚠ BREAKING CHANGES

* **codegen,cli:** references to a function in a folder use the nested path
(`api.<folder>.<file>.<fn>`). An export named like a file in the same-named folder
(`billing.ts` exporting `invoices` beside `billing/invoices.ts`) is now a codegen error.
* **codegen,cli:** import `internal` from `./_generated/internal` instead of
`./_generated/api`. `anyApi` and `AnyApi` are removed from `@lunora/server` and
`@lunora/client`; build a reference by hand as `{ __lunoraRef: "<namespace>:<fn>" }`.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_019eqAUAYWECEXnGUUr8A1Fr

* fix(advisor): match privileged dispatches by dispatch namespace

`privileged_dispatch_unvalidated_payload` compared the target file read off an `api.*` path with
the procedure's real file path, so a target in `lunora/<dir>/index.ts` or a hyphenated folder
never matched and an RLS bypass through it went unflagged. Both sides now compare as dispatch
namespaces.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_019eqAUAYWECEXnGUUr8A1Fr

* docs(roadmap): list nested api and the deploy architecture diff

Also sorts namespace members inside the codegen tree, so every emitter gets the same
alphabetical order without pre-sorting (no generated output changes).

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_019eqAUAYWECEXnGUUr8A1Fr

* fix(playground): sort split imports and read internal from internal.ts

The codemod that moved `internal` to `_generated/internal` left two import blocks unsorted, and
the playground smoke test still looked for `InternalApiTypes` inside `api.ts`.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_019eqAUAYWECEXnGUUr8A1Fr

* fix(cli): keep a skipped codegen run from clearing the architecture baseline

With `--skip-codegen` there is no manifest, which the last-module handling read as "every
module removed" and recorded an empty baseline. The diff now runs only when codegen did. Also
update the scheduler skill's `fnRef` rule for nested paths and correct an advisor comment.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_019eqAUAYWECEXnGUUr8A1Fr

### Features

* **codegen,cli:** nested plain-object api, separate internal.ts, deploy architecture diff ([#1030](https://github.com/anolilab/lunora/issues/1030)) ([9c5cefd](https://github.com/anolilab/lunora/commit/9c5cefdf9d71370f55404d22700c6d445132092e)), closes [#1029](https://github.com/anolilab/lunora/issues/1029) [#1029](https://github.com/anolilab/lunora/issues/1029)

## @lunora/scheduler [1.0.0-alpha.112](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.111...@lunora/scheduler@1.0.0-alpha.112) (2026-10-06)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.57

## @lunora/scheduler [1.0.0-alpha.111](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.110...@lunora/scheduler@1.0.0-alpha.111) (2026-10-06)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.56

## @lunora/scheduler [1.0.0-alpha.110](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.109...@lunora/scheduler@1.0.0-alpha.110) (2026-10-05)


### Dependencies

* **cron-parser:** 5.10.0 → 5.10.1

## @lunora/scheduler [1.0.0-alpha.109](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.108...@lunora/scheduler@1.0.0-alpha.109) (2026-10-03)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.55

## @lunora/scheduler [1.0.0-alpha.108](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.107...@lunora/scheduler@1.0.0-alpha.108) (2026-10-03)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.54

## @lunora/scheduler [1.0.0-alpha.107](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.106...@lunora/scheduler@1.0.0-alpha.107) (2026-10-03)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.53

## @lunora/scheduler [1.0.0-alpha.106](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.105...@lunora/scheduler@1.0.0-alpha.106) (2026-10-03)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.50
* **@lunora/platform:** upgraded to 1.0.0-alpha.52

## @lunora/scheduler [1.0.0-alpha.105](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.104...@lunora/scheduler@1.0.0-alpha.105) (2026-10-03)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.51

## @lunora/scheduler [1.0.0-alpha.104](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.103...@lunora/scheduler@1.0.0-alpha.104) (2026-10-02)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.49
* **@lunora/platform:** upgraded to 1.0.0-alpha.50

## @lunora/scheduler [1.0.0-alpha.103](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.102...@lunora/scheduler@1.0.0-alpha.103) (2026-10-02)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.49

## @lunora/scheduler [1.0.0-alpha.102](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.101...@lunora/scheduler@1.0.0-alpha.102) (2026-10-02)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.48

## @lunora/scheduler [1.0.0-alpha.101](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.100...@lunora/scheduler@1.0.0-alpha.101) (2026-10-01)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.47

## @lunora/scheduler [1.0.0-alpha.100](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.99...@lunora/scheduler@1.0.0-alpha.100) (2026-09-30)

### Features

* cloudflare parity 1/3 — workflows, containers, browser run, tracing, ai, bindings ([#914](https://github.com/anolilab/lunora/issues/914)) ([e5297a9](https://github.com/anolilab/lunora/commit/e5297a97527f0863457e234e739a554b466750d1))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.48
* **@lunora/platform:** upgraded to 1.0.0-alpha.46

## @lunora/scheduler [1.0.0-alpha.99](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.98...@lunora/scheduler@1.0.0-alpha.99) (2026-09-30)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.45

## @lunora/scheduler [1.0.0-alpha.98](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.97...@lunora/scheduler@1.0.0-alpha.98) (2026-09-30)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.44

## @lunora/scheduler [1.0.0-alpha.97](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.96...@lunora/scheduler@1.0.0-alpha.97) (2026-09-29)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.43

## @lunora/scheduler [1.0.0-alpha.96](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.95...@lunora/scheduler@1.0.0-alpha.96) (2026-09-28)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.42

## @lunora/scheduler [1.0.0-alpha.95](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.94...@lunora/scheduler@1.0.0-alpha.95) (2026-09-28)

### Code Refactoring

* **scheduler:** stop exporting schedulerStub from do-client ([#887](https://github.com/anolilab/lunora/issues/887)) ([da1be56](https://github.com/anolilab/lunora/commit/da1be562592346873343bb70387bb7361fef3f19))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.47

## @lunora/scheduler [1.0.0-alpha.94](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.93...@lunora/scheduler@1.0.0-alpha.94) (2026-09-27)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.46

## @lunora/scheduler [1.0.0-alpha.93](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.92...@lunora/scheduler@1.0.0-alpha.93) (2026-09-27)

### Bug Fixes

* **scheduler:** keep cancelled jobs cancelled and accept fractional delays ([#871](https://github.com/anolilab/lunora/issues/871)) ([3a723fb](https://github.com/anolilab/lunora/commit/3a723fbee0f6a917bb9a0ad8ee9bc6fe66f71bcf))

## @lunora/scheduler [1.0.0-alpha.92](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.91...@lunora/scheduler@1.0.0-alpha.92) (2026-09-27)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.45

## @lunora/scheduler [1.0.0-alpha.91](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.90...@lunora/scheduler@1.0.0-alpha.91) (2026-09-26)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.41

## @lunora/scheduler [1.0.0-alpha.90](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.89...@lunora/scheduler@1.0.0-alpha.90) (2026-09-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.44
* **@lunora/platform:** upgraded to 1.0.0-alpha.40

## @lunora/scheduler [1.0.0-alpha.89](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.88...@lunora/scheduler@1.0.0-alpha.89) (2026-09-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.43

## @lunora/scheduler [1.0.0-alpha.88](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.87...@lunora/scheduler@1.0.0-alpha.88) (2026-09-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.42

## @lunora/scheduler [1.0.0-alpha.87](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.86...@lunora/scheduler@1.0.0-alpha.87) (2026-09-25)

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

* **@lunora/platform:** upgraded to 1.0.0-alpha.39

## @lunora/scheduler [1.0.0-alpha.86](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.85...@lunora/scheduler@1.0.0-alpha.86) (2026-09-25)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.38

## @lunora/scheduler [1.0.0-alpha.85](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.84...@lunora/scheduler@1.0.0-alpha.85) (2026-09-25)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.37

## @lunora/scheduler [1.0.0-alpha.84](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.83...@lunora/scheduler@1.0.0-alpha.84) (2026-09-25)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.36

## @lunora/scheduler [1.0.0-alpha.83](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.82...@lunora/scheduler@1.0.0-alpha.83) (2026-09-25)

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

## @lunora/scheduler [1.0.0-alpha.82](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.81...@lunora/scheduler@1.0.0-alpha.82) (2026-09-25)

### ⚠ BREAKING CHANGES

* **do:** `SchedulerDO#dispatch` (protected) now returns
`Promise<boolean | "in-progress">`; subclasses that only return booleans
are unaffected.

### Bug Fixes

* **do:** bound dispatch claims and stop counting declines as failures ([#814](https://github.com/anolilab/lunora/issues/814)) ([c17ddbd](https://github.com/anolilab/lunora/commit/c17ddbd9d2b777e574be04b57eb123c29ff9ebec)), closes [#803](https://github.com/anolilab/lunora/issues/803) [#812](https://github.com/anolilab/lunora/issues/812)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.34

## @lunora/scheduler [1.0.0-alpha.81](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.80...@lunora/scheduler@1.0.0-alpha.81) (2026-09-24)

### Bug Fixes

* **do:** decline a dispatch whose idempotency id is still running ([#812](https://github.com/anolilab/lunora/issues/812)) ([f45963f](https://github.com/anolilab/lunora/commit/f45963f3f41f11afc70ecb96f2906be2c9908b0c))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.41

## @lunora/scheduler [1.0.0-alpha.80](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.79...@lunora/scheduler@1.0.0-alpha.80) (2026-09-24)

### Bug Fixes

* **scheduler:** lease a claimed job instead of unindexing it ([#809](https://github.com/anolilab/lunora/issues/809)) ([72c7bff](https://github.com/anolilab/lunora/commit/72c7bff3a014b2bce1eb25866526f3279992312a)), closes [#803](https://github.com/anolilab/lunora/issues/803) [#801](https://github.com/anolilab/lunora/issues/801) [#793](https://github.com/anolilab/lunora/issues/793)

## @lunora/scheduler [1.0.0-alpha.79](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.78...@lunora/scheduler@1.0.0-alpha.79) (2026-09-24)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.40

## @lunora/scheduler [1.0.0-alpha.78](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.77...@lunora/scheduler@1.0.0-alpha.78) (2026-09-23)

### Bug Fixes

* **scheduler:** drain due jobs concurrently so one slow job stops blocking the app ([#801](https://github.com/anolilab/lunora/issues/801)) ([067e571](https://github.com/anolilab/lunora/commit/067e571fe3f38dcd4f153d89f42952f0e956c6e4)), closes [#793](https://github.com/anolilab/lunora/issues/793)

## @lunora/scheduler [1.0.0-alpha.77](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.76...@lunora/scheduler@1.0.0-alpha.77) (2026-09-23)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.33

## @lunora/scheduler [1.0.0-alpha.76](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.75...@lunora/scheduler@1.0.0-alpha.76) (2026-09-13)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.39

## @lunora/scheduler [1.0.0-alpha.75](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.74...@lunora/scheduler@1.0.0-alpha.75) (2026-09-13)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.38

## @lunora/scheduler [1.0.0-alpha.74](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.73...@lunora/scheduler@1.0.0-alpha.74) (2026-09-12)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.37

## @lunora/scheduler [1.0.0-alpha.73](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.72...@lunora/scheduler@1.0.0-alpha.73) (2026-09-12)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.32

## @lunora/scheduler [1.0.0-alpha.72](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.71...@lunora/scheduler@1.0.0-alpha.72) (2026-09-12)

### Documentation

* correct stale symbol names in comments ([#701](https://github.com/anolilab/lunora/issues/701)) ([64536f9](https://github.com/anolilab/lunora/commit/64536f9f8f89c4286ae95635a8c5fe20ef5816db))


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.31

## @lunora/scheduler [1.0.0-alpha.71](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.70...@lunora/scheduler@1.0.0-alpha.71) (2026-09-12)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.36
* **@lunora/platform:** upgraded to 1.0.0-alpha.30

## @lunora/scheduler [1.0.0-alpha.70](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.69...@lunora/scheduler@1.0.0-alpha.70) (2026-09-12)

## @lunora/scheduler [1.0.0-alpha.69](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.68...@lunora/scheduler@1.0.0-alpha.69) (2026-09-11)

## @lunora/scheduler [1.0.0-alpha.68](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.67...@lunora/scheduler@1.0.0-alpha.68) (2026-09-11)

## @lunora/scheduler [1.0.0-alpha.67](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.66...@lunora/scheduler@1.0.0-alpha.67) (2026-09-10)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.29

## @lunora/scheduler [1.0.0-alpha.66](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.65...@lunora/scheduler@1.0.0-alpha.66) (2026-09-10)

## @lunora/scheduler [1.0.0-alpha.65](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.64...@lunora/scheduler@1.0.0-alpha.65) (2026-09-08)

## @lunora/scheduler [1.0.0-alpha.64](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.63...@lunora/scheduler@1.0.0-alpha.64) (2026-09-08)

## @lunora/scheduler [1.0.0-alpha.63](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.62...@lunora/scheduler@1.0.0-alpha.63) (2026-09-08)

## @lunora/scheduler [1.0.0-alpha.62](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.61...@lunora/scheduler@1.0.0-alpha.62) (2026-09-08)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.28

## @lunora/scheduler [1.0.0-alpha.61](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.60...@lunora/scheduler@1.0.0-alpha.61) (2026-09-08)

## @lunora/scheduler [1.0.0-alpha.60](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.59...@lunora/scheduler@1.0.0-alpha.60) (2026-09-08)

## @lunora/scheduler [1.0.0-alpha.59](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.58...@lunora/scheduler@1.0.0-alpha.59) (2026-09-07)

## @lunora/scheduler [1.0.0-alpha.58](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.57...@lunora/scheduler@1.0.0-alpha.58) (2026-09-07)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.35

## @lunora/scheduler [1.0.0-alpha.57](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.56...@lunora/scheduler@1.0.0-alpha.57) (2026-09-06)

### Bug Fixes

* **dispatch:** repair alpha — double-encoded queue args, stale originUrl, envelope mocks ([#643](https://github.com/anolilab/lunora/issues/643)) ([172a34c](https://github.com/anolilab/lunora/commit/172a34c6c3baa9d1c98949234d4f2cb0a54def2a))

## @lunora/scheduler [1.0.0-alpha.56](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.55...@lunora/scheduler@1.0.0-alpha.56) (2026-09-06)

### Bug Fixes

* **scheduler:** wire-encode queue workpool job args ([#634](https://github.com/anolilab/lunora/issues/634)) ([d616aec](https://github.com/anolilab/lunora/commit/d616aecaab862cce564d9b4d45a1d55b626565e2))

## @lunora/scheduler [1.0.0-alpha.55](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.54...@lunora/scheduler@1.0.0-alpha.55) (2026-09-06)

### ⚠ BREAKING CHANGES

* **scheduler,config:** an entry in `triggers.crons` that Lunora did not generate is no
longer removed, and the first reconcile of an existing config rewrites the file
to add the ownership marker.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(runtime): test the cron surface for emptiness, not presence

`hasLunoraCrons` decides whether Lunora owns `scheduled` or the framework host
keeps its own, and it read `options.crons ?? options.cronJobs ?? options.backupCron`.
`??` stops at the first non-nullish value, and codegen emits `cronJobs:
LUNORA_CRONS` unconditionally — `{}` for an app that declares no cron. So the
predicate was `true` for every app built through
`defineApp().buildFrameworkWorker(host)`, the preservation branch was
unreachable, and the host's own `scheduled` was dropped in all of them.

Counts the keys instead. The regression test is driven by the committed
generated shape (`cronJobs: {}`); the existing coverage passed only because
hand-built option objects omit the key entirely.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(scheduler): name the env var the DO really dispatches from

The SchedulerDO takes its callback origin from `env.LUNORA_ORIGIN_URL` and
deliberately ignores the `originUrl` on the schedule request (a caller-supplied
target is an SSRF vector), but the docs described that ignored option as the live
one and never named the env var. `examples/blog` followed them: it passes
`LUNORA_WORKER_ORIGIN` as `originUrl` and sets no `LUNORA_ORIGIN_URL`, so every
`ctx.scheduler.runAfter` in it is refused with `ORIGIN_NOT_CONFIGURED`.

Docs now name the var and what happens without it; the example sets both (they
are different origins to different readers — the cross-shard relation resolver
reads `LUNORA_WORKER_ORIGIN`).

The dead required `originUrl` on `createScheduler`/`createWorkpool` is left in
place: it is live for the Queues-backed `httpDispatcher`, and removing it from
the shared options type reaches codegen's emitter and committed generated output.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(config): record cron ownership in the manifest

The ownership marker was a `// lunora:crons [...]` comment above `triggers.crons`, written by
structural position and read back by a non-global regex over the whole file. Those are different
locations: a stale duplicate marker higher in the file — a merge that repeated a hunk, a copy-paste —
was read as the record, so the entry it named was cleared. That entry is the hand-written `backupCron`
trigger, which is the one thing the marker exists to protect.

The comment also broke `wrangler.json`, a supported config name. Wrangler routes it through its JSONC
parser and survives, but the project's own `JSON.parse`, its deploy wrapper and its editor's JSON
schema validation do not, and one `lunora deploy` or dev-server schema save was enough.

The record now lives in the project's `package.json` under `lunora.crons`. It is committed, so it
still survives the fresh CI clone that ruled out gitignored `.lunora/` state; it is valid JSON, so a
`.json` config behaves exactly like a `.jsonc` one with no second code path; and it is read and
written at one address, so there is nothing to find in the wrong place. A plain key in the wrangler
config is not an option — wrangler reports unknown fields on every command.

Per-entry tagging (`"0 * * * *", // lunora`) was weighed and rejected: it is still a comment, so it
does not fix the `.json` case, and `modify()` rewrites the array wholesale, so the tags would have to
be hand-serialized with their own indent and line-ending detection.

The wrangler config is now written only when an entry actually moves, so `changed` — which deploy and
the vite plugin print `synced N cron trigger(s)` on — no longer reports a sync that moved nothing.
`ReconcileResult.preserved` names the entries kept but not generated, and both callers print them.
Each file's own indentation and line endings are matched, so a CRLF config no longer grows a bare LF.

`@lunora/vite`'s cron-sync suite is deleted: `cron-sync.ts` is a pure re-export of `@lunora/config`,
and two suites over one implementation only diverge.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(scheduler): refuse an invalid schedule id

`resolveScheduleId` minted a fresh random id whenever the caller's `RunOptions.id` failed
`^\w[\w-]{0,63}$` — including the leading-`-` case. But `id` is documented as NOT an idempotency key:
an id already scheduled is refused with `409 DUPLICATE_SCHEDULE_ID`. Silently swapping an invalid one
meant `runAt(ts, ref, args, { id: "-daily-2026-09-06" })` minted a different id on every call, so
calling it twice scheduled the job twice where it used to 409 — and left the handler holding an id no
record was stored under, so its later `cancel` missed.

An id the caller supplied that is not a safe key segment now throws `INVALID_SCHEDULE_ID`; only an
absent one is minted. `SchedulerDO` answers the coded `400` envelope its client already re-raises,
and `@lunora/server`'s deferred facade throws synchronously from the mutation, like its delay and
instant guards. Id resolution and the duplicate check move behind one `resolveId` on the DO, which is
a branch cheaper in `handleSchedule` than the pair it replaces.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(config): clear only the crons key, not the whole lunora manifest

Clearing dropped the entire `lunora` object whenever it held a single key,
without checking that the key was `crons`. So an app carrying any other Lunora
setting — a `registryUrl`, say — lost it the first time every cron was removed
from `lunora/crons.ts`: the code whose whole purpose is not to delete user-owned
config deleted user-owned config.

Test the keys rather than count them. This branch is also what establishes
`lunora.*` as a namespace worth putting settings in, so the collision was a
matter of time rather than a hypothetical.

Proven both ways: against the unfixed reconciler the new case reports
`expected undefined to be 'https://registry.example.test'`; with the fix the
sibling key survives, `crons` is still cleared, and the user's hand-written
trigger is still left alone. 13 config cron tests pass.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(config): never let a manifest problem cost the cron write

`readManifest` normalises a non-object `lunora` to `undefined`, but the manifest
TEXT still holds it — so `modify(text, ["lunora", "crons"], …)` threw
`Can not add index to parent of type string` on a project whose `package.json`
had `"lunora": "…"` or an array.

The throw was the smaller half. `recordManagedCrons` ran BEFORE the wrangler
write, and both callers swallow a throw into a single `warn` line — so `lunora
deploy` printed one warning among its output and shipped a config whose
`triggers.crons` had never been updated. Every scheduled function silently never
fired, for as long as that key stayed in the manifest.

Two changes. Ownership is now recorded AFTER the config is on disk, so a manifest
failure can never take the write down with it — and recording a set the config
does not yet reflect would let the next pass clear a cron that is still declared.
And a `lunora` value that is not a plain object is left completely alone rather
than replaced: whatever it means it is the app's, and overwriting user config is
the exact failure this ownership record exists to avoid. The cost is that
ownership goes unrecorded for that project, so the reconciler degrades to
add-only until the manifest is repaired — a cron that outlives its declaration,
versus silent data loss.

Proven both ways: against the unfixed reconciler the new case reports
`Error: Can not add index to parent of type string` and the config keeps its old
crons; with the fix the generated cron lands, the hand-written one is preserved,
and the foreign `lunora` value is untouched. 666 config tests pass.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(config): say so when the cron ownership record is unusable

`lunora.crons` is what tells the reconciler which `triggers.crons` entries it
generated and may therefore clear. A merge conflict or a hand-edit that leaves it
a non-array — or an array with non-string entries — degraded silently to "we own
nothing": the generated cron the reconciler itself wrote on the last pass is then
reported back to the user as a hand-written trigger and, by this module's design,
is never cleared again. A permanent orphan, announced as `kept 1 hand-written
cron trigger(s)`.

Degrading is still the right direction — deleting a trigger on a guess is the
worse failure — but it now travels as `ReconcileResult.warnings` for the caller
to print, alongside the existing case where `lunora` itself is a value that
cannot be indexed into. Mirrors `reconcileWranglerBindings`, which already
returns warnings both callers loop over.

Also moves the `kept N hand-written cron trigger(s)` line here as
`describePreservedCrons`: `lunora deploy` and the Vite plugin printed two
byte-identical copies of it.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(vite): print the kept-cron line only when it is news

`reconcileWranglerExtras` logged `kept N hand-written cron trigger(s)` on every
codegen pass — in a dev server, on every schema save — for a set that had not
moved since the last one. A line that repeats is a line the reader learns to
skip, including on the pass where it finally changes. It now prints when the
config was actually written or when the preserved set itself moved, and the
damaged-ownership-record warnings are surfaced next to it.

The two reconcile-plus-log helpers move out of `codegen-plugin.ts` into
`reconcile-wrangler.ts`: neither touches the plugin, and the file had crossed
1000 lines. 1003 → 924. `codegenPlugin` is now its file's sole export, so it
becomes a default one.

`lunora deploy` prints the shared `describePreservedCrons` line and the same
warnings.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* chore(blog): commit the cron ownership record

`lunora/crons.ts` declares one schedule, so the first `lunora dev` or `lunora
deploy` writes `lunora.crons` into this tracked manifest — leaving a permanently
dirty working tree for anyone who runs the example. Committed the same way
`wrangler.jsonc`'s `triggers.crons` already is; a reconcile over it is now a
no-op. It is the only workspace project with a hand-written `lunora/crons.ts`.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(scheduler): drop the originUrl nobody reads

`createScheduler` and `createWorkpool` required an `originUrl`, put it in the
`/schedule` body, and the SchedulerDO declared the field only to ignore it — the
dispatch target comes from `env.LUNORA_ORIGIN_URL` at fire time, deliberately,
because a caller-supplied one would be an SSRF vector. So every schedule
serialised a value so the receiver could pointedly not read it, and the docs had
grown a comment apologising for it in two places.

Removed from `LunoraSchedulerOptions`, `SchedulerHostOptions`,
`ScheduleRequestBody` and the guard in `assertSchedulerOptions`.

`SchedulerDeclaration.origin` goes with it — its only consumer was that argument,
and it gated the whole surface: `.scheduler({ namespace })` without an `origin`
resolved `ctx.scheduler` to `undefined`, silently, for a value the DO was never
going to use. The generated resolver now needs only the namespace.

`HttpDispatcherOptions.originUrl` stays: the Queues-backed dispatcher seeds
`LUNORA_ORIGIN_URL` from it, and that one really is the target.
* **scheduler,config:** `createScheduler`, `createWorkpool` and `createSchedulerHost` no
longer accept `originUrl`, and `.scheduler(...)` no longer accepts `origin`. Set
`LUNORA_ORIGIN_URL` on the SchedulerDO's env instead — it was already the only
thing that worked.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(vite,errors): unbreak the postinstall gate and catalog the new code

Two defects this branch shipped, both caught only by gates a local
`pnpm run <script>` never reaches.

**A raw NUL byte in `reconcile-wrangler.ts`.** The separator in
`preserved.join(...)` was written as a literal 0x00, which makes git classify the
file as binary and trips the root `scripts/no-nul-bytes.mjs` gate. That gate runs
from postinstall, so it fails during `pnpm install --frozen-lockfile` — turning
every CI job red in its setup step, with the cause named in none of them. A local
script run never installs, so this branch's seven green gates could not see it.
Now written as the escape form, which is byte-identical at runtime; the gate
exits 0.

**`INVALID_SCHEDULE_ID` was minted but never catalogued.** `resolveScheduleId`
began throwing it when this branch made an invalid caller-supplied id an error
rather than silently minting a replacement, and `catalog-registration.test.ts`
fails on any code that is not a catalog key: `Found error code(s) minted outside

### Bug Fixes

* **scheduler,config:** stop dead-lettering jobs and deleting crons ([#629](https://github.com/anolilab/lunora/issues/629)) ([1df421d](https://github.com/anolilab/lunora/commit/1df421d771b7dcd9f92952f3438c20959522c3f8)), closes [#621](https://github.com/anolilab/lunora/issues/621)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.34

## @lunora/scheduler [1.0.0-alpha.54](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.53...@lunora/scheduler@1.0.0-alpha.54) (2026-09-06)

### ⚠ BREAKING CHANGES

* **dispatch,scheduler:** `ctx.run(...)` now resolves the function's return value instead of the raw
`{ result }` envelope. A caller that compensated by reading `.result` must drop that unwrap.

The existing mocks all answered a bare `{ ok: 1 }`, which is exactly why this shipped green; they
now answer a realistic `{ result: encodeWire(value) }` envelope, plus a bigint/bytes/Date/NaN
round-trip in both directions.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(runtime): decode a scheduled workflow's args before create({ params })

Review of the wire-bracketing change caught a regression the change itself
introduced. `ctx.scheduler.runAt` now stores `encodeWire(args)` in one envelope
that both dispatch targets share, but only one of them decoded it: a function
target's args are decoded by the shard, while a workflow target never reaches the
shard — `handleSchedulerDispatch` hands them straight to `create({ params })`.

So `runAt(when, workflows.foo, { total: 5n })` started an instance whose
`event.payload.total` was `["$lunora.wire$", "bigint", "5"]`. Before the encode
landed it threw on `JSON.stringify` instead, which is wrong but loud; this turned
it into a silent corruption, which is worse.

The workflow branch now decodes, so the two targets are symmetric. The docblock on
the encode named only the shard's decode and now names both, because a reader
checking whether the round trip closes would have concluded from it that it did.

The regression test drives the workflow branch with a `Date` and a bigint past
float range and asserts what `create()` receives; it fails against the un-decoded
version and passes with it.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(runtime): bracket the httpAction scheduler on the same wire as the shard

`ctx.scheduler` on an httpAction context and `@lunora/scheduler`'s
`createScheduler` write to and read from the SAME SchedulerDO records, but only
the shard-side one encoded on write and decoded on `list()`/`get()`. So
`ctx.scheduler.runAt(t, internal.billing.settle, { amount: 1234n })` from a
webhook threw outright (`JSON.stringify` refuses a bigint), and a record
scheduled from a shard read back through the httpAction's `get()` as the tagged
`["$lunora.wire$","bigint","1234"]` tuple while `ctx.db.system.query
("_scheduled_functions")` on the same record answered `1234n`. Both surfaces now
encode on write and decode on read.

`get()` also returned the DO's `{ record }` envelope rather than the record, and
`{}` rather than `null` for an id that matched nothing — both breaking its
declared `Record<string, unknown> | null` and diverging from
`createScheduler.get()`. It unwraps now.

The admin proxy behind the studio's scheduled-jobs and dead-letter panels keeps
forwarding records verbatim, deliberately: it re-serializes with
`JSON.stringify`, which throws on the very bigint the encode exists to carry, so
decoding on the way through would turn any such job into a 500. `@lunora/client`
decodes at the consumer instead (`listScheduledJobs`, `listDeadJobs`, and the
`subscribeScheduledJobs` live push, which the proxy could never have covered).

Reject a dispatch response body that is not a `{ result }` envelope. `typeof []
=== "object"`, so a 200 body of `[1,2,3]` — or one with no `result` key — slipped
the object guard and resolved `decodeWire(undefined)`, i.e. `undefined`, as "the
function returned nothing". A genuine `undefined` return is emitted as
`{"result":["$lunora.wire$","undefined"]}` with the key always present, so
requiring it costs nothing.

Route all four call-envelope producers through one
`encodeArgsOrThrow(label, path, args)` in `shared/wire-codec.ts`. `encodeWire`
throws on any non-plain object; three of the four sites dropped the labelled
error the fourth had, so a bad argument left a bare unattributable `TypeError`
from `ctx.run` / `ctx.scheduler.runAt` / `pool.enqueue` — useless on a scheduled
job debugged from a log line.
* **dispatch,scheduler:** `encodeWire` rejects any non-plain object INCLUDING one with a
working `toJSON()`, which `JSON.stringify` honoured. So
`ctx.scheduler.runAfter(60_000, internal.billing.charge, { amount: new
Decimal("9.99") })` — which serialised before — now throws at schedule time.
Loud rather than silently wrong; pass a plain value instead.

The same wire-bracketing rationale had been restated five times across three
files (~25 comment lines against ~15 of code), which is how the scheduler
docblock came to be wrong without anyone noticing. One canonical note now lives
at the dispatch runner's encode; the rest point at it.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(workflow): decode a scheduled workflow's params where the handler reads them

Review caught that the earlier fix put the decode on the wrong side of the seam.
Workflow `params` are JSON-serialised by Cloudflare into durable storage, so
decoding before `create({ params })` fails creation outright on a `bigint` and
silently flattens a `Date` back to a string — the wire form was the only shape
that could survive that hop intact.

The dispatch branch now passes the encoded args through untouched, and
`createRunContext` decodes at `params`, which is the first point that can hand a
handler real `bigint`/`Date`/bytes values. `decodeWire` is identity on pure JSON,
so a directly created or spawned instance is unaffected.

Both sides are pinned. The runtime test asserts the boundary still carries the
wire form — decoding there is what breaks creation — and the workflow test
asserts the handler receives the decoded values; it fails against the raw payload.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

### Bug Fixes

* **dispatch,scheduler:** wire-bracket ctx.run so it returns the value, not the envelope ([#615](https://github.com/anolilab/lunora/issues/615)) ([404264a](https://github.com/anolilab/lunora/commit/404264a805812b080a8298ff33e10c70e224ca2f))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.33

## @lunora/scheduler [1.0.0-alpha.53](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.52...@lunora/scheduler@1.0.0-alpha.53) (2026-09-05)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.27

## @lunora/scheduler [1.0.0-alpha.52](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.51...@lunora/scheduler@1.0.0-alpha.52) (2026-09-05)

### Bug Fixes

* **scheduler,workflow:** give a scheduled workflow an idempotency key ([#605](https://github.com/anolilab/lunora/issues/605)) ([0f3afb4](https://github.com/anolilab/lunora/commit/0f3afb44a005861c5b06b4be0cca4576ec0ce7e8))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.32

## @lunora/scheduler [1.0.0-alpha.51](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.50...@lunora/scheduler@1.0.0-alpha.51) (2026-09-04)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.31
* **@lunora/platform:** upgraded to 1.0.0-alpha.26

## @lunora/scheduler [1.0.0-alpha.50](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.49...@lunora/scheduler@1.0.0-alpha.50) (2026-09-03)

### ⚠ BREAKING CHANGES

* 34 public API changes across mail, storage, payment, replica,
studio, workflow, agent, codegen, cli and the shard runtime. The full list is in

### Bug Fixes

* audit rounds 7-11 ([#579](https://github.com/anolilab/lunora/issues/579)) ([224a42a](https://github.com/anolilab/lunora/commit/224a42a741f524e0110da55917c79fd08c90a885))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.30
* **@lunora/platform:** upgraded to 1.0.0-alpha.25

## @lunora/scheduler [1.0.0-alpha.49](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.48...@lunora/scheduler@1.0.0-alpha.49) (2026-09-02)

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
* **@lunora/platform:** upgraded to 1.0.0-alpha.24

## @lunora/scheduler [1.0.0-alpha.48](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.47...@lunora/scheduler@1.0.0-alpha.48) (2026-09-01)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.28

## @lunora/scheduler [1.0.0-alpha.47](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.46...@lunora/scheduler@1.0.0-alpha.47) (2026-09-01)

### ⚠ BREAKING CHANGES

* **shard-engine:** close round-3 audit findings across the data path, guards, mirrors and tests (#541)

### Bug Fixes

* **shard-engine:** close round-3 audit findings across the data path, guards, mirrors and tests ([#541](https://github.com/anolilab/lunora/issues/541)) ([dfc2d4d](https://github.com/anolilab/lunora/commit/dfc2d4d07bf8f67214122dc7f14d83a9b1533d07))

## @lunora/scheduler [1.0.0-alpha.46](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.45...@lunora/scheduler@1.0.0-alpha.46) (2026-09-01)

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

* **@lunora/errors:** upgraded to 1.0.0-alpha.27
* **@lunora/platform:** upgraded to 1.0.0-alpha.23

## @lunora/scheduler [1.0.0-alpha.45](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.44...@lunora/scheduler@1.0.0-alpha.45) (2026-08-31)

### Bug Fixes

* close the silent-success class across all 55 packages ([#536](https://github.com/anolilab/lunora/issues/536)) ([dad6b74](https://github.com/anolilab/lunora/commit/dad6b74b79dd336b13f0b922a6ab32d3345c9657))


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.22

## @lunora/scheduler [1.0.0-alpha.44](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.43...@lunora/scheduler@1.0.0-alpha.44) (2026-08-29)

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
* **@lunora/platform:** upgraded to 1.0.0-alpha.21

## @lunora/scheduler [1.0.0-alpha.43](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.42...@lunora/scheduler@1.0.0-alpha.43) (2026-08-28)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.25
* **@lunora/platform:** upgraded to 1.0.0-alpha.20

## @lunora/scheduler [1.0.0-alpha.42](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.41...@lunora/scheduler@1.0.0-alpha.42) (2026-08-28)

### Bug Fixes

* **codegen:** close eight silent-drop gaps in procedure discovery ([#513](https://github.com/anolilab/lunora/issues/513)) ([e393e49](https://github.com/anolilab/lunora/commit/e393e494c0145ad78e0f2b1e27798ed96e7039a3))

## @lunora/scheduler [1.0.0-alpha.41](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.40...@lunora/scheduler@1.0.0-alpha.41) (2026-08-27)

### Documentation

* repair 404 package links, and document .source() in the hyperdrive readme ([#501](https://github.com/anolilab/lunora/issues/501)) ([d519ac2](https://github.com/anolilab/lunora/commit/d519ac23f2bd8ddf5a10af5db11f141e8728babf))


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.19

## @lunora/scheduler [1.0.0-alpha.40](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.39...@lunora/scheduler@1.0.0-alpha.40) (2026-08-27)

### Bug Fixes

* **shard-engine:** reject cursors minted before the tiebreak changed direction ([#503](https://github.com/anolilab/lunora/issues/503)) ([fdc58bc](https://github.com/anolilab/lunora/commit/fdc58bc6acc6c4f794da42e038c6953d2554c0fe))

## @lunora/scheduler [1.0.0-alpha.39](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.38...@lunora/scheduler@1.0.0-alpha.39) (2026-08-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.24
* **@lunora/platform:** upgraded to 1.0.0-alpha.18

## @lunora/scheduler [1.0.0-alpha.38](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.37...@lunora/scheduler@1.0.0-alpha.38) (2026-08-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.23

## @lunora/scheduler [1.0.0-alpha.37](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.36...@lunora/scheduler@1.0.0-alpha.37) (2026-08-25)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.17

## @lunora/scheduler [1.0.0-alpha.36](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.35...@lunora/scheduler@1.0.0-alpha.36) (2026-08-24)

### ⚠ BREAKING CHANGES

* **scheduler:** QueueDispatch is now
(job: QueueJob, messageId?: string) => Promise<void> — the consumer
passes the queue message's native id as the second argument.

@lunora/dispatch is added as a devDependency and inlined into dist
by packem, matching @lunora/queue; it is not a published runtime dep.

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01P2mHUwAGcpzDrv4ZNd8MLG

* fix(scheduler): make the queue job deadline configurable

Routing the workpool through the dispatch runner picked up its 30s
default, which is calibrated for an inline ctx.run inside a handler
that is itself serving something. A workpool is the opposite case —
it exists for jobs that outlive a request (an LLM call, an export, a
payment round-trip), and truncating those at 30s turns a working job
into a retry loop. Worse, an action's dedup read is deliberately
ungated, so the retry can run concurrently with the still-in-flight
first attempt.

httpDispatcher now defaults to a 5 minute deadline and exposes
`timeoutMs` on HttpDispatcherOptions to raise or lower it. The bound
still cuts a hung origin off well short of the platform killing the
whole queue() invocation, which is what this dispatcher did before
with no deadline at all.

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01P2mHUwAGcpzDrv4ZNd8MLG

* test(scheduler): assert the job deadline, not its mechanism

The two dispatcher timeout tests stubbed `AbortSignal.timeout` and
asserted the duration it was called with. That reached into how
@lunora/dispatch implements its deadline rather than what this package
depends on, so the tests hang for their full timeout the moment the
runner arms its deadline any other way.

Replaced with one test that gives the dispatcher a short real deadline
and asserts the error it produces: status 503, message naming the
configured duration. That holds regardless of how the runner arms the
clock. The 5-minute default is a constant, and proving it fires would
mean driving the runner's clock from here again.

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01P2mHUwAGcpzDrv4ZNd8MLG

### Bug Fixes

* **scheduler:** route workpool through the runner ([#454](https://github.com/anolilab/lunora/issues/454)) ([bd330d9](https://github.com/anolilab/lunora/commit/bd330d986bec182a22a05736a3e772f332b5226e))

## @lunora/scheduler [1.0.0-alpha.35](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.34...@lunora/scheduler@1.0.0-alpha.35) (2026-08-23)

### Build System

* migrate to @cloudflare/vitest-plugin v1 ([#470](https://github.com/anolilab/lunora/issues/470)) ([05c4937](https://github.com/anolilab/lunora/commit/05c49371c30d65907eec8719f27a117f9bcaaefc))


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.15

## @lunora/scheduler [1.0.0-alpha.34](https://github.com/anolilab/lunora/compare/%40lunora%2Fscheduler%401.0.0-alpha.33...%40lunora%2Fscheduler%401.0.0-alpha.34) (2026-08-18)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.14

## @lunora/scheduler [1.0.0-alpha.33](https://github.com/anolilab/lunora/compare/%40lunora%2Fscheduler%401.0.0-alpha.32...%40lunora%2Fscheduler%401.0.0-alpha.33) (2026-08-18)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.13

## @lunora/scheduler [1.0.0-alpha.32](https://github.com/anolilab/lunora/compare/%40lunora%2Fscheduler%401.0.0-alpha.31...%40lunora%2Fscheduler%401.0.0-alpha.32) (2026-08-15)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.12

## @lunora/scheduler [1.0.0-alpha.31](https://github.com/anolilab/lunora/compare/%40lunora%2Fscheduler%401.0.0-alpha.30...%40lunora%2Fscheduler%401.0.0-alpha.31) (2026-08-14)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.22
* **@lunora/platform:** upgraded to 1.0.0-alpha.11

## @lunora/scheduler [1.0.0-alpha.30](https://github.com/anolilab/lunora/compare/%40lunora%2Fscheduler%401.0.0-alpha.29...%40lunora%2Fscheduler%401.0.0-alpha.30) (2026-08-11)

## @lunora/scheduler [1.0.0-alpha.29](https://github.com/anolilab/lunora/compare/%40lunora%2Fscheduler%401.0.0-alpha.28...%40lunora%2Fscheduler%401.0.0-alpha.29) (2026-08-11)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.21
* **@lunora/platform:** upgraded to 1.0.0-alpha.10

## @lunora/scheduler [1.0.0-alpha.28](https://github.com/anolilab/lunora/compare/%40lunora%2Fscheduler%401.0.0-alpha.27...%40lunora%2Fscheduler%401.0.0-alpha.28) (2026-08-10)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.20

## @lunora/scheduler [1.0.0-alpha.27](https://github.com/anolilab/lunora/compare/%40lunora%2Fscheduler%401.0.0-alpha.26...%40lunora%2Fscheduler%401.0.0-alpha.27) (2026-08-10)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.19
* **@lunora/platform:** upgraded to 1.0.0-alpha.9

## @lunora/scheduler [1.0.0-alpha.26](https://github.com/anolilab/lunora/compare/%40lunora%2Fscheduler%401.0.0-alpha.25...%40lunora%2Fscheduler%401.0.0-alpha.26) (2026-08-09)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.18

## @lunora/scheduler [1.0.0-alpha.25](https://github.com/anolilab/lunora/compare/%40lunora%2Fscheduler%401.0.0-alpha.24...%40lunora%2Fscheduler%401.0.0-alpha.25) (2026-08-09)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.17
* **@lunora/platform:** upgraded to 1.0.0-alpha.8

## @lunora/scheduler [1.0.0-alpha.24](https://github.com/anolilab/lunora/compare/%40lunora%2Fscheduler%401.0.0-alpha.23...%40lunora%2Fscheduler%401.0.0-alpha.24) (2026-08-07)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.7

## @lunora/scheduler [1.0.0-alpha.23](https://github.com/anolilab/lunora/compare/%40lunora%2Fscheduler%401.0.0-alpha.22...%40lunora%2Fscheduler%401.0.0-alpha.23) (2026-08-07)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.16

## @lunora/scheduler [1.0.0-alpha.22](https://github.com/anolilab/lunora/compare/%40lunora%2Fscheduler%401.0.0-alpha.21...%40lunora%2Fscheduler%401.0.0-alpha.22) (2026-08-07)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.15

## @lunora/scheduler [1.0.0-alpha.21](https://github.com/anolilab/lunora/compare/%40lunora%2Fscheduler%401.0.0-alpha.20...%40lunora%2Fscheduler%401.0.0-alpha.21) (2026-08-04)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.14
* **@lunora/platform:** upgraded to 1.0.0-alpha.6

## @lunora/scheduler [1.0.0-alpha.20](https://github.com/anolilab/lunora/compare/%40lunora%2Fscheduler%401.0.0-alpha.19...%40lunora%2Fscheduler%401.0.0-alpha.20) (2026-08-04)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.13
* **@lunora/platform:** upgraded to 1.0.0-alpha.5

## @lunora/scheduler [1.0.0-alpha.19](https://github.com/anolilab/lunora/compare/%40lunora%2Fscheduler%401.0.0-alpha.18...%40lunora%2Fscheduler%401.0.0-alpha.19) (2026-08-02)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.4

## @lunora/scheduler [1.0.0-alpha.18](https://github.com/anolilab/lunora/compare/%40lunora%2Fscheduler%401.0.0-alpha.17...%40lunora%2Fscheduler%401.0.0-alpha.18) (2026-08-02)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.12
* **@lunora/platform:** upgraded to 1.0.0-alpha.3

## @lunora/scheduler [1.0.0-alpha.17](https://github.com/anolilab/lunora/compare/%40lunora%2Fscheduler%401.0.0-alpha.16...%40lunora%2Fscheduler%401.0.0-alpha.17) (2026-08-01)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.11
* **@lunora/platform:** upgraded to 1.0.0-alpha.2

## @lunora/scheduler [1.0.0-alpha.16](https://github.com/anolilab/lunora/compare/%40lunora%2Fscheduler%401.0.0-alpha.15...%40lunora%2Fscheduler%401.0.0-alpha.16) (2026-07-31)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.10

## @lunora/scheduler [1.0.0-alpha.15](https://github.com/anolilab/lunora/compare/%40lunora%2Fscheduler%401.0.0-alpha.14...%40lunora%2Fscheduler%401.0.0-alpha.15) (2026-07-31)

## @lunora/scheduler [1.0.0-alpha.14](https://github.com/anolilab/lunora/compare/%40lunora%2Fscheduler%401.0.0-alpha.13...%40lunora%2Fscheduler%401.0.0-alpha.14) (2026-07-30)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.1

## @lunora/scheduler [1.0.0-alpha.13](https://github.com/anolilab/lunora/compare/%40lunora%2Fscheduler%401.0.0-alpha.12...%40lunora%2Fscheduler%401.0.0-alpha.13) (2026-07-28)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.9

## @lunora/scheduler [1.0.0-alpha.12](https://github.com/anolilab/lunora/compare/%40lunora%2Fscheduler%401.0.0-alpha.11...%40lunora%2Fscheduler%401.0.0-alpha.12) (2026-07-25)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.8

## @lunora/scheduler [1.0.0-alpha.11](https://github.com/anolilab/lunora/compare/%40lunora%2Fscheduler%401.0.0-alpha.10...%40lunora%2Fscheduler%401.0.0-alpha.11) (2026-07-20)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.6

## @lunora/scheduler [1.0.0-alpha.10](https://github.com/anolilab/lunora/compare/%40lunora%2Fscheduler%401.0.0-alpha.9...%40lunora%2Fscheduler%401.0.0-alpha.10) (2026-07-17)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.5

## @lunora/scheduler [1.0.0-alpha.9](https://github.com/anolilab/lunora/compare/%40lunora%2Fscheduler%401.0.0-alpha.8...%40lunora%2Fscheduler%401.0.0-alpha.9) (2026-07-13)

## @lunora/scheduler [1.0.0-alpha.8](https://github.com/anolilab/lunora/compare/%40lunora%2Fscheduler%401.0.0-alpha.7...%40lunora%2Fscheduler%401.0.0-alpha.8) (2026-07-11)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.4

## @lunora/scheduler [1.0.0-alpha.7](https://github.com/anolilab/lunora/compare/%40lunora%2Fscheduler%401.0.0-alpha.6...%40lunora%2Fscheduler%401.0.0-alpha.7) (2026-07-08)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.3

## @lunora/scheduler [1.0.0-alpha.6](https://github.com/anolilab/lunora/compare/%40lunora%2Fscheduler%401.0.0-alpha.5...%40lunora%2Fscheduler%401.0.0-alpha.6) (2026-07-04)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.2

## @lunora/scheduler [1.0.0-alpha.5](https://github.com/anolilab/lunora/compare/%40lunora%2Fscheduler%401.0.0-alpha.4...%40lunora%2Fscheduler%401.0.0-alpha.5) (2026-07-03)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.1

## @lunora/scheduler [1.0.0-alpha.4](https://github.com/anolilab/lunora/compare/%40lunora%2Fscheduler%401.0.0-alpha.3...%40lunora%2Fscheduler%401.0.0-alpha.4) (2026-07-02)

## @lunora/scheduler [1.0.0-alpha.3](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.2...@lunora/scheduler@1.0.0-alpha.3) (2026-06-27)

### Features

* **queue:** add queues, pipelines, secrets bindings + studio queues page ([#30](https://github.com/anolilab/lunora/issues/30)) ([131460c](https://github.com/anolilab/lunora/commit/131460c5826f2ef600fa0ef81248ede91835dd0c)), closes [#29](https://github.com/anolilab/lunora/issues/29) [#31](https://github.com/anolilab/lunora/issues/31) [visulima#714](https://github.com/visulima/visulima/issues/714)

## @lunora/scheduler [1.0.0-alpha.2](https://github.com/anolilab/lunora/compare/@lunora/scheduler@1.0.0-alpha.1...@lunora/scheduler@1.0.0-alpha.2) (2026-06-27)

### Features

* **server:** pin durable objects to a data-residency jurisdiction ([#29](https://github.com/anolilab/lunora/issues/29)) ([0fcdc94](https://github.com/anolilab/lunora/commit/0fcdc94a836ea1b54a0eba78b6926de52aa3a767))

### Miscellaneous Chores

* **deps:** wire fallow into every package ([896a81d](https://github.com/anolilab/lunora/commit/896a81d39a064293234bba3b734cde1036e81a67))
* update our og pacakge image ([63e6811](https://github.com/anolilab/lunora/commit/63e6811e2dfb94bc2cc38c05292b527e884660b5))

## @lunora/scheduler 1.0.0-alpha.1 (2026-06-21)

### Features

* publish all packages publicly for the initial alpha release ([91781b4](https://github.com/anolilab/lunora/commit/91781b485bf7a9891805c6851fe393de5f87ef40))

### Miscellaneous Chores

* lunora start ([786b573](https://github.com/anolilab/lunora/commit/786b5735d986bca4df64ccf642273a085bf7d574))
* normalize package.json key order ([d7a25f0](https://github.com/anolilab/lunora/commit/d7a25f00e0f665dd113ad17e98081b9bd69a1989))
