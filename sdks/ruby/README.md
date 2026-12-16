# Lunora Ruby SDK

A **protocol-conformant** Ruby client for a Lunora deployment, implementing the
transport specified in [`protocol/README.md`](../../protocol/README.md):

- `query` / `mutation` / `action` round-trips over `POST /_lunora/rpc`.
- Live `subscribe` — and `watch`, which hands back an `Enumerator` — over the WebSocket `data`/`delta`/`ack`/`error`/`resume`/
  `settled` frames.
- `subscribe_shape` over the poke (`pokeStart`/`pokePart`/`pokeEnd`) partial-
  replication path.
- A full `encode_wire` / `decode_wire` value codec (bigint, bytes, `Date`,
  `Map`/`Set`, `URL`, `NaN`/`Infinity`, `undefined`) plus the stable
  subscription key.
- `submit` — the offline-capable write path: cursor-gated optimistic updates
  (`lunora/optimistic.rb`) over the durable replay queue (`lunora/offline.rb`).

> **Not a pnpm/TS package.** This lives under `sdks/ruby/` and is a standalone
> Ruby project. The transport is **standard-library only**; `dry-struct` and
> `dry-types` are needed only when `lunora sdk generate` emits typed models,
> because that is what quicktype's Ruby backend renders.

## Usage

HTTP and the socket are **injected**, so you keep your own client, timeouts,
retries and socket library:

```ruby
require "lunora"

client = Lunora::Client.new(
  "https://my-app.example.com",
  http_post: my_poster,
  auth_token: "…",
  identity: current_user_id,
  # client_id is minted per instance. Pin a stable per-device one only when the
  # offline queue is durable — a replayed write is namespaced server-side under
  # the id that issued it.
)

messages = client.query("messages:list", { "channel" => "general" })
client.mutation("messages:send", { "channel" => "general", "text" => "hi" })
client.mutation("ledger:add", { "amount" => Lunora::WireBigInt.new(1000) })

# Live subscription: attach your socket (it sends connect first), then feed its frames to handle.
handle = client.attach_socket(->(frame) { socket.send(JSON.generate(frame)) })
unsubscribe = client.subscribe("messages:list", { "channel" => "general" }, method(:render))
```

An RPC POST has no legitimate 3xx: configure the poster to refuse redirects, or a
redirect would replay your bearer token to another host. `Net::HTTP` does not follow
redirects on its own; keep it that way and do not add a redirect-following wrapper
around the poster.

The handler `attach_socket` returns is what you call with each inbound WebSocket
message (`handle.call(raw)`); once that socket is detached or replaced it ignores the
frames a read loop still drains from it. `client.handle_frame(raw)` applies a frame that
came from no socket. `client.resend_subscriptions` re-subscribes everything after a reconnect —
queries and shape views alike — carrying each one's resume cursor or checkpoint.
It sends at most three query subscriptions at once (`Lunora::RESUBSCRIBE_CONCURRENCY`),
in subscribe order, as the reference client does, so a reconnect does not land every query
on the shard in one burst. Each of the rest goes out when the handler sees a frame for
one already sent, or once one has gone unanswered for 10 s (`Lunora::RESUBSCRIBE_ACK_TIMEOUT`):
`next_subscription_retry_at` includes that deadline, and `retry_due_subscriptions` at or
after it sends the next, one at a time and in order. Feed every frame to the handler and pull
`retry_due_subscriptions` on that deadline (a retry hint on a subscription error arms the
same one). Shape subscriptions all go out at once. Args that no longer encode make
`resend_subscriptions` raise before anything is sent; a query whose args stop encoding while
it waits its turn is skipped.

Reconnect with exponential backoff capped at 30 s, jittered, reset on an `ack`
(the handler returns the frame's type). `attach_socket` sends the `connect` frame
first on each socket open, then the whisper joins; `resend_subscriptions` follows it
with the queries and shape views, and the loop then replays this shard's queued writes:

```ruby
client.session_token = session # the WebSocket session credential; see "Token expiry" below
client.on_token_expired(-> { client.session_token = refresh_session }) # your refresh; assumed to return the new credential

attempt = 0
loop do
  retry_thread = nil
  retry_stop = false # set in ensure, so the retry thread does not flush after the run ends
  pacer = nil
  socket = nil
  close_code = close_reason = nil # the close frame that ended the run; nil when the socket dropped without one
  begin
    socket = connect # your socket library
    handle = client.attach_socket(->(frame) { socket.send(JSON.generate(frame)) }) # sends connect first, under session_token
    client.resend_subscriptions
    # Frees a re-subscribe slot nobody answered and serves retry hints; stopped in ensure, so it
    # never writes to the next socket. Waking at least every second sees a deadline armed later.
    pacer = Thread.new do
      until retry_stop
        due = client.next_subscription_retry_at
        sleep(due ? (due - Lunora.monotonic_now).clamp(0.0, 1.0) : 1.0)
        begin
          client.retry_due_subscriptions unless retry_stop
        rescue StandardError
          nil # a write to a dying socket: the read loop below sees it end, and the pacer keeps going
        end
      end
    end
    report = client.flush_offline_queue # HTTP replay; transient failures stay queued
    if report.retry_after_ms || report.requeued.any?
      # requeued writes never stop the read loop: retry on a thread, stopped in ensure
      retry_thread = Thread.new do
        backoff = 1.0
        wait = report.retry_after_ms ? report.retry_after_ms / 1000.0 : backoff / 2 + rand * backoff / 2
        loop do
          break if retry_stop # the run ended during the last flush: do not sleep before exiting
          sleep(wait)
          break if retry_stop
          again = client.flush_offline_queue
          break if again.requeued.empty? && again.retry_after_ms.nil?
          # a persistent transient failure backs off instead of replaying every second
          backoff = [backoff * 2, 30.0].min
          wait = again.retry_after_ms ? again.retry_after_ms / 1000.0 : backoff / 2 + rand * backoff / 2
        end
      end
    end
    while (raw = socket.receive)
      attempt = 0 if handle.call(raw) == "ack"
    end
    close_code, close_reason = socket.close_frame # assumed: your socket library reports the close code and reason
  rescue StandardError
    nil
  ensure
    retry_stop = true
    begin
      retry_thread&.wakeup # end a pending sleep; an in-flight flush finishes first
    rescue ThreadError
      nil # the thread finished between the last check and this wakeup
    end
    begin
      retry_thread&.join # so a requeued write is seen by the next run's flush
    rescue StandardError
      nil # a flush that raised must not skip the close below
    end
    begin
      pacer&.wakeup
      pacer&.join
    rescue StandardError
      nil # a write that raised on the dying socket must not skip the close below
    end
    socket&.close # assumed: connect returns an IO-like socket; close it so each reconnect frees the last one
  end
  client.detach_socket(close_code, close_reason)
  delay = [30.0, 2.0**[attempt, 5].min].min
  sleep(delay / 2 + rand * delay / 2)
  attempt += 1
end
```

A requeued or rate-limited replay must not stop the read loop: the retry runs on a thread that is killed when the socket run ends, so live updates keep flowing meanwhile.

`attach_socket(sender, context = nil)` sends `connect` as the first frame of every socket open: the client id, the `context` when you pass one, and the session credential as `token` when one is set. The session credential is `client.session_token`, separate from the RPC bearer (`auth_token`), and it never goes in the socket URL. A deployment that sets `LUNORA_WS_BEARER` closes a socket whose first frame is not that `connect` with a matching `token` (close code 4003). The only `?token=` a client sends is an admin ticket.

### Token expiry

`detach_socket(close_code, close_reason)` takes the close frame that ended the socket (`nil` for none), marks the client offline, and notifies the `on_token_expired` listeners when the credential needs replacing:

- A `4001` close always notifies.
- A `4003` close notifies once per credential generation. A new `session_token` starts a new generation. A socket that opened under a credential you have since replaced notifies nothing. A `4003` whose reason is exactly `connect deadline` notifies nothing, because that socket never sent `connect`.
- A `TOKEN_EXPIRED` error frame notifies, and is not routed to its subscription. An `UNAUTHENTICATED` error frame is routed to its subscription like any other error.

`client.on_token_expired(listener)` returns a handle that unregisters the listener. A listener that raises does not stop the others or the socket read loop.

### Whispers and rooms

`client.whisper_subscribe(topic) { |value| ... }` joins a topic: the first listener sends `whisper_subscribe`, and removing the last one sends `whisper_unsubscribe`. Each attach rejoins every topic after `connect`. `client.whisper(topic, data)` relays `data` to the topic's other members. It is not queued: it returns `false`, and sends nothing, when no socket is attached. `client.connect_room(name) { |message| ... }` joins the topic `room:<name>` and returns a handle whose `send(message)` relays to the room and whose `close` leaves it. A room is never acknowledged, so there is nothing to wait for before sending.

A denied join is silent, but both take an optional `on_error:` callable that receives the refusals the shard does report, as a `Lunora::SubscriptionError`: `NOT_IMPLEMENTED` for a topic its delivery mode cannot serve, and `TOO_MANY_WHISPER_TOPICS` when the socket has used its 256 whisper authorizations (one per distinct topic joined and per distinct non-room topic sent to, since a room send is authorized on each message and takes none; a reconnect resets them), which every joined topic receives. Joins past the 64-topic membership limit are dropped without an error. A listener that joins a topic after this socket's `NOT_IMPLEMENTED` refusal of it is handed that refusal too; `TOO_MANY_WHISPER_TOPICS` reaches only the listeners registered when it arrives. A topic's `on_error` goes when its listener does: an unsubscribe waits for a refusal another thread is already handing it, so none reaches it once the unsubscribe has returned, and an `on_error` may unsubscribe its own listener. An unsubscribe made inside one of the client's `on_error` callbacks does not wait, so two callbacks may close each other's rooms; a refusal another thread is handing that listener may then still be running when it returns. A refusal reaches no listener once another socket has replaced the one that sent it. An `on_error` must not wait for another thread that closes one of the same client's rooms: that close waits for the `on_error` to return.

A topic's join waits for a leave of it that is still being sent, so a room opened as the previous one on its topic closes can return before its join goes out. Until that join is sent, and after a reconnect until the topic is rejoined, the room's `send` (and `whisper` on its topic) returns `false` instead of reaching the shard ahead of the join, which would drop it. A join that waited like this and then failed is dropped without an error, and the next listener on the topic sends it again and hears that join's own verdict, not a refusal the failed one got. A leave whose send raises may still have reached the shard, so the topic counts as left and the next listener on it sends the join again. A join whose send raises may have reached the shard too: the call raises without a room, and the topic's leave is sent once no listener is left on it; if that leave raises as well, the next frame sent on the same socket sends it again first. On a socket nothing else is sent on, `retry_due_subscriptions` sends it at a deadline `next_subscription_retry_at` reports.

```ruby
client.whisper_subscribe("cursors", on_error: ->(error) { warn "#{error.code}: #{error.message}" }) { |value| ... }
```

The handler, like `handle_frame`, never raises into your read loop: a frame that is not JSON, or
JSON not shaped like a server frame, is ignored (a non-integer `cursor` is not
tracked), and a consumer callback that raises is contained so the others still
run. A poke applies to each shape whole or not at all — a row that does not
decode leaves that shape's view and checkpoint untouched and reaches its error
callback as `WIRE_DECODE_FAILED`. A poke whose `baseCheckpoint` (or epoch) does
not match where the view is — the server diffed past rows this client never
applied — empties the view (its callback receives `[]`), skips the ops and sends
a cold `shape_subscribe` so the server re-seeds it.

`my_poster.call(url, headers, body)` returns `[status, body]`, `body` being the
parsed JSON response — or the raw text when it is not JSON. A body that is not a
JSON object raises `Lunora::ApiError` `INTERNAL`, never a `NoMethodError`.

`client.close` rejects every queued write and ends every `watch` enumerator
once it has yielded what it already received. The client's `inspect` (and so
`p`/`pp`) never shows the auth token.

## Optimistic updates and offline writes

`mutation` is the direct write path: one HTTP round-trip that raises when the
deployment is unreachable. `submit` is the one that survives a dropped socket —
it queues the write, shows a predicted value immediately, and replays in order
once the socket is back.

```ruby
# Capacity, an app version, and a durable store are all optional; the default is
# an in-memory queue of 1000 writes.
client.offline_queue = Lunora::OfflineQueue.new(max_items: 500, persistence: my_store, version: "v2")

client.subscribe("messages:list", { "channel" => "general" }, method(:render))

outcome = client.submit(
  "messages:send",
  { "channel" => "general", "text" => "hi" },
  # Names the query the write affects. `optimistic:` is the shorthand for the
  # narrower case where the write and the subscription share a path and args
  # (a counter, a document by id) — it patches nothing here, where `send` and
  # `list` are different functions. Each transform is re-run on every server
  # frame, so derive from what it is handed rather than closing over a value.
  optimistic_update: lambda { |store, args|
    current = store.get_query("messages:list", { "channel" => args["channel"] }) || []
    store.set_query("messages:list", { "channel" => args["channel"] },
                    [*current, { "text" => args["text"], "pending" => true }])
  },
  # Re-checked just before a QUEUED write replays: false drops it instead of
  # replaying a write that can only fail.
  precondition: -> { channel_still_exists?("general") },
  on_settled: ->(event) { puts("#{event.status} #{event.mutation_id}") },
)

return if outcome.queued? # durably queued, not committed — don't report success yet
```

The overlay drops the moment a frame whose `cursor` reaches the write's echoed
`commitCursor` arrives, so the confirming frame never double-counts it; a failed
write rolls back. `client.flush_offline_queue(shard_key)` replays a shard's
queued writes when its socket returns, and `client.hydrate_offline_queue`
restores what a prior session persisted, returning the shard keys to flush.

A queued write whose args cannot be wire-encoded settles terminally on the first
flush (`OFFLINE_WRITE_UNENCODABLE`) rather than being retried forever, and every
discard — including one the capacity cap evicts out of a _restored_ queue, which
has no caller left to tell — reaches `client.on_mutation_settled`.

A write that must never sit on disk — a credential, a one-time token — passes
`online_only: true`. It is never queued, persisted or replayed: where a normal
write would be queued, `submit` raises `Lunora::OfflineError` coded
`OFFLINE_NOT_QUEUED` before any optimistic layer is installed, and its arguments
never reach the persistence adapter. It does not wait for a flush or queue behind
pending writes, so it may land before an older queued write to the same document.
A send that fails with no server reply while the socket is down (a refused
connection, a DNS failure, a timeout) raises the same `OfflineError`, with the
transport error as its `cause`.

The durable record holds the **wire** form of the args, so a store that
serialises (a file, a SQLite text column) round-trips a `WireBigInt`,
`WireBytes`, `WireDate` or `WireMap` argument unchanged. A restored record whose
args no longer decode is purged and settled `OFFLINE_WRITE_UNDECODABLE` rather
than replayed with substitute args.

A replay the server rate-limits (`TOO_MANY_REQUESTS`) is
re-queued, never dropped; `FlushReport#retry_after_ms` carries the envelope's
`data.retryAfterMs`, and a flush inside that window is a no-op that reports the
time remaining.

A replay is classified the same way whether the write went out alone or in a
batch: a coded envelope by its code alone (`SHARD_UNAVAILABLE`, `SHARD_ERROR`, `DELIVERY_FENCED`,
the rate-limit codes and a refused credential — `UNAUTHORIZED`, `TOKEN_EXPIRED`,
`UNAUTHENTICATED`, held until a token refresh: nothing flushes on its own when
`client.auth_token` changes, so call `flush_offline_queue` after setting it, as
on a reconnect — re-queue; every other code, a
coded 5xx included, is terminal), a reply with no envelope as transport
(re-queued). An envelope whose `data` does not decode is still that coded error,
raised with `data` nil. A 413 is `PAYLOAD_TOO_LARGE` whatever its body: a batch
splits and retries, and a single write still refused settles rejected with that
code. A write the server committed whose result this client cannot decode
settles `committed` with a `Lunora::ResultDecodeError` (code
`WIRE_DECODE_FAILED`) and no value, and is never replayed; a server that itself
answers `WIRE_DECODE_FAILED` has refused the write, which settles rejected. Should anything
unexpected raise out of a flush, every write it had drained but not yet settled
is put back at the front of the queue before the exception propagates.

`client.identity` is an opaque, **non-secret** stamp — a user id, not a bearer
token. It is persisted with every queued write and re-checked before that write
replays, so a restart cannot push one user's queued writes as another. Left
`nil`, a write is stamped with a `Lunora::TokenStamp` — a digest of
`client.auth_token` (the reference client's, never the token itself), persisted
as `{"tokenDigest" => …}` — and `nil` only when there is no token either, so a
write queued under one token is never sent with another. Under a different
token it is rejected `OFFLINE_IDENTITY_CHANGED`; with no token at all it is
held, still queued and persisted and unsettled, in its place in line, until one
is set. A flush sends each write with the token its identity was checked
against, so a token set mid-flush applies from the next flush, never to the
rest of the current one. Setting `identity` is what lets a token refresh keep
the queue. A record persisted by an earlier build with a `nil` stamp is rejected
the same way once a token is held, since `nil` then said nothing about whose
write it was. `identity` may be any string: a token stamp is its own type, so no
identity, however it is spelled, can match a token's writes, nor a token stamp
an identity's. Changing `identity` from one set value to another (signing out
included) drops every subscription's resume cursor and epoch and empties every
shape view (its callback receives `[]`), and with `identity` unset setting a
different `auth_token` (or clearing it) does the same, since the token's digest
is then the identity. Reconnect your socket under the new credential and the
resubscribe is a cold one.

Ruby strings cannot hold a lone UTF-16 surrogate, so a token digests over the
UTF-16 code units of its characters; bytes that are not valid in its encoding
digest as replacement characters instead of raising.

Ruby's `Mutex` is **not reentrant**, so every consumer callback — a transform, a
`precondition`, a settled listener — runs with the client's lock released. That
is not a style choice: an eviction that rejected a write in place once raised a
`ThreadError` the queue's own rescue swallowed, and the write silently never
rolled back. See [`sdks/README.md`](../README.md).

## Wire types

Ruby lacks JS's distinct `bigint`/`Map`/`Set`/`Date`, so mark those explicitly;
plain values map to JSON directly:

| Lunora / `v.*`                         | Ruby                                                               |
| -------------------------------------- | ------------------------------------------------------------------ |
| `v.string/number/boolean/object/array` | `String` / `Integer`\|`Float` / `true`\|`false` / `Hash` / `Array` |
| `v.bigint()`                           | `Lunora::WireBigInt.new(1000)`                                     |
| `v.bytes()`                            | `Lunora::WireBytes.new(data, "Float32Array")`                      |
| `Date`                                 | `Lunora::WireDate.new(epoch_ms)`                                   |
| `Map` / `Set`                          | `Lunora::WireMap.new(pairs)` / `Lunora::WireSet.new(items)`        |
| `URL`                                  | `Lunora::WireUrl.new("https://…")`                                 |

`decode_wire` returns these same wrappers so values round-trip exactly.

A number off the wire is a float64 whatever its spelling: `decode_wire` turns an
integer literal past ±(2**53 − 1) — which `JSON.stringify` writes for every
double in [2**53, 1e21) — into the `Float` `JSON.parse` would read. An `Integer`
you build yourself past that range is still refused on encode; wrap it in
`WireBigInt`.

## Tests

The suite drives the SDK against the **shared** golden fixtures in
`protocol/fixtures/` — the identical files the TypeScript client is tested
against — and against `protocol/conformance-cases.json`, which lists the cases
every SDK's suite must exercise. A `Minitest.after_run` hook aborts if a required
case did not execute, so run the whole suite rather than one file:

```bash
cd sdks/ruby
ruby -Ilib -e 'Dir["test/test_*.rb"].each { |f| require "./#{f}" }'
```
