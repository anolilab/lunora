# Lunora Dart SDK

A **protocol-conformant** Dart/Flutter client for a Lunora deployment,
implementing the transport specified in
[`protocol/README.md`](../../protocol/README.md):

- `query` / `mutation` / `action` round-trips over `POST /_lunora/rpc`.
- Live `subscribe` — and `watch`, which hands back a `Stream` — over the
  WebSocket `data`/`delta`/`ack`/`error`/`resume`/`settled` frames.
- `subscribeShape` over the poke (`pokeStart`/`pokePart`/`pokeEnd`) partial-
  replication path.
- A full `encodeWire` / `decodeWire` value codec (bigint, bytes, `Date`,
  `Map`/`Set`, `URL`, `NaN`/`Infinity`, `undefined`) plus the stable subscription
  key.
- Cursor-gated optimistic updates (`optimistic.dart`) over the durable replay
  queue (`offline_queue.dart`), replayed by `replay.dart` — including **batched
  replay** over `/_lunora/rpc-batch`.

> **Not a pnpm/TS package.** This lives under `sdks/dart/` and is a standalone
> pub package. It imports `dart:convert`, `dart:typed_data` and `dart:async` and
> **nothing else**, so it runs unchanged on every Flutter target — iOS, Android,
> web, macOS, Windows, Linux — with no FFI and no conditional import.

```yaml
# pubspec.yaml
dependencies:
    lunora_sdk: { path: ./sdk/dart }
```

pub takes a path dependency's identity from the depended-on `pubspec.yaml`'s
`name:`, not from the directory, so `lunora_sdk` is what you write no matter
where you generated into.

## Usage

HTTP and the socket are **injected**, so you keep your own client, timeouts,
retries and socket library:

```dart
final client = LunoraClient(url: 'https://my-app.example.com', post: myPoster, authSubject: userId, authToken: '…')
  ..sessionToken = session; // the WebSocket credential: sent as `connect.token`, never in the URL
// Writes `connect` first, and returns the handler for this socket's frames.
final handle = client.attachSocket((frame) => socket.add(jsonEncode(frame)));
client.setConnected(true);

final messages = await client.query('messages:list', args: {'channel': 'general'});
await client.mutation('messages:send', args: {'channel': 'general', 'text': 'hi'});
```

An RPC POST has no legitimate 3xx: configure the poster to refuse redirects, or a
redirect would replay your bearer token to another host. With `dart:io`, set
`request.followRedirects = false` on the `HttpClientRequest`.

The `LunoraFrameHandler` that `attachSocket` returns is what you call with each inbound
WebSocket message; once that socket is detached or replaced it ignores the frames a read loop
still drains from it. `client.handleFrame(raw)` applies a frame that came from no socket.
`client.resendSubscriptions()` re-subscribes everything after a reconnect,
carrying each subscription's resume cursor. It sends at most three query subscriptions at
once (`resubscribeConcurrency`), in subscribe order, as the reference client does, so a
reconnect does not land every query on the shard in one burst. Each of the rest goes out
when the handler sees a frame for one already sent, or once one has gone unanswered for
10 s (`resubscribeAckTimeoutMs`): `nextSubscriptionRetryAt` includes that deadline on the
`retryClockMs` clock, and `retryDueSubscriptions()` at or after it sends the next, one at a
time and in order. Feed every frame to the handler and pull `retryDueSubscriptions()` on that deadline (a retry hint on a
subscription error arms the same one). Shape subscriptions all go out at once. Args that no
longer encode make `resendSubscriptions` throw before anything is sent; a query whose args
stop encoding while it waits its turn is skipped.

`attachSocket(send)` writes the `connect` frame as the socket's first frame, then
rejoins every whisper topic. `connect` carries the `sessionToken` and, when you
pass one, `attachSocket(send, context: {…})`. `detachSocket(code, reason)` takes
the close frame the socket ended with, or nothing when there was none. Pass the
code and reason so the client can tell an expired or refused session apart from
an ordinary drop. It reports the first to `onTokenExpired(listener)`, which
returns a handle that unregisters it, and it reports a refusal once per
`sessionToken`. A refusal is a 4003 close, except the connect deadline's, which
refuses no credential. Set a fresh `sessionToken` in the listener, and the next
`attachSocket` carries it.

Whispers are ephemeral, unacknowledged messages between the members of a topic.
`whisperSubscribe(topic, listener)` joins a topic and returns the handle that
leaves it. `whisper(topic, data)` sends to it and returns `false`, without
queueing, when no socket is attached. `connectRoom(name, listener)` joins the
topic `room:<name>` and returns a handle with `send` and `close`. A denied join
is silent, but both take an optional `onError:` that receives the refusals the
shard does report, as a `LunoraSubscriptionError`: `NOT_IMPLEMENTED` for a topic
its delivery mode cannot serve, and `TOO_MANY_WHISPER_TOPICS` when the socket
has used its 256 whisper authorizations (one per distinct topic joined and per
distinct non-room topic sent to, since a room send is authorized on each message
and takes none; a reconnect resets them), which every joined topic receives.
Joins past the 64-topic membership limit are dropped without an error. A
listener that joins a topic after this socket's `NOT_IMPLEMENTED` refusal of it
is handed that refusal too; `TOO_MANY_WHISPER_TOPICS` reaches only the listeners
registered when it arrives. A listener's `onError` goes when it leaves.

A topic's join waits for a leave of it that is still being written, so a room
opened as the previous one on its topic closes can return before its join goes
out. Until that join is written the room's `send` (and `whisper` on its topic)
returns `false` instead of reaching the shard ahead of the join, which would
drop it. A join that waited like this and then failed reaches the topic's
`onError` callbacks as a `whisperJoinFailed` (`WHISPER_JOIN_FAILED`) error,
unless the socket it was written to has been replaced meanwhile, and the next
listener on the topic writes it again and hears that join's own verdict, not a
refusal the failed one got. A leave whose write throws may still have reached
the shard, so the topic counts as left and the next listener on it writes the
join again. A join whose write throws may have reached the shard too: the call
throws without a handle, and the topic's leave is written once no listener is
left on it; if that leave throws as well, the next frame written on the same
socket writes it again first. On a socket nothing else is written on,
`retryDueSubscriptions()` writes it at a deadline `nextSubscriptionRetryAt`
reports.

A `subscribe` or `shape_subscribe` the shard refuses for sending frames faster
than the socket's budget (`TOO_MANY_FRAMES`, `retryAfterMs` 1000) is re-sent
at that hint by the same `retryDueSubscriptions()` timer: a query cold, a shape
from its checkpoint. At most 5 re-sends in a row (`maxRateLimitRetries`); the
refusal reaches `onError` every time, and the one after the last re-send is only
reported, so the subscription stays down until the socket reconnects. An answer
to the id, an unsubscribe or a reconnect starts the count over.

Reconnect with exponential backoff capped at 30 s, jittered, reset on an `ack`
(the handler returns the frame's type). Each socket open sends the `connect` frame
first, then resubscribes; `setConnected(true)` starts the flush of this shard's queued
writes, which never throws:

```dart
var attempt = 0;
while (!client.closed) {
  int? closeCode;
  String? closeReason;
  Timer? pacer;
  try {
    final socket = await connect(); // your socket library
    if (client.closed) {
      socket.close(); // closed while dialing: never attach a socket to a closed client
      break;
    }
    // attachSocket writes `connect` first, so the server's onConnect hook fires before any subscription.
    final handle = client.attachSocket((frame) => socket.add(jsonEncode(frame)));
    client.resendSubscriptions();
    // Frees a re-subscribe slot nobody answered and serves retry hints; cancelled with this socket
    // run, so it never writes to the next socket. Waking at least every second sees a deadline
    // armed after it went to sleep.
    void pace() {
      final due = client.nextSubscriptionRetryAt;
      final wait = due == null ? 1000 : (due - client.retryClockMs).clamp(0, 1000);
      pacer = Timer(Duration(milliseconds: wait), () {
        try {
          client.retryDueSubscriptions();
        } catch (_) {} // a write to a dying socket: the read loop below sees it end
        pace();
      });
    }
    pace();
    client.setConnected(true);
    await for (final raw in socket) {
      if (client.closed) {
        socket.close(); // the app closed the client: stop reading (also close the socket there, or an idle read never ends)
        break;
      }
      // Dispatch runs application callbacks. A throw there is a bug in the app,
      // not a dead socket, so report it and keep reading.
      try {
        if (handle(raw as String) == 'ack') attempt = 0;
      } catch (error, stack) {
        stderr.writeln('lunora: subscription callback threw: $error\n$stack');
      }
    }
    closeCode = socket.closeCode; // dart:io's WebSocket; a 4001 or 4003 close reports the expired or refused session
    closeReason = socket.closeReason;
  } catch (_) {}
  pacer?.cancel();
  client.setConnected(false);
  client.detachSocket(closeCode, closeReason); // subscriptions made during backoff wait for the next resend
  if (client.closed) break; // the app closed the client: stop, do not back off and dial again
  final ms = min(30000, 1000 * (1 << min(attempt++, 5)));
  await Future<void>.delayed(Duration(milliseconds: ms ~/ 2 + Random().nextInt(ms ~/ 2)));
}
```

The `connect` frame carries the session credential as `token`; a deployment that sets `LUNORA_WS_BEARER` closes a socket whose first frame is not that `connect` with a matching `token` (close code 4003). The session credential never goes in the socket URL; the only `?token=` a client sends is an admin ticket.

A shape poke is applied whole or not at all: a row the codec refuses leaves the
view as it was and reaches the shape's `onError` coded `WIRE_DECODE_FAILED`. A
poke whose `baseCheckpoint` is not the view's checkpoint (or whose epoch forked)
and is not a reset empties the view, calls `onRows([])`, and re-subscribes the
shape cold on the attached socket so the server re-seeds it.

### A live query is a `Stream`

The row that is the reason this port exists. Each listener opens its own
subscription, which starts when it listens and is torn down when it cancels, so
disposing the widget disposes exactly its own subscription and there is no
`dispose()` override to forget — at the price of one server subscription, and one
re-execution per write, for every listener:

```dart
StreamBuilder<Object?>(
  stream: client.watch('messages:list', args: {'channel': 'general'}),
  builder: (context, snapshot) => MessageList(snapshot.data),
);
```

The callback-shaped `client.subscribe(...)` every sibling port has is there too,
for a value whose lifetime is not a widget's. `client.close()` ends every
`watch()` stream still open, so a listener sees `done` rather than waiting on a
client that will never feed it again.

Changing the identity from a set one — `authSubject` or, with no subject,
`authToken` — to a different one or to none retires the previous session: every
subscription resubscribes cold (no `sinceSeq`/`sinceCheckpoint`), and every
shape view is emptied, its `onRows` called with `[]`. A first sign-in and
re-setting the same identity change nothing.

## Optimistic updates and offline writes

Unlike the sibling ports, which add a separate `submit`, the queue is built into
`mutation`: a write issued while disconnected is held and replayed in order on
reconnect, under the same idempotency key the call minted, so a write the server
already committed is not applied twice.

```dart
// Capacity, an app version, and a durable store are all optional; the default is
// an in-memory queue of 1000 writes.
final client = LunoraClient(
  url: 'https://my-app.example.com',
  post: myPoster,
  authSubject: currentUserId,
  offlineQueue: OfflineQueue(maxItems: 500, persistence: myStore, version: 'v2'),
);

await client.hydrate(); // restore what a prior session persisted

await client.mutation(
  'messages:send',
  args: {'channel': 'general', 'text': 'hi'},
  // Patches any number of subscribed queries. The general form — see the warning
  // below for when the per-call `optimistic` shorthand applies instead.
  optimisticUpdate: (store, _) => store.setQuery(
    'messages:list',
    [...(store.getQuery('messages:list', args: listArgs)! as List<Object?>), pending],
    args: listArgs,
  ),
  // Re-checked just before a QUEUED write replays: false drops it instead of
  // replaying a write that can only fail.
  precondition: () => channelStillExists('general'),
);
```

> A per-call `optimistic` patches the query subscribed under the **mutation's
> own** path and args — the shorthand for a counter or a document-by-id, where a
> query and a mutation share both. To patch a differently-named query, which is
> the usual case, use `optimisticUpdate`: its store names its targets.

The overlay drops the moment a frame whose `cursor` reaches the write's echoed
`commitCursor` arrives, so the confirming frame never double-counts it; a failed
write rolls back. A queued write whose args cannot be wire-encoded settles
terminally on the first flush (`OFFLINE_WRITE_UNENCODABLE`) rather than being
retried forever, and every discard — including one the capacity cap evicts out of
a _restored_ queue, which has no caller left to tell — reaches the queue's
`onSettled`.

A restored record stamped with a different `version` than the queue's is purged,
not replayed against a schema it was not written for, and reported through the
`onSettled` callback of `OfflineQueue` once as a rejection with the code
`offlineVersionStale` (`OFFLINE_VERSION_STALE`) and no awaiter: its caller did
not survive the restart, so that report is the only way the app learns the
user's queued edit was dropped. Register the listener before hydrating. A record
that was persisted twice is reported once.

A write that must never sit on disk — a credential, a one-time token — passes
`onlineOnly: true` to `mutation`. It is never queued, persisted or replayed:
where a normal write would be queued, the Future fails at once with a
`LunoraApiException` coded `offlineNotQueued` (`OFFLINE_NOT_QUEUED`), before any
optimistic layer is applied, and its arguments never reach the persistence
adapter. It does not wait for a flush or queue behind pending writes, so it may
land before an older queued write to the same document. A send that fails with no
server reply while the socket is down (a refused connection, a DNS failure, a
timeout) raises the same exception, with the transport error as its `cause`.

How a replay reads the reply is one rule for a lone write and a batch alike: a
coded envelope is the server's verdict whatever its HTTP status (so a coded 5xx
is terminal), and only the transient codes (`SHARD_UNAVAILABLE`, `SHARD_ERROR`, `IDENTITY_UNAVAILABLE`, `DELIVERY_FENCED`,
`TOO_MANY_REQUESTS`) re-queue; a reply with no envelope re-queues,
except a `413`, which splits a batch and settles a lone write
`PAYLOAD_TOO_LARGE`. A refused credential (`UNAUTHORIZED`, `TOKEN_EXPIRED`,
`UNAUTHENTICATED`) HOLDS the write — queued and persisted, not settled — and
setting a fresh token replays it: a token or subject change re-flushes every
connected shard with writes queued, as the reference's `setAuthToken` does,
because a socket that stays up never reconnects to flush them. An envelope whose `data` does not
decode is still that coded error, with the `data` dropped. A write the server
committed whose result does not decode is still committed: its overlay confirms,
and it settles with `WIRE_DECODE_FAILED` (the same code a direct call throws)
instead of a value, never retried — that is decided by where the decode failed,
so a server that itself answers `WIRE_DECODE_FAILED` has refused the write. A
flush that fails unexpectedly part-way puts every write it had not yet settled
back on the queue, and never throws.

**Behaviour change for batch replays of an empty shard key.** An earlier version
of this port sent `"shardKey": ""` on each batch entry whose shard key was
empty, while a write replayed alone went to the default shard. The runtime
routes `""` to a Durable Object literally named `""`, so writes replayed in a
batch by that version landed there. This client now sends no shard key for an
empty one, and reads and writes the default shard. Data already written to the
`""` Durable Object is not migrated.

Every RPC fails with `LunoraApiException` — coded `INTERNAL` when the body is not
a JSON object (an HTML error page, `null`, `[]`) — never with a raw
`FormatException` or cast error.

### Three things this port does differently

Each follows from what this transport is rather than from taste, and
[`sdks/README.md`](../README.md) records them:

- **Connectivity is told, not observed.** The client does not own a socket, so
  `setConnected(true|false)` is how it learns, and the transition to connected is
  what flushes the queue. It sits beside `attachSocket` and `resendSubscriptions`
  in the same reconnect recipe.
- **Persistence is asynchronous.** `LunoraPersistence` is four `Future`-returning
  methods you implement over `shared_preferences`, `sqflite`, Drift or a plain
  file; the sibling ports take a synchronous adapter. `MemoryPersistence` ships
  for tests. With no adapter the queue survives a dropped socket but not a
  restart. A `PersistedMutation`'s `args` are the WIRE form, so an adapter only
  ever has to move JSON — a queued write carrying a `BigInt`, bytes or a date is
  already encoded by the time it reaches you, and decoded again on hydrate.
- **Connectivity is reported per shard.** `setConnected(true, shardKey: …)`
  flushes only that shard's writes, so one shard reconnecting cannot replay
  another's down a connection that cannot reach it. Omit `shardKey` for the
  default shard; `''` and `null` are the same shard everywhere.

A token needs its identity: set `authSubject` before `authToken`. Both throw `StateError` for a token set with no subject, and for clearing the subject while a token is set. A write is stamped with its subject alone, never with a digest of the token, so no credential sits in the queue store.

Set the subject first, then its token:

```dart
client
  ..authSubject = userId // the same id for a refresh, the new user's for a switch
  ..authToken = refreshed;
```

A new token under the same subject is a refresh, and replays the queued writes.
Another subject rejects the previous user's writes unsent. While the new subject
is set and its token is not, the new user's queued writes are HELD (not sent, not
dropped), since the token is still the previous user's. Nobody signed in (no
subject, no token) holds a stamped write as well, rather than rejecting it.
`OfflineQueue(onHeld: ...)` is told the writes each such flush held, so a stalled
queue can be found.

## Wire types

Dart lacks JS's distinct `bigint`/`Map`/`Set`/`Date`, so mark those explicitly;
plain values map to JSON directly:

| Lunora / `v.*`                         | Dart                                                                 |
| -------------------------------------- | -------------------------------------------------------------------- |
| `v.string/number/boolean/object/array` | `String` / `num` / `bool` / `Map<String, Object?>` / `List<Object?>` |
| `v.bigint()`                           | `BigInt`                                                             |
| `v.bytes()`                            | `Uint8List`, or `WireBytes(data, ctor)` for another view             |
| `Date`                                 | `WireDate(epochMs)`                                                  |
| `Map` / `Set`                          | `WireMap(entries)` / `WireSet(items)`                                |
| `URL`                                  | `WireUrl('https://…')`                                               |

`decodeWire` returns these same wrappers so values round-trip exactly.

A number off the wire is a float64, whatever its spelling: `JSON.stringify`
writes a double in [2^53, 1e21) as an integer literal, which `jsonDecode` types
as an `int`, so `decodeWire` turns an `int` past ±(2^53−1) into the `double`
`JSON.parse` would have read. An `int` you construct past that range is still
refused by `encodeWire` — wrap it in a `BigInt`.

### Two things to know about generated models

Dart's quicktype output needed two repairs, both pinned in
`packages/codegen/__tests__/sdk-dart.test.ts` against its real output so a
version bump turns that test red rather than silently restoring the bug:

- An unset optional **list** was sent as `[]` rather than as an absent key.
- An unset optional **map** threw — `Map.from(field!)` is a null-assertion on a
  field quicktype had just declared nullable, so constructing or serialising the
  model died on the first call.

A third repair is the one every port needs: an unset `v.optional()` must reach
the wire as an ABSENT key while a required `v.nullable()` must reach it as a
PRESENT null, and quicktype writes `"x": x` for both. Only the model still knows
which is which, so the emitter guards exactly the optional entries.

## Tests

The suite drives the SDK against the **shared** golden fixtures in
`protocol/fixtures/` — the identical files the TypeScript client is tested
against — and against `protocol/conformance-cases.json`, which lists the cases
every SDK's suite must exercise. The end of `main` is the after-all hook that
fails the run if a required case did not execute.

```bash
cd sdks/dart
dart pub get --offline && dart run test/conformance.dart
```

A plain `main()` rather than a `package:test` suite: `package:test` is not in the
SDK, so depending on it would make this package's `dart pub get` reach pub.dev —
and the transport is defined to have no dependencies at all.
