# Lunora wire protocol

A **language-independent** specification of the Lunora client↔server protocol,
extracted from the reference TypeScript client (`@lunora/client`) and the Worker
runtime (`@lunora/runtime` + `@lunora/do`). It exists so an SDK in **any**
language can talk to a Lunora deployment.

This document is normative. The golden frames under [`fixtures/`](./fixtures) are
the machine-checkable form of it: the TS client is tested against them
(`packages/client/__tests__/protocol-conformance.test.ts`) and every non-TS SDK
targets the same files (see `sdks/README.md`).

- Reference implementation anchors:
    - Worker endpoints / RPC + WS handshake: `packages/runtime/src/create-worker.ts`
    - RPC + WS client: `packages/client/src/lunora-client.ts`
    - Live-subscription state: `packages/client/src/subscription.ts`
    - Value codec: `packages/wire/src/wire-codec.ts`; stable key: `packages/wire/src/wire-key.ts`
    - HTTP-SSE stream framing: `packages/client/src/http-stream.ts`
    - Ephemeral WS admin token (plan 095): `shared/ws-admin-token.ts`

The protocol between `lunora-hostd` on a customer's server and Lunora Cloud is a
separate contract with its own fixtures: [`hostd/README.md`](./hostd/README.md).

## 1. Transport overview

A deployment exposes one Worker origin (e.g. `https://app.example.com`).

| Concern                     | Transport | Endpoint                       |
| --------------------------- | --------- | ------------------------------ |
| query / mutation / action   | HTTP POST | `POST /_lunora/rpc`            |
| batched RPC                 | HTTP POST | `POST /_lunora/rpc-batch`      |
| live subscriptions, shapes  | WebSocket | `GET /_lunora/ws`              |
| HTTP streaming routes (SSE) | HTTP GET  | `<user route>` (SSE body)      |
| health probe                | HTTP GET  | `GET /_lunora/status`          |
| ephemeral WS token          | HTTP POST | `POST /_lunora/admin/ws-token` |

All JSON bodies are UTF-8 `application/json`. Every value that crosses the wire
is first run through the **wire value codec** (§2): pure-JSON values are
byte-identical, and JSON-hostile leaves (bigint, bytes, Date, …) become tagged
tokens.

The WebSocket URL is derived from the origin by swapping the scheme
(`https`→`wss`, `http`→`ws`) and appending `/_lunora/ws`. Query params:
`?shard=<key>` selects a non-default shard (omitted for the default shard);
`?token=<credential>` carries the WS credential (§6).

## 2. The wire value codec (`encodeWire` / `decodeWire`)

The wire is JSON with **no reviver**. To carry values JSON cannot represent, each
such leaf is encoded as a self-delimiting tagged array whose first element is the
sentinel string:

```
TAG = "$lunora.wire$"
```

A JSON array is "tagged" **only** when its first element equals `TAG`. Pure-JSON
values (objects, arrays, strings, finite numbers, booleans, `null`) encode to a
structurally identical tree — a pre-codec peer interops unchanged.

### 2.1 Encoding grammar

| JS / native value                    | Wire form                                                      |
| ------------------------------------ | -------------------------------------------------------------- |
| `null`, boolean, string, finite num  | itself (identity)                                              |
| `bigint`                             | `[TAG, "bigint", "<decimal string>"]`                          |
| `NaN`                                | `[TAG, "nan"]`                                                 |
| `Infinity`                           | `[TAG, "inf"]`                                                 |
| `-Infinity`                          | `[TAG, "-inf"]`                                                |
| `undefined` **in an array position** | `[TAG, "undefined"]`                                           |
| `undefined` as an **object field**   | field is **dropped** (matches `JSON.stringify`)                |
| `Date`                               | `[TAG, "date", <epoch-ms, itself wire-encoded>]`               |
| `URL`                                | `[TAG, "url", "<href>"]`                                       |
| `Map`                                | `[TAG, "map", [[k, v], …]]` (entries recurse, insertion order) |
| `Set`                                | `[TAG, "set", [item, …]]` (insertion order)                    |
| `Uint8Array`                         | `[TAG, "bytes", "<base64>"]`                                   |
| `ArrayBuffer`                        | `[TAG, "bytes", "<base64>", "ArrayBuffer"]`                    |
| other typed array (`Float32Array`…)  | `[TAG, "bytes", "<base64>", "<CtorName>"]`                     |
| `Error`                              | `[TAG, "error", name, message, ownProps {}, cause?]`           |
| array literally starting with `TAG`  | `[TAG, "arr", [<encoded elements>]]` (escape)                  |
| plain object / array                 | recurse                                                        |

Notes that a port MUST honour:

- **base64** is standard (padded) base64, as produced by `btoa` /
  `base64.b64encode`, and it is **canonical**: on decode, a `bytes` payload must
  be exactly the string an encoder would have written for those bytes. That is
  one line in every implementation — decode, re-encode, compare — and nothing
  weaker will do, because the standard-library decoders are each lenient in a
  different direction. Concretely, all of these are refused: a length of 1 or 3
  mod 4 (truncated or unpadded), `=` anywhere but the end, ASCII whitespace
  anywhere, the base64url alphabet, and a non-zero unused low bit in a short
  final quantum. That last one is not leniency but a silent rewrite: `"AQJ="`
  decodes to the two bytes `01 02` and re-encodes as `"AQI="`, so accepting it
  hands the peer back different bytes than it wrote.
- **Date** epoch-ms is routed back through the encoder, so an _invalid_ Date
  (`NaN` time) encodes as `[TAG, "date", [TAG, "nan"]]` and round-trips exactly.
  The epoch is put through ECMAScript **TimeClip** on decode: `NaN` when
  non-finite or past ±8.64e15, otherwise `ToIntegerOrInfinity`. That is _not_
  truncation, and the two differ on exactly one window — an epoch in `(-1, 0]`
  clips to `+0`, where truncation keeps the sign and yields `-0`. One value
  wide, and load-bearing: §3's key spells `-0` as its own token, so a port that
  truncates opens a different subscription than the TS client for the same
  `Date`.
- **URL** hrefs must be **absolute** — an RFC 3986 scheme (an ASCII letter, then
  letters/digits/`+`/`-`/`.`), then `:`, then the rest. The reference builds a
  real `URL` and so refuses more than that; a port is held to the floor, because
  no language's URL parser reproduces WHATWG in the deep end and a
  half-validator would be one more behaviour rather than one fewer. A port
  carries the href through VERBATIM; it does not normalise. A conforming encoder
  therefore puts an already-normalised href on the wire (which is what
  `new URL(href).href` produces), since `"HTTPS://EXAMPLE.COM"` survives a port
  unchanged and comes back from the reference as `"https://example.com/"`.
- **Error** omits `stack` (untrusted-peer redaction). `name` and `message` are
  both **strings** on the wire: type-checked on decode like every other slot —
  neither coerced nor defaulted to `""` — and coerced on ENCODE, because both
  are writable and unchecked in the dynamic ports and an encoder must never emit
  a frame its own decoder refuses. `ownProps` is an object of the error's own enumerable keys
  (e.g. a `LunoraError`'s `code`/`data`). A 6th element carries `cause` when
  present.
- **Depth** is capped at 64 levels (throw beyond). On decode, a `bigint` digit
  string is rejected beyond 1024 digits, and `__proto__` keys are assigned as
  plain data properties (never via the prototype setter). The reference encoder
  refuses the same over-long `bigint` and counts an `Error`'s `ownProps` fields
  at the depth they decode at, so it never emits a frame its decoder rejects.
- **Map entries** are exactly two elements. A shorter or LONGER entry is
  refused — a decoder that reads slots 0 and 1 out of a 3-element entry accepts
  a frame the reference throws on.
- **A `bigint` digit string is canonicalised on decode.** The reference decodes
  to a real `bigint` and re-encodes with `toString()`, so `"007"` re-encodes as
  `"7"` and `"-0"` as `"0"`. A decoder carrying the digits verbatim emits a
  spelling the reference never produces, and keys a subscription differently on
  a value both ends agree about.
- **A `set` de-duplicates.** The reference decodes into a real `Set`, so its
  items collapse under the same SameValueZero rule as map keys below, keeping
  the FIRST occurrence's position: `[TAG, "set", [1, 1, 2]]` re-encodes as
  `[TAG, "set", [1, 2]]`, while two structurally identical `Date` items stay two.
- **Duplicate map keys collapse, last value wins, at the FIRST occurrence's
  position** — the reference decodes into a real `Map`, and `Map.prototype.set`
  on a key already present overwrites in place. It overwrites the VALUE only:
  the key already stored is kept. So
  `[TAG, "map", [["a",1],["b",2],["a",3]]]` decodes to two entries and
  re-encodes as `[["a",3],["b",2]]`. Keys collapse under SameValueZero: the
  scalar kinds (`null`, `undefined`, boolean, number — `NaN` equal to itself —
  string, `bigint`) compare by VALUE, and everything else (`Date`, `URL`, bytes,
  a nested `Map`/`Set`, an object or array) compares by REFERENCE, so two
  structurally identical non-scalar keys stay two entries. Values of different
  kinds never collapse: bytes holding `"a"` are not the string `"a"`, and none
  of `1n`, `"1"` or `true` is the number `1`.
- **A signed zero in a `set` or a map key is stored as `+0`.** `Set.prototype.add`
  and `Map.prototype.set` both normalise `-0` to `+0` on INSERT, not only when
  it collides with a `0` already held — so `[TAG, "set", [-0]]` re-encodes as
  `[TAG, "set", [0]]`, `[TAG, "map", [[-0,1]]]` as `[[0,1]]`, and
  `[[-0,"a"],[0,"b"]]` as `[[0,"b"]]`. A port that only clears the sign when
  comparing keeps a lone `-0`, which §3 keys as its own `-0` token: a different
  subscription than the TS client's for the same args. (A map VALUE or an array
  element keeps its sign; only set members and map keys go through the
  collection.)
- **Error** `ownProps` is neither optional nor nullable: the reference reads it
  with `Object.keys`, which throws on a missing or `null` slot, so a 4-element
  error tag and `[TAG, "error", n, m, null]` are both refused.
- **Typed arrays** must carry a whole number of elements: a payload whose byte
  length is not a multiple of the named view's element size is refused, because
  the reference builds the view with its real constructor and
  `new Float32Array(buffer)` raises a `RangeError` on 3 bytes.
- **Forward-compat**: an unknown tag is decoded as an ordinary array; an unknown
  typed-array ctor name decodes to raw bytes, DROPPING the name — so it
  re-encodes as the 3-element `Uint8Array` form, not as the 4-element form it
  arrived in. (A name it does not recognise carries no element size, so the
  alignment rule above does not apply to it.) An unknown tag is not a fixed
  point: decoded as an ordinary array whose first element is the sentinel, it
  re-encodes through the `"arr"` escape, so `[TAG, "futuretag", 1]` comes back
  as `[TAG, "arr", [TAG, "futuretag", 1]]`. A `bytes` ctor slot holding `null`
  is the absent slot (`?? "Uint8Array"`) and likewise re-encodes 3-element.

### 2.2 Native-type mapping for a non-TS SDK

TypeScript has distinct `bigint` / `number` / `Map` / `Set` / `Date` types; most
languages do not. A port SHOULD provide lightweight wrappers (`WireBigInt`,
`WireDate`, `WireMap`, `WireSet`, `WireUrl`, `WireBytes`, `WireError`,
`Undefined`) so that (a) users can explicitly mark a value as a `bigint`/etc.,
and (b) `decode` produces a value that re-`encode`s to the identical tag —
guaranteeing `encode(decode(x)) == x` (the conformance contract, modulo the two
shapes in §2.3 that are not fixed points of it). Plain ints/floats/dicts/lists
map to JSON numbers/objects/arrays.

A JSON number off the wire is a float64 whatever its spelling. `JSON.stringify`
writes every double in `[2^53, 1e21)` as an INTEGER literal, so a port whose
JSON parser types integer literals as native integers must decode one outside
`±(2^53 − 1)` to the nearest double, as `JSON.parse` does
(`9007199254740993` → `9007199254740992`). Refusing it — the range guard below
applies to integers the caller CONSTRUCTS — made a server value impossible to
re-encode or key. `number-integer-literal-past-exact-range` in
`fixtures/stable-wire-key.json` pins it.

Golden cases: [`fixtures/wire-codec.json`](./fixtures/wire-codec.json).

### 2.3 Conformance fixture schema (`reencoded`, `rejected[]`)

`fixtures/wire-codec.json` carries two fields beyond `cases[].encoded`, and all
eight SDK suites are driven by them. The file's own `$comment` is the
authoritative description; this is the summary.

- **`cases[].reencoded`** — the expected re-encoding, for the shapes that are
  legitimately NOT fixed points of `encode(decode(encoded)) == encoded`. There
  are five: a bare `[TAG]` array, which is escaped on the way back out as
  `[TAG, "arr", [TAG]]`; an object field holding the `undefined` tag, which is
  dropped (matching `JSON.stringify`); a `bytes` tag naming an unknown
  typed-array ctor, which decodes to raw bytes and re-encodes without the name;
  a `map` carrying a duplicate key, which collapses last-wins; and a `date`
  epoch, which comes back TimeClipped rather than verbatim. When a case
  carries `reencoded` the assertion becomes
  `encode(decode(encoded)) == reencoded`. Without it those shapes were
  untestable, so no port was held to them — and four ports decoded the first two
  differently, while all eight kept the ctor name and both duplicate entries.
- **`rejected[]`** — wire values every conforming codec MUST refuse to decode.
  These are data for the same reason the case list is: a rejection each suite
  hard-codes for itself is a rejection only some suites have. The base64 entries
  walk every shape of the canonicity rule above; the `url-href-*` entries walk
  the absolute-href floor; the `error-name-*`/`error-message-*` entries pin the
  two label slots. Each group started as an unpinned leniency that the nine
  implementations resolved several different ways, which is what an unpinned
  leniency always becomes.

Language-native construction checks — a native bigint `7` producing the bigint
tag, an integer past the exact-`float64` range being refused — live in each SDK's
own suite, keyed by [`conformance-cases.json`](./conformance-cases.json),
because native values are not
uniformly JSON-representable.

## 3. Stable subscription key

Subscriptions are de-duplicated by a stable key over `(functionPath, args,
shardKey)`:

```
key = functionPath + "::" + stableWireKey(args) + "::" + (shardKey ?? "")
stableWireKey(v) = stableStringify(encodeWire(v))
```

`stableStringify` is a canonical JSON encoding: **object keys sorted at every
depth** (UTF-16 **code-unit** order), arrays keep order, `null` fields are kept,
and `undefined` object fields are dropped. Two structurally-equal arg records
with different key insertion order collapse to one key.

It is NOT `JSON.stringify` over the encoded tree, and one value separates them:
a **negative zero keys as the bare token `-0`**, distinct from `0`, because
`JSON.stringify` renders both as `"0"` and would collide the two args. A port
whose value model narrows an integral float to an integer drops the sign before
the key is spelled and must keep it here; `negative-zero` in the fixture below
is what catches that. (Every other spelling divergence — `1e+21`, `1e-7`,
non-finite tokens — is `String(v)`'s, which the key follows exactly.)

`String(v)` spells the SHORTEST digit string that reads back as the same double
(ECMA-262 Number::toString), laid out positionally for exponents in `[-6, 21)`.
A port must take those digits from a shortest-round-trip formatter (Python
`repr`, Ruby `Float#to_s`, Dart `double.toString`, Swift `description`, the JDK's
`Double.toString` from JDK 19) and reposition the point itself — never print a
fixed number of places and trim: 20 places spelled three adjacent doubles near
`-6.07e-6` identically, so one subscription received another's frames and
optimistic overlays. The key also spells the DECODED double, so a JSON parser
that is not correctly rounded (Darwin's `JSONSerialization`, `serde_json`
without `float_roundtrip`) splits it just the same. `number-adjacent-double-*`,
`number-positional-shortest-digits` and `number-decode-correctly-rounded` below
pin all three.

Code-unit order, not code-point order: the reference implementation is
`Object.keys(record).sort()`, whose default comparator compares UTF-16 code
units. The two orders disagree for any key that starts with a surrogate — an
emoji key sorts **before** a U+E000..U+FFFF key under code units and **after**
it under code points. A port must therefore not use its language's natural
string ordering if that ordering is by code point (Python `sorted`, Go
`sort.Strings`, Rust `str` `Ord`): re-key on the UTF-16 code units first. The
`key-order-surrogate-vs-pua` golden case below is the one that catches this;
every other ordering case is ASCII, where the two orders agree.

Golden cases: [`fixtures/stable-wire-key.json`](./fixtures/stable-wire-key.json).

## 4. RPC envelope (`POST /_lunora/rpc`)

### 4.1 Request

Headers:

- `content-type: application/json`
- `authorization: Bearer <token>` — when an auth token is set.
- `x-lunora-mutation-id: <id>` — idempotency key for a mutation replay (optional).
- `x-lunora-client-id` / `x-lunora-client-seq` — custom-mutator push path (optional).
- `x-lunora-client-watermark: <n>` — with `x-lunora-client-seq`, the highest
  `lastMutationId` this client has seen the shard confirm (`0` for none). It
  matters only when `n` is above the watermark the shard holds (a row unseen for
  30 days is swept, and another tab sharing the client id may recreate it): a
  `clientSeq` of exactly `n + 1` is then applied as the next push instead of
  halted as `OUT_OF_ORDER` (optional; a batch entry carries it as
  `clientWatermark`).
- `x-d1-bookmark: <bookmark>` — D1 read-your-writes (optional).
- `x-lunora-expect-subject: <base64url(JSON {"subject": "<userId>" | null})>` —
  the user a replayed offline write was queued by (optional; also accepted on
  §4.3's batch request, where it covers every entry). The worker resolves the
  request's identity as usual and, when it is a different user — or `null`
  (anonymous) where a user is named, or the reverse — refuses the request with
  `409` and `{ "error": { "code": "IDENTITY_MISMATCH" } }` before any shard sees
  it. A malformed value is refused with `400 BAD_REQUEST`. The reference client
  sends it only on a replay made under a cookie session, where the credential
  rides implicitly and can change hands (a sign-out, another user's sign-in)
  without the client seeing it; a bearer request states its credential and has
  no need. A client receiving `IDENTITY_MISMATCH` should re-resolve who is signed
  in and settle the write against that answer — it is not a verdict on the write
  itself. When the client has not yet learned who is signed in and the answer
  changes nothing (the endpoint is missing, failing or unreachable, or it says
  nobody is signed in), it keeps the write queued and sends it again after a
  capped backoff rather than at once: the same request would be refused again,
  so an immediate re-send is an unbounded loop. Omitting the header keeps the previous behaviour.

Body:

```json
{ "args": <encodeWire(args)>, "functionPath": "<file>:<fn>", "shardKey": "<key?>" }
```

`shardKey` is omitted when routing to the default shard. `functionPath` is the
`"<file>:<function>"` identifier codegen emits (e.g. `"messages:list"`).

Golden cases: [`fixtures/rpc.json`](./fixtures/rpc.json) → `request`.

### 4.2 Response

Success:

```json
{ "result": <encodeWire(value)>, "commitCursor": <int?>, "lastMutationId": <int?> }
```

The client returns `decodeWire(result)`. `commitCursor` (CDC commit position)
and `lastMutationId` (per-client watermark) are optional echoes.

Failure — the body carries an `error` envelope (HTTP status also non-2xx):

```json
{ "error": { "code": "<CODE>", "message": "<msg>", "data": <encodeWire(data)?>, "hint": <string|string[]?>, "docsUrl": <string?>, "why": <string?>, "committed": <true?> } }
```

The client raises an error carrying `code`, `message`, `decodeWire(data)`, `hint`
(the fix, Markdown), `why` (the cause explanation) and `docsUrl`, each only when the
server sent a value of the right type: a string, or for `hint` a list of strings. A
port without a string-or-list type surfaces a hint list as one string, the lines
joined by a newline. `why` and `hint` are client-visible; the operator-only `internal`
context is never part of the envelope. A subscription's `error` frame (section 5)
carries the same fields, and a port surfaces them on its subscription error too.
`committed: true` means the mutation's writes are durable although the call
failed (a job it scheduled was refused for good after the commit), so the caller
must not run it again. The field is optional: a client that ignores it still reads
a coded, terminal verdict.
A non-2xx response whose JSON body has no `error` envelope is surfaced as an
`INTERNAL` transport error. An `error` slot holding anything but an OBJECT is no
envelope either — a proxy's `{"error": "bad gateway"}` page is the everyday shape
— and takes the same path, rather than being read as one: a client that indexes
it unchecked raises its own language's error past every handler the caller
wrote.

A 2xx body that is not a JSON OBJECT — `null`, `[]`, a bare string or number, an
HTML page — carries neither a result nor an envelope, and is classified by
status the same way (`INTERNAL`, a transport error). `{}` is not one of these: it
is how a function returning nothing is answered. A 2xx whose `result` does not
DECODE is different again: the call ran and, for a mutation, committed, so the
client raises `WIRE_DECODE_FAILED` rather than a transport error, and an offline
replay settles that write committed instead of retrying it (§4.3).

Golden cases: [`fixtures/rpc.json`](./fixtures/rpc.json) → `responseOk`, `responseError`, `responseTransportError`, `unreadableSuccessBody`.

### 4.3 Batched RPC (`POST /_lunora/rpc-batch`)

**Optional.** A client that does not implement it is fully conformant — every
call it carries can be made one at a time over §4.1. It exists for one case: a
client replaying an offline queue on reconnect, where N queued writes would
otherwise cost N round trips.

Request:

```json
{
    "calls": [
        {
            "functionPath": "messages:send",
            "args": <encodeWire(args)>,
            "id": 0,
            "mutationId": "<key?>",
            "clientId": "<id?>",
            "shardKey": "<key?>"
        }
    ]
}
```

`id` is the caller-assigned slot the result comes back in; absent, it defaults to
the array index. `args` MUST be an object (absent → `{}`) — a string, number or
array is rejected at the boundary. `mutationId` is per ENTRY, never a header on
the outer request: a batch is one transport hop, but its entries are dispatched
as independent single calls, so each carries its own idempotency key.

`clientId` is per entry for the same reason, and a client replaying a durable
write MUST send it. The shard namespaces an idempotency row by the caller's
verified user id; an ANONYMOUS caller has none and falls back to this, and with
neither there is no namespace and the row cannot be read back — so the write
re-runs on every retry, which is precisely what the rules below rely on not
happening. Send the id that ISSUED the write, not the one the current session
minted, or a replay after a restart lands in a different namespace and applies
twice. The single-call endpoint carries the same value in the
`x-lunora-client-id` header. Reserved
`__lunora_relation__:` / `__lunora_admin__` paths cannot be batched. A batch is
capped at **500** entries; a longer flush chunks, and the chunks must be sent
sequentially to preserve order. That number is normative and lives in
`protocol/fixtures/offline-optimistic.json` as `offlineQueue.batchReplay.maxEntries`;
the `batch_entry_cap_matches_protocol` conformance case makes every port compare
its own constant against it, because a client still chunking at a superseded cap
takes the coded 400 below — a terminal verdict — and discards durable writes
rather than retrying them.

Response:

```json
{ "results": [{ "id": 0, "body": { "result": <wire>, "commitCursor": <int?> } }] }
```

Each slot's `body` is exactly a §4.2 envelope — `{ result }` or `{ error }` — so
a client classifies a slot the way it classifies a whole single-call response.
Four rules a conforming client MUST follow, because each one is a durable write:

- A slot whose `error.code` is `SHARD_UNAVAILABLE`, `SHARD_ERROR`, `IDENTITY_UNAVAILABLE`,
  `DELIVERY_FENCED`, `TOO_MANY_REQUESTS` is **transient**: the server reached no verdict on that
  entry — it could not reach the shard, its identity resolver threw so it could not tell who
  was calling, a limiter refused to look, or its delivery authorization
  changed before the reply could be released (the write may have committed; a retry under the same
  mutation id replays its stored result, or fails with the terminal `DELIVERY_RECEIPT_FENCED` when
  that result belongs to an older authority epoch) — so it is
  retried rather than reported failed. So is a refused CREDENTIAL —
  `UNAUTHORIZED`, `TOKEN_EXPIRED`, `UNAUTHENTICATED` — which the client HOLDS
  rather than settles: a write queued offline replays with the bearer it held
  when it went offline, often expired by reconnect, and a token refresh is what
  lets it through. A client that flushes on its own when its socket connects
  MUST also flush when a new token is set while connected: a healthy socket does
  not reconnect, so nothing else would replay the held write. The replay reads
  the token current when it is SENT, and still gates each write on who queued
  it, so a new token never carries another user's write. An envelope whose `data` does not decode is still that coded
  error: the `data` is dropped and the code classifies it. And a server that
  answers `WIRE_DECODE_FAILED` refused the write — only a result the CLIENT could
  not decode marks one committed, so a client tells the two apart by where the
  failure arose, never by the code string. Every other coded error is a verdict, and
  terminal. A rate-limited retry SHOULD wait out the hint the server sent, either
  `error.data.retryAfterMs` or the `Retry-After` header — which RFC 9110 defines
  as EITHER delta-seconds or an HTTP-date, so a client that parses only the first
  must treat the second as absent rather than as `NaN`. A transient refusal that
  carried NO hint still needs one: the socket stays open through a 429 or a 503,
  so nothing reconnects to trigger the next flush, and a client MUST fall back to
  a bounded, jittered backoff rather than leave the write parked.
- A slot the server never returned is **retried** — it may or may not have
  committed, and the entry's `mutationId` is what makes that safe. So is a slot
  whose `error` key holds no envelope: a slot carries no HTTP status of its own,
  so there is nothing to classify it by, which leaves the entry in exactly the
  position of one that never came back.
- A body with **no** `results` array is a whole-batch outcome, classified by the
  same rule: a transient code retries the whole chunk, and any other coded
  `{ error }` is a verdict on every entry and terminal. A reply carrying no
  envelope to read at all — a non-JSON body, an edge's HTML page, or an `error`
  slot that is not an object (§4.2) — is classified by HTTP STATUS instead, per
  the paragraph below. This is the sharpest edge the §4.2 rule has: a codeless
  failure here settles every write in the chunk, so reading a proxy's
  `{"error": "bad gateway"}` as an envelope discards durable writes that the
  same reply, classified by its 502, keeps.
- A `413` is a verdict on the REQUEST, not on the writes inside it: a chunk of
  more than one entry MUST be split and retried rather than settled — on ANY
  `413`, with or without an envelope, since an edge refuses an oversized body with
  its own page before the worker can write a coded one. A single entry still
  refused settles with `PAYLOAD_TOO_LARGE`, coded or not. A client
  also holds the request body under the 1 MiB cap up front, splitting before it
  sends — chunking by the 500-entry cap alone refuses a whole chunk of durable
  writes as soon as they average a couple of KiB each.

The same classification governs a **single-call** replay, so a durable write's
fate never depends on how many siblings were queued alongside it. A coded
envelope is classified by its CODE alone, whatever the HTTP status: a coded `500`
is the server's verdict and terminal on both paths, a `503` carrying
`SHARD_UNAVAILABLE` transient on both. Only a reply with no envelope falls back
to its status (below).

The table below names the codes a replay classifies explicitly, so a port does not
have to infer them from the prose above. Any code not listed is a verdict and
terminal, which is the default for every coded error.

| Outcome                             | Codes or condition                                                                                                                                                | Replay behaviour                                                                                                                                                          |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Transient, retry with backoff       | `SHARD_UNAVAILABLE`, `SHARD_ERROR`, `IDENTITY_UNAVAILABLE`, `DELIVERY_FENCED`, `TOO_MANY_REQUESTS`; a `429`/`5xx` with no envelope                                | Keep the write queued; honour `retryAfterMs` / `Retry-After` when present, otherwise a bounded jittered backoff                                                           |
| Hold for a credential               | `UNAUTHORIZED`, `TOKEN_EXPIRED`, `UNAUTHENTICATED`                                                                                                                | Hold until a new token is set, then replay under the current token. Never settle                                                                                          |
| Split and retry                     | `413` on a chunk of more than one entry                                                                                                                           | Split the chunk and resend; do not settle the writes                                                                                                                      |
| Terminal, the write is dropped      | `CONFLICT` (unique-index breach, or an optimistic-concurrency conflict), `WIRE_DECODE_FAILED`, `PAYLOAD_TOO_LARGE` on a single entry, and every other coded error | Settle rejected with the server's code. The write is not retried. Re-running it with different arguments is the application's job, because the client never rewrites args |
| Committed, the result is unreadable | Success whose `result` does not decode                                                                                                                            | Settle committed with the decode error attached. Never retry                                                                                                              |

`CONFLICT` is listed because it is the most common terminal outcome an application
will meet on replay. The server re-runs the handler against current state, so a
duplicate create replays into the same `CONFLICT` it would have raised live. The
handler can avoid this itself with `skipDuplicates` or `upsert`, which is the
documented merge path.

A slot — or a single-call reply — that SUCCEEDED but whose `result` does not
decode is COMMITTED. It settles committed (its optimistic layer confirmed, its
durable record removed) with the decode error attached, and is never retried:
replaying returns the same result. Each slot is decoded on its own, so one such
result never abandons the slots after it, and a client removes a durable record
only after it has decided the slot's outcome.

A response carrying no `{ error }` envelope to classify — a proxy's HTML page, a
captive portal, a truncated body — is classified by its HTTP status, and MUST be:
unclassified, it is neither retried nor discarded, and it parks the head of the
outbox in front of every write behind it. `408`, any `5xx`, and any status outside
400-599 leave the write's fate UNKNOWN (it may have committed at the origin behind
the proxy) and are transient. `429` is transient too, with any `Retry-After` it
carried. Every other `4xx` is a refusal of the REQUEST that resending can only
reproduce, and is terminal for the write: dropping a write the edge refused is the
lesser harm against replaying it forever.

The endpoint is optional for a client, but every SDK here implements it, so it
is held to goldens like the rest: `offlineQueue.batchReplay` in
[`fixtures/offline-optimistic.json`](./fixtures/offline-optimistic.json) carries
the calls, the slot outcomes and the normative entry cap, and
`conformance-cases.json` requires `offline_flush_batches_multiple_writes`,
`offline_flush_batch_splits_on_payload_too_large` and
`batch_entry_cap_matches_protocol`. `sdks/README.md` records the per-port state.

## 5. WebSocket subscription protocol (`GET /_lunora/ws`)

Frames are JSON text. A keepalive is the literal non-JSON string `lunora-ping`
(the server auto-responds `lunora-pong` without waking the DO); non-JSON frames
are ignored by the client parser. So is a frame that parses but is not shaped
like any below — not an object, an `id` that is not a string, a `cursor` that is
not an integer: a client MUST NOT raise out of its frame handler over one (that
ends the read loop and every subscription on the socket), and a non-integer
`cursor` never replaces the tracked one. `malformedFrames` in
[`fixtures/ws-frames.json`](./fixtures/ws-frames.json) pins it.

The server caps a frame it RECEIVES at 1Mi UTF-16 units (`MAX_WS_FRAME_UNITS`),
but nothing but the platform bounds what it SENDS: a large query result or shape
seed is one frame, up to the Workers per-message WebSocket limit of 32 MiB. A
client whose WebSocket library has a smaller default (Python's `websockets`
defaults to 1 MiB and closes with `1009`, on every reconnect) must raise it.

### 5.1 Client → server frames

| `type`                                      | Shape                                                                                      |
| ------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `connect`                                   | `{ type, id: "connect", clientId?, caps?, context?, token? }` — one-shot, first on open    |
| `subscribe`                                 | `{ type, id, query: { functionPath, args, table, sinceSeq?, sinceEpoch?, sinceClaims? } }` |
| `unsubscribe`                               | `{ type, id }`                                                                             |
| `shape_subscribe`                           | `{ type, id, shape: { name, args? }, sinceCheckpoint?, sinceEpoch?, sinceCheckpointSig? }` |
| `shape_unsubscribe`                         | `{ type, id }`                                                                             |
| `stream`                                    | `{ type, id, query: { functionPath, args?, shardKey? }, sinceChunk?, generation? }`        |
| `whisper_subscribe` / `whisper_unsubscribe` | `{ type, topic }`                                                                          |
| `whisper`                                   | `{ type, topic, data? }`                                                                   |

An authenticated socket may send `connect`, `subscribe`, `shape_subscribe` and `stream` frames at a
sustained 50 per second, after a burst of 100 (one bucket per socket, held in memory, so a hibernation
refills it). A frame past that is not processed: the server answers it with an `error` frame carrying
the frame's `id` (`"connect"` for `connect`), `code: "TOO_MANY_FRAMES"` and `error.retryAfterMs` of 1000.
A refused frame changes nothing: no `ack`, no `identity`, no registered subscription or stream. A client
that honours the hint sends the same frame again once it elapses, whatever its type: a refused `subscribe`
or `shape_subscribe` id is re-subscribed as for a failed re-run (§5.2), a refused `stream` is started again
under its id, and a refused `connect` is re-sent on the same socket until the `identity` frame answers it.
`@lunora/client` does this for up to five refusals of one frame in a row and then lets the refusal stand: the
subscriber's `onError` fires once for a refused subscription, a refused `stream` fails with the error
(which keeps its `retryAfterMs`), and a refused `connect` gets no further attempt on that socket. A
subscription waiting for its re-send is not reported and counts as pending, not answered. `unsubscribe` and
`shape_unsubscribe` are never refused. A socket holds at most 32 subscriptions and 8 streams, so a full
re-subscribe stays within the burst.

Only `TOO_MANY_FRAMES` is this refusal. `TOO_MANY_REQUESTS` on a subscription is the app's own limiter
(`@lunora/ratelimit`) answering the query, and a client MUST NOT count it as a refused frame: the subscriber
hears it at once, every time. A refused seed carries no `retryAfterMs`, so it is reported once and nothing is
scheduled; a refresh failure carries one (§5.2), which schedules a re-subscribe that the five-refusal bound does not end.

`subscribe.query.args` is `encodeWire(args)`. `functionPath` selects the query
the server re-executes; `table` addresses the legacy raw-delta fan-out
(`ShardDO.broadcastDelta`), which compares it to `delta.table` verbatim. A subscription
the server serves by re-execution (every `__lunora_admin__:` and flag subscription,
and, on a shard that re-runs queries, every subscription with a `functionPath` whose seed returned
a result, is still in flight, or was refused) never receives a `broadcastDelta` frame. A seed that
deliberately resolves to no result leaves its subscription to `broadcastDelta` until a later
re-run returns one; that re-run sends a full snapshot and ends the broadcasts for good. At any
moment one subscription id is fed by exactly one of the two paths. A client
that has no table name to give sends the function path there — `@lunora/client`
always does, because a function reference carries only its `namespace:fn` id — so
on a generated shard, whose seeds return results, those subscriptions are fed by re-execution
alone. The non-JS SDKs carry `table`
on their frame BUILDERS only (`build_subscribe_frame` / `BuildSubscribeFrame` /
`buildSubscribeFrame`), where it likewise defaults to `functionPath`; no public
`subscribe` in any of the eight takes it, and every one of them passes that
default. So `broadcastDelta` is not addressable from any client in this tree —
only by a consumer that builds the frame itself. **Breaking for legacy table clients:** on a socket that carries a user or claims, a `subscribe`
with no `functionPath` is refused with an `error` frame (`SUBSCRIPTION_FUNCTION_REQUIRED`,
`400`) before anything is stored or sent, because raw table deltas are not claim-scoped and
nothing can reset such a view when the claims change. An anonymous socket (no user, no claims)
keeps accepting table-only subscribes as before. `sinceSeq` /
`sinceEpoch` ride along only on a resume. Subscription ids are conventionally
`sub_<n>`; shape ids `shape_<n>`; stream ids `stream_<n>`.

`whisper_subscribe` and `whisper` are authorized per topic when the app declares
an `onWhisper` authorizer; with none declared the topic's only boundary is the
shard. A denied frame is **dropped silently**, and adding an error frame for a
denial would let a client probe which topics exist. A `whisper_subscribe` to a
**live (non-room) topic** is answered with a `whisper_subscribed` frame (below)
once the shard has made its admit-or-deny decision and written membership, whatever
that decision was, so the answer carries no authorization signal. A denied join
still gets it and then receives nothing. A client that must publish or receive
only after its join took effect waits for that frame.

A **room** topic (one a `defineRoom` handler serves) is never acknowledged. Its
join is answered by its own history frame, and its `onJoin` runs after the
membership write and can take longer than a client's grant timeout, so an ack
there would reveal whether the join was admitted. A client must not wait for an
ack on a room topic.

The shard sends no `whisper_subscribed` on these paths: the socket is closing, so
the join is dropped; a `whisper_subscribe` is refused by the delivery-authorization
guard, which answers with a `NOT_IMPLEMENTED` subscription error instead; or the
frame is malformed (an empty or non-string `topic` is ignored). An authorizer that
throws is a denial, so it still gets the ack. A leave (`whisper_unsubscribe`) is
never acknowledged.

The `identity` frame carries `whisperAck: true` when the shard acknowledges live
joins as described above. A client waits for the ack before it posts a live grant
for a topic only when that flag was advertised on the socket's `identity` frame;
a shard that omits it gets the grant at once, as it did before the ack existed.

`stream.sinceChunk` is the **durable-stream** resume watermark and is unrelated
to `subscribe.query.sinceSeq` (a CDC cursor): it is the highest `chunk.seq` the
client already holds for this run. A run is identified by `(functionPath, args)`,
so re-sending the same start frame with `sinceChunk` re-attaches to the run
already in flight, replays the chunks after that watermark from the server's
transcript, and then continues live. A server that did not declare the procedure
durable ignores `sinceChunk` and emits chunks without `seq`.

`stream.generation` names **which** run the `sinceChunk` watermark belongs to:
it is the run stamp the server put on every durable `chunk` frame, echoed back
verbatim on a resume. Because the run key is shared across a caller's tabs, the
transcript under it can be replaced between disconnect and resume (another tab
asked fresh and started a new run); a `generation` that does not match the
stored run — or a resume whose run row no longer exists — fails with the
existing `STREAM_INTERRUPTED` error instead of splicing the new run's chunks
onto the prefix the client already holds. Omitting `generation` (older clients)
keeps the previous attach behaviour; ephemeral streams ignore the field
entirely, exactly as they ignore `sinceChunk`.

The `connect` frame is sent once per socket open, **before** resubscribing, so
`onConnect`/`onDisconnect` lifecycle hooks fire symmetrically.

`connect.token` is the session credential for a socket opened without an
`Authorization` header (see §6). It is the only way a browser or SDK presents
one: it never goes in the URL. A socket that needs it is refused — `error`
frame with code `UNAUTHENTICATED`, then close `4003` — when `connect` is not its
first frame, or when `token` does not match. The deadline for a missing `connect`
and the pending cap are in §6.

#### 5.1.1 `connect.caps` — capability negotiation

`caps` is an optional array of string tokens naming wire behaviours the client
can handle that older clients cannot. **Omitting it is always safe**, and it is
what an SDK should do until it implements a token: the server then keeps to the
behaviour every client has always understood. A server that does not recognise a
token ignores it, so the field is additive in both directions.

| Token          | The client guarantees                                                                          |
| -------------- | ---------------------------------------------------------------------------------------------- |
| `pageDelta`    | It can merge a `delta` frame's `RowOp` into the `page` array of a paginated query result.      |
| `pageEnvelope` | It takes the fields beside `page` from a delta run's last frame. Needs `pageDelta` as well.    |
| `refreshBatch` | It holds the frames between `batchStart` and `batchEnd` and applies them as one update (§5.5). |

**`pageDelta` in detail.** A paginated read (`.paginate()`) returns
`{ page: [...], isDone, continueCursor }` — an object, not an array. Without this
token the server must re-send that whole object as a `data` snapshot on every
write touching the query's tables, because a client that cannot merge into `page`
does not _ignore_ such a delta — the reference client replaces the entire query
value with the raw delta object. Announcing `pageDelta` lets the server send one
`delta` per changed row instead.

A conforming `pageDelta` client applies a delta to a paginated value by merging
the `RowOp` into `page` **by `_id`**, exactly as it would for a bare array
result, and returning the surrounding fields unchanged. To a client that announced
`pageDelta` alone the server only sends page deltas when every field outside `page`
is byte-identical to the last delivered value, so a moved `continueCursor` or a
flipped `isDone` always arrives as a full `data` snapshot instead.

**`pageEnvelope` in detail.** In a newest-first page every new row moves
`continueCursor`, so under `pageDelta` alone each one re-sends the page. A client
that also announces `pageEnvelope` gets the rows as deltas and the other fields in
`envelope`, an object on the **last** frame of the run (§5.4):

```json
{ "type": "delta", "id": "sub_1", "delta": { … }, "envelope": { "continueCursor": "…", "isDone": false }, "cursor": 9, "epoch": "e1" }
```

`envelope` holds every field of the value except `page`, encoded as a `data` payload
is. It replaces the held ones as a whole: a field it lacks is gone. Apply it with the
run's rows, in one commit. It is absent when no such field changed, and a change to
those fields alone still arrives as a `data` snapshot. A client that holds a bare
array for the subscription when an `envelope` arrives treats the run as unmergeable.
The golden is `pageEnvelopeFrames` in [`fixtures/ws-frames.json`](./fixtures/ws-frames.json).

**`delta.table`.** A **re-execution** row delta's `table` is a real table name only when the
query's read set is exactly one table and nothing else. A query that read several tables, read
none, or depends on every table (the admin wildcard behind Studio's live views, whose result may
depend on any table) gets the placeholder `"__lunora__"` instead (a leading `__` is reserved for
framework tables, so no user table has that name). The server diffs the query's result, whose rows
carry no record of their source table, so it cannot name the table of each row. A
`broadcastDelta` frame (§5.1, legacy raw-delta fan-out) carries the string the server stamped on
the write, which under the default matcher equals the subscription's own registered `table` (the
written table, on the `createShardCtxDb` route); its `row` is the written row as stored, not
filtered by the subscriber's query, row-level security or column masks. A client MUST NOT route,
key or filter by this field: the merge is by `key` / `_id` alone, and `table` only marks the
payload as a row delta (it must be a string).

**Insert placement.** An `insert` op carries no index, so a merging client
decides the position itself: if the new row and its neighbours all carry a
numeric `_creationTime`, insert before the first neighbour that breaks the
list's own direction (ascending → first larger, descending → first smaller);
otherwise append. This rule is normative, and the server depends on it — before
sending any batch containing an `insert` it replays this exact placement and
falls back to a `data` snapshot when the result would not match the order its
query returned. A read ordered by a `.withIndex()` field rather than by
`_creationTime` is the common case where it does not match.

That is what makes the merge exact: apply the frames for one push and a
conforming client holds precisely the value the `data` snapshot would have
carried. An SDK that implements a _different_ placement rule breaks the
guarantee silently — the server will have cleared a batch your merge then
misplaces, and it advances its diff baseline as if you had applied it — so
implement this rule as written, and assert it against the `pageDeltaFrames`
goldens in [`fixtures/ws-frames.json`](./fixtures/ws-frames.json).

Those cases live under their own key rather than in `serverFrames` because they
**merge** into a cached `baseWire` instead of replacing it, and an SDK that has
not implemented `pageDelta` must keep applying `serverFrames` by replacement.
Run `pageDeltaFrames` only once you announce the token.

### 5.2 Server → client frames

| `type`               | Shape                                                                                              | Effect                                                                                                                                                                                                                                                             |
| -------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ack`                | `{ type, id }`                                                                                     | subscription acknowledged                                                                                                                                                                                                                                          |
| `data`               | `{ type, id, data: <wire>, cursor?, epoch?, lastMutationId? }`                                     | deliver `decodeWire(data)` as the new value                                                                                                                                                                                                                        |
| `delta`              | `{ type, id, delta: <wire>, cursor?, epoch?, lastMutationId?, more? }`                             | merge delta into server base; the LAST frame of a run carries the cursor                                                                                                                                                                                           |
| `resume`             | `{ type, id, cursor?, epoch?, lastMutationId? }`                                                   | nothing changed; keep value, advance cursor                                                                                                                                                                                                                        |
| `settled`            | `{ type, id, cursor?, epoch?, lastMutationId? }`                                                   | write touched tables, byte-identical result; advance only                                                                                                                                                                                                          |
| `error`              | `{ type, id?, error: { code?, message?, data?, hint?, why?, docsUrl?, retryAfterMs? }, message? }` | subscription/stream-scoped error (`4001`/`TOKEN_EXPIRED` = token expired); `data` is the error's `encodeWire` data, sent on a subscription error only when it is at most 4096 bytes of JSON; a client that does not read it ignores the field                      |
| `complete`           | `{ type, id }`                                                                                     | subscription/stream closed server-side                                                                                                                                                                                                                             |
| `chunk`              | `{ type, id, data: <wire>, seq?, generation? }`                                                    | one streaming-query chunk (`seq` + run `generation` on a durable run only)                                                                                                                                                                                         |
| `whisper`            | `{ type, topic, data: <wire>, from? }`                                                             | ephemeral relay                                                                                                                                                                                                                                                    |
| `live`               | `{ type, stream, topic, data: <wire> }`                                                            | a server live publish to a WebSocket member granted the stream (server-only; a client `live` frame is refused)                                                                                                                                                     |
| `live_revoked`       | `{ type, stream, topic, subscriptionIds, reason? }`                                                | the server ended the live grants named by `subscriptionIds` for `stream` and `topic` (`ctx.live.revoke`); server-only and additive, an unknown frame is a no-op and the next reconnect re-asks `onSubscribe`                                                       |
| `identity`           | `{ type, connectionId, subject: <string \| null>, whisperAck?, revalidateMs?, claims? }`           | the user this socket is authenticated as (`null` = anonymous); `connectionId` names the socket for live control; `whisperAck` advertises the live-join ack; `revalidateMs` is the re-auth window (§6.1); `claims` fingerprints the socket's verified claims (§6.1) |
| `whisper_subscribed` | `{ type, topic }`                                                                                  | a live (non-room) `whisper_subscribe` was processed, admitted or not (server-only; additive, an unknown frame is a no-op)                                                                                                                                          |

The server sets `error.retryAfterMs` (milliseconds) on a live subscription's refresh-failure
frame and on the answer to a failed retry. A client that ignores it sees the same frames as before.
A client that honours it re-subscribes that id once, at the hint; a newer hint replaces the
pending re-subscribe. Any `data` (other than a stale seed older than the held cursor), `ack`,
`resume` or `settled` frame for the id, an `error` frame for the id without `retryAfterMs` (the
server sends one when it has ended the subscription), an unsubscribe, a disconnect or closing the
client cancels it. The server treats a same-args re-subscribe of a registered subscription as a
retry: a re-run that fails again keeps the subscription registered and is answered with the next
hint in the sequence 1 s, 1 s, 2 s, 4 s, … capped at 60 s. The streak lives in memory, so after
the Durable Object hibernates the sequence restarts at 1 s rather than ending.

`identity` is sent in reply to every `connect` frame (§5.1), including a re-sent
one, and only after the socket has passed the §6 gate. `subject` is the resolved
user id the socket was upgraded under, or `null` for an anonymous socket — never
absent. It exists for a client whose credential it cannot see: under a browser
cookie session nothing on the client changes when the user signs out or someone
else signs in, and a socket keeps the identity it was upgraded with for its whole
life. The reference client adopts it as its identity when it holds no credential
at all (no `connect.token`, no ticket, no bearer), and retires every live query on
a change between two known identities. A client
that states its own credential — every `sdks/*` port — MAY ignore the frame, and
all eight do: an unknown `type` is already a no-op in each of them.

A `complete` naming a live SUBSCRIPTION is a cancellation, NOT a de-registration:
a client MUST report it to that subscription's error listener (the reference and
all eight `sdks/*` ports use the code `SUBSCRIPTION_CANCELLED`) and MUST KEEP the
registration, so the next reconnect resubscribes it under §5.1's resume rules.
Dropping the state instead takes it out of the set the resubscribe loop walks,
which freezes the query for the life of the process across every future
reconnect — and reports nothing, because the listener was dropped with it. Today
only `stream_*` ids receive this frame, so the two id spaces do not overlap and a
stream's own completion is unaffected; the rule is what makes a
user-subclassed shard, or a future server that sends it for a `sub_*` id, safe.
`serverFrames`'s `complete` case in
[`fixtures/ws-frames.json`](./fixtures/ws-frames.json) pins both halves.

### 5.3 Shape poke protocol (partial replication)

A poke is an atomically-applied batch of shape diffs:

1. `{ type: "pokeStart", pokeId, baseCheckpoint?, epoch? }`
2. zero+ `{ type: "pokePart", pokeId, shapeId, rowsPatch: RowOp[], lastMutationId?, baseCheckpoint?, checkpointSig?, reset? }`
3. `{ type: "pokeEnd", pokeId, checkpoint?, epoch? }`

A `RowOp` is `{ op: "insert"|"update"|"delete", key, table, value? }`. The client
**buffers** every part per `pokeId` and applies them in one transaction at
`pokeEnd`: `insert`/`update` set `key → decodeWire(value)` in the shape's keyed
view; `delete` removes `key` (a value-less upsert is a membership-only no-op).
The view's checkpoint advances to `pokeEnd.checkpoint`. A socket that drops
mid-poke discards the buffer and re-seeds on reconnect (no torn view). A shape
whose parts carry a row `decodeWire` refuses is refused WHOLE for that poke:
every row is decoded before the view is touched, and on a failure the view, its
checkpoint and its epoch stay as they were and the shape's error listeners are
told (`WIRE_DECODE_FAILED`) — applying the decodable rest would advance the
resume position past a row the view never held. Other shapes in the poke still
apply. The refused rows come back through the NEXT poke: the server stamps its
`baseCheckpoint` with the checkpoint it believes it delivered, which no longer
matches the view's, so the base check below re-seeds the shape
(`undecodableRowPokeSequence` then `gapPokeSequence` in
`fixtures/ws-frames.json`). An `epoch` mismatch or a `baseCheckpoint` gap forces
a full re-seed.

A buffer is released at `pokeEnd`, and a poke abandoned mid-flight never sends
one — so a client MUST bound its pending buffers and evict oldest-first, rather
than let them accumulate for its lifetime. This is not only a leak: `pokeId`
resets when the DO is evicted, so a stale buffer can be reached by a LATER
poke's `pokeEnd` and apply rows the client should never have seen.

**`pokeId` is unique per shard socket, not per client.** It comes from a per-DO
counter that also resets when the DO is evicted, so a client holding one socket
per shard MUST key its poke buffers by `(connection, pokeId)`. Keying by `pokeId`
alone merges two shards' concurrent `poke-1` frames into one buffer: one shape
applies the other's epoch and the other's parts find no buffer at all.

A client that holds a SINGLE socket satisfies this by construction — its buffer
map is already per-connection, and the frames carry no shard identity for it to
key on anyway. The requirement binds only a client that multiplexes several
shard sockets, and such a client must model the connection throughout (its
subscription registry and resend path too), not just in the buffer map. All
eight non-JS SDKs are single-socket today; see `sdks/README.md`.

**`pokePart.reset: true`** means `rowsPatch` is the shape's COMPLETE membership,
not a diff. The client MUST drop its current view for that `shapeId` before
applying the ops. A seed is inserts-only, so merging it leaves any row that left
the shape while the client was disconnected on screen permanently. `reset` is
never inferred from a missing `baseCheckpoint` — the live poke paths legitimately
carry no base. It is set on the full-membership branch of an op-log shape seed
(the client's `sinceSeq` fell outside CDC retention, or it sent none) and on every
`.global()` shape seed, which always re-seeds in full.

**`pokePart.baseCheckpoint`** is the checkpoint THAT SHAPE's view must be at for
the part to splice on cleanly, and takes precedence over `pokeStart.baseCheckpoint`
(a single-part fallback). It is per shape because each shape on a socket has its
own delivered-through cursor. Absent means the sender cannot name a base and the
gap check is disarmed for that part.

On a mismatch with the view's checkpoint — or an `epoch` that differs from the
view's — a part that is not a `reset` makes the client drop the shape's view,
clear its checkpoint and epoch, tell its listeners `[]`, skip the ops and send a
COLD `shape_subscribe` (no `sinceCheckpoint`/`sinceEpoch`/`sinceCheckpointSig`) so the server re-seeds
it. A view with no checkpoint yet has nothing to diverge from. The reference and
all eight `sdks/*` ports implement it; before they did, a poke dropped on the
cross-DO owner→relay POST — or refused for an undecodable row — was spliced over
by the next one, losing its rows for good. `gapPokeSequence` and its
counterweight `contiguousPokeSequence` pin both directions.

### 5.4 Delta runs and the resume cursor

One value change can go out as a RUN of `delta` frames (one per changed row).
Unlike a poke the run has no start/end envelope, so `cursor`/`epoch` ride only
the **last** frame of the run, and a client MUST NOT advance its resume position on
a frame that omits them. Every frame of a run except the last carries
`more: true`; a client SHOULD hold those frames and commit the run once its last
frame (which carries no `more`) arrives. A client that applies each frame as it
arrives still converges, but subscribers see every intermediate state. A delta
without `more` is a whole change on its own, which is how the legacy
`broadcastDelta` fan-out is delivered, and is applied on arrival.
`lastMutationId` is the opposite and rides every frame (it is idempotent and
monotonic on the read side).

Without that split, a socket dying mid-run left the client having ACKed a
checkpoint whose remaining rows it never received: its next `sinceSeq` resolved
as "already current" and the half-applied list was never re-snapshotted.

A `settled` that arrives while a run is held, and a `delta` frame the decoder refuses,
whether or not it is part of a run, discard the held frames and freeze the subscription,
as a row change that cannot merge does. The settled cursor is past rows the client never
applied, and a refused frame's rows never reached the base. A later valid `delta` would
commit against a base missing them and advance the cursor past them, so a reconnect
would never replay them. While frozen, `delta`, `resume` and `settled` frames are
ignored until a `data` frame or a resubscribe clears the freeze. A refused frame
reports `WIRE_DECODE_FAILED` once; a mid-run `settled` reports nothing. A
resubscribe after the freeze replays the run from before it.

A single-frame run is its own last frame and carries the cursor as before; so
does the `data` snapshot.

Golden cases: [`fixtures/ws-frames.json`](./fixtures/ws-frames.json).

### 5.5 Refresh batches (`refreshBatch`)

One write can change several live queries on one socket — a count and the list
it counts. Sent one frame at a time, a client renders the first before the
second arrives, and for that moment its views disagree. A socket that announced
`refreshBatch` (§5.1.1) and holds more than one subscription receives the frames
one write produces for it between two markers:

| `type`       | Shape      | Effect                                                                          |
| ------------ | ---------- | ------------------------------------------------------------------------------- |
| `batchStart` | `{ type }` | start holding `data`, `delta`, `settled`, `resume` and any `error` with an `id` |
| `batchEnd`   | `{ type }` | apply every held frame in arrival order, then notify each changed query once    |

Every other frame (pokes, whispers, stream chunks, `identity`, an `error` with
no `id`) is handled as it arrives. A frame another path sends while a bracket is
open — a fresh subscription's seed — is held with the rest. The server opens a
bracket only when the visit sends a frame, never nests one, and always closes
it; a socket that closes mid-bracket drops what it held (nothing was applied, so
the reconnect resumes from the cursor before the batch). Each held frame keeps
its own `cursor`, so §5.4's rules apply inside a batch unchanged.

A client that does not announce the token never sees either marker, and a
client that ignores unknown types applies the frames unbracketed — which is
what every `sdks/*` port does today.

## 6. WebSocket credentials and the upgrade gate

- **HTTP RPC** auth is the `authorization: Bearer <token>` header.
- **WebSocket** credentials stay out of URLs. There are three channels:
    1. **`Authorization: Bearer <LUNORA_WS_BEARER>` on the upgrade.** For clients
       that can set headers. A match admits the socket authenticated.
    2. **`connect.token`** (the session credential; browsers and every SDK). The
       upgrade is accepted without a credential and the socket stays
       unauthenticated until its first frame. That frame must be `connect` with a
       `token` equal to `LUNORA_WS_BEARER`. A token that does not match, or any
       other first frame, gets an `error` frame (`code: "UNAUTHENTICATED"`) and a
       close with code `4003`. The check runs before `identity` is sent and before
       `onConnect` fires. With `LUNORA_WS_BEARER` unset the token is ignored and
       every socket is authenticated as before. A socket still awaiting `connect`
       10 seconds after its upgrade is closed with `4003` (`connect deadline`) when
       the shard next admits an unauthenticated upgrade. A shard holds at most 1024
       such sockets; past that, an unauthenticated upgrade gets `503`. That is
       transient: retry with backoff.
    3. **`?token=<ticket>`**, the only credential that may appear in a URL. A ticket
       is an ephemeral admin sub-token minted by `POST /_lunora/admin/ws-token`
       (authenticated by the master admin token in the `Authorization` **header**):
       `{ token, expiresAtMs }`, where

        ```
        token = "v1." + expEpochMs + "." + base64url(HMAC_SHA256(key = LUNORA_ADMIN_TOKEN, msg = "v1." + expEpochMs))
        ```

        Default TTL 60s. Verification is stateless (worker and DO both hold the
        master token in `env`); rotating the master token invalidates all
        outstanding tickets. A lapsed ticket grants nothing: the socket is admitted
        unauthenticated, like any other socket without a credential.

A raw `LUNORA_WS_BEARER` or `LUNORA_ADMIN_TOKEN` in `?token=` is refused with
`403` at upgrade. The query string is where it leaks (access logs, history,
`Referer`), so a client that still sends one fails at once instead of working
quietly.

Admin subscriptions (`__lunora_admin__:*`) are granted only at upgrade: by the
master token in the `Authorization` header or by a valid ticket. A
`connect.token` never grants admin, so a studio socket uses a ticket.

A `defineWebSocket` route socket has no `connect` frame, so it cannot present
`connect.token`. Under `LUNORA_WS_BEARER` it is admitted only with the
`Authorization` header or an admin ticket; a route that a browser reaches with
the session credential alone is refused (`403`).

### 6.1 User identity on the upgrade

The channels above admit the **socket**. The **user** a socket acts as comes from
the worker's `resolveIdentity` on the upgrade request. A past `exp` closes the
socket with `4001` unless a same-user refresh moves the expiry (below). An
authenticated subscription socket is also held to a **revalidation window**
(60 s): it must be re-authenticated through the route below within that window,
or the shard closes it with `4005` (`identity_stale`). Without the window, a revoked
session or a changed tenant claim would keep receiving on a socket that was
already open. The `identity` frame announces the window as `revalidateMs`. It is
absent for an anonymous socket and for a `defineWebSocket` route socket, and
neither is held to a window. `4005` is an ordinary reconnect, not a
token expiry: a client MUST NOT report it as one. A client that never
re-authenticates stays correct and reconnects once per window, re-resolving its
identity on the upgrade. A browser sends its session
cookie automatically. A client whose session is a bearer (an external IdP's JWT,
or a cross-origin API) presents it in one of two ways:

- **`Authorization: Bearer <session token>`**, for clients that can set headers
  on an upgrade (React Native, server SDKs).
- **`Sec-WebSocket-Protocol: lunora, lunora.bearer.<base64url(token)>`**, for
  browsers. The token is UTF-8, base64url-encoded without padding. The worker
  passes it to `resolveIdentity` as `Authorization: Bearer <token>` (a real
  `Authorization` header wins), forwards only `lunora` to the shard, and answers
  the handshake selecting `lunora`. A client that offers `lunora` MUST accept
  `lunora` as the selected subprotocol.

This bearer is a user credential only. It never satisfies the `LUNORA_WS_BEARER`
or admin checks above, which read the forwarded upgrade and the `connect` frame.

**Refreshing the credential on an open socket.** A socket's frames reach only
its shard, which cannot run `resolveIdentity`, so a refreshed bearer does not go
on the socket. The client posts it to the worker instead:

```
POST /_lunora/ws/reauth?shard=<key>
Authorization: Bearer <refreshed token>
{ "connectionId": "<from the socket's identity frame>" }
```

The worker resolves the credential as it would an upgrade — a lapsed one is
`401 TOKEN_EXPIRED`, none at all `401 UNAUTHENTICATED` — and forwards only the
server-minted identity to the shard. The shard moves the socket's expiry and
restarts its revalidation window when the socket belongs to the same user and
every claim except `exp`, `expiresAtMs`, `iat`, `nbf` and `jti` is unchanged, and
answers `200 { ok: true }`. Nothing is re-sent on the socket. It refuses an unknown or another
user's socket (`404`), and a credential older than the one the socket holds or,
for a socket that has an expiry, one without any (`409 STALE_CREDENTIAL`). Those
refusals leave the socket as it was, still closing at its old expiry or window.
Changed claims (`409 IDENTITY_CHANGED`) also close the socket at once with `4005` and the
reason `identity_changed`: the identity it was delivering under no longer holds. The close can
reach the client before the `409`, so a client MUST treat that close reason as `IDENTITY_CHANGED`
too (a socket it already retired for it needs nothing more). A client counts only the
`{ ok: true }` body as success. On any refusal it SHOULD reconnect the socket
under the current credential, which re-seeds as any upgrade does. After
`IDENTITY_CHANGED` the reconnect MUST be cold (no `sinceSeq`, shape views
emptied): the rows held were resolved under the old claims, and a resumed diff
would not remove the ones the new claims cannot see. A server
without the route answers `404`, so the same fallback covers it.

**Admin sockets.** A socket admitted with an admin credential (the master bearer, or the
short-lived `?token=` ticket) that also carries a user is re-authenticated with the admin
credential as well: the client puts a freshly minted ticket in `?token=` on
`POST /_lunora/ws/reauth`, as its upgrade did. The worker checks it exactly as the upgrade
does (a constant-time verify against the current admin token) and exempts it from the
per-shard user gate, so a user the gate would refuse does not make the socket reconnect each
half window. The shard keeps such a socket only when it was admitted by the admin token that
is current now AND the worker verified an admin credential on this request; otherwise (a
rotated or missing credential) it closes the socket with `4005` (`identity_stale`,
`409 IDENTITY_STALE`). If the user is gone or its claims changed it closes with
`identity_changed`, so the client reconnects holding only what the admin credential grants.
A client that does not present the credential on re-auth loses an admin socket that carries a
user at its first window; a socket with no user is never held to a window. This is a
protocol change for admin clients that re-auth (the reference client and Studio do).

**Claims fingerprint route.** A cross-tab follower tab has no socket and so no `identity` frame of
its own. `POST /_lunora/claims` (no body needed) answers a caller, resolved with the same
credential check as `POST /_lunora/ws/reauth` (a missing or lapsed credential is `401`), with
`{ "claims": "<fingerprint>" }` and nothing else: the fingerprint of the caller's own verified
claims, from the same function and the same forwarded identity the shard uses for a socket's
`identity` frame, so the two agree. A follower reads it on a credential change and drops leader
data (and cached values) stamped with other `claims`; until it knows its own it shows nothing
a leader stamped with `claims`. A frame without `claims`, and a tab with no credential, behave
as before. The route is an HTTP route of the worker, not a `ctx.*` surface or a binding, so it
has no entry in `PlatformCapabilities`, like the re-auth route. The non-JS SDKs have no
leader/follower model and do not call it.

**Resuming a shape from a signed checkpoint.** A `shape_subscribe` that resumes names `sinceCheckpoint`, and
the server answers it with the membership diff since that cursor. A cursor the client chose would let it ask
about any retained part of the log and learn which rows were once in its scope and have left, so the server
signs every checkpoint it sends. Each `pokePart` carries `checkpointSig`: a MAC over the checkpoint the poke
ends at (`pokeEnd.checkpoint`), the poke's `epoch`, the claims of the socket it went to, and the shape (its
name, args, table and the predicate they resolved to under that socket's identity). A client treats it as an
opaque string: it stores the part's `checkpointSig` beside the `checkpoint` it commits at `pokeEnd`, replaces
it at every commit (a poke that carries none leaves none: a signature vouches for one checkpoint only), drops
it wherever it drops the checkpoint, and echoes it unchanged as `shape_subscribe.sinceCheckpointSig` together
with `sinceCheckpoint` and `sinceEpoch`. The server resumes only when the signature verifies for that
checkpoint and epoch, this socket's claims and this shape. A checkpoint with no signature, a forged or altered
one, one signed for another subscriber, another shape or another epoch, and one signed by a different secret,
is answered with the full membership flagged `reset: true`, as for a first subscribe, and never names a row the
subscriber does not hold. A server with no key to sign with (a fan-out relay on a deployment without
`LUNORA_RELAY_SECRET`) sends no `checkpointSig`, and its clients reconnect with a full seed. A signature
survives the socket closing: it is the server's proof, so nothing the server held for that connection has to
outlive it. There is no `sinceClaims` on a shape subscribe: the signature already binds the claims.

**Resuming a query under the claims a cursor was read under.** A socket can close with `4005`
because its window lapsed while the client was away, and the claims it holds can change in
that gap, so a cursor read before it may describe rows the new claims cannot see. The
`identity` frame therefore carries `claims`, an opaque fingerprint of the socket's verified
claims (the user id and every claim except `exp`, `expiresAtMs`, `iat`, `nbf` and `jti`; the
claims themselves are never sent). A client stores it beside every value and cursor it
commits, and puts it on `subscribe.query.sinceClaims` when it resumes from that cursor with
`sinceSeq`. The shard fingerprints the socket's claims as they are now and resumes only when the
two are equal. When they differ, or when `sinceClaims` is absent (an older client), it drops
`sinceSeq`/`sinceEpoch` and answers with a full snapshot, so the client holds
nothing resolved under the old claims once that snapshot lands. A client that was never told a
fingerprint (an older shard) sends none, and every resume is then cold on a shard that
enforces this; that is the safe direction. The client never computes a fingerprint.

`connectionId` is opaque to a client: a server MAY put routing in it. The Cloudflare shard does so for
a socket held by a fan-out relay, prefixing the id with `r<index>.` so the owner sends that socket's
re-auth to the one relay named, not to every relay. A re-auth whose holding relay does not answer is
refused (`404`) and the socket lapses at its window with `4005`; an id with no prefix, or one naming a
relay the owner has not attached, is asked of every relay. The relay tier is a Durable Object
mechanism: other targets have no relay, so their ids stay bare and nothing about it is advertised in
`PlatformCapabilities`.

A cookie session re-authenticates the same way, with no `Authorization` header:
the request carries the cookie. The reference client re-authenticates each socket
at half its `revalidateMs`, presenting the credential its upgrade presented.

A client SHOULD accept an **async token provider** (`() -> token`) for both
credentials, resolved fresh on every (re)connect. The TS contract is
`WsTokenProvider` (`packages/client/src/types.ts`): `wsToken` takes the session
credential, which is sent in `connect`, and `wsTicket` takes the ticket, which
goes in `?token=`. A provider re-mints the ticket on every reconnect, so a lapsed
ticket is replaced on the next attempt.

**Ceiling:** while `LUNORA_WS_BEARER` is set, an unauthenticated socket is
accepted and held until its first frame. An attacker can open such sockets
without sending a credential. Gate them at the edge if this matters.

## 7. HTTP streaming routes (SSE)

`httpRoute.<verb>(path).stream()` routes stream Server-Sent Events: one
`data: <json>\n\n` frame per chunk, a terminal `event: complete` frame, and an
`event: error` frame carrying `{ code, message }` (plus `hint`, `why` and `docsUrl` when the error is
not redacted) on throw. Frames are separated
by `\n\n`; multiple `data:` lines join with `\n`; one optional space after the
field colon is stripped. See `packages/client/src/http-stream.ts`.

## 8. Conformance

An SDK is protocol-conformant when it passes, against the shared fixtures:

1. `encode(decode(encoded)) == encoded` for every `wire-codec.json` case — or
   `== reencoded` for the cases that carry it — and every `rejected[]` entry
   fails to decode (§2.3).
2. `stableWireKey` matches every `stable-wire-key.json` case.
3. RPC request bodies and response parsing match `rpc.json`.
4. Client WS frame builders and the server-frame consumer match `ws-frames.json`,
   including the poke sequence materialising `shape.expectedRows`.

The TS reference test is `packages/client/__tests__/protocol-conformance.test.ts`.
Every SDK under `sdks/` runs the same fixtures — see `sdks/README.md` for the
per-language suites and the capability table.
