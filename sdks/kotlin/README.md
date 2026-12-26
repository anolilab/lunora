# Lunora Kotlin SDK

A **protocol-conformant** Kotlin client for a Lunora deployment, implementing the
transport specified in [`protocol/README.md`](../../protocol/README.md):

- `query` / `mutation` / `action` round-trips over `POST /_lunora/rpc`.
- Live `subscribe` — and `watch`, a closeable `Sequence` — over the WebSocket `data`/`delta`/`ack`/`error`/`resume`/
  `settled` frames.
- `subscribeShape` over the poke (`pokeStart`/`pokePart`/`pokeEnd`) partial-
  replication path.
- A full `encodeWire` / `decodeWire` value codec (bigint, bytes, `Date`,
  `Map`/`Set`, `URL`, `NaN`/`Infinity`, `undefined`) plus the stable subscription
  key.
- `submit` — the offline-capable write path: cursor-gated optimistic updates
  (`Optimistic.kt`) over the durable replay queue (`Offline.kt`).

> **Not a pnpm/TS package.** This lives under `sdks/kotlin/` and is plain sources
> compiled with `kotlinc`. **JDK + Kotlin stdlib only** — no build tool, no
> dependencies, not even a JSON library (`Json.kt` is part of the transport).

```bash
kotlinc ./sdk/kotlin …
```

## Usage

HTTP and the socket are **injected**, so you keep your own client, timeouts,
retries and socket library:

```kotlin
val client = Client("https://my-app.example.com", post = myPoster, identity = currentUserId)
client.authToken = "…" // a token is refused unless its identity is set first
client.wsToken = { currentBearer } // the session credential, sent in the first connect frame
// `clientId` is minted per instance. Pin a stable per-device one only when the
// offline queue is durable — a replayed write is namespaced server-side under
// the id that issued it.

val messages = client.query("messages:list", args)
client.mutation("messages:send", args)

// Live subscription: attach your socket, then feed its frames to handle.
// attachSocket sends the connect frame itself, carrying the wsToken supplier: do not send another.
val handle = client.attachSocket { frame -> socket.send(Json.write(frame)) }
val unsubscribe = client.subscribe("messages:list", args, onData = ::render)
```

An RPC POST has no legitimate 3xx: configure the poster to refuse redirects, or a
redirect would replay your bearer token to another host. `java.net.http.HttpClient`
refuses them by default (`HttpClient.Redirect.NEVER`); with OkHttp, build the client
with `OkHttpClient.Builder().followRedirects(false)`.

The `FrameHandler` that `attachSocket` returns is what you call with each inbound WebSocket
message; once that socket is detached or replaced it ignores the frames a read loop still drains
from it. `client.handleFrame(raw)` applies a frame that came from no socket.
`client.resendSubscriptions()` re-subscribes everything after a reconnect —
queries and shapes alike — carrying each one's resume cursor or checkpoint. It sends at most
three query subscriptions at once (`RESUBSCRIBE_CONCURRENCY`), in subscribe order, as the
reference client does, so a reconnect does not land every query on the shard in one burst. Each
of the rest goes out when the handler sees a frame for one already sent, or once one has gone
unanswered for 10 s (`RESUBSCRIBE_ACK_TIMEOUT_NANOS`): `nextSubscriptionRetryAtNanos()` includes
that deadline, and `retryDueSubscriptions()` at or after it sends the next, one at a time and in
order. Feed every frame to the handler and pull `retryDueSubscriptions()` on that deadline (a retry
hint on a subscription error arms the same one). Shape subscriptions all go out at once.
The handler, like `handleFrame`, never throws for a frame's shape: one that is not JSON, not an
object, or carries a mistyped `id`/`pokeId`/`cursor` is ignored (a cursor that is
not an integer never replaces the tracked one). A poke is applied whole or not at
all per shape: if any row fails to decode, that shape's view, checkpoint and
epoch are left exactly as they were and its `onError` receives
`WIRE_DECODE_FAILED`, while other shapes in the same poke still apply. A later
poke whose `baseCheckpoint` (the part's, else its `pokeStart`'s) is not the
checkpoint the view is at — or whose epoch differs from the view's — and that is
not a `reset` re-seeds the shape instead of splicing onto it: the view is emptied,
its checkpoint and epoch cleared, `onRows` told `[]`, the ops skipped, and a cold
`shape_subscribe` sent at once through the attached socket.

A `subscribe` or `shape_subscribe` the shard refuses for sending frames faster
than the socket's budget (`TOO_MANY_REQUESTS`, `retryAfterMs` 1000) is re-sent
at that hint by the same `retryDueSubscriptions()` timer: a query cold, a shape
from its checkpoint. At most 5 re-sends in a row (`MAX_RATE_LIMIT_RETRIES`); the
refusal reaches `onError` every time, and the one after the last re-send is only
reported, so the subscription stays down until the socket reconnects. An answer
to the id, an unsubscribe or a reconnect starts the count over.

Reconnect with exponential backoff capped at 30 s, jittered, reset on an `ack`
(the handler returns the frame's type):

```kotlin
var attempt = 0
val shard: String? = null // this socket's shard key; null is the default shard
val jitter = { backoff: Long -> backoff / 2 + Random.nextLong(backoff / 2 + 1) }
while (isActive) {
    var closeCode: Int? = null
    var closeReason: String? = null
    try {
        coroutineScope {
            var retry: Job? = null
            var pacer: Job? = null
            try {
                connect().use { socket -> // your socket library
                    // attachSocket sends connect before it attaches the sender, so a subscribe on another coroutine cannot write ahead of it
                    val handle = client.attachSocket { frame -> socket.send(Json.write(frame)) }
                    client.resendSubscriptions()
                    // frees a re-subscribe slot nobody answered and serves retry hints; cancelled with the
                    // socket run, so it never writes to the next socket. Waking at least every second sees a
                    // deadline armed after it went to sleep.
                    pacer = launch {
                        while (true) {
                            val due = client.nextSubscriptionRetryAtNanos()
                            delay(if (due == null) 1_000L else ((due - System.nanoTime()) / 1_000_000L).coerceIn(0L, 1_000L))
                            try {
                                runInterruptible(Dispatchers.IO) { client.retryDueSubscriptions() }
                            } catch (e: CancellationException) {
                                throw e
                            } catch (e: Exception) {
                                // a write to a dying socket: the read loop below sees it end, and the pacer keeps going
                            }
                        }
                    }
                    // blocking HTTP replay: off the read loop's dispatcher, and cancel can interrupt it
                    val report = runInterruptible(Dispatchers.IO) { client.flushOfflineQueue(shard) }
                    if (report.requeued.isNotEmpty() || report.retryAfterMs != null) {
                        // requeued writes never stop the read loop: retry in a child coroutine
                        retry = launch {
                            var backoff = 1_000L
                            var wait = report.retryAfterMs ?: jitter(backoff)
                            while (true) {
                                delay(wait)
                                val again = runInterruptible(Dispatchers.IO) { client.flushOfflineQueue(shard) }
                                if (again.requeued.isEmpty() && again.retryAfterMs == null) break
                                // a persistent transient failure backs off instead of replaying every second
                                backoff = minOf(30_000L, backoff * 2)
                                wait = again.retryAfterMs ?: jitter(backoff)
                            }
                        }
                    }
                    while (true) {
                        val raw = socket.receive() ?: break
                        if (handle(raw) == "ack") attempt = 0
                    }
                    // the close frame, from your socket library; 4001 and 4003 drive token-expiry listeners
                    closeCode = socket.closeCode
                    closeReason = socket.closeReason
                }
            } finally {
                retry?.cancel() // the socket run ended: stop the retry timer
                pacer?.cancel()
            }
        }
    } catch (e: CancellationException) {
        throw e // a CancellationException is an Exception: never swallow it
    } catch (e: Exception) {
        // an ordinary failure takes the retry path below
    } finally {
        client.detachSocket(closeCode, closeReason)
    }
    val ms = minOf(30_000L, 1_000L shl minOf(attempt++, 5))
    delay(ms / 2 + Random.nextLong(ms / 2 + 1))
}
```

A requeued or rate-limited replay must not tear the socket down: the loop keeps reading live updates while a child coroutine retries the flush, and that coroutine is cancelled when the socket run ends.

**Socket credentials.** Every `attachSocket` sends `connect` first: `clientId`, the connection context when one is given (`attachSocket(context) { … }`), and `token`, the session credential from `wsToken`. The credential travels only in that frame. `wsUrl()` carries only the admin ticket from `wsTicket`. The RPC bearer (`authToken`) is a different credential and never goes on the socket. Subscriptions and whisper joins are sent after `connect`, so do not send `connect` yourself.

**Token expiry.** `onTokenExpired { … }` registers a listener and returns its unregister. Pass the socket's close code and reason to `detachSocket(closeCode, reason)`:

- `4001` (token expired) always notifies.
- `4003` (refused credential) notifies once per credential generation, and only for a socket that opened under the current generation. A socket opened under a superseded credential notifies nothing. Assigning `wsToken` starts a new generation, so re-assign it when the credential you hand out changes. A reason of exactly `connect deadline` refuses no credential and notifies nothing.
- Any other close, or no close frame, notifies nothing.

A `TOKEN_EXPIRED` error frame notifies and is not routed to its subscription. An `UNAUTHENTICATED` error frame is routed like any other error. Every detach leaves the client offline, and a throwing listener does not stop the others.

**Whispers and rooms.** `whisperSubscribe(topic) { value -> … }` joins a topic, rejoins it after every reconnect, and returns its leave handle; leaving the last listener sends `whisper_unsubscribe`. `whisper(topic, value)` relays a message to a topic and returns `false`, without queueing, when no socket is attached. `connectRoom(name) { … }` joins `room:<name>` and returns a `Room` with `send(message)` and `close()`. It does not wait for an ack, because a room topic is never acknowledged. A denied join is silent, but each has an overload taking `onError` (`whisperSubscribe(topic, onError = { error -> … }) { value -> … }`, or `null`) that receives the refusals the shard does report, as a `SubscriptionError`: `NOT_IMPLEMENTED` for a topic its delivery mode cannot serve, and `TOO_MANY_WHISPER_TOPICS` when the socket has used its 256 whisper authorizations (one per distinct topic joined and per distinct non-room topic sent to, since a room send is authorized on each message and takes none; a reconnect resets them), which every joined topic receives. Joins past the 64-topic membership limit are dropped without an error. A listener that joins a topic after this socket's `NOT_IMPLEMENTED` refusal of it is handed that refusal too; `TOO_MANY_WHISPER_TOPICS` reaches only the listeners registered when it arrives. A listener's `onError` goes when it leaves: a leave waits for a refusal another thread is already handing it, so none reaches it once the leave has returned, and an `onError` may leave its own room. A leave made inside one of the client's refusal callbacks does not wait, so two callbacks may close each other's rooms; the other callback may still be running when it returns. A refusal reaches no listener once another socket has replaced the one that sent it. An `onError` must not wait for another thread that closes one of the same client's rooms: that close waits for the `onError` to return. A frame the sender hands to `handleFrame` from inside a whisper join or leave write is applied once that write returns, with the client's lock released, so no callback runs while it is held.

A reply the RPC cannot read — a body that is not a JSON object, whatever its
status — throws `ApiException` (`INTERNAL`), never a parser or cast exception. A
success whose `result` does not decode throws `ApiException`
(`WIRE_DECODE_FAILED`): the call did reach the server, and a mutation behind it
committed.

`client.close()` also ends every open `watch`: a loop over one yields what was
already delivered and then returns.

## Optimistic updates and offline writes

`mutation` is the direct write path: one round-trip that throws when the
deployment is unreachable. `submit` is the one that survives a dropped socket —
it queues the write, shows a predicted value immediately, and replays in order
once the socket is back.

```kotlin
// Capacity, an app version, and a durable store are all optional; the default is
// an in-memory queue of 1000 writes.
client.offlineQueue = OfflineQueue(maxItems = 500, persistence = myStore, version = "v2")

val outcome = client.submit(
    SubmitOptions("messages:send", args).apply {
        // Layered onto the subscription registered under the same (path, args,
        // shard). Re-run on every server frame, so derive from `current` rather
        // than closing over a value.
        optimistic = { current -> appendPending(current) }
        // Re-checked just before a QUEUED write replays: false drops it instead
        // of replaying a write that can only fail.
        precondition = { channelStillExists("general") }
        onSettled = { event -> log(event.status, event.mutationId) }
    },
)

if (outcome.status == MutationStatus.QUEUED) {
    // durably queued, not committed — don't report success yet
}
```

The overlay drops the moment a frame whose `cursor` reaches the write's echoed
`commitCursor` arrives, so the confirming frame never double-counts it; a failed
write rolls back. `client.flushOfflineQueue(shardKey)` replays a shard's queued
writes when its socket returns, and `client.hydrateOfflineQueue()` restores what
a prior session persisted, returning the shard keys to flush.

A restored record stamped with a different `version` than the queue's is purged,
not replayed against a schema it was not written for, and reported through
`client.onMutationSettled` once as a rejection with the code
`OFFLINE_VERSION_STALE` and no awaiter: its caller did not survive the restart,
so that report is the only way the app learns the user's queued edit was
dropped. Register the listener before hydrating. A record that was persisted
twice is reported once.

A queued write whose args cannot be wire-encoded settles terminally on the first
flush (`OFFLINE_WRITE_UNENCODABLE`) rather than being retried forever, and a
restored record whose args cannot be wire-_decoded_ is purged and settled
(`OFFLINE_WRITE_UNDECODABLE`) rather than replayed with substitute arguments.
Every discard — including one the capacity cap evicts out of a _restored_ queue,
which has no caller left to tell — reaches `client.onMutationSettled`.

A write that must never sit on disk — a credential, a one-time token — sets
`onlineOnly = true` on its `SubmitOptions`. It is never queued, persisted or
replayed: where a normal write would be queued, `submit` throws an
`OfflineException` coded `OFFLINE_NOT_QUEUED` before any optimistic layer is
installed, and its arguments never reach the persistence adapter. It does not
wait for a flush or queue behind pending writes, so it may land before an older
queued write to the same document. A transport failure on such a write, sent
directly while the connection is down, is refused the same way, with the
transport error as its `cause`.

A replay the server rate-limits is re-queued, not dropped: `FlushReport.retryAfterMs`
carries the delay the envelope named, and the next flush is a no-op until it has
passed.

A lone write and a batched one are classified by ONE rule: a coded error envelope
by its code alone, whatever the HTTP status (`SHARD_ERROR`, `SHARD_UNAVAILABLE`, `IDENTITY_UNAVAILABLE`, `DELIVERY_FENCED`,
`TOO_MANY_REQUESTS` and the refused-credential codes
`UNAUTHORIZED`, `TOKEN_EXPIRED` and `UNAUTHENTICATED` re-queue; every other code,
a coded 5xx and a server-sent `WIRE_DECODE_FAILED` included, is terminal), and a
reply with no envelope by its status (re-queued). An envelope whose `data` does
not decode is still that coded error, with its `data` dropped. A
413 is `PAYLOAD_TOO_LARGE` whatever its body: a batch splits and retries, and a
lone write still refused settles terminally with that code. A write the server
committed whose result does not decode settles `COMMITTED` with a
`WIRE_DECODE_FAILED` error and no value, and is never replayed. A flush that is
left by an unexpected exception puts every write it drained but had not yet
settled back at the front of the queue before the exception propagates.

`client.identity` is an opaque, **non-secret** stamp — a user id, not a bearer
token. It is persisted with every queued write and re-checked before that write
replays, so a restart cannot push one user's queued writes as another. A write
made with no identity set is signed out, and replays signed out.

A bearer token names the identity it belongs to, so `authToken` is refused
unless `identity` is set first: it throws `IllegalStateException` and the token
is not set. `identity` is not cleared while a token is set; call
`authToken = null` first, or it throws the same way. The constructor applies the
same rule to its `authToken` argument. Under a different identity a queued write
is rejected `OFFLINE_IDENTITY_CHANGED`; with nobody signed in it is held,
unsettled and still persisted, until someone is. A flush sends each write with
the token held when the flush starts, so a token set mid-flush applies from the
next flush, never to the rest of the current one. Setting `identity` is what
lets a token refresh keep the queue. A record persisted by an earlier build with
a `null` stamp is rejected under any identity, and one with no stamp replays
under whichever is current. A stamp this build does not recognise, such as a
token digest an earlier build wrote, matches no identity: it is held while
nobody is signed in, rejected under any identity, and written back as stored.
`identity` may be any string. Setting a token never flushes on its own; call
`flushOfflineQueue()` after it, as on a reconnect.

Changing `identity` from one set value to a different one (including `null`,
once no token is set) evicts the previous session: every query and shape
subscription drops its resume cursor and epoch, so the next resubscribe is cold,
and every shape view is emptied and its callback told `[]`. A first sign-in and
re-setting the same value evict nothing. Setting or clearing `authToken` evicts
nothing: under an identity a token is a refresh, not a change of user.

`synchronized` is reentrant, so a consumer callback invoked under the client's
monitor would not deadlock — it would instead run inside the critical section
guarding the subscription registry, which is its own hazard. So every consumer
callback (a transform, a `precondition`, a settled listener) runs with the
monitor released, and each queue method that discards a write RETURNS it for the
client to report. See [`sdks/README.md`](../README.md).

## Wire types

`WireValue` is the codec's own sealed class, so every JS type round-trips exactly
rather than being flattened into a `Map<String, Any?>`:

| Lunora / `v.*`                         | `WireValue`                                          |
| -------------------------------------- | ---------------------------------------------------- |
| `v.string/number/boolean/object/array` | `Text` / `Num` / `Bool` / `Obj` / `Arr`              |
| `v.bigint()`                           | `BigInt`                                             |
| `v.bytes()`                            | `Bytes`, or `TypedBytes` for a non-`Uint8Array` view |
| `Date`                                 | `Date`                                               |
| `Map` / `Set`                          | `WireMap` / `WireSet`                                |
| `URL`                                  | `Url`                                                |

`Undefined`, `NaN` and the infinities are their own objects, distinct from
`Null`.

Strings are written exactly as `JSON.stringify` writes them, including a lone
UTF-16 surrogate, which goes out as a lowercase `\udXXX` escape rather than the
`?` a UTF-8 encoder would substitute — on the wire and in the stable key alike.

### One thing to know about generated models

The Kotlin models are **not** rendered by quicktype, unlike most targets:
quicktype's Kotlin backend renames properties (a wire `channelId` becomes
`channelID`) and emits no mapping metadata under `just-types`, so a model it
rendered could not be projected back onto the wire. They are emitted from the
JSON Schema instead, which carries `required` outright — which is also what lets
an unset `v.optional()` reach the wire as an absent key while a required
`v.nullable()` reaches it as a present null.

## Tests

The suite drives the SDK against the **shared** golden fixtures in
`protocol/fixtures/` — the identical files the TypeScript client is tested
against — and against `protocol/conformance-cases.json`, which lists the cases
every SDK's suite must exercise. The end of `main` is the after-all hook that
fails the run if a required case did not execute.

```bash
cd sdks/kotlin
PATH="$JDK_BIN:$PATH" bash build.sh
```

On macOS, `/usr/bin/java` is Apple's stub and is not a JDK — point `JDK_BIN` at a
real one (`$(/usr/libexec/java_home)/bin`).
