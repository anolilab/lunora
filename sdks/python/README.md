# Lunora Python SDK

A minimal, **protocol-conformant** Python client for a Lunora deployment — the
first non-TypeScript SDK, proving the Lunora wire protocol is not TS-bound.

It implements the transport specified in
[`protocol/README.md`](../../protocol/README.md):

- `query` / `mutation` round-trips over `POST /_lunora/rpc`.
- Live `subscribe` — and `watch`, an async generator for `async for` — over the WebSocket `data`/`delta`/`ack`/`error`/`resume`/
  `settled` frames.
- `subscribe_shape` over the poke (`pokeStart`/`pokePart`/`pokeEnd`) partial-
  replication path.
- An async WS **token provider** mirroring the TS `WsTokenProvider`.
- A full `encode_wire` / `decode_wire` value codec (bigint, bytes, `Date`,
  `Map`/`Set`, `URL`, `NaN`/`Infinity`, `undefined`) plus the stable
  subscription key.
- `submit` — the offline-capable write path: cursor-gated optimistic updates
  (`lunora.optimistic`) over the durable replay queue (`lunora.offline`).

> **Not a pnpm/TS package.** This lives under `sdks/python/` and is a standalone
> Python project. The core (RPC + codec + framing) is **standard-library only**;
> only the live WebSocket loop needs the optional `websockets` package.

## Install

```bash
cd sdks/python
pip install -e .            # core only (stdlib)
pip install -e ".[live]"    # + websockets for the live WS loop
```

## Usage

```python
import asyncio
from lunora import LunoraClient, WireBigInt


async def main():
    client = LunoraClient(
        url="https://my-app.example.com",
        auth_token="…",  # bearer for HTTP RPC (optional)
        identity=user_id,  # who the bearer belongs to, required with it
        ws_token=lambda: session_token(),  # session credential, sent in `connect`; never in the URL
        ws_ticket=lambda: mint_ticket(),  # admin ticket for `?token=` (POST /_lunora/admin/ws-token)
        timeout=30,  # seconds; the default transport's connect and read timeout, raise for slow actions
        # client_id is minted per instance when omitted. Pin a stable per-device
        # one only when the offline queue is durable — a replayed write is
        # namespaced server-side under the id that issued it.
    )

    # HTTP RPC
    messages = await client.query("messages:list", {"channel": "general"})
    await client.mutation("messages:send", {"channel": "general", "text": "hi"})
    await client.mutation("ledger:add", {"amount": WireBigInt(1000)})  # v.bigint()

    # Live subscription (needs `websockets`)
    client.subscribe("messages:list", {"channel": "general"}, print)
    await client.connect_and_run()


asyncio.run(main())
```

See [`examples/quickstart.py`](./examples/quickstart.py) for a runnable script.

Subscribing before `connect_and_run` is convenient, not required: an outbound
frame is written the moment it is produced, by a writer task running alongside
the read loop, so a `subscribe` / `unsubscribe` / `subscribe_shape` issued from
another coroutine — or another thread — goes out immediately whether or not the
server has anything to say. `connect_and_run` returns when the socket closes and
re-raises a failed write, so the caller reconnects — `await client.reconnect_forever()`
does that for you, with exponential, jittered backoff (1 s doubling to a 60 s cap, reset
once a socket has stayed open for 5 s, as the reference does), until `close()` or cancellation; `resend_subscriptions` (which
it calls for you) puts the subscriptions back with their resume cursors.

**Keepalive is the `websockets` library's, not an application frame.** This
transport never sends `lunora-ping`; `websockets` sends a protocol-level ping
every 20 s and closes the connection when one goes unanswered for another 20 s,
which keeps an idle path open through a NAT or proxy AND ends the read loop on a
peer that has stopped answering — the two jobs the reference client's heartbeat
does. Measured over a 50 s idle connection: two pings and two pongs each way, no
application traffic, socket still open. The inbound `lunora-pong` a differently
configured peer may send is ignored.

### Connect, credentials and close codes

Every socket open sends `connect` first, before any subscription or whisper join.
`connect` carries the session credential (`ws_token`) as `connect.token` when one is
set, and never puts it in the URL; `?token=` carries only the admin ticket
(`ws_ticket`). `connect_and_run` does this for you. A caller that attaches its own
socket calls `attach_socket(send, context=None)`, which sends `connect` (with the
optional connection `context`) and then joins the whisper topics; it does not resend
subscriptions, so call `resend_subscriptions()` after it when you need them. It returns
that socket's frame handler: feed the socket's frames to it rather than to `handle_frame`,
so a whisper topic refusal read after the socket was replaced reaches no listener and is
not kept.

`resend_subscriptions()` sends at most three query subscriptions at once, as the
reference client does, so a reconnect does not land every query on the shard in one
burst. Each of the rest goes out when `handle_frame` sees a frame for one already sent,
or once one has gone unanswered for 10 s: `next_subscription_retry_at()` includes that
deadline, and `retry_due_subscriptions()` at or after it sends the next. `connect_and_run`
arms that timer itself; a caller with its own socket feeds every frame to `handle_frame`
and pulls `retry_due_subscriptions()` on the deadline. Shape subscriptions all go out at once.

A `subscribe` or `shape_subscribe` the shard refuses for sending frames faster
than the socket's budget (`TOO_MANY_FRAMES`, `retryAfterMs` 1000) is re-sent
at that hint by the same `retry_due_subscriptions()` timer: a query cold, a
shape from its checkpoint. At most 5 re-sends in a row
(`MAX_RATE_LIMIT_RETRIES`); the refusal reaches `on_error` every time, and the
one after the last re-send is only reported, so the subscription stays down
until the socket reconnects. An answer to the id, an unsubscribe or a reconnect
starts the count over.

The server refuses a credential by closing the socket. `on_token_expired(listener)`
runs when that happens: a 4001 always, a `TOKEN_EXPIRED` error frame always, and a
4003 once per credential. Refresh the credential in the listener and assign
`client.ws_token`; the next open presents it. A 4003 from a socket opened under an
older credential notifies nothing, and neither does a 4003 whose reason is
`connect deadline`. A 503 at upgrade is transient, so `reconnect_forever` retries it
with backoff.

### Whispers and rooms

`whisper_subscribe(topic, listener)` joins a topic and returns an unsubscribe;
`whisper(topic, data)` relays `data` to the other members and returns `False` when no
socket is attached (nothing is queued). Joins are sent again after every reconnect.
`connect_room(name, listener)` joins `room:<name>` and returns a handle with `send(message)`
and `close()`; a room join is never acknowledged, so there is nothing to wait for.

A denied join is silent, but both take an optional `on_error` that receives the refusals the
shard does report, as a `SubscriptionError`: `NOT_IMPLEMENTED` for a topic its delivery mode
cannot serve, and `TOO_MANY_WHISPER_TOPICS` when the socket has used its 256 whisper authorizations
(one per distinct topic joined and per distinct non-room topic sent to, since a room send is
authorized on each message and takes none; a reconnect resets them), which every joined topic
receives. Joins past the 64-topic membership limit are dropped without an error. A listener that
joins a topic after this socket's `NOT_IMPLEMENTED` refusal of it is handed that refusal too;
`TOO_MANY_WHISPER_TOPICS` reaches only the listeners registered when it arrives. A topic's
callbacks go when its registration does: an unsubscribe waits for a refusal another thread is
already handing it, so none reaches it once the unsubscribe has returned, and an `on_error` may
unsubscribe its own registration. An unsubscribe made inside one of the client's `on_error`
callbacks does not wait, so two callbacks may close each other's rooms; a refusal another thread is
handing that registration may then still be running when it returns. A refusal reaches no
registration once another socket has replaced the one that sent it. An `on_error` must not wait for
another thread that closes one of the same client's rooms: that close waits for the `on_error` to
return.

A topic's join waits for a leave of it that is still being written, so a room opened as the
previous one on its topic closes can return before its join goes out. Until that join is
written, and after a reconnect until the topic is rejoined, the room's `send` (and `whisper` on
its topic) returns `False` instead of reaching the shard ahead of the join, which would drop it.
A join that waited like this and then failed is logged, and the next listener on the topic
writes it again and hears that join's own verdict, not a refusal the failed one got. A leave
whose write raises may still have reached the shard, so the topic counts as left and the next
listener on it writes the join again. A join whose write raises may have reached the shard too:
the call raises without a room, and the topic's leave is written once no listener is left on it;
if that leave raises as well, the next frame written on the same socket writes it again first.
On a socket nothing else is written on, `retry_due_subscriptions()` writes it at a deadline
`next_subscription_retry_at()` reports.

## Optimistic updates and offline writes

`mutation` is the direct write path: one HTTP round-trip that raises when the
deployment is unreachable. `submit` is the one that survives a dropped socket —
it queues the write, shows a predicted value immediately, and replays in order
once the socket is back.

```python
from lunora import LunoraClient, OfflineQueue, SubmitOptions

client = LunoraClient(url="https://my-app.example.com", identity=current_user_id)
# Capacity, an app version, and a durable store are all optional; the default is
# an in-memory queue of 1000 writes.
client.offline_queue = OfflineQueue(max_items=500, persistence=my_store, version="v2")

client.subscribe("messages:list", {"channel": "general"}, render)

outcome = await client.submit(
    SubmitOptions(
        function_path="messages:send",
        args={"channel": "general", "text": "hi"},
        # Names the query the write affects. The `optimistic=` shorthand is for
        # the narrower case where the write and the subscription share a path
        # and args (a counter, a document by id) — it patches nothing here,
        # where `send` and `list` are different functions. Keep every transform
        # pure: the fold re-runs inside the client's lock on each server frame.
        optimistic_update=lambda store, args: store.set_query(
            "messages:list",
            {"channel": args["channel"]},
            [*(store.get_query("messages:list", {"channel": args["channel"]}) or []), {"text": args["text"], "pending": True}],
        ),
        # Re-checked just before a QUEUED write replays: False drops it instead
        # of replaying a write that can only fail.
        precondition=lambda: channel_still_exists("general"),
        on_settled=lambda event: print(event.status, event.mutation_id),
    )
)

if outcome.queued:
    ...  # durably queued, not committed — don't report success yet
```

The overlay drops the moment a frame whose `cursor` reaches the write's echoed
`commitCursor` arrives, so the confirming frame never double-counts it; a failed
write rolls back. `client.flush_offline_queue(shard_key)` replays a shard's queued
writes when its socket returns (`connect_and_run` does it for you), and
`client.hydrate_offline_queue()` restores what a prior session persisted.

A restored record stamped with a different `version` than the queue's is purged,
not replayed against a schema it was not written for, and reported through
`client.on_mutation_settled` once as a rejection with the code
`OFFLINE_VERSION_STALE` and no awaiter: its caller did not survive the restart,
so that report is the only way the app learns the user's queued edit was
dropped. Register the listener before hydrating. A record that was persisted
twice is reported once.

A queued write whose args cannot be wire-encoded settles terminally on the first
flush (`OFFLINE_WRITE_UNENCODABLE`) rather than being retried forever, and every
discard — including one the capacity cap evicts out of a _restored_ queue, which
has no caller left to tell — is reported to `client.on_mutation_settled`.

A write that must never sit on disk — a credential, a one-time token — passes
`online_only=True`. It is never queued, persisted or replayed: where a normal
write would be queued, `submit` raises `OfflineError` with code
`OFFLINE_NOT_QUEUED` before any optimistic layer is installed, and its arguments
never reach the persistence adapter. It does not wait for a flush or queue behind
pending writes, so it may land before an older queued write to the same document.
A send that fails with no server reply while the socket is down (a refused
connection, a DNS failure, a timeout) raises the same `OfflineError`, with the
transport error as its `__cause__`.

A token needs its identity: set `identity` before `auth_token`. The client raises `ValueError` for a token set with no identity, and for clearing `identity` while a token is set. A write is stamped with its identity alone, never with a token or a digest of one, so no credential sits in the queue store.

How a replayed write settles, on the single-call and the batch path alike:

- A **coded** error envelope is the server's verdict and is classified by its
  code alone, whatever the HTTP status: `SHARD_UNAVAILABLE`, `SHARD_ERROR`, `IDENTITY_UNAVAILABLE`, `DELIVERY_FENCED`,
  `TOO_MANY_REQUESTS` re-queue, and so do the refused
  credentials `UNAUTHORIZED`, `TOKEN_EXPIRED` and `UNAUTHENTICATED` (the write
  is held for a fresh token, not destroyed — while `connect_and_run` is live,
  setting a different, non-`None` `client.auth_token` re-flushes its shard;
  otherwise call `flush_offline_queue` after setting it, as on a reconnect. The
  identity gate keeps that flush from sending one user's write with another's
  token: with `client.identity` set the write replays under the new token while
  the identity is unchanged. On an account switch set the new identity first:
  until its token is set, the new user's queued writes are held.
  One flush runs per shard: a flush asked for while one runs makes it pass over
  the queue again); every other code — a coded 500 and
  a server-sent `WIRE_DECODE_FAILED` included — settles `rejected`. An envelope
  whose `data` does not decode keeps its code, with `data` dropped.
- A reply with **no envelope** (an edge page, a proxy, a body that is not a JSON
  object) re-queues, except a **413**, which is `PAYLOAD_TOO_LARGE` whatever its
  body: a batch is halved and retried, and a lone write still refused settles
  `rejected` with that code.
- A **success whose `result` does not decode** committed: it settles
  `committed` with `event.error.code == "WIRE_DECODE_FAILED"` and no value, and
  is never replayed. A direct `query`/`mutation`/`action` raises the same
  `LunoraError`; every failure of those three is a `LunoraError`.
- A flush that is interrupted by an unexpected exception puts every drained write
  it had not settled back at the front of the queue, in order.

The default transport keeps one connection alive per executor thread between
calls, closed when its thread ends or by `client.close()`. A call that fails on a
reused connection is sent again on a fresh one only when running it twice is
harmless: its write never completed, it is a `query`, or it carries a mutation id,
which the shard deduplicates on. An action, or a mutation sent without an id,
raises instead, since it may have run. A request that goes through a proxy uses
`urllib`'s opener, one connection per call.

`client.close()` also ends every `watch()` loop and makes `connect_and_run`
return. A subscription or shape callback that raises is isolated: the others
queued for the same frame still run. A poke is applied per shape whole or not at
all — a row that does not decode leaves that shape's view and checkpoint as they
were and reports `WIRE_DECODE_FAILED` to its error callbacks. A later poke whose
`baseCheckpoint` is not the view's checkpoint (or whose epoch forked), unless it
is a reset, empties the view, tells its callbacks `[]`, skips its rows and sends
a cold `shape_subscribe` so the server re-seeds it. `connect_and_run`
accepts inbound messages up to 32 MiB (`MAX_WS_FRAME_BYTES`, the Workers
per-message WebSocket limit) instead of `websockets`' 1 MiB default.

`sdks/README.md` records where these deliberately differ from `@lunora/client`
(chiefly: `submit` returns as soon as the write is queued rather than staying
pending until it replays).

## Wire types

Python lacks TS's distinct `bigint`/`Map`/`Set`/`Date` types, so mark those
explicitly with wrappers; plain values map to JSON directly:

| Lunora / `v.*`                         | Python                                              |
| -------------------------------------- | --------------------------------------------------- |
| `v.string/number/boolean/object/array` | `str` / `int`\|`float` / `bool` / `dict` / `list`   |
| `v.bigint()`                           | `WireBigInt(1000)`                                  |
| `v.bytes()`                            | `bytes` (or `WireBytes(data, "Float32Array")`)      |
| `Date`                                 | `WireDate(epoch_ms)` / `WireDate.from_datetime(dt)` |
| `Map` / `Set`                          | `WireMap([(k, v)])` / `WireSet([...])`              |
| `URL`                                  | `WireUrl("https://…")`                              |

`decode_wire` returns these same wrappers so values round-trip exactly.

A JSON number off the wire is a float64 whatever its spelling. `json.loads` types
an integer literal as `int`, so `decode_wire` turns one outside ±(2**53 − 1) into
the `float` `JSON.parse` reads (`9007199254740993` decodes to
`9007199254740992.0`) — `JSON.stringify` writes every double in [2**53, 1e21)
that way. An `int` you construct past that range is still refused by
`encode_wire`: wrap it in `WireBigInt`.

## Tests

The suite drives the SDK against the **shared** golden fixtures in
`protocol/fixtures/` — the identical files the TypeScript client is tested
against (`packages/client/__tests__/protocol-conformance.test.ts`).

```bash
cd sdks/python
python -m unittest discover -s tests     # stdlib, no extra deps
# or, if pytest is installed:
python -m pytest
```
