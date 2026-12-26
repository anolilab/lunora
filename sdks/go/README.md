# Lunora Go SDK

A **protocol-conformant** Go client for a Lunora deployment, implementing the
transport specified in [`protocol/README.md`](../../protocol/README.md):

- `Query` / `Mutation` / `Action` round-trips over `POST /_lunora/rpc`.
- Live `Subscribe` — and `Watch`, which hands back a receive channel — over the WebSocket `data`/`delta`/`ack`/`error`/`resume`/
  `settled` frames.
- `SubscribeShape` over the poke (`pokeStart`/`pokePart`/`pokeEnd`) partial-
  replication path.
- A full `EncodeWire` / `DecodeWire` value codec (bigint, bytes, `Date`,
  `Map`/`Set`, `URL`, `NaN`/`Infinity`, `undefined`) plus the stable
  subscription key.
- `Submit` — the offline-capable write path: cursor-gated optimistic updates
  (`optimistic.go`) over the durable replay queue (`offline.go`).

> **Not a pnpm/TS package.** This lives under `sdks/go/` and is a standalone Go
> module. **Standard library only** — no third-party dependencies at all.

## Layout

`lunora sdk generate --lang go` emits a module (`lunorasdk`) holding this
transport as `lunora/` beside the generated surface as `lunoraapi/`. Two packages
rather than one flat package, because the transport exports `Error`, `Map`,
`Set`, `Date`, `URL`, `Bytes` and `Client` — a table named `error` or a result
model named `Map` would otherwise be a redeclaration.

```go
// go.mod
require lunorasdk v0.0.0

replace lunorasdk => ./sdk/go
```

## Usage

HTTP and the socket are **injected**, so you keep your own client, timeouts,
retries and socket library:

```go
client := lunora.NewClient("https://my-app.example.com", myPoster)
// A token names the identity it belongs to, so set the identity first (see
// Offline writes below). SetAuthToken refuses a token while no identity is set.
client.SetIdentity(&userID)
client.SetAuthToken("…")
// The WebSocket session credential (connect.token) is separate from the RPC bearer above.
client.SetSessionToken("…")
// ClientID is minted per instance. Pin a stable per-device one only when the
// offline queue is durable — a replayed write is namespaced server-side under
// the id that issued it.

messages, err := client.Query("messages:list", map[string]any{"channel": "general"}, "")
_, err = client.Mutation("messages:send", map[string]any{"channel": "general", "text": "hi"}, "", "")
_, err = client.Mutation("ledger:add", map[string]any{"amount": lunora.BigInt{Value: big.NewInt(1000)}}, "", "")

// Live subscription: attach your socket (it sends connect first), then feed its frames to handle.
handle := client.AttachSocket(func(frame map[string]any) error { return conn.WriteJSON(frame) }, nil)
unsubscribe := client.Subscribe("messages:list", args, onData, onError, "")
```

An RPC POST has no legitimate 3xx: configure the poster to refuse redirects, or a
redirect would replay your bearer token to another host. With `net/http`:

```go
httpClient := &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
```

The `FrameHandler` that `AttachSocket` returns is what you call with each inbound WebSocket
message; once that socket is detached or replaced it ignores the frames a read loop still
drains from it. `HandleFrame(raw)` applies a frame that came from no socket.
`ResendSubscriptions()` re-subscribes everything after a reconnect — queries and
shape views alike — carrying each one's resume cursor or checkpoint. It sends at most
three query subscriptions at once (`ResubscribeConcurrency`), in subscribe order, as the
reference client does, so a reconnect does not land every query on the shard in one burst.
Each of the rest goes out when the handler sees a frame for one already sent, or once one
has gone unanswered for 10 s (`ResubscribeAckTimeout`): `NextSubscriptionRetryAt()`
includes that deadline, and `RetryDueSubscriptions(time.Now())` at or after it sends the
next, one at a time and in order. Feed every frame to the handler and pull
`RetryDueSubscriptions` on that deadline (a retry hint on a subscription error arms the
same one). Shape subscriptions all go out at once. A subscription whose args no longer encode makes `ResendSubscriptions` return the
error before it sends anything; one that stops encoding while it waits its turn is skipped. A
frame
that is not shaped like any server frame is ignored without panicking, and a
cursor that is not an integer never replaces the tracked one. A poke applies
per shape whole or not at all: a row that will not decode leaves that shape's
view, checkpoint and epoch untouched and reaches its error callback as
`WIRE_DECODE_FAILED`. A later poke whose `baseCheckpoint` (the part's, else its
`pokeStart`'s) differs from the view's checkpoint, or whose epoch differs from
the view's, is not spliced on: unless it is a `reset`, the view is emptied, its
callback receives `[]`, and a cold `shape_subscribe` (no `sinceCheckpoint` or
`sinceEpoch`) goes out at once so the server re-seeds it.
`AttachSocket(send, context)` opens the socket channel. It sends `connect` as the first
frame of every open, carrying the client id, `context` when it is non-nil, and the session
credential set with `SetSessionToken`. It then rejoins the whisper topics and only after
that routes frames to `send`, so call `ResendSubscriptions()` after it. A deployment with
`LUNORA_WS_BEARER` closes a socket whose first frame is not that `connect` with a
matching `token` (close code 4003). The session credential never goes in the socket URL,
and `SetAuthToken` (the RPC bearer) never goes in `connect`; `WSURL` carries only an admin
ticket. If the connect write fails, the client stays offline (`Online()` is false) and the
socket should be dropped.

`DetachSocket(closeCode, reason)` ends the channel. Pass the close code and reason of the
socket close, or `0` and `""` when there is none. It classifies the close for the
`OnTokenExpired` listeners: 4001 always notifies; 4003 notifies once per credential
generation (a `SetSessionToken` with a new value starts one), and only for a socket that
opened under the credential in force, since a socket opened under an earlier one refused a
credential no longer in use; a 4003 whose reason is exactly `connect deadline` refuses no
credential; any other close notifies nothing.
A `TOKEN_EXPIRED` error frame notifies too and is not delivered to its subscription. An
`UNAUTHENTICATED` error frame is delivered to its subscription's error callback like any
other error.

Whisper topics: `WhisperSubscribe(topic, listener, onError)` joins a topic (`whisper_subscribe`
when a socket is attached, and again after every reconnect) and returns an unsubscribe.
`Whisper(topic, data)` relays a value to that topic and reports whether it was sent; it is
never queued. `ConnectRoom(name, listener, onError)` joins `room:<name>` and returns a
`*Room` with `Send` and `Close`. A room join is never acknowledged, so there is nothing to
wait for. A denied join is silent, but `onError` (nil for none) receives the refusals the
shard does report, as a `SubscriptionError`: `NOT_IMPLEMENTED` for a topic its delivery mode
cannot serve, and `TOO_MANY_WHISPER_TOPICS` when the socket has used its 256 whisper
authorizations (one per distinct topic joined and per distinct non-room topic sent to, since a
room send is authorized on each message and takes none; a reconnect resets them), which every
joined topic receives. Joins past the 64-topic membership limit are dropped without an error. A
listener that joins a topic after this socket's `NOT_IMPLEMENTED` refusal of it is handed that
refusal too; `TOO_MANY_WHISPER_TOPICS` reaches only the listeners registered when it arrives. A
topic's `onError` goes when its listener does: an unsubscribe waits for a refusal another goroutine
is already handing it, so none reaches it once the unsubscribe has returned, and an `onError` may
unsubscribe its own listener. An unsubscribe made inside one of the client's refusal callbacks does
not wait, so two callbacks may close each other's rooms; the other callback may still be running
when it returns. A refusal reaches no listener once another socket has replaced the one that sent
it. An `onError` must not wait for another goroutine that closes one of the same client's rooms:
that close waits for the `onError` to return.

A `subscribe` or `shape_subscribe` the shard refuses for sending frames faster
than the socket's budget (`TOO_MANY_FRAMES`, `retryAfterMs` 1000) is re-sent
at that hint by the same `RetryDueSubscriptions` timer: a query cold, a shape
from its checkpoint. At most 5 re-sends in a row (`MaxRateLimitRetries`); the
refusal reaches the error handler every time, and the one after the last re-send
is only reported, so the subscription stays down until the socket reconnects. An
answer to the id, an unsubscribe or a reconnect starts the count over.

Reconnect with exponential backoff capped at 30 s, jittered, reset on an `ack`
(the handler returns the frame's type). Each new socket attaches (which sends `connect`
first), then resubscribes and flushes that shard's offline queue; if the attach or the
resend fails, the socket is dropped and the loop backs off. A flush that requeues writes
(or returns `RetryAfterMs`) must schedule its own retry, or those writes wait for the next
reconnect.
The retry is a `time.AfterFunc` timer owned by one socket run: the run marks itself
finished and stops the timer under a mutex, a flush still in flight at that moment
schedules no further retry, and the run waits for it to return before it detaches, so
its requeue cannot land after the next run has drained newer writes.

```go
for attempt := 0; ; attempt++ {
	if conn, err := dial(); err == nil { // your socket library
		// One set per socket run: the flush callback runs on its own goroutine, so
		// `timer` and `alive` are guarded by `mu`; `inflight` counts the callbacks past that check.
		var mu sync.Mutex
		var inflight sync.WaitGroup
		var timer *time.Timer // pending flush retry
		alive := true         // false once this socket run has ended
		var scheduleFlush func(r lunora.FlushReport, backoff time.Duration)
		scheduleFlush = func(r lunora.FlushReport, backoff time.Duration) {
			if len(r.Requeued) == 0 && r.RetryAfterMs == 0 {
				return
			}
			delay := backoff/2 + rand.N(backoff/2) // jittered; the server's retryAfter wins when given
			if r.RetryAfterMs > 0 {
				delay = time.Duration(r.RetryAfterMs) * time.Millisecond
			}
			mu.Lock()
			defer mu.Unlock()
			if !alive {
				return
			}
			timer = time.AfterFunc(delay, func() {
				mu.Lock()
				live := alive
				if live {
					inflight.Add(1) // under `mu`, so teardown's Wait never races an Add
				}
				mu.Unlock()
				if live {
					defer inflight.Done()
					scheduleFlush(client.FlushOfflineQueue(""), min(2*backoff, 30*time.Second))
				}
			})
		}

		// The sender and AttachSocket's connect both write, and subscribe calls reach the
		// sender from other goroutines, so every write takes the same lock.
		var wmu sync.Mutex
		write := func(f map[string]any) error {
			wmu.Lock()
			defer wmu.Unlock()
			return conn.WriteJSON(f)
		}
		// AttachSocket sends connect before it routes anything to write, so a subscribe
		// on another goroutine cannot write ahead of connect.
		var closeCode int     // 0 until the socket reports a close
		var closeReason string // "" with no close frame
		handle := client.AttachSocket(write, nil)
		// Frees a re-subscribe slot nobody answered and serves retry hints. Owned by this
		// socket run and stopped before it detaches, so it never writes to the next socket.
		// Waking at least every second sees a deadline armed after it went to sleep.
		stopPacer, pacerDone := make(chan struct{}), make(chan struct{})
		go func() {
			defer close(pacerDone)
			for {
				wait := time.Second
				if due, ok := client.NextSubscriptionRetryAt(); ok {
					wait = min(wait, max(0, time.Until(due)))
				}
				select {
				case <-stopPacer:
					return
				case <-time.After(wait):
					_, _ = client.RetryDueSubscriptions(time.Now()) // a failed write surfaces in the read loop
				}
			}
		}()
		if client.Online() && client.ResendSubscriptions() == nil {
			scheduleFlush(client.FlushOfflineQueue(""), time.Second) // "" is the default shard
			for {
				_, raw, err := conn.ReadMessage()
				if err != nil {
					closeCode, closeReason = closeFrameOf(err) // your library's close code and reason
					break
				}
				if t, _ := handle(raw); t == "ack" {
					attempt = 0
				}
			}
		}
		mu.Lock()
		alive = false
		if timer != nil {
			timer.Stop()
		}
		mu.Unlock()
		inflight.Wait() // a flush already running must requeue before the next run drains
		close(stopPacer)
		<-pacerDone
		client.DetachSocket(closeCode, closeReason)
		conn.Close()
	}
	d := min(30*time.Second, time.Second<<min(attempt, 5))
	time.Sleep(d/2 + rand.N(d/2)) // math/rand/v2
}
```

`Watch` returns a channel for `for event := range …`; it closes when the
returned `Unsubscribe` runs or when `client.Close()` does, and closing it never
races a frame being delivered.

Any reply the RPC cannot read a result or an error envelope out of (a non-JSON
body, or JSON that is not an object — `null`, `[]`, `"ok"`) fails with an
`APIError` coded `INTERNAL`; `{}` is a void result. A success whose `result`
does not decode fails with `WIRE_DECODE_FAILED` (for `Submit`, alongside the
committed outcome). An error envelope whose `data` does not decode is still
that coded error, with `Data` nil.

`client.String()`/`GoString()` redact the auth token, so `%v`, `%+v`, `%#v` and
`%s` of a `*Client` never print the bearer token.

## Optimistic updates and offline writes

`Mutation` is the direct write path: one HTTP round-trip that fails when the
deployment is unreachable. `Submit` is the one that survives a dropped socket —
it queues the write, shows a predicted value immediately, and replays in order
once the socket is back.

```go
client.SetIdentity(&currentUserID)
// Capacity, an app version, and a durable store are all optional; the default is
// an in-memory queue of 1000 writes.
client.SetOfflineQueue(lunora.NewOfflineQueue(lunora.OfflineQueueOptions{
    MaxItems:    500,
    Persistence: myStore,
    Version:     "v2",
}))

outcome, err := client.Submit(lunora.SubmitOptions{
    FunctionPath: "messages:send",
    Args:         map[string]any{"channel": "general", "text": "hi"},
    // Names the query the write affects. The `Optimistic` shorthand is for the
    // narrower case where the write and the subscription share a path and args
    // (a counter, a document by id) — it patches nothing here, where `send` and
    // `list` are different functions. Every transform re-runs on each server
    // frame, so derive from what it is handed rather than closing over a value.
    OptimisticUpdate: func(store *lunora.OptimisticLocalStore, args any) {
        listArgs := map[string]any{"channel": "general"}
        current, _ := store.GetQuery("messages:list", listArgs).([]any)

        store.SetQuery("messages:list", listArgs, append(current, map[string]any{"text": "hi", "pending": true}))
    },
    // Re-checked just before a QUEUED write replays: false drops it instead of
    // replaying a write that can only fail.
    Precondition: func() bool { return channelStillExists("general") },
    OnSettled:    func(event lunora.MutationSettled) { log.Println(event.Status, event.MutationID) },
})

if outcome.Status == lunora.MutationQueued {
    // durably queued, not committed — don't report success yet
}
```

The overlay drops the moment a frame whose `cursor` reaches the write's echoed
`commitCursor` arrives, so the confirming frame never double-counts it; a failed
write rolls back. `client.FlushOfflineQueue(shardKey)` replays a shard's queued
writes when its socket returns, and `client.HydrateOfflineQueue()` restores what
a prior session persisted, returning the shard keys to flush.

A restored record stamped with a different `version` than the queue's is purged,
not replayed against a schema it was not written for, and reported through
`client.OnMutationSettled` once as a rejection with the code
`OFFLINE_VERSION_STALE` and no awaiter: its caller did not survive the restart,
so that report is the only way the app learns the user's queued edit was
dropped. Register the listener before hydrating. A record that was persisted
twice is reported once.

A queued write whose args cannot be wire-encoded settles terminally on the first
flush (`OFFLINE_WRITE_UNENCODABLE`) rather than being retried forever, and every
discard — including one the capacity cap evicts out of a _restored_ queue, which
has no caller left to tell — reaches `client.OnMutationSettled`.

A write that must never sit on disk — a credential, a one-time token — sets
`OnlineOnly: true`. It is never queued, persisted or replayed: where a normal write
would be queued, `Submit` returns an `OfflineError` coded `OFFLINE_NOT_QUEUED`
before anything reaches the queue or the persistence adapter. A send that gets no
reply while the socket is down is refused the same way, with the transport error
as its cause (`errors.Unwrap`). It does not wait for a flush or queue behind
pending writes, so it may land before an older queued write to the same document.

A replay failure is classified by ONE rule on the single-call and batch paths:
a coded envelope by its code alone (`SHARD_UNAVAILABLE`, `SHARD_ERROR`, `IDENTITY_UNAVAILABLE`, `DELIVERY_FENCED`,
`TOO_MANY_REQUESTS` re-queue, and so do the refused-credential
codes `UNAUTHORIZED`, `TOKEN_EXPIRED`, `UNAUTHENTICATED` — the write is held
until the app sets a fresh token and calls `FlushOfflineQueue` again, since Go
never flushes on its own; every other code — a coded 5xx included — is
terminal), a reply with no envelope by its status (re-queued). A
413 is `PAYLOAD_TOO_LARGE` with or without an envelope: a batch splits and
retries, a lone write still refused settles terminally. A write the server
committed whose result THIS client could not decode settles `committed`,
carrying a `WIRE_DECODE_FAILED` error on its settled event, and is never
re-sent; a `WIRE_DECODE_FAILED` envelope the SERVER sends is a refusal and
settles rejected. A panic escaping a flush puts every drained write not yet
recorded as settled back at the front of the queue before it propagates; a
write is recorded before its settle callbacks run, so a panicking callback
never re-queues a write that already committed.

`client.SetIdentity` records an opaque, **non-secret** stamp — a user id, not a bearer
token. It is persisted with every queued write and re-checked before that write
replays, so a restart cannot push one user's queued writes as another.

A bearer token names the identity it belongs to, so the identity comes first.
`SetAuthToken` returns an error, and leaves the token unset, while no identity is
set. `SetIdentity(nil)` returns an error, and leaves the identity unset, while a
token is set: clear the token with `SetAuthToken("")` first. A write queued under
one identity is never sent as another. Under a different identity it is rejected
`OFFLINE_IDENTITY_CHANGED`; with nobody signed in it is held, unsettled and still
persisted, until someone is. A flush sends each write with the token its identity
was checked against, so a token set mid-flush applies from the next flush, never
to the rest of the current one. A token refresh under the same identity keeps the
queue.

A stamp this build does not know, such as an earlier build's `{"tokenDigest": …}`,
names no identity: it is rejected while someone is signed in, held while nobody
is, and written back as it was. A record persisted with a signed-out (`null`)
stamp is rejected the same way once someone is signed in, since it says nothing
about whose write it was. `lunora.ReplayIdentityVerdict` is the gate:
`ReplayMatch` sends, `ReplayUnknown` holds, `ReplayMismatch` rejects.

Changing the identity FROM a set value to a different one (or to nil, once the
token is cleared) evicts the previous session: every subscription drops its resume
cursor and epoch (query callbacks see the value re-folded over no server base),
and every shape view is emptied, its callback receiving `[]`. A first sign-in, a
same-value set and a token refresh under one identity evict nothing. Neither
setter flushes: after either, call `FlushOfflineQueue` as on a reconnect.

`OfflineQueue` is deliberately not internally locked: the client that owns it
already holds a mutex over its subscription registry, and no queue method settles
a write — each returns what it let go of as a `Discarded` for the client to
report once unlocked. See [`sdks/README.md`](../README.md) for why.

## Wire types

Go has no distinct `bigint`/`Map`/`Set`/`Date`, so mark those explicitly; plain
values map to JSON directly:

| Lunora / `v.*`                         | Go                                                                                     |
| -------------------------------------- | -------------------------------------------------------------------------------------- |
| `v.string/number/boolean/object/array` | `string` / `float64` / `bool` / `map[string]any` / `[]any`                             |
| `v.bigint()`                           | `lunora.BigInt{Value: big.NewInt(1000)}`                                               |
| `v.bytes()`                            | `[]byte`, or `lunora.Bytes{Data: b, Ctor: "Float32Array"}` for a non-`Uint8Array` view |
| `Date`                                 | `lunora.Date{EpochMs: 1700000000000}`                                                  |
| `Map` / `Set`                          | `lunora.Map{Entries: …}` / `lunora.Set{Items: …}`                                      |
| `URL`                                  | `lunora.URL{Href: "https://…"}`                                                        |

`DecodeWire` returns these same types so values round-trip exactly.

## Tests

The suite drives the SDK against the **shared** golden fixtures in
`protocol/fixtures/` — the identical files the TypeScript client is tested
against — and against `protocol/conformance-cases.json`, which lists the cases
every SDK's suite must exercise. `TestMain` fails the run if a required case did
not execute.

```bash
cd sdks/go
go test ./... -race -count=1
```
