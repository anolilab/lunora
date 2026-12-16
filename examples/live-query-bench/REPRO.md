# Lunora shard: per-mutation cost (repro for upstream)

Measured on a local `lunora dev` worker (Miniflare with `workerd`), Apple M5 Max, 18 cores, Node 24.20.0. Versions: `lunorash`
1.0.0-alpha.484, `@lunora/shard-engine` 1.0.0-alpha.224, Wrangler 4.173.1. The machine was otherwise busy during the runs.
Local dev is not production, so the absolute numbers may not carry over.

## What we see

Every call is a mutation on one shard (one league), so every call goes through the same shard.

| Calls in flight | `noop` (ms per call) | `touchOne`: one read and one patch | `touchSame`: all calls on one row |
| --------------- | -------------------- | ---------------------------------- | --------------------------------- |
| 1               | 7.87 round trip      | 9.36                               | 7.17                              |
| 8               | 2.90                 | 4.01                               | 3.76                              |
| 64              | 2.51                 | 3.73                               | 2.86                              |

- A call that touches no table costs about 2.5 ms of shard time once calls queue. Throughput is flat from 8 to 64 calls in
  flight, so the shard runs calls one at a time.
- One read and one patch add about 1.2 ms on top.
- Writes that all hit one row (`touchSame`) are no slower than writes spread over 64 players. We saw no conflict penalty.
- Reproduce: `pnpm exec node bench/mutation-cost.mjs --concurrency 64` (and `1`, `8`).

## What we did not establish

- **Where the ~2.5 ms goes.** The shard engine README mentions optimistic concurrency control, a change log (`__cdc_log`)
  written per commit, and reactive fan-out. We did not confirm which of these is the cost, or whether it is local-only.
- **Out-of-order commits between different keys.** `bench/cross-key-order.mjs` sends 30 writes at once, each to its own
  player, and checks every board the observer sees against the send-order prefixes. Concurrent rounds show boards no prefix
  produces; the `--serial` control, where each write waits for the last, shows none. Reproduce:
  `pnpm exec node bench/cross-key-order.mjs --rounds 200` and `--serial`. The rate sweep (`bench/sweep.mjs`) now dispatches
  writes one at a time, so it measures one serial writer and no longer shows this.
- **Same-key reordering.** `bench/order-check.mjs` sends two writes to one player back to back, first 100 then -5. In
  200 rounds the earlier write never won, with or without 60 writes to other players in flight. So the same-key
  reordering we suspected is not reproduced by this test.
