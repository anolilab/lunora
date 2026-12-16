# Lunora leaderboard benchmark (local)

A live top-ten leaderboard on the local Lunora dev server, measured the way the Kyber benchmarks in
the benchmarks in the Kyber repository measure their "One write at a time" table. It is the local half of a comparison; the
hosted half needs a deployed Worker and is not here yet.

The app is a standalone Lunora worker with no auth and no row-level security. Each league is one shard. The
benchmark does not touch the product app in `apps/service`.

## Run it

```sh
pnpm install                 # in this folder: its own pnpm workspace, pinned to the Lunora versions the service uses
echo 'BENCH_OPEN_SHARD=1' >> .dev.vars   # local only: opens the shard to the unauthenticated benchmark calls
pnpm dev                     # terminal 1: the worker on http://localhost:8787 (runs codegen on start)
pnpm bench                   # terminal 2: five rounds of 100 measured writes
```

`pnpm bench` takes `--rounds`, `--writes`, `--warmup`, `--pause` (ms between writes), `--timeout` (ms) and `--url`.
Results go to `results/<timestamp>/` (gitignored):

- `samples.jsonl`: one line per measured write, with the round, version and timestamps.
- `summary.json`: percentiles and counts.
- `env.json`: Node, CPU, load average, Lunora and Wrangler versions, and the workload parameters.

Run `pnpm exec lunora reset` (with the worker stopped) to clear the local Durable Object state.

## What is measured

- **Writer.** A `LunoraClient` sends `leaderboard.setScore` and waits for its reply. Mutations travel as HTTP RPC.
- **Reader.** A second `LunoraClient` holds a live subscription to `leaderboard.top` for the league.
- **Clock.** Both run in one process on one monotonic clock (`performance.now()`). The clock starts before the write is
  sent and stops when the reader holds exactly the board that write produced.
- **Percentiles.** Nearest rank, as in the Kyber harness.

Each round is a fresh league seeded with 1,000 players, so every round starts from the same state. Eight warmup writes
run first and are not recorded. Each measured write waits `--pause` ms before it is sent.

### Workload

`bench/workload.mjs` builds the same shape as the Kyber race: two pools of 500 players, and a three-step cycle of
promote, promote, demote. Every write changes the top ten, and the demotion pulls the eleventh-place player back into
tenth. The expected board for every version is computed in the harness, independently of the server.

### Verification

Every delivered board is checked in full: player ids, scores and order. It must be a board the workload can produce, no
older than the last board seen and no newer than the last write sent. A board that fails the check fails the run.

## Differences from the Kyber benchmarks

- **Not comparable to their table.** Their numbers come from two dedicated GCP VMs, or from managed hosts. This run is
  loopback on one laptop, and the worker runs under `workerd` with `wrangler`. Use this for trends in this repo, not
  for a head-to-head.
- **One system, no baselines.** Only Lunora is measured here.
- **Reply split.** In every measured write the board arrived before the HTTP reply to the write, so "Reply to board"
  is negative. Use "Total" (send to board) as the comparable figure.
- **Not measured.** Rate sweeps, concurrent writers, wire bytes, multiple readers, row-level security, hosted runs.
  Cold start is reported only as the initial board per round.

## Pointer fan-out (the Kyber draw workload)

`pnpm bench:cursors` runs the workload behind the Kyber draw demo (`examples/draw` in the Kyber repo): visitors move
their pointers, each visitor's newest sample is flushed to the server every 50 ms, and one observing page holds a live
subscription to the room's `cursors` table.

- **Visitors.** Eight, each sampling its pointer at 60 Hz. A flush carries every visitor's newest sample in one
  `cursors.flush` mutation. A tick is skipped while the previous flush is still in flight; the skipped count is reported.
- **Observer.** One `LunoraClient` subscribed to `cursors.list` for the room.
- **Clock.** From a sample's scheduled instant to the observer's frame that names it. A frame credits only the sample it
  names. An older sample the observer never saw (a newer frame arrived first) is counted as coalesced, not delivered, and
  a frame that goes back in time fails the run.
- **Output.** Per-sample latencies in `samples.jsonl`, the summary in `summary.json`, and the same `env.json` as the
  leaderboard. Options: `--visitors`, `--hz`, `--flush`, `--seconds`, `--rounds`, `--drain`.

Differences from the Kyber demo: the flush batching happens in the harness, not in a server process; samples are
scheduled instants rather than browser pointer events; there is no stroke history, replay, or row-level security; and
the writer is HTTP RPC.

## Rate sweep

`pnpm bench:sweep` runs the leaderboard at fixed write rates, following the Kyber "Writes on a schedule" and "Delivery
ceilings" tables. Each rate runs for `--seconds` (4) on a fresh league after eight warmup writes.

- **Schedule.** Writes are due at a fixed interval and dispatched one at a time, in schedule order: each write waits for
  the reply to the one before it. Up to `--maxPending` (64) scheduled writes may wait in that queue. A slot is skipped
  when the queue is full or the writer has fallen a whole interval behind. Skipped slots count as offered.
- **Why one at a time.** Writes in flight together can commit out of send order (`bench/cross-key-order.mjs` shows it). A
  delivered board can then equal the expected board of one prefix while a different set of writes is committed, and the
  observer cannot tell which writes it holds. Serial dispatch keeps the committed writes a prefix of the send order, so
  each delivered board names exactly one write. The sweep therefore measures what one serial writer delivers. Its
  ceilings are not Kyber's concurrent-writer numbers.
- **Delivered.** A write is delivered when the observer holds exactly the board it produced. Otherwise it was coalesced
  into a later board.
- **Invalid boards.** A board that no prefix of the schedule produces fails the run. With serial dispatch that means a
  server fault, not a timing artefact.
- **Latency.** `queue` runs from schedule to dispatch. The p50 and p99 columns run from dispatch to the observer's board,
  for delivered writes only.
- **Ceiling.** The highest rate whose delivered share of offered writes meets the bar in every round.

Caveat on the first sweep: the machine was busy (load about 16 on 18 cores, other Node and esbuild processes running),
so rounds disagreed a lot. Read the ceilings as indicative.

Concurrent repro: `pnpm exec node bench/cross-key-order.mjs --rounds 200` sends one write to each of 30 players at once and
records every board the observer sees. Most rounds show a board that no send-order prefix produces. With `--serial`, each
write waits for the last, and no round does.

## Advisor warnings

`lunora codegen` warns that `seed` and `setScore` have no rate limit, throw bare `Error`s and emit no structured event.
They are left as they are on purpose: the benchmark needs an open write path, and nothing here is a product surface.
That open path is on only when `BENCH_OPEN_SHARD=1` is in `.dev.vars`. A deployed copy has no such variable, so `authorizeShard` refuses a caller with no identity on every shard, the default one included. This example configures no sign-in, so no caller has an identity there and the benchmark runs locally only.
