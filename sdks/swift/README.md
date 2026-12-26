# Lunora Swift SDK

A **protocol-conformant** Swift client for a Lunora deployment, implementing the
transport specified in [`protocol/README.md`](../../protocol/README.md):

- `query` / `mutation` / `action` round-trips over `POST /_lunora/rpc`.
- Live `subscribe` — and `watch`, which hands back an `AsyncStream` — over the WebSocket `data`/`delta`/`ack`/`error`/`resume`/
  `settled` frames.
- `subscribeShape` over the poke (`pokeStart`/`pokePart`/`pokeEnd`) partial-
  replication path.
- A full `encodeWire` / `decodeWire` value codec (bigint, bytes, `Date`,
  `Map`/`Set`, `URL`, `NaN`/`Infinity`, `undefined`) plus the stable subscription
  key.
- `submit` — the offline-capable write path: cursor-gated optimistic updates
  (`Optimistic.swift`) over the durable replay queue (`Offline.swift`).

> **Not a pnpm/TS package.** This lives under `sdks/swift/` and is a standalone
> SwiftPM package. **Foundation only** — nothing to install.

```swift
// Package.swift
.package(path: "./sdk/swift"),
.product(name: "LunoraApi", package: "swift"),
```

SwiftPM identifies a path dependency by its **directory name** and ignores the
manifest's `name:`, so `package:` is spelled as whatever directory you generated
into.

## Usage

HTTP and the socket are **injected**, so you keep your own client, timeouts,
retries and socket library:

```swift
let client = LunoraClient(url: "https://my-app.example.com", post: myPoster, identity: currentUserID, authToken: "…")
// `clientID` is minted per instance. Pin a stable per-device one only when the
// offline queue is durable — a replayed write is namespaced server-side under
// the id that issued it.

let messages = try client.query("messages:list", args: ["channel": "general"])
_ = try client.mutation("messages:send", args: ["channel": "general", "text": "hi"])

// Live subscription: attach your socket, then feed it frames.
// The sender cannot throw, so a failed write closes the socket: that ends the run and starts the reconnect.
client.attachSocket { frame in
    do { try socket.send(Wire.stableStringify(frame)) } catch { socket.close() }
}
let unsubscribe = client.subscribe("messages:list", args: args, onData: render)
```

An RPC POST has no legitimate 3xx: configure the poster to refuse redirects, or a
redirect would replay your bearer token to another host. With `URLSession`, implement
`URLSessionTaskDelegate.urlSession(_:task:willPerformHTTPRedirection:newRequest:completionHandler:)`
and call `completionHandler(nil)`.

The sender receives each outbound frame as a dictionary; serialize it with
`Wire.stableStringify`, the transport's own writer, so string escaping (a lone
surrogate as `\udXXX`) and number spelling match what the RPC bodies send.
`JSONSerialization` refuses a lone surrogate and spells numbers differently.

`handleFrame(raw)` is what you call with each inbound WebSocket message, or the handler
`attachSocket` returned for that socket, which also keeps a whisper topic refusal read after
the socket was replaced from reaching any listener. It
cannot throw: a frame that is not JSON, not an object, or not shaped like any
server frame is ignored (a non-integer `cursor` never replaces the tracked one),
and a payload that does not decode reaches its own subscription's `onError` as
`INVALID_FRAME`. A shape poke applies whole or not at all: one undecodable row
leaves that shape's view, checkpoint and epoch untouched and reports
`WIRE_DECODE_FAILED` to it. A part that is not a reset and was computed against
a view this client does not hold — its base checkpoint, or the poke's epoch,
differs from the shape's — re-seeds instead: the view is emptied, its checkpoint
and epoch cleared, `onRows` told `[]`, and a cold `shape_subscribe` sent.
`resendSubscriptions()` re-subscribes everything after a reconnect — queries and
shape views alike — carrying each one's resume cursor or checkpoint. It sends at most
three query subscriptions at once, as the reference client does, so a reconnect does not
land every query on the shard in one burst. Each of the rest goes out when `handleFrame`
sees a frame for one already sent, or once one has gone unanswered for 10 s:
`nextSubscriptionRetryAt` includes that deadline, and `retryDueSubscriptions(now:)` at or
after it sends the next. Feed every frame to `handleFrame` and pull
`retryDueSubscriptions(now:)` on that deadline (a retry hint on a subscription error arms the
same one). Shape subscriptions all go out at once.
`attachSocket(_:context:)` sends `connect` as the first frame of every open: the client
id, `context` when one is given, and `token` from `sessionToken` when one is set. Do not
send `connect` yourself. A caller that still does opens the socket with two. A deployment
with `LUNORA_WS_BEARER` closes a socket whose first frame is not `connect` with a matching
`token` (close code 4003). `sessionToken` never goes in the socket URL, and
`wsURL(shardKey:wsTicket:)` carries only an admin ticket. `authToken`, the RPC bearer, is
never sent on the socket.

`detachSocket(closeCode:reason:)` takes the close frame that ended the socket; pass nil
(the default) when there was none. A 4001 always notifies the listeners `onTokenExpired(_:)`
registers. A 4003 refuses the session credential: it notifies once per credential generation,
and a new generation starts each
time `sessionToken` changes. It notifies nothing for a socket that opened under an earlier
generation, or for a reason of exactly `connect deadline`. A `TOKEN_EXPIRED` error frame
notifies and is not routed to its subscription; `UNAUTHENTICATED` routes like any other
error. A listener that throws is contained and its error discarded, so it cannot break the
read loop.

Whispers relay ephemeral data on a topic. `whisperSubscribe(_:_:)` joins a topic on its
first listener and returns a handle that leaves it when the last listener goes; every
attach rejoins each topic right after `connect`. `whisper(_:data:)` returns false when no
socket is attached, and never queues. `connectRoom(_:_:)` joins `room:<name>` and returns a
`LunoraRoom` with `send(_:)` and `close()`. A room is never acknowledged, so `send` may be
used at once. A denied join is silent, but `whisperSubscribe(_:_:onError:)` and
`connectRoom(_:_:onError:)` hand the refusals the shard does report to `onError`:
`NOT_IMPLEMENTED` for a topic its delivery mode cannot serve, and `TOO_MANY_WHISPER_TOPICS` when
the socket has used its 256 whisper authorizations (one per distinct topic joined and per distinct
non-room topic sent to, since a room send is authorized on each message and takes none; a reconnect
resets them), which every joined topic receives. Joins past the 64-topic membership limit are
dropped without an error. A listener that joins a topic after this socket's `NOT_IMPLEMENTED`
refusal of it is handed that refusal too; `TOO_MANY_WHISPER_TOPICS` reaches only the listeners
registered when it arrives. Leaving waits for a refusal another thread is already handing the
listener, so none reaches it once the leave has returned, and an `onError` may leave its own room.
A leave made inside one of the client's refusal callbacks does not wait, so two callbacks may close
each other's rooms; the other callback may still be running when it returns. A refusal reaches no
listener once another socket has replaced the one that sent it. An `onError` must not wait for
another thread that closes one of the same client's rooms: that close waits for the `onError` to
return.

`attachSocket` and the whisper paths write to the socket while holding the client's lock,
so a sender on those paths, and any socket-library callback that fires during `send` or
`close`, must never call back into the client. Hand the call to another queue instead.

A `subscribe` or `shape_subscribe` the shard refuses for sending frames faster
than the socket's budget (`TOO_MANY_FRAMES`, `retryAfterMs` 1000) is re-sent
at that hint by the same `retryDueSubscriptions(now:)` timer: a query cold, a
shape from its checkpoint. At most 5 re-sends in a row; the refusal reaches
`onError` every time, and the one after the last re-send is only reported, so
the subscription stays down until the socket reconnects. An answer to the id, an
unsubscribe or a reconnect starts the count over.

Reconnect with exponential backoff capped at 30 s, jittered, reset on an `ack`
(`handleFrame` returns the frame's type). The sender cannot throw, so a failed write
closes the socket instead: that makes the blocked `receive()` throw, which ends the run
and starts the reconnect. The sender runs on app threads and the loop may close the
socket too, so `close()` must be safe to call twice and from any thread. A flush that requeues writes (or returns `retryAfterMs`) must
schedule its own retry, or those writes wait for the next reconnect: the retry is a
`Task` that is cancelled when the socket run ends.

```swift
// The WebSocket session credential, sent as `connect.token`. Refresh it when the server
// refuses it; the listener runs on the read loop, so it hands the fetch to a task.
client.sessionToken = session
_ = client.onTokenExpired {
    Task { if let fresh = try? await fetchSession() { client.sessionToken = fresh } }
}

var attempt = 0
let shard: String? = nil // this socket's shard key; nil is the default shard
while !Task.isCancelled {
    if let socket = try? await connect() { // your socket library
        var flushRetry: Task<Void, Never>?
        // attachSocket writes `connect` first, then the whisper joins, under the client's lock, so a
        // subscribe on another task cannot write ahead of it. A failed write closes the socket: the
        // receive below then throws, ending the run.
        client.attachSocket { frame in
            do { try socket.send(Wire.stableStringify(frame)) } catch { socket.close() }
        }
        client.resendSubscriptions() // paced: the pacer below sends the rest of the queue
        // Frees a re-subscribe slot nobody answered and serves retry hints. Waking at least every
        // second sees a deadline armed after it went to sleep.
        let pacer = Task {
            while !Task.isCancelled {
                let due = client.nextSubscriptionRetryAt.map { $0 - ProcessInfo.processInfo.systemUptime } ?? 1
                try? await Task.sleep(nanoseconds: UInt64(min(max(due, 0), 1) * 1_000_000_000))
                guard !Task.isCancelled else { return }
                client.retryDueSubscriptions()
            }
        }
        let report = client.flushOfflineQueue(shardKey: shard)
        if !report.requeued.isEmpty || report.retryAfterMs != nil {
            flushRetry = Task {
                var backoff = 1.0
                var wait = report.retryAfterMs.map { Double($0) / 1000 }
                while !Task.isCancelled {
                    let pause = wait ?? Double.random(in: backoff / 2 ... backoff)
                    try? await Task.sleep(nanoseconds: UInt64(pause * 1_000_000_000))
                    guard !Task.isCancelled else { return }
                    let next = client.flushOfflineQueue(shardKey: shard)
                    if next.requeued.isEmpty && next.retryAfterMs == nil { return }
                    wait = next.retryAfterMs.map { Double($0) / 1000 }
                    backoff = min(30, backoff * 2)
                }
            }
        }
        while let raw = try? await socket.receive() {
            if client.handleFrame(raw) == "ack" { attempt = 0 }
        }
        flushRetry?.cancel()
        pacer.cancel()
        // The close frame that ended the socket, if your library reports one; nil when none.
        client.detachSocket(closeCode: socket.closeCode, reason: socket.closeReason)
        socket.close() // your socket library: without this each reconnect leaks a connection
    }
    let delay = min(30.0, pow(2.0, Double(min(attempt, 5))))
    try? await Task.sleep(nanoseconds: UInt64(Double.random(in: delay / 2...delay) * 1_000_000_000))
    attempt += 1
}
```

Every RPC failure is a `LunoraAPIError`: a body that is not JSON or not an object
is `INTERNAL`, and a success whose `result` does not decode is
`WIRE_DECODE_FAILED` (the call committed). `close()` also ends every live
`watch(...)`. `dump(client)` shows the bearer token only as `<redacted>`.

## Optimistic updates and offline writes

`mutation` is the direct write path: one round-trip that throws when the
deployment is unreachable. `submit` is the one that survives a dropped socket —
it queues the write, shows a predicted value immediately, and replays in order
once the socket is back.

```swift
// Capacity, an app version, and a durable store are all optional; the default is
// an in-memory queue of 1000 writes.
client.offlineQueue = LunoraOfflineQueue(maxItems: 500, persistence: myStore, version: "v2")

let outcome = try client.submit(
    LunoraSubmitOptions(
        functionPath: "messages:send",
        args: ["channel": "general", "text": "hi"],
        // Names the query the write affects. The `optimistic:` shorthand is for
        // the narrower case where the write and the subscription share a path
        // and args (a counter, a document by id) — it patches nothing here,
        // where `send` and `list` are different functions. Each transform is
        // re-run on every server frame, so derive from what it is handed rather
        // than closing over a value.
        optimisticUpdate: { store, _ in
            let args: Any? = ["channel": "general"]
            let current = store.getQuery("messages:list", args: args)

            store.setQuery("messages:list", args: args, value: appendPending(current))
        },
        // Re-checked just before a QUEUED write replays: false drops it instead
        // of replaying a write that can only fail.
        precondition: { channelStillExists("general") },
        onSettled: { event in print(event.status, event.mutationID) }
    )
)

if outcome.status == .queued {
    // durably queued, not committed — don't report success yet
}
```

The overlay drops the moment a frame whose `cursor` reaches the write's echoed
`commitCursor` arrives, so the confirming frame never double-counts it; a failed
write rolls back. `client.flushOfflineQueue(shardKey:)` replays a shard's queued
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
flush (`OFFLINE_WRITE_UNENCODABLE`) rather than being retried forever, a restored
record whose stored args no longer decode is purged and settled
(`OFFLINE_WRITE_UNDECODABLE`) rather than replayed with substitute arguments, and
every discard — including one the capacity cap evicts out of a _restored_ queue,
which has no caller left to tell — reaches `client.onMutationSettled`.

A write that must never sit on disk — a credential, a one-time token — passes
`onlineOnly: true` on its `LunoraSubmitOptions`. It is never queued, persisted or
replayed: where a normal write would be queued, `submit` throws a
`LunoraAPIError` coded `LunoraOfflineCode.notQueued` (`OFFLINE_NOT_QUEUED`)
before the write reaches the queue or the persistence adapter. A send that gets no
reply while the socket is down throws the same error, with the transport error as
its `underlying`. It does not wait for a flush or queue behind pending writes, so
it may land before an older queued write to the same document.

A flush that comes back rate-limited — whole response or one batch slot —
re-queues rather than dropping, reports the server's `error.data.retryAfterMs` as
`LunoraFlushReport.retryAfterMs` (clamped at `lunoraMaxRetryAfterMs`, 60 s), and
holds the next flush off until it passes. The `Retry-After` HEADER is not read:
`LunoraHTTPPoster` surfaces `(status, body)` only. A batch refused for size — ANY
413, the worker's coded `PAYLOAD_TOO_LARGE` or an edge's HTML page — is split in
half and retried, so no write is dropped for the size of the batch it shared; a
lone write still refused settles `PAYLOAD_TOO_LARGE`.

One predicate classifies a failed replay, alone or batched: a coded envelope by
its code alone (`SHARD_ERROR`, `SHARD_UNAVAILABLE`, `IDENTITY_UNAVAILABLE`, `DELIVERY_FENCED`, the rate-limit codes and the
refused-credential codes `UNAUTHORIZED`, `TOKEN_EXPIRED`, `UNAUTHENTICATED`
re-queue — a token refresh fixes those — and every other code, a coded 5xx
included, is terminal), an envelope-less reply by its status (re-queued, except
a 413). An envelope whose `data` does not decode keeps its code; the `data` is
dropped. A write the server committed whose result the CLIENT cannot decode
settles `committed` with a `WIRE_DECODE_FAILED` error and no value, and is never
retried; a server that itself answers `WIRE_DECODE_FAILED` refused the write,
and that settles `rejected`. A client with no
poster re-queues its writes, alone or batched — a configuration gap, not a
verdict.

`client.identity` is an opaque, **non-secret** stamp — a user id, not a bearer
token. It is persisted with every queued write and re-checked before that write
replays, so a restart cannot push one user's queued writes as another. Left
nil, a write is stamped signed out, and replays only while nobody is signed in.

A token belongs to an identity, so **a token needs its identity**: set `identity`
first, then `authToken`. A token set while `identity` is nil is refused, and
`identity` is not cleared while a token is set: clear the token first, then the
identity. Swift setters cannot throw, so either refusal is a precondition
failure; the rule itself is `LunoraClient.refusesCredentials(identity:token:)`.

A token refresh under the same identity keeps the queue. A write queued under one
identity is rejected `OFFLINE_IDENTITY_CHANGED` once another is set, and with
nobody signed in it is held, unsettled and still persisted, until someone is. A
flush sends each write with the token its identity was checked against, so a
token set mid-flush applies from the next flush, never to the rest of the current
one. A stored stamp this build does not recognise matches no identity: it is held
while nobody is signed in, rejected once someone is, and written back unchanged.
`identity` may be any string; a token is never stamped.

Changing it from one set value to another (or to nil) evicts the previous
session: every subscription drops its resume cursor and epoch, and every shape
view is emptied, its `onRows` told `[]`. Changing `authToken` under the same
identity evicts nothing. Nothing flushes on its own when either changes: call
`flushOfflineQueue` after setting them, as on a reconnect.

`LunoraOfflineQueue` is not internally locked: the client already holds a
**non-recursive** `NSLock` over the registry the queue is settled against, so
every queue method that discards a write RETURNS it for the client to report once
unlocked. Consumer callbacks — a transform, a `precondition`, a settled listener
— likewise run outside that lock. See [`sdks/README.md`](../README.md).

## Wire types

Swift's `Codable` cannot express JS's `bigint`/`Map`/`Set`/`Date` distinctions,
so mark those explicitly; plain values map to JSON directly:

| Lunora / `v.*`                         | Swift                                                    |
| -------------------------------------- | -------------------------------------------------------- |
| `v.string/number/boolean/object/array` | `String` / `Double` / `Bool` / `[String: Any]` / `[Any]` |
| `v.bigint()`                           | `WireBigInt`                                             |
| `v.bytes()`                            | `WireBytes`                                              |
| `Date`                                 | `WireDate`                                               |
| `Map` / `Set`                          | `WireMap` / `WireSet`                                    |
| `URL`                                  | `WireURL`                                                |

`decodeWire` returns these same wrappers so values round-trip exactly.

The transport reads JSON with its own reader, `LunoraJSON.parse`, not
`JSONSerialization`, which on Darwin is not correctly rounded (about one double in
eleven came back one ulp off). It writes RPC bodies with `Wire.stableStringify`,
which spells every number and string as `JSON.stringify` does — including a lone
UTF-16 surrogate, written `\udXXX`, which a bridged `NSString` (a truncated emoji)
can carry and `JSONSerialization` refused. An integer literal off the wire past
±(2^53−1) decodes to the double `JSON.parse` reads; a native `Int` or `UInt64`
that large is still refused on encode.

Swift compares a lone surrogate as U+FFFD, so `"\ud800"`, `"\ud801"` and `"�"`
are one `String` to it and three to JavaScript. `WireMap` keys and `WireSet`
members are compared by UTF-16 unit and stay distinct. A `[String: Any]` cannot
hold all three, so a JSON object whose keys differ only that way decodes to a
`[WireKey: Any]`, keyed by UTF-16 code unit; every other object is still a
`[String: Any]`. `encode`, `decode` and `stableStringify` take both, so such a
value re-encodes to the reference's bytes and keys the same.

```swift
if let object = value as? [WireKey: Any] {
    let named = object["id"]                     // a literal is a key
    let lone = object[WireKey(utf16: [0xD800])]  // a key no literal can spell
    let text = object.keys.map(\.string)         // a String view per key
}
```

**Behaviour change.** Such an object used to be refused as invalid JSON: the frame
was ignored and an RPC reply was `INTERNAL`. It now arrives as `[WireKey: Any]`
where code that casts to `[String: Any]` finds nil. An `Error`'s props are still
a `[String: Any]`, so props whose keys differ only by a lone surrogate are refused
as a malformed frame. Generated typed results are decoded from the transport's own
writer rather than `JSONSerialization`, which crashes on a `[WireKey: Any]` or a
NaN instead of throwing. A model cannot hold a lone surrogate, and `JSONDecoder`
refuses its escape, so a typed result carrying one throws a `DecodingError`, as
any result the model cannot hold does; the untyped `client.query` still returns
it whole. `sdks/generated-check.sh swift` runs both.

### One thing to know about generated models

`JSONEncoder` omits a `nil` struct property, which is right for an unset
`v.optional()` and wrong for a required `v.nullable()` set to null — the
validator rejects an absent key there. So the generated call site is handed the
NULLABLE paths computed from your schema and restores those nulls after
encoding. `sdks/README.md` records how the other ports draw the same line.

## Tests

The suite drives the SDK against the **shared** golden fixtures in
`protocol/fixtures/` — the identical files the TypeScript client is tested
against — and against `protocol/conformance-cases.json`, which lists the cases
every SDK's suite must exercise. XCTest has no after-all hook that can fail, so
here the manifest **drives** the run: a required name with no dispatch arm fails.

```bash
cd sdks/swift
swift test
```
