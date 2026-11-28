# Plan 692 — Node host: WebSocket backpressure and frame cap, key-range KV list, queue drain

**Baseline:** `origin/alpha` at `83a99449e` (2026-11-28). **Status:** TODO
**Priority / effort / risk:** P1 / S–M / LOW–MED. **Category:** performance. **Depends on:** none.
**Source:** performance audit 2026-11-28, see [`audit-2026-11-28-perf-findings.md`](./audit-2026-11-28-perf-findings.md).

> Executor: this file is self-contained. Read it end to end, run the drift check, then work the steps in
> order. If the cited code differs so much that a step no longer applies, or a STOP condition is met,
> stop and report; do not improvise. Repository rules are in `CLAUDE.md` at the repo root.

## 0. Headline finding

Three bounded defects in `@lunora/platform-node`, each measured:

- **Backpressure is off.** The engine waits for a socket to drain by reading `bufferedAmount`; the Node
  server end has none, so the wait returns at once. One client that stops reading grew the process by
  301 MB RSS (194.8 MB buffered) with nothing closing it. Inbound, the WebSocket server keeps the `ws`
  default `maxPayload` of 100 MiB, so a 100 MiB frame is buffered and decoded before the engine's own
  frame cap refuses it.
- **`ShardKvStore.list` scans the whole table.** 3.7 ms per call at 10k keys, 45.5 ms at 100k, synchronous;
  the same lookup as a primary-key range takes 0.026 ms. The secret-value store lists by prefix on every
  `put`. The result is also unordered, where Cloudflare lists in key order.
- **A queue delivers one batch per poll.** With mail's batch size of 10 and a 1,000 ms poll, queued mail
  drains at 10 per second at most; the pending count also scans every due row on each poll (20.9 ms at 1M
  rows, against 0.008 ms when capped).

## 1. Current state

- `packages/platform-node/src/node-socket-pair.ts`:

```ts
/** The end a shard accepts. Its `send` and `close` are what the socket host calls through its handle. */
interface NodeServerEnd {
    close: (code?: number, reason?: string) => void;
    send: (data: string | ArrayBuffer) => void;
}
```

The attached `ws` socket lives in a closure (`network = { close, send }`), so nothing outside can read
its `bufferedAmount`. The message handler builds `new TextDecoder()` per frame:
`const text = isBinary ? undefined : new TextDecoder().decode(data);`

- `packages/shard-engine/src/subscription-delivery.ts`, `awaitWsDrain`:
  `if (typeof buffered !== "number" || buffered < 1_048_576) { return; }` (read only; do not edit).
- `packages/platform-node/src/node-http-server.ts`: `const webSockets = new WebSocketServer({ noServer: true });`
- `packages/platform-node/src/node-kv-store.ts`:

```ts
    const scanStatement = database.prepare<[], { key: string; value: Buffer }>("SELECT key, value FROM _lunora_kv");
    ...
        list: async <T = unknown>(options?: ShardKvListOptions): Promise<Map<string, T>> => {
            const prefix = options?.prefix ?? "";
            ...
            const rows = scanStatement.all();
            const result = new Map<string, T>();

            for (const row of rows) {
                if (row.key.startsWith(prefix)) {
                    result.set(row.key, deserialize(row.value) as T);
                }
            }
```

- `packages/platform-node/src/node-shard-state.ts`: the storage bridge types
  `list: <T = unknown>(options?: { prefix?: string }) => Promise<Map<string, T>>` and forwards
  `list: (options) => shard.kv.list(options)`, so a caller's `limit` is not typed and not honoured.
- `packages/platform-node/src/node-queue-host.ts`: `deliverOne` starts with
  `const pending = countPending.get(queue.name, now)?.n ?? 0;` and `poll` calls `deliverOne` once per queue.

Drift check: each quoted line is found by `git grep -n -F` on a distinctive fragment in the named file.

## 2. Steps (one commit each, in this order)

1. **`bufferedAmount` on the server end.** Add a `bufferedAmount` getter to `NodeServerEnd` that returns
   the attached `ws` socket's `bufferedAmount`, and before a transport is attached the byte length of the
   frames in `queued` (so a stalled handshake also counts). Check how `node-socket-host.ts` `adoptRaw` /
   `bindHandle` builds the handle the engine sees and make sure the getter survives it (it mutates the
   raw object; a getter on the object is kept, a copied property would freeze the value). Hoist one
   module-level `TextDecoder` and reuse it.
2. **Cap inbound frames.** Pass `maxPayload` to `WebSocketServer`. Find the engine's inbound frame cap in
   `packages/do/src/shard-do.ts` (search for where an over-size frame is refused) and derive the byte
   value from it: the transport cap must be at least as large as any frame the engine accepts, measured
   in bytes of UTF-8 (so if the engine counts characters, multiply by 4). Export nothing new from `do`;
   if the constant is not importable without a new public export, define the Node cap beside the
   server with a comment naming the engine constant it mirrors.
3. **Key-range KV list.** Replace the full scan with a primary-key range:
   `WHERE key >= ? AND key < ? ORDER BY key LIMIT ?` (no upper bound for an empty prefix; the upper bound
   is the prefix with its last UTF-16 code unit incremented, and a prefix ending in \uFFFF falls back to
   `>=` plus a `startsWith` filter). Check how `_lunora_kv`'s `key` column collates (it must compare
   bytewise for the range to equal `startsWith`); if it does not, use `COLLATE BINARY` in the query. Read
   `ShardKvListOptions` in `@lunora/platform` for the options the contract already has and honour every
   one the range can serve (`limit` if present). Then widen the bridge type in `node-shard-state.ts` to
   forward the options the callers pass (`packages/platform-cloudflare/src/cloudflare-host.ts` passes
   `{ limit, prefix }` on each secret-value `put`; `session-do.ts` and `shard-registry-do.ts` list by
   prefix). If `limit` is not part of `ShardKvListOptions`, add it there as an optional field and say so
   in the report; state the `PlatformCapabilities` impact (none: no new surface, an existing contract's
   option).
4. **Drain a queue until it is empty.** In `poll`, repeat `deliverOne` for a queue while it returns true,
   bounded by a time budget per poll (use the injected `clock`, never `Date.now` directly; pick the bound
   from the poll interval the Node container uses, see `packages/cli/src/commands/deploy/node-container.ts`,
   and keep it a named constant). The returned count stays the number of batches delivered. Cap the
   pending count: `SELECT COUNT(*) FROM (SELECT 1 FROM ... LIMIT ?)` with `maxBatchSize` (keep the same
   predicate and index).

## 3. Tests (each must fail without its fix)

- `packages/platform-node/__tests__/websocket-upgrade.test.ts` or a new file beside it: (a) the server end
  reports a non-zero `bufferedAmount` while the attached transport reports one (stub transport) and 0
  when drained; with the real `awaitWsDrain` imported from `@lunora/shard-engine` if it is exported, or
  through the host's public send path otherwise, a send waits while the buffer is over 1 MiB; (b) a frame
  over the cap closes the connection with code 1009 and never reaches the shard's message hook.
- A KV test (find the existing one with `git grep -ln "_lunora_kv\|createNodeKvStore" packages/platform-node/__tests__`):
  prefix with `%` and `_` in keys, a prefix that is itself a key, the empty prefix, a prefix ending in
  \uFFFF, non-ASCII keys, ordering by key, and `limit`. Prove no full scan with `EXPLAIN QUERY PLAN`
  (it must say SEARCH, not SCAN).
- `node-queue-host.test.ts`: 35 due messages with batch size 10 are all delivered by one `poll`; the time
  budget stops a poll with messages left and the next poll continues; `node-mail-host.test.ts` still passes.

## Verification (all must pass)

- `pnpm install --frozen-lockfile`; `pnpm --filter "@lunora/platform-node..." run build`
- `pnpm --filter "@lunora/platform-node" run test`: all pass; also `pnpm --filter "@lunora/platform" run test`
  if you touched its types
- `lint:types`, ESLint and Prettier clean for the touched packages
- `pnpm run api:check` after a fresh build if a public type changed (`ShardKvListOptions`); run
  `api:update` and commit the snapshot if it reports the intended drift
- Do not run `test:workerd`; the reviewer runs it

## Out of scope

- Closing idle shards, the scheduler's per-job timers, R2 list: separate findings, separate plans.
- `packages/shard-engine`, `packages/do`: read only.
- celld.

## STOP conditions

- The handle the engine receives is a copy that cannot carry a live getter: report how handles are built.
- `_lunora_kv.key` has a collation or type that makes a range differ from `startsWith`: report it.
- Draining changes delivery order or the claim/lease semantics in an existing test.

## Maintenance note

With backpressure on, a slow client now delays its own stream instead of growing memory; a client that
never drains is still not closed (the engine's wait gives up after 100 polls). A hard ceiling that closes
the socket is a follow-up decision.
