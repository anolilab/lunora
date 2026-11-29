# Plan 694 — Stop writing a request-log row on every successful dispatch

**Baseline:** `origin/alpha` at `83a99449e` (2026-11-28). **Status:** TODO
**Priority / effort / risk:** P1 / M / MED. **Category:** performance. **Depends on:** none.
**Source:** performance audit 2026-11-28, see [`audit-2026-11-28-perf-findings.md`](./audit-2026-11-28-perf-findings.md).

> Executor: this file is self-contained. Read it end to end, run the drift check, then work the steps in
> order. If the cited code differs so much that a step no longer applies, or a STOP condition is met,
> stop and report; do not improvise. Repository rules are in `CLAUDE.md` at the repo root.

## 0. Headline finding

Every successful `/rpc` dispatch, read-only queries included, inserts one row into `__lunora_reqlog__`
inside the Durable Object. A pure read therefore becomes a storage write: it is billed as rows written,
and on a SQLite-backed Durable Object the response probably waits for the write to be confirmed (not
measured; workerd was not available to the audit). Two auditors confirmed it independently. Measured
with `node:sqlite` on the same schema: 5.5–9.2 µs CPU per insert; and because retention prunes only once
per 60 s window, a burst inside one window left 102,000 rows where the documented bound is 1,000
(60k rows = 13 MB and an 11.9 ms blocking `DELETE`). The sibling metrics writer in the same class is
already coalesced to one write per 8 dispatches.

## 1. Current state

- `packages/do/src/shard-do.ts`, the ok path of the `/rpc` dispatch:
  `this.recordRequestLog(payload.functionPath, payload.args ?? {}, durationMs, "ok", tablesWritten, dispatchTrace, dispatchAttribution);`
  preceded by `this.functionMetrics.maybeFlushMetrics();`. The error path calls the same method with an
  error message.
- `recordRequestLog` samples successes (`if (outcome === "ok" && !sampleHit(config.sampleRate)) { return; }`),
  builds an `AppendRequestLogEntry` and calls `this.persistRequestLog(entry, config)`.
- `persistRequestLog`:

```ts
const writeOptions: RequestLogWriteOptions = { captureRaw: config.captureRaw, retention: config.retention };
const attributed = this.attributeToDeploy(entry);

try {
    appendRequestLogEntry(this.shardHost.sql, attributed, writeOptions);
} catch {
    // Best-effort: never let request-log persistence fail the caller.
}

if (config.emit || attributed.outcome === "error") {
    try {
        emitRequestLogEvent(attributed, writeOptions);
    } catch {
        /* best-effort */
    }
}
```

The container-crash path (`handleRecordContainerEvent`) also calls `persistRequestLog`.

- `requestLogConfig()` reads `LUNORA_REQUEST_LOG_EMIT`, `LUNORA_REQUEST_LOG_RETENTION` and
  `LUNORA_REQUEST_LOG_SAMPLE` (0..1, default 1.0).
- `packages/observability/src/request-log.ts`: `appendRequestLogEntry(sql, entry, options)` runs
  `ensureRequestLogTable`, one 17-column `INSERT`, then

```ts
pruneOncePerWindow(sql, Math.floor(entry.ts / REQUEST_LOG_PRUNE_WINDOW_MS), "request-log", () => {
    runSql(sql, `DELETE FROM "${REQUEST_LOG_TABLE}" WHERE seq <= (SELECT MAX(seq) - ? FROM "${REQUEST_LOG_TABLE}")`, retention);
});
```

with `REQUEST_LOG_PRUNE_WINDOW_MS = 60_000` and `REQUEST_LOG_RETENTION = 1000`.

- `packages/do/src/function-metrics.ts`: the pattern to mirror. `recordFunctionCall` folds into a pending
  map; `maybeFlushMetrics()` writes when `pendingForceFlush`, or `dispatchesSinceFlush >= metricsFlushEvery()`
  (default 8), or the statement-sample cap is hit; `flushUnwrittenMetrics()` is called before an admin
  read "so an admin read of the durable metric tables is never stale". Find its callers with
  `git grep -n "flushUnwrittenMetrics" packages/do/src`.

Drift check: `git grep -n "appendRequestLogEntry(this.shardHost.sql" packages/do/src/shard-do.ts` finds
one line; `git grep -n "pruneOncePerWindow(sql" packages/observability/src/request-log.ts` finds one.

## 2. Design (decided; do not reopen)

- Successful entries are buffered in memory and written in one batch. Error entries, and anything coming
  through the container-crash path, are written at once, and writing one first flushes the buffered
  entries so rows stay in order.
- The buffer flushes when it holds as many entries as the metrics writer's flush interval (reuse that
  number; do not add an environment variable), and before every read of the request log (every admin RPC
  or internal reader that selects from `__lunora_reqlog__`; find them with
  `git grep -n "readRequestLog\|readErrorIssues\|REQUEST_LOG_TABLE" packages/do/src packages/observability/src`),
  exactly where `flushUnwrittenMetrics` is called for metrics, plus any place the class already flushes
  state before the instance can be evicted (look at what the alarm handler and the websocket-close path
  flush today; add the request-log flush only where metrics are flushed).
- Accepted loss, stated in a code comment at the buffer: an instance evicted with buffered entries loses
  at most one flush interval of successful rows. Errors are never buffered.
- The console event (`emitRequestLogEvent`) is not buffered: it keeps firing per dispatch exactly as today.
- Retention is enforced at every batched write (not once per minute), so the table holds at most
  `retention` plus one flush interval of rows. Keep `pruneOncePerWindow` out of the batched path; the
  single-entry path may keep it or use the same count-based prune, whichever is simpler, but the bound
  must hold for both.
- The schema does not change (no migration, `AUTOINCREMENT` stays).

## 3. Steps

1. In `request-log.ts`, add a batched append next to `appendRequestLogEntry` that writes N entries in one
   statement (or one prepared statement in a loop inside one transaction, whichever `SqlExec` supports;
   read how `SqlExec`/`runSql` are defined) and prunes by count afterwards. Share the row-building code
   with the single-entry function; do not duplicate the 17-column mapping. Each entry keeps its own `ts`
   (captured at dispatch time, not flush time). Export it from the package index like its sibling, and
   update the API snapshot if `api:check` requires it.
2. In `shard-do.ts`, buffer in `persistRequestLog` for `outcome === "ok"` entries that did not come from
   the container path, flush as designed, and keep every write best-effort (a failing flush must not fail
   a request and must not retry forever: drop the batch).
3. Deploy attribution (`attributeToDeploy`) must be applied when the entry is created, not at flush time.
4. Update `packages/observability/docs` or the docs page that documents the request log and
   `LUNORA_REQUEST_LOG_*` (find it with `git grep -ln "LUNORA_REQUEST_LOG_SAMPLE" apps/docs packages/*/docs`)
   to say successful rows are written in batches and what can be lost.

## 4. Tests (each must fail without its fix)

- `packages/observability/__tests__/request-log.test.ts`: the batched append writes all rows with their
  own timestamps and redaction identical to the single path (compare row for row against the single
  path on the same entries); retention holds after a burst inside one 60 s window (insert 5,000 rows in
  batches with one fixed clock value, expect at most `retention` rows after each batch).
- `packages/do/__tests__` (find the existing request-log tests with
  `git grep -ln "__lunora_reqlog__\|getRequestLog" packages/do/__tests__`): N-1 successful dispatches
  write no row; the Nth writes N rows in order; an error dispatch writes its row at once and the buffered
  successes before it; a request-log read returns buffered entries (flush on read); the sample rate still
  applies; a throwing SQL handle during a flush does not fail the dispatch.
- Count the write statements issued for 8 read-only dispatches before and after and put both numbers in
  the report.

## Verification (all must pass)

- `pnpm install --frozen-lockfile`; `pnpm --filter "@lunora/do..." run build`
- `pnpm --filter "@lunora/observability" run test` and `pnpm --filter "@lunora/do" run test`: all pass
- `lint:types`, ESLint and Prettier clean for both packages
- `pnpm run api:check` needs a full build, which you must not run: say whether the public surface of
  `@lunora/observability` changed and how, and the reviewer runs it
- Do not run `test:workerd`; the reviewer runs the `do` and `observability` workerd suites

## Out of scope

- Changing the default of `LUNORA_REQUEST_LOG_SAMPLE`, the table schema, or the redaction rules.
- The metrics writer.
- Anything else in `shard-do.ts`: the file is about 19,000 lines; touch only the request-log seam and the
  flush call sites.

## STOP conditions

- A reader of the request log exists that you cannot flush before (for example a direct SQL read from
  another package or a Studio query that bypasses the class): report it instead of leaving a stale read.
- An existing test asserts a row exists immediately after one successful dispatch without reading through
  an admin RPC: report the test; do not weaken it without saying so.

## Maintenance note

Reviewers: check ordering (`seq` order must match dispatch order within a flush), that `ts` is the
dispatch time, and that the flush-before-read list is complete; a new reader of `__lunora_reqlog__` added
later must flush first.
