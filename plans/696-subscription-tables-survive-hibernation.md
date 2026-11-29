# Plan 696 — A write after a hibernation wake re-runs only the live queries it can affect

**Baseline:** `origin/alpha` at `d4e57ad5d` (2026-11-29). **Status:** TODO
**Priority / effort / risk:** P1 / M / HIGH (a missed update is silent stale data). **Category:** performance. **Depends on:** none.
**Source:** performance audit 2026-11-28, see [`audit-2026-11-28-perf-findings.md`](./audit-2026-11-28-perf-findings.md).

> Executor: this file is self-contained. Read it end to end, run the drift check, then work the steps in
> order. If the cited code differs so much that a step no longer applies, or a STOP condition is met,
> stop and report; do not improvise. Repository rules are in `CLAUDE.md` at the repo root.

## 0. Headline finding

A shard remembers, per socket and subscription, which tables the last run of a live query read (the
"memo"). A write re-runs only subscriptions whose tables it touched. The memo is in memory only, and a
Durable Object hibernates after about 10 s without events, so the first write after any quiet period
finds no memos: it re-runs every live query on the shard and sends each a full snapshot. Measured with
100 sockets x 5 subscriptions and one write to one table: 500 runs and 6.0 MB sent after a wake, against
100 runs and 3 KB warm.

This plan makes the table set survive the wake, so the 400 untouched subscriptions are skipped. It does
NOT try to avoid the full snapshot for the subscriptions that do re-run (that needs a per-push write and
a collision-resistant hash; left for a later decision).

## 1. Current state

`packages/do/src/socket-table-index.ts`: `SubscriptionMemo` = `{ generation, lastJson, ranges?,
retryData?, tables, cursor?, epoch?, clientWatermark? }`, kept in a `WeakMap` keyed by the socket
object. Its class comment ends: "In memory only: nothing here survives hibernation, which is safe — a
cold memo forces one re-run and at most one redundant push, and a cold socket is visited."

`packages/do/src/shard-do.ts`:

```ts
const memoProvesUnchanged = (
    memo: SubscriptionMemo | undefined,
    changed: Set<string>,
    changedKeys: Map<string, IndexKeyEntry[] | undefined> | undefined,
): boolean =>
    memo !== undefined &&
    !memo.retryData &&
    !memo.tables.has(ADMIN_WILDCARD) &&
    (!setsIntersect(memo.tables, changed) || !writeTouchesMemo(memo, changed, changedKeys));
```

In `refreshSubscriptions` (search for `private async refreshSubscriptions(`), inside `refreshOne`,
after `dropIfLapsed` and `dropIfNotLive` have run:

```ts
const memo = this.socketIndex.memo(ws, subId);

if (!this.deliveryAuthorization && memoProvesUnchanged(memo, changed, changedKeys)) {
    continue;
}
```

Memos are written by `pushSubscriptionData` (`this.socketIndex.setMemo(ws, subId, { … ranges:
outcome.ranges, tables: outcome.tables })`, and `this.socketIndex.retable(ws, subId, outcome.tables)`
on the unchanged branch) and by `seedSubscriptionMemo`.

The socket attachment (`SocketAttachment`, `packages/shard-engine/src/types.ts`) survives hibernation
and is capped at `ShardDO.MAX_ATTACHMENT_BYTES = 16_384`. It already has one server-only, per-subscription
top-level map, `broadcastSubs?: Record<string, string>`, documented "Written only by the shard, never
from a client envelope; persisted so the choice survives hibernation." `subscribe` and `unsubscribe`
maintain it inside the attachment write they already do:

```ts
attachment.subs[subId] = query;
// A replaced subscription is re-seeded, and that seed decides afresh whether it is left to broadcast.
const previousBroadcast = takeEntry(attachment.broadcastSubs, subId);
…
try {
    this.writeAttachment(ws, attachment);
} catch {
    …
    restoreEntry(attachment.broadcastSubs, subId, previousBroadcast);
```

`attachment.subs[subId]` itself is built from the client's subscribe envelope
(`const { sinceClaims, ...held } = query; query = held;`), so a client can put any field inside it.
Attachments are edited through `readAttachmentCopy(ws)` (a `structuredClone`) and persisted with
`writeAttachment(ws, value)`, which throws when the runtime refuses the size.

Why no code-version key is needed: Cloudflare disconnects every WebSocket of a Durable Object when new
code is deployed, so an attachment never outlives the code that wrote it. On the Node host the instance
and its in-memory memos live as long as the socket does.

## 2. Target design

1. Add a server-only top-level attachment field next to `broadcastSubs` in `SocketAttachment`:
   `subTables?: Record<string, string[]>`, keyed by subscription id, documented like `broadcastSubs`
   (written only by the shard; never from a client envelope). It holds the UNION of every table set a
   subscription's memo has recorded since it was subscribed. A missing entry means "unknown: always
   re-run". An entry `[]` means "read no table". These two must never be confused.
   It must NOT live inside `subs[subId]`: a client could then send `[]` and never be refreshed.
2. Persist on growth only. Wherever a memo's `tables` is recorded (`setMemo` and `retable` callers:
   `pushSubscriptionData` both branches, `seedSubscriptionMemo`), if the recorded set has a table not
   in the persisted union for that subscription (or there is no entry), write the widened union with
   `readAttachmentCopy` + `writeAttachment`. In the steady state this is no write at all; typically one
   extra attachment write per subscription, after its seed. Put the logic in one private method so every
   recording site goes through it.
3. Entries that must be absent (delete the entry in that same write, never leave an older set):
    - the recorded set contains `ADMIN_WILDCARD`;
    - the memo has or gets `retryData`;
    - the widened write throws. Then write the attachment with this subscription's entry removed. That
      attachment is strictly smaller than the one the runtime already accepted, so it fits. Leaving the
      old smaller set in place would under-cover and silently miss updates. Never throw out of this
      path, and never fail the subscription because of it.
4. `subscribe` (also a re-subscribe of an existing id) and `unsubscribe` take the entry out in the
   attachment write they already perform and restore it on rollback, exactly as they treat
   `broadcastSubs` (`takeEntry` / `restoreEntry`). Find every other place that removes a key from
   `attachment.subs` (`rg -n "attachment\.subs\[|\.subs\[subId\]" packages/do/src/shard-do.ts`) and make
   sure each either goes through `unsubscribe` or drops the entry too.
5. Cold memo. In `refreshOne`, for a subscription that has no memo but has a `subTables` entry, give
   it one before the skip test: `{ generation: -1, lastJson: UNDELIVERED_BASELINE, tables: new Set(entry) }`
   with no `ranges` (so a write to one of its tables always re-runs it: over-covering, safe). Add this as
   a method on `SocketTableIndex` so the index stays the single owner of memo writes. The existing skip
   then applies, and `finishIndexVisit` indexes the socket so later writes skip it without a visit.
   Under delivery authorization nothing changes: `memoSkipsRun` already refuses a memo whose
   `lastJson` is `UNDELIVERED_BASELINE`.
6. Rewrite the `SocketTableIndex` class comment's last paragraph to say what now survives and what
   does not (baselines and ranges do not).

Rejected, do not switch to these: a per-function table union in SQLite (a union over other arguments or
identities can miss a table: unsafe); the list inside `subs[subId]` (client-forgeable); the last JSON
in the attachment (does not fit); a hash of the last JSON (a write per push; needs an owner decision).

## 3. Steps

1. Drift check: confirm the excerpts in §1. If `broadcastSubs` or `takeEntry`/`restoreEntry` are gone,
   or `memoProvesUnchanged` has changed shape, STOP.
2. Verify, by reading, that no code path copies a client-sent value into a TOP-LEVEL attachment key
   (search the upgrade path and every `writeAttachment` caller). If one does, STOP.
3. Write the wake test (§4, first bullet) and watch it fail (5 runs where 1 is expected).
4. Implement §2 in order 1, 4, 2, 3, 5, 6.
5. Write the remaining tests. For each, remove the piece of the fix it guards, watch it go red, restore.
6. Run §5.

## 4. Tests (new file `packages/do/__tests__/subscription-refresh.wake.test.ts`)

Pattern: `packages/do/__tests__/subscription-refresh.integration.test.ts`. Its `SubscriptionRefreshShard`
overrides `executeSubscription` and returns outcomes from a map; its fake sockets persist their
attachment; and its case "still visits a socket with no memo (a fresh socket after hibernation)"
simulates a wake. Simulate a wake by building a SECOND shard instance over the SAME fake socket objects
after the first instance has run, so the attachment the first instance really wrote carries over. Count
calls to `executeSubscription` per function path and the frames in each socket's `sent`; the milestone
is the awaited write. No timers.

- **The saving.** One socket, five subscriptions each reading a different table, seeded and run once.
  Wake. One write to table A: exactly 1 run (the A subscription), and no frame for the other four.
- **Widening.** A subscription's runs read A, later A and B. Wake. A write to B re-runs it and a frame
  arrives.
- **Failed widening.** A fake `serializeAttachment` that throws above N bytes; make the widening write
  exceed it. Wake. A write to the newly read table re-runs the subscription (the entry was removed, not
  left stale), and the subscription is still registered.
- **Forgery.** A subscribe envelope carrying `subTables` (top level and inside the query) does not set
  the attachment's `subTables`; after a wake the subscription re-runs on a write to its real table.
- **Replacement.** Re-subscribe the same id to a different function reading another table, wake, write
  the new table: it re-runs. Write the OLD table only: it does not need to (either is safe), but a write
  to the new table must.
- **Unsubscribe** removes the entry (read the attachment).
- **Admin wildcard** and **retryData** memos leave no entry; after a wake any write re-runs them.
- **Empty versus unknown.** A subscription whose run read no table has entry `[]` and is skipped after
  a wake; a subscription with no entry is re-run.
- **Revocation still runs first.** After a wake, a lapsed socket (`dropIfLapsed`) and a subscription
  that is no longer live (`dropIfNotLive`) are dropped, not skipped: follow the existing tests for those
  two paths in the pattern file.
- **Delivery authorization.** Extend the scenario of
  `packages/do/__tests__/shard-do.delivery-refresh-skip.test.ts` with a wake: the first write after the
  wake re-runs and delivers (no settlement without a value).
- **Seed after a wake** on a socket with cold memos still delivers its snapshot.
- Add cases for the new index method to `packages/do/__tests__/socket-table-index.test.ts`.

## 5. Verification

## Commands you will need

Run everything from the repo (worktree) root. `dist/` is not committed, so build the package and its workspace dependencies once before testing or type-checking.

| Purpose                       | Command                                                                                  | Expected on success |
| ----------------------------- | ---------------------------------------------------------------------------------------- | ------------------- |
| Install (fresh worktree only) | `pnpm install --frozen-lockfile`                                                         | exit 0              |
| Build package + its deps      | `pnpm --filter "@lunora/do..." run build`                                                | exit 0              |
| One test file                 | `pnpm --filter "@lunora/do" exec vitest run __tests__/subscription-refresh.wake.test.ts` | all pass            |
| Package tests                 | `pnpm --filter "@lunora/do" run test`                                                    | all pass            |
| Types                         | `pnpm --filter "@lunora/do" run lint:types`                                              | exit 0              |
| ESLint                        | `pnpm --filter "@lunora/do" run lint:eslint`                                             | exit 0, 0 warnings  |

- `pnpm --filter "@lunora/shard-engine" run test` and its `lint:types`.
- `SocketAttachment` is in `api-snapshots/shard-engine.api.md`. Never edit the snapshot by hand. After
  building, run `pnpm run api:check`. If it reports only the new `subTables` field, run
  `pnpm run api:update`, confirm with `git status --short api-snapshots` that only
  `shard-engine.api.md` (and files that merely re-export the type) changed, and commit those. If
  `api:check` fails to run because other packages are unbuilt, do not build everything: report it and
  leave the snapshot to the reviewer.
- The reviewer runs the workerd suites for `@lunora/do`; you must not.

Done when: the new tests pass and each was seen red; the full `@lunora/do` and `@lunora/shard-engine`
suites pass with no existing test weakened; types, ESLint and Prettier are clean.

## 6. Scope

In scope: `packages/do/src/socket-table-index.ts`, `packages/do/src/shard-do.ts` (only the functions
named above plus the new private method), `packages/shard-engine/src/types.ts` (the field), tests in
`packages/do/__tests__/`, the shard-engine API snapshot via the script.

Out of scope, do not touch: `evaluateResume`, `cdcTouchesTables` and the client resume protocol; the
shape path (`pokeShapeSubscribers`); `subscriptionFrames` and the delta protocol; `reactiveCache`;
anything on the wire; the SDKs; `packages/platform-node`.

## 7. STOP conditions

- A client-controlled value can reach a top-level attachment key (step 2).
- An existing subscription test fails and passing it would mean a subscription is NOT re-run where it
  was before on the warm path.
- You find a path that records memo tables without going through `setMemo`/`retable`.
- The attachment write per seed makes an existing attachment-size test
  (`shard-do.subscription-cap.test.ts`) fail: report the numbers, do not raise a limit.

## 8. Commit

`perf(do): keep live-query table sets across hibernation`. Body: runs after a wake before and after,
from the test's count; state that a subscription's attachment now also holds its table names. Add a
`BREAKING CHANGE:` footer only if a public signature changed (a new optional field is not one).

## 9. Maintenance note

Any new place that records a memo's tables must go through the persisting method, and any new way to
remove a subscription must drop its entry; the forgery, replacement and failed-widening tests guard the
three ways this can silently serve stale data. The snapshot-after-wake cost for subscriptions that do
re-run is still open (audit finding D1, second half).
