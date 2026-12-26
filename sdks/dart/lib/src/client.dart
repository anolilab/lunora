/// The Lunora RPC + WebSocket client, ported from `packages/client`.
///
/// HTTP and sockets are INJECTED rather than owned, as in every sibling port:
/// the conformance suite runs with no network, and a consumer keeps its own
/// package (`http`, `dio`, `web_socket_channel`, `dart:io`), timeouts and retry
/// policy rather than inheriting ours. It is also what makes this transport
/// dependency-free and therefore usable on every Flutter target — mobile,
/// desktop and web — with no FFI and no conditional imports.
///
/// ## Concurrency
///
/// The sibling ports hold a lock over the subscription registry, the shape views
/// and the id counters, because a socket read loop and application code run on
/// different OS threads there. This one holds none, and needs none for THAT
/// state: Dart isolates share no mutable memory, so the socket read loop and the
/// code that calls [subscribe] are the same isolate's event loop, and every
/// method touching the registry is synchronous end to end — no `await` between
/// reading [_nextId] and writing it, so no interleaving point for a second event
/// to land in.
///
/// The offline queue is a different matter, and the guards that look redundant
/// are not. Replaying awaits the network, so a caller CAN run between two of its
/// steps: [flushOfflineQueue] is single-flight via `_flushing` and coalesces a
/// reconnect that arrives mid-flush into `_flushAgain`, and every place that
/// touches shared state after an `await` re-checks `_closed` — because a flush
/// has already DRAINED the queue, so `close()` cannot see those writes and they
/// have to be settled where they are.
///
/// Reaching this client from another isolate is not supported; give each isolate
/// its own, as one would with any Dart object.
library;

import 'dart:async';
import 'dart:collection';
import 'dart:convert';

import 'delta_merge.dart';
import 'errors.dart';
import 'key.dart';
import 'offline_queue.dart';
import 'optimistic.dart';
import 'replay.dart';
import 'transport.dart';
import 'shapes.dart';
import 'wire.dart';

/// Which RPC method a call dispatches to. Generated code emits these cases
/// rather than raw strings, so a typo in a target template is a compile error
/// instead of a read silently sent over the write path.
enum LunoraVerb { query, mutation, action }

/// Receives a subscription's value on every push.
typedef LunoraDataCallback = void Function(Object? value);

/// Applies one frame read from the socket [LunoraClient.attachSocket] returned it for, as
/// [LunoraClient.handleFrame] does, and ignores it once that socket is detached or replaced.
typedef LunoraFrameHandler = String? Function(String raw);

/// How many re-sent `subscribe` frames a reconnect keeps unanswered at once before it waits for a
/// reply. Each one runs its query server-side to build a snapshot, and most land on the one
/// default-shard Durable Object, so an unpaced burst can knock it over (`RESUBSCRIBE_CONCURRENCY` in
/// `packages/client/src/client-tuning.ts`, issue #796).
const int resubscribeConcurrency = 3;

/// How long, in milliseconds on [LunoraClient.retryClockMs], an unanswered re-subscribe holds its
/// slot before the next one goes out without it. A slot no reply ever frees would stop every queued
/// re-subscribe until the next reconnect, which is worse than the burst the pacing avoids.
const int resubscribeAckTimeoutMs = 10000;

class _Subscription implements OptimisticTarget {
  _Subscription(this.functionPath, this.args, this.onData, this.onError) : argsKey = lunoraSubscriptionKey(functionPath, args);

  final String functionPath;
  final Object? args;

  /// The `(functionPath, args)` key this subscription is matched by when a
  /// mutation's optimistic update looks for the queries to patch. Computed once
  /// here rather than per mutation, so a write does not re-serialise every
  /// subscription's args to find its targets.
  final String argsKey;

  final LunoraDataCallback? onData;
  final LunoraErrorCallback? onError;

  /// The resume watermark, kept as the raw wire value because that is what goes
  /// straight back out as `sinceSeq`.
  Object? cursor;
  Object? epoch;

  @override
  Object? serverBase;

  /// Whether [serverBase] has been set by a frame. A null base is a real value
  /// (a query may return null), so this cannot be read off the value itself.
  bool hasServerBase = false;

  /// Set when a row change could not be merged and so was dropped. While set,
  /// `delta` frames are ignored so a later frame's cursor cannot move the resume
  /// position past the dropped change. A `data` frame or a resend clears it.
  bool poisoned = false;

  /// Set when a failed replay leaves [serverBase] and [cursor] past a dropped change: the next replay
  /// asks for a snapshot rather than resuming. A `data` frame clears it.
  bool snapshotOwed = false;

  /// The payload a run of `more` deltas has built so far, merged onto [serverBase]
  /// and not yet published. Null when no run is held; a merged payload is never
  /// null, so presence needs no flag. Held frames move neither the cursor nor the
  /// optimistic layers: only the frame that ends the run does.
  Object? pendingRun;

  @override
  Object? lastValue;

  @override
  bool delivered = false;

  @override
  List<OptimisticLayer> layers = <OptimisticLayer>[];

  /// The resume watermark narrowed to an integer, which is what an optimistic
  /// layer's `commitCursor` is compared against. A non-numeric or absent cursor
  /// reads as null, which keeps every layer pending rather than dropping one on
  /// a comparison that cannot be made.
  @override
  int? get serverCursor => cursor is int ? cursor! as int : null;

  @override
  void deliver(Object? value) => onData?.call(value);
}

/// A queued re-subscribe built for sending, with the freeze its send lifted.
typedef _Resubscribe = ({String id, _Subscription entry, Map<String, Object?> frame, bool wasPoisoned});

/// The one owner of the re-subscribes a retry hint asked for: the deadline of each, per query or
/// shape id, and how many `TOO_MANY_FRAMES` refusals in a row were answered by a re-send, which
/// bounds them. The two end together ([cancel]), so no caller clears one and forgets the other. Only
/// a deadline that fires keeps its count, because the refusal it re-sends has not been answered yet.
class _RetryBook {
  /// One deadline per id: a newer hint replaces it.
  final Map<String, int> deadlines = <String, int>{};
  final Map<String, int> _refusals = <String, int>{};

  /// The id was answered, unsubscribed or is sent anew.
  void cancel(String? id) {
    deadlines.remove(id);
    _refusals.remove(id);
  }

  /// The socket changed or the client closed.
  void clear() {
    deadlines.clear();
    _refusals.clear();
  }

  /// Records a refusal carrying a hint. A rate limit's retries used up leave the refusal reported and
  /// drop any pending retry. [armable] is false when no sender is attached, so a late frame from a
  /// detached socket arms nothing.
  void refuse(String id, int deadline, {required bool rateLimited, required bool armable}) {
    if (rateLimited && (_refusals[id] = (_refusals[id] ?? 0) + 1) > maxRateLimitRetries) {
      deadlines.remove(id);

      return;
    }

    if (armable) {
      deadlines[id] = deadline;
    }
  }

  /// Puts back a retry taken but not sent; a newer hint recorded meanwhile wins.
  void restore(String id, int deadline) => deadlines.putIfAbsent(id, () => deadline);

  /// Removes and returns the ids due at [now], keeping their counts.
  List<String> takeDue(int now) {
    final due = <String>[
      for (final entry in deadlines.entries)
        if (entry.value <= now) entry.key,
    ];

    due.forEach(deadlines.remove);

    return due;
  }
}

/// A Lunora deployment client.
class LunoraClient {
  LunoraClient({required String url, LunoraHttpPoster? post, String? authToken, String? authSubject, String? clientId, OfflineQueue? offlineQueue})
      : transport = LunoraTransport(url: url, post: post, authToken: authToken, authSubject: authSubject, clientId: clientId),
        _queue = offlineQueue ?? OfflineQueue() {
    _replayer = OfflineReplayer(transport: transport, queue: _queue, isClosed: () => _closed, isConnected: connectedTo);
  }

  /// Where this deployment lives, who is calling, and how a request is made.
  final LunoraTransport transport;

  final OfflineQueue _queue;

  late final OfflineReplayer _replayer;

  /// The bearer token sent on every RPC. Rotate it at any time; the next call
  /// picks it up, and queued writes a stale token was refused for replay.
  ///
  /// The subject is set first: a token is refused without one (a [StateError]),
  /// and the subject is not cleared under a token. Set it before the token:
  ///
  /// ```dart
  /// client
  ///   ..authSubject = userId // the same id for a refresh, the new one for a switch
  ///   ..authToken = refreshed;
  /// ```
  ///
  /// Between the two, writes queued under the new subject are held: the token is
  /// still the previous user's. Setting a new identity or token re-flushes them.
  String? get authToken => transport.authToken;

  set authToken(String? value) => _changeIdentity(() => transport.authToken = value);

  /// A stable subject — a user id — identifying who the client is acting as.
  /// See [LunoraTransport.authSubject].
  String? get authSubject => transport.authSubject;

  set authSubject(String? value) => _changeIdentity(() => transport.authSubject = value);

  /// Apply a credential change, and retire the previous identity's session when
  /// it changed the identity FROM a set one — a sign-out, or another user
  /// signing in. The identity is [identityFingerprint]: the subject, so a token
  /// refresh for the same subject is not a change.
  ///
  /// Every resume cursor and epoch was that identity's position in the
  /// changelog, and every shape row was a row IT could see; resuming from them
  /// under the new identity asks the server for a diff against a view this one
  /// never held and splices it onto someone else's rows. So they are dropped —
  /// the next resubscribe is a cold one — and every shape view is emptied, its
  /// callbacks told `[]`. A first sign-in (from unset) and a re-assertion of the
  /// same identity evict nothing.
  ///
  /// It also re-flushes. A write refused for its credential, or held while the
  /// identity could not be told, waits for exactly this: nothing else would
  /// replay it while the socket stays up, since only a reconnect flushes. So
  /// when anything the replay gate reads changed — the token, the identity, or
  /// a subject re-set for a new token — every connected shard with writes queued
  /// flushes. In a microtask, so `authToken` and `authSubject` set one after the
  /// other are judged together, and a queued write is never sent as another user.
  void _changeIdentity(void Function() change) {
    final previous = transport.identityFingerprint();
    final previousToken = transport.authToken;
    final previouslyMatched = transport.tokenMatchesSubject;

    change();

    final identityChanged = previous != transport.identityFingerprint();

    final credentialChanged = previousToken != transport.authToken || previouslyMatched != transport.tokenMatchesSubject;

    if ((identityChanged || credentialChanged) && _queue.size > 0) {
      scheduleMicrotask(_flushConnectedShards);
    }

    if (previous == null || !identityChanged) {
      return;
    }

    // A replay of the previous identity that fails resumes from nothing: its query is rebuilt cold.
    _pacedResends.updateAll((_, paced) => (frame: paced.frame, wasPoisoned: false));

    final entries = List<_Subscription>.of(_subscriptions.values);

    for (final entry in entries) {
      // A cached base belongs to the previous identity; a row change must not merge into it.
      entry
        ..cursor = null
        ..epoch = null
        ..poisoned = false
        ..pendingRun = null
        ..hasServerBase = false
        ..serverBase = null
        // What a subscriber displays is that identity's rows: blank it until the new identity's snapshot
        // arrives. Its pending layers go too: a constant override built from its rows would otherwise fold
        // onto the blank and keep displaying them, and a handle whose layer is gone settles as a no-op.
        // Set before any callback runs, so a callback that reads a query's value never sees the previous
        // identity's; `delivered` is cleared so the blank is delivered even where it equals the value held.
        ..layers.clear()
        ..lastValue = null
        ..delivered = false;
    }

    _shapeRegistry.evictSession();

    // Every piece of state is evicted before any subscriber runs, and one subscriber that throws does not
    // stop the others being told.
    for (final entry in entries) {
      try {
        entry
          ..delivered = true
          ..deliver(entry.lastValue);
      } on Object {
        continue;
      }
    }
  }

  /// Identifies this client to the server's idempotency bookkeeping — see
  /// [LunoraTransport.clientId].
  String get clientId => transport.clientId;

  /// Builds the `POST /_lunora/rpc` body — see [LunoraTransport.buildRpcBody].
  static Map<String, Object?> buildRpcBody(String functionPath, Object? args, {String? shardKey}) =>
      LunoraTransport.buildRpcBody(functionPath, args, shardKey: shardKey);

  /// Decodes one RPC response — see [LunoraTransport.parseRpcResponse].
  static Object? parseRpcResponse(Object? body, {required int status}) => LunoraTransport.parseRpcResponse(body, status: status);

  /// The identity a queued write is stamped with — see
  /// [LunoraTransport.identityFingerprint].
  String? identityFingerprint() => transport.identityFingerprint();

  /// The socket URL — see [LunoraTransport.wsUrl].
  String wsUrl({String? shardKey, String? ticket}) => transport.wsUrl(shardKey: shardKey, ticket: ticket);

  /// The attached socket's writer; false when it wrote nothing, see [_writeFrame].
  bool Function(Map<String, Object?> frame)? _send;
  String? _sessionToken;

  /// Bumped whenever the session credential changes. A socket records the
  /// generation it opened under; see [detachSocket].
  int _credentialGeneration = 0;
  int _socketGeneration = 0;

  /// Bumped by attach and detach, so a superseded attach does not install its sender.
  int _attachGeneration = 0;

  /// The generation a 4003 was last reported for, so one credential's refusal
  /// reports once however many retries repeat it.
  int? _lastRefusedGeneration;
  final List<void Function()> _tokenExpiredListeners = <void Function()>[];

  /// The listeners on each whisper topic. A topic is joined on the server while
  /// it has any, and left when the last one goes.
  final Map<String, List<LunoraDataCallback>> _whisperListeners = <String, List<LunoraDataCallback>>{};

  /// The `onError` callbacks of each joined topic, dropped with their registration.
  final Map<String, List<_WhisperErrorHandler>> _whisperErrorCallbacks = <String, List<_WhisperErrorHandler>>{};

  /// The refusal each joined topic got, with the attach generation of the socket
  /// that gave it. A later listener on the topic sends no join of its own, so it
  /// would never hear the verdict without it.
  final Map<String, (int, LunoraSubscriptionError)> _whisperRefusals = <String, (int, LunoraSubscriptionError)>{};

  /// What each topic's membership frames have done on the attached socket. See
  /// [_syncWhisperTopic].
  final Map<String, _WhisperMembership> _whisperMemberships = <String, _WhisperMembership>{};

  /// Topics whose join may have reached the attached socket's shard and whose leave threw. Each frame
  /// written on that socket writes the oldest one first; see [_writeFrame].
  final Set<String> _owedWhisperLeaves = <String>{};

  /// Query and shape unsubscribes, by id, that threw while queued behind an owed whisper leave. Their
  /// closes had returned, so each frame written on the socket writes the oldest one first.
  final Map<String, Map<String, Object?>> _owedUnsubscribes = <String, Map<String, Object?>>{};

  /// When [retryDueSubscriptions] writes what is owed on a socket no frame has carried it on, on
  /// [_retryClock].
  int? _owedFlushAt;

  /// Whether a [retryDueSubscriptions] call is writing what is owed.
  var _owedFlushing = false;

  /// The attached socket's writer state, which [retryDueSubscriptions] writes owed frames through.
  _Attachment? _attachment;
  final Map<String, _Subscription> _subscriptions = <String, _Subscription>{};

  /// The re-subscribes a retry hint asked for, per query or shape id, with deadlines in milliseconds
  /// on [_retryClock]. Nothing here arms a timer; the caller pulls [retryDueSubscriptions], as it
  /// does for a flush's retry.
  final _RetryBook _retries = _RetryBook();

  /// Query subscription ids a reconnect has yet to re-send, in subscribe order, and the ones it has
  /// sent and not yet heard back about, each with the deadline on [_retryClock] after which it stops
  /// holding a slot. See [resendSubscriptions].
  final ListQueue<String> _resubscribeQueue = ListQueue<String>();

  /// The ids in [_resubscribeQueue], because every inbound frame asks whether its id is still queued and a
  /// scan of the queue made a large reconnect quadratic.
  final Set<String> _resubscribeQueued = <String>{};
  final Map<String, int> _resubscribeSlots = <String, int>{};

  /// Per query, its last paced re-subscribe frame and whether claiming it lifted a freeze, so a frame
  /// queued behind an owed whisper leave keeps the freeze until it goes out; see [_writeFrame].
  final Map<String, ({Map<String, Object?> frame, bool wasPoisoned})> _pacedResends = <String, ({Map<String, Object?> frame, bool wasPoisoned})>{};

  /// Ids whose paced re-subscribe waits behind an owed whisper leave, not yet handed to the socket.
  final Set<String> _unsentReplays = <String>{};

  /// Marks a [_pumpResubscribes] call draining the queue onto the socket of attach generation
  /// [_resubscribePumpGeneration].
  bool _resubscribePumping = false;
  int _resubscribePumpGeneration = 0;

  /// Started with the client, so a deadline is measured on a clock a wall-clock change cannot move.
  final Stopwatch _retryClock = Stopwatch()..start();

  final ShapeRegistry _shapeRegistry = ShapeRegistry();
  int _nextId = 0;

  /// The shards whose socket is currently up, normalised so `null` and `''` are
  /// the one default shard (see `sameShard`). A SET rather than one flag: an app
  /// sharded by room or tenant holds several sockets, and treating a single
  /// reconnect as "connected" would replay every shard's writes down whichever
  /// connection happened to come back.
  final Set<String> _connectedShards = <String>{};
  bool _wasEverConnected = false;
  bool _closed = false;

  /// Registers the sender for this socket and writes its `connect` frame first.
  ///
  /// The frame carries the [sessionToken] when one is set, and [context] when
  /// given. Whisper topics joined so far are rejoined right after it. Subscriptions
  /// are not replayed here: call [resendSubscriptions] after this.
  ///
  /// It returns the handler for the frames this socket reads. Feed it every one: once the socket is
  /// detached or replaced it ignores them, so a read loop still draining the old socket cannot apply
  /// a stale frame to a subscription the next socket has re-sent.
  LunoraFrameHandler attachSocket(LunoraFrameSender sender, {Map<String, Object?>? context}) {
    // Offline until every write below has returned: a write that throws leaves the client offline, and a
    // detach the sender makes during the writes supersedes this attach.
    _send = null;
    _retries.clear();
    _clearResubscribes();
    _discardHeldRuns();
    // The rejoins below hear this socket's own verdicts.
    _whisperRefusals.clear();
    // Nothing is joined on the new socket yet: the rejoins below join every topic.
    _whisperMemberships.clear();
    // The server dropped the old socket's memberships with it.
    _owedWhisperLeaves.clear();
    _owedUnsubscribes.clear();
    _owedFlushAt = null;
    _attachment = null;
    final attachGeneration = ++_attachGeneration;
    String? handle(String raw) => _handleFrame(raw, attachGeneration);

    if (_closed) {
      return handle;
    }

    // The credential generation is read with the frames, before any sender callback can change it, so the
    // socket is tagged with the credential it presented.
    final credential = _credentialGeneration;

    // Built before any is sent, for the reason [resendSubscriptions] gives: the
    // sender is the caller's code.
    final connect = buildConnectFrame(clientId: transport.clientId, context: context, token: _sessionToken);

    // A sender that detaches or re-attaches during a write supersedes this attach: nothing more is written to
    // a socket that is no longer attached.
    if (attachGeneration != _attachGeneration) {
      return handle;
    }

    sender(connect);

    // The sender is not installed until these writes return, so a topic a sender joins or leaves meanwhile
    // writes nothing of its own: every topic is put right until none differs from its listeners.
    for (var next = _nextWhisperChange(attachGeneration); next != null; next = _nextWhisperChange(attachGeneration)) {
      _syncWhisperTopic(next, sender, attachGeneration);
    }

    if (attachGeneration != _attachGeneration) {
      return handle;
    }

    final attachment = _attachment = _Attachment(sender, attachGeneration);

    _send = (frame) => _writeFrame(attachment, frame);
    _socketGeneration = credential;

    return handle;
  }

  /// Forgets the sender, so a subscription made while the socket is down is
  /// held for [resendSubscriptions] instead of written to the dead socket.
  /// Unlike [close], the client stays usable and keeps its subscriptions.
  ///
  /// [code] and [reason] are the close frame the socket ended with, when there
  /// was one. They decide whether the server refused the credential:
  ///
  /// - 4001 means the token expired, and always notifies [onTokenExpired].
  /// - 4003 refuses the credential, and notifies once per credential. A socket
  ///   opened under a credential that has since been replaced notifies nothing,
  ///   because it was refused a credential no longer in force. The connect
  ///   deadline also closes with 4003, but it refuses no credential.
  /// - Any other close notifies nothing.
  void detachSocket([int? code, String? reason]) {
    final openedUnder = _socketGeneration;

    // Offline before any listener runs, so a listener that reattaches is not
    // undone by this method clearing the sender afterwards.
    _send = null;
    _retries.clear();
    _clearResubscribes();
    _attachGeneration++;
    _discardHeldRuns();
    _whisperRefusals.clear();
    _owedWhisperLeaves.clear();
    _owedUnsubscribes.clear();
    _owedFlushAt = null;
    _attachment = null;

    if (code == 4001) {
      _notifyTokenExpired();
    } else if (code == 4003 && reason != 'connect deadline' && openedUnder == _credentialGeneration && openedUnder != _lastRefusedGeneration) {
      _lastRefusedGeneration = openedUnder;
      _notifyTokenExpired();
    }
  }

  /// The session credential: the WebSocket identity sent as `connect.token` on
  /// every socket open. Never the RPC bearer ([authToken]) and never in the URL.
  ///
  /// Setting a different value supersedes the socket open under the old one, so
  /// that socket's refusal is no longer reported; see [detachSocket]. Setting the
  /// same value changes nothing. It takes effect on the next [attachSocket].
  String? get sessionToken => _sessionToken;

  set sessionToken(String? value) {
    if (value == _sessionToken) {
      return;
    }

    _sessionToken = value;
    _credentialGeneration += 1;
  }

  /// Calls [listener] when the server says the session credential has expired
  /// or refused it. Returns the handle that removes it.
  LunoraUnsubscribe onTokenExpired(void Function() listener) {
    _tokenExpiredListeners.add(listener);

    var registered = true;

    return () {
      if (registered) {
        registered = false;
        _tokenExpiredListeners.remove(listener);
      }
    };
  }

  void _notifyTokenExpired() {
    for (final listener in List<void Function()>.of(_tokenExpiredListeners)) {
      // A listener is the app's code. Its failure must not stop this socket's
      // close handling or the frame that reported the expiry.
      try {
        listener();
      } on Object {
        // Deliberately not rethrown: see above.
      }
    }
  }

  // ─── Connectivity ─────────────────────────────────────────────────────────

  /// Tell the client whether its socket is up.
  ///
  /// This transport does not own the socket — the consumer does — so it cannot
  /// observe connectivity for itself, and this is how it learns. Call it with
  /// true when the socket opens and false when it closes or errors; the
  /// transition to true flushes the offline queue.
  ///
  /// The reconnect recipe is three lines, and the order matters — the sender has
  /// to be in place before anything is written to it:
  ///
  /// ```dart
  /// final handle = client.attachSocket(send); // feed it the socket's frames
  /// client.resendSubscriptions();
  /// client.setConnected(true);
  /// ```
  ///
  /// Kept separate from [resendSubscriptions] rather than folded into it,
  /// because the two are independently useful and a client that did both would
  /// double-send for the callers already invoking the latter.
  void setConnected(bool connected, {String? shardKey}) {
    final shard = shardKey ?? '';

    if (connected == _connectedShards.contains(shard)) {
      return;
    }

    if (!connected) {
      _connectedShards.remove(shard);
      _replayer.cancelRetries(shardKey: shardKey);

      return;
    }

    _connectedShards.add(shard);
    _wasEverConnected = true;

    unawaited(flushOfflineQueue(shardKey: shardKey));
  }

  /// Whether ANY shard's socket is up. A sharded app wanting one shard's answer
  /// asks [connectedTo].
  bool get connected => _connectedShards.isNotEmpty;

  /// Whether the socket for one shard is up. `null` and `''` are the same shard.
  bool connectedTo(String? shardKey) => _connectedShards.contains(shardKey ?? '');

  /// How many writes are queued for replay. Drives a "N pending" indicator; see
  /// `OfflineQueue.onSizeChange` for a push-based version.
  int get pendingWrites => _queue.size;

  /// The queue backing this client, for a caller that needs its observers or
  /// its persistence adapter's `clear()`.
  OfflineQueue get offlineQueue => _queue;

  /// Restore writes persisted in a prior session, returning how many came back.
  ///
  /// Call it once at startup, before or after connecting — either way the
  /// restored writes replay. Before, they go out on the first [setConnected];
  /// after, this flushes them itself, because `setConnected(true)` early-returns
  /// when already connected and would otherwise leave them queued until the
  /// socket happened to drop and come back.
  ///
  /// A restored write has no awaiter — the caller that issued it is gone — so its
  /// verdict surfaces through `OfflineQueue.onSettled` rather than a Future.
  Future<int> hydrate() async {
    final restored = await _queue.hydrate();

    if (restored == 0) {
      return restored;
    }

    _flushConnectedShards();

    return restored;
  }

  /// One flush per SHARD with writes queued, and only for the ones already
  /// connected. A single global flush would drain another shard's writes down
  /// this shard's connection.
  void _flushConnectedShards() {
    if (_closed) {
      return;
    }

    for (final shard in <String>{for (final item in _queue.items) item.shardKey ?? ''}) {
      if (_connectedShards.contains(shard)) {
        unawaited(flushOfflineQueue(shardKey: shard.isEmpty ? null : shard));
      }
    }
  }

  /// Whether [close] has been called. A closed client accepts no further calls.
  bool get closed => _closed;

  /// Reject every queued write so no caller is left awaiting one, and drop every
  /// subscription.
  ///
  /// Terminal: a call made afterwards fails fast rather than being queued
  /// against a client that will never flush again. Without that, a write issued
  /// after `close` re-entered the queue this method had just drained and its
  /// Future never settled — the exact hang `close` exists to prevent.
  ///
  /// Durable storage is deliberately left intact: closing an app must not
  /// discard writes the next session will restore.
  void close() {
    _closed = true;
    // An attach still in flight is superseded, so its sender is never installed after shutdown.
    _attachGeneration++;
    _connectedShards.clear();
    _replayer.cancelRetries(all: true);
    _send = null;
    _owedWhisperLeaves.clear();
    _owedUnsubscribes.clear();
    _owedFlushAt = null;
    _attachment = null;
    _subscriptions.clear();
    _retries.clear();
    _clearResubscribes();
    _whisperListeners.clear();

    for (final handlers in _whisperErrorCallbacks.values) {
      for (final handler in handlers) {
        handler.active = false;
      }
    }

    _whisperErrorCallbacks.clear();
    _whisperMemberships.clear();
    _whisperRefusals.clear();
    _shapeRegistry.clear();

    final streams = List<MultiStreamController<Object?>>.of(_streams);

    _streams.clear();

    for (final stream in streams) {
      unawaited(stream.close());
    }

    _queue.clear();
  }

  // ─── RPC ──────────────────────────────────────────────────────────────────

  Future<Object?> query(String functionPath, {Object? args, String? shardKey}) async => (await _rpc(functionPath, args: args, shardKey: shardKey)).result;

  /// A write.
  ///
  /// Pass [optimistic] to patch a subscription's value immediately and have it
  /// rebase onto incoming frames until the server confirms the write, or
  /// [optimisticUpdate] to patch any number of subscribed queries. Both unwind
  /// if the write fails. See `optimistic.dart` for the model.
  ///
  /// **Which query [optimistic] patches.** The one subscribed under THIS
  /// mutation's own [functionPath] and [args] — not "whatever the write
  /// affects", which the client has no way to know. That makes it the shorthand
  /// for the case where a query and a mutation share a path and arguments (a
  /// counter, a document by id), and it silently finds nothing to patch
  /// otherwise. To patch a differently-named query — the usual case, a `send`
  /// mutation updating a `list` query — use [optimisticUpdate], whose store
  /// names its targets. This is the reference client's rule, kept verbatim so
  /// the eight SDKs cannot disagree about what a prediction applies to.
  ///
  /// While disconnected the write is QUEUED and this Future stays pending until
  /// it replays — see [setConnected]. [precondition] is evaluated just before
  /// that replay: returning false discards the write rather than sending it
  /// against state it no longer suits.
  ///
  /// [onlineOnly] is never queued, persisted or replayed. Where this write would
  /// be queued, the Future fails at once with `LunoraApiException` coded
  /// [offlineNotQueued], before any optimistic layer is applied, so [args] never
  /// reach the queue or the persistence adapter. It does not wait for a flush or
  /// queue behind pending writes, so it may overtake them. For a credential or a
  /// one-time token.
  Future<Object?> mutation(
    String functionPath, {
    Object? args,
    String? shardKey,
    String? mutationId,
    LunoraOptimistic? optimistic,
    LunoraOptimisticUpdate? optimisticUpdate,
    bool Function()? precondition,
    bool onlineOnly = false,
  }) async {
    _assertOpen();

    // One stable idempotency key per logical write, shared by the direct send
    // and any replay of it, so the server can deduplicate a write it already
    // committed rather than applying it twice.
    final id = mutationId ?? nextMutationId();

    // Per SHARD: a write for a shard whose socket is down queues even while
    // another shard is connected, because the connection that is up cannot
    // reach it.
    final queues = !connectedTo(shardKey) && _queue.acceptsWhileDisconnected(everConnected: _wasEverConnected);

    if (queues && onlineOnly) {
      throw LunoraApiException(offlineNotQueued, "'$functionPath' is online-only and the connection is not live, so it was not queued");
    }

    final handles = _applyOptimistic(functionPath, args, optimistic, optimisticUpdate);

    // The optimistic callbacks are user code and may drop this shard's socket, so the decision above can
    // be stale. The write is decided again now, and an online-only one that would queue is refused.
    final queuesNow = !connectedTo(shardKey) && _queue.acceptsWhileDisconnected(everConnected: _wasEverConnected);

    if (queuesNow && onlineOnly) {
      rollbackOptimistic(handles);
      throw LunoraApiException(offlineNotQueued, "'$functionPath' is online-only and the connection is not live, so it was not queued");
    }

    if (queuesNow) {
      return _enqueue(functionPath, args, shardKey, id, handles, precondition);
    }

    try {
      final outcome = await _rpc(functionPath, args: args, shardKey: shardKey, mutationId: id);

      // Confirmed against the write's committed CDC cursor, never against this
      // Future resolving — that races the WebSocket broadcast.
      for (final handle in handles) {
        handle.confirm(outcome.commitCursor);
      }

      return outcome.result;
    } on Object catch (error) {
      rollbackOptimistic(handles);

      // An uncoded throw is the transport, not a verdict (the replay reads it the same
      // way), so an online-only write that never reached the server while the shard has
      // no socket is refused rather than surfacing the raw throw. An argument the codec
      // refuses never left the process, so it surfaces as itself.
      if (onlineOnly && error is! LunoraApiException && error is! WireFormatException && !connectedTo(shardKey)) {
        throw LunoraApiException(
          offlineNotQueued,
          "'$functionPath' is online-only and the connection is not live, so it was not queued",
          null,
          false,
          error,
        );
      }

      rethrow;
    }
  }

  /// Same envelope as a mutation, but never an idempotency key and never
  /// queued: an action performs external side effects and is not replayed
  /// against the shard, so claiming mutation-style de-duplication or offline
  /// replay for it would be a lie.
  Future<Object?> action(String functionPath, {Object? args, String? shardKey}) async => (await _rpc(functionPath, args: args, shardKey: shardKey)).result;

  /// One RPC, refusing to start on a closed client.
  Future<LunoraRpcOutcome> _rpc(String functionPath, {Object? args, String? shardKey, String? mutationId, String? issuedBy}) {
    _assertOpen();

    return transport.rpc(functionPath, args: args, shardKey: shardKey, mutationId: mutationId, issuedBy: issuedBy);
  }

  void _assertOpen() {
    if (_closed) {
      throw const LunoraApiException(clientClosed, 'this client is closed');
    }
  }

  /// Projects a generated model into the tree [encodeWire] accepts, through the
  /// `toJson()` quicktype renders on every model.
  ///
  /// A faithful pass-through, deliberately. It used to prune null fields, which
  /// was wrong for half the schemas it saw: an unset `v.optional()` must reach
  /// the wire as an ABSENT key, but a `v.nullable()` set to null must reach it as
  /// a PRESENT key holding null, and nothing at this boundary can tell the two
  /// apart — the model has already flattened both to a null field. Pruning broke
  /// every nullable argument; not pruning broke every unset optional.
  ///
  /// So the distinction is drawn where it is still visible, in the emitter:
  /// `guardOptionalFields` in `targets/dart.ts` makes `toJson()` omit an unset
  /// optional and keep a required null, using the `required` marker quicktype
  /// itself puts in the constructor. By the time a map arrives here it is already
  /// right, and second-guessing it is what caused the bug.
  static Object? wireValue(dynamic model) => model == null || model is Map || model is List ? model : model.toJson();

  // ─── Frame builders ───────────────────────────────────────────────────────

  /// Always announces `pageDelta`: the server only sends row deltas to a client
  /// that does, and [_dispatch] merges them. `refreshBatch` is deliberately not
  /// announced, since batchStart/batchEnd are not handled.
  static Map<String, Object?> buildConnectFrame({String? clientId, Map<String, Object?>? context, String? token}) {
    final frame = <String, Object?>{
      'id': 'connect',
      'type': 'connect',
      'caps': <String>['pageDelta']
    };

    if (clientId != null) {
      frame['clientId'] = clientId;
    }
    if (context != null) {
      frame['context'] = context;
    }
    // The session credential (protocol/README.md 5.1, 6): it never rides the URL.
    if (token != null) {
      frame['token'] = token;
    }

    return frame;
  }

  static Map<String, Object?> buildSubscribeFrame(
    String id,
    String functionPath,
    Object? args, {
    String? table,
    Object? sinceSeq,
    Object? sinceEpoch,
  }) {
    final query = <String, Object?>{
      'args': encodeWire(args ?? const <String, Object?>{}),
      'functionPath': functionPath,
      'table': table ?? functionPath,
    };

    if (sinceSeq != null) {
      query['sinceSeq'] = sinceSeq;
    }
    if (sinceEpoch != null) {
      query['sinceEpoch'] = sinceEpoch;
    }

    return <String, Object?>{'id': id, 'query': query, 'type': 'subscribe'};
  }

  static Map<String, Object?> buildUnsubscribeFrame(String id) => <String, Object?>{'id': id, 'type': 'unsubscribe'};

  static Map<String, Object?> buildShapeSubscribeFrame(
    String id,
    String name, {
    Object? args,
    Object? sinceCheckpoint,
    Object? sinceEpoch,
    Object? sinceCheckpointSig,
  }) =>
      ShapeRegistry.buildSubscribeFrame(id, name, args: args, sinceCheckpoint: sinceCheckpoint, sinceEpoch: sinceEpoch, sinceCheckpointSig: sinceCheckpointSig);

  static Map<String, Object?> buildShapeUnsubscribeFrame(String id) => ShapeRegistry.buildUnsubscribeFrame(id);

  static Map<String, Object?> buildWhisperSubscribeFrame(String topic) => <String, Object?>{'topic': topic, 'type': 'whisper_subscribe'};

  static Map<String, Object?> buildWhisperUnsubscribeFrame(String topic) => <String, Object?>{'topic': topic, 'type': 'whisper_unsubscribe'};

  /// A whisper to the topic's other members. [data] is wire-encoded here, so it
  /// is passed as the application's value.
  static Map<String, Object?> buildWhisperFrame(String topic, Object? data) => <String, Object?>{
        'data': encodeWire(data),
        'topic': topic,
        'type': 'whisper',
      };

  // ─── Subscriptions ────────────────────────────────────────────────────────

  LunoraUnsubscribe subscribe(String functionPath, {Object? args, LunoraDataCallback? onData, LunoraErrorCallback? onError}) {
    _nextId += 1;

    final id = 'sub_$_nextId';

    _subscriptions[id] = _Subscription(functionPath, args, onData, onError);
    _send?.call(buildSubscribeFrame(id, functionPath, args));

    return () {
      _retries.cancel(id);
      _pacedResends.remove(id);
      _unsentReplays.remove(id);

      if (_subscriptions.remove(id) == null) {
        return;
      }

      final sender = _send;

      if (sender == null) {
        return;
      }

      final generation = _attachGeneration;
      // Its frame will never be answered now, so the slot it holds goes to the next one.
      final released = _releaseResubscribeSlot(id);

      try {
        sender(buildUnsubscribeFrame(id));
      } finally {
        // Pumped even after a failed unsubscribe write: the freed slot must not strand the queue.
        if (released) {
          _pumpResubscribes(sender, generation, raiseErrors: false);
        }
      }
    };
  }

  /// A live query as a `Stream`, so a Flutter widget can bind it with
  /// `StreamBuilder` and let the framework own the lifecycle.
  ///
  /// Each listener opens its OWN subscription, which starts when it listens and
  /// is torn down when it cancels — so disposing a widget disposes exactly its
  /// own subscription, with no `dispose()` override to forget, and two
  /// `StreamBuilder`s can watch one query without either interfering with the
  /// other. Use [subscribe] directly when the value's lifetime is not a
  /// widget's.
  ///
  /// `Stream.multi` and not a plain `StreamController`: a single-subscription
  /// controller throws "Stream has already been listened to" on a second
  /// listener AND on a re-listen after cancel, both of which a widget tree does
  /// routinely — a stream held in `State` and handed to two builders, or a
  /// builder that rebuilds after its subscription was cancelled.
  ///
  /// [close] ends every stream still open, so a listener sees `done` rather than
  /// waiting forever on a client that will never feed it again.
  Stream<Object?> watch(String functionPath, {Object? args}) => Stream<Object?>.multi((controller) {
        if (_closed) {
          controller.close();

          return;
        }

        final cancel = subscribe(functionPath, args: args, onData: controller.add, onError: controller.addError);

        _streams.add(controller);
        controller.onCancel = () {
          _streams.remove(controller);
          cancel();
        };
      });

  /// The `watch()` listeners still open, for [close] to end.
  final Set<MultiStreamController<Object?>> _streams = <MultiStreamController<Object?>>{};

  /// Opens a partially-replicated keyed view. `onRows` fires once per applied
  /// poke with the view's full contents, in insertion order. See
  /// [ShapeRegistry], which owns the protocol.
  LunoraUnsubscribe subscribeShape(String name, {Object? args, LunoraRowsCallback? onRows, LunoraErrorCallback? onError}) => _shapeRegistry.subscribe(
        name,
        sender: () => _send,
        args: args,
        onRows: onRows,
        onError: onError,
        onUnsubscribe: (id) {
          _retries.cancel(id);
        },
      );

  /// A run is held against one socket's stream. Its cursor was never taken, so the
  /// next resume replays the whole run and keeping the held frames would apply it twice.
  void _discardHeldRuns() {
    for (final entry in _subscriptions.values) {
      entry.pendingRun = null;
    }
  }

  /// Re-subscribes everything after a reconnect, carrying each subscription's
  /// resume cursor so the server can skip results that have not changed.
  ///
  /// Without this the `cursor`/`epoch` tracked on every `data` frame would be
  /// write-only state and a reconnect would silently re-seed from scratch.
  ///
  /// Query subscriptions go out at most [resubscribeConcurrency] at a time, in
  /// subscribe order, as the reference client sends them: each of the rest is
  /// sent once the frame handler sees a frame for one already sent, or once
  /// [retryDueSubscriptions] finds one has gone unanswered for
  /// [resubscribeAckTimeoutMs] (the deadline is included in
  /// [nextSubscriptionRetryAt]). Shape subscriptions all go out here.
  ///
  /// Args that no longer encode throw before anything is sent. A write that
  /// throws propagates, and the queries it left unsent go back to the front of
  /// the queue, so the next reply or due deadline on a socket that stays open
  /// sends them.
  void resendSubscriptions() {
    final sender = _send;

    if (sender == null) {
      return;
    }

    // Every query frame is built up front, so args that no longer encode are the
    // caller's error here; later in the drain they can only be skipped.
    for (final entry in _subscriptions.entries) {
      buildSubscribeFrame(entry.key, entry.value.functionPath, entry.value.args, sinceSeq: entry.value.cursor, sinceEpoch: entry.value.epoch);
    }

    // BOTH registries. A resend that walks only the queries leaves every shape
    // view subscribed to a socket that no longer exists, so after the first
    // drop it stops receiving pokes forever and nothing says so. Built before any
    // frame is sent: a sender that synchronously unsubscribes would otherwise
    // mutate the registry while it is being iterated. Shapes are not paced.
    final shapeFrames = _shapeRegistry.resendFrames();

    _clearResubscribes();
    for (final id in _subscriptions.keys) {
      _resubscribeQueue.add(id);
      _resubscribeQueued.add(id);
    }

    final generation = _attachGeneration;

    _pumpResubscribes(sender, generation, raiseErrors: true);

    for (final frame in shapeFrames) {
      // A query write above may have replaced the socket, whose own resend sends these.
      if (_closed || generation != _attachGeneration) {
        return;
      }

      sender(frame);
    }
  }

  /// Puts [id] at the head of the queue, once. A failed write is the only caller, so removing a stale entry is fine.
  void _requeueFirst(String id) {
    if (!_resubscribeQueued.add(id)) {
      _resubscribeQueue.remove(id);
    }

    _resubscribeQueue.addFirst(id);
  }

  void _clearResubscribes() {
    _resubscribeQueue.clear();
    _resubscribeQueued.clear();
    _resubscribeSlots.clear();
    _pacedResends.clear();
    _unsentReplays.clear();
  }

  /// Frees the slot [id]'s re-subscribe holds, and reports whether it held one.
  bool _releaseResubscribeSlot(String id) => _resubscribeSlots.remove(id) != null;

  /// Takes the next queued re-subscribe that fits in a free slot, builds its frame and claims the
  /// slot, or returns null when none fits.
  ///
  /// The frame is BUILT here, at the moment it goes out, not when it was queued: it reads the
  /// cursor and epoch the frame handler writes, and an identity change can clear them while the
  /// subscription waits its turn.
  _Resubscribe? _claimResubscribe(int nowMs) {
    while (_resubscribeSlots.length < resubscribeConcurrency && _resubscribeQueue.isNotEmpty) {
      final id = _resubscribeQueue.removeFirst();
      _resubscribeQueued.remove(id);
      final entry = _subscriptions[id];

      // Unsubscribed while it waited its turn: nothing to re-send.
      if (entry == null) {
        continue;
      }

      final Map<String, Object?> frame;

      // Built before any state moves: args the caller mutated into something the wire cannot
      // carry are skipped, rather than stalling the queue behind them.
      try {
        frame = entry.snapshotOwed
            ? buildSubscribeFrame(id, entry.functionPath, entry.args)
            : buildSubscribeFrame(id, entry.functionPath, entry.args, sinceSeq: entry.cursor, sinceEpoch: entry.epoch);
      } on WireFormatException {
        continue;
      }

      // The replay from the old cursor re-applies the dropped change, and poisons again if it is
      // still unmergeable. Lifted only as its own frame goes out: a subscription still queued is not
      // replaying yet, so a delta reaching it must not move the cursor past the dropped change.
      final wasPoisoned = entry.poisoned;

      entry
        ..poisoned = false
        ..pendingRun = null;
      _resubscribeSlots[id] = nowMs + resubscribeAckTimeoutMs;
      _pacedResends[id] = (frame: frame, wasPoisoned: wasPoisoned);

      return (id: id, entry: entry, frame: frame, wasPoisoned: wasPoisoned);
    }

    return null;
  }

  /// Sends the queued re-subscribes that fit in the free slots on the socket of attach generation
  /// [generation], one at a time, and returns how many it sent. Its slots are dated from the later
  /// of [notBeforeMs] and [retryClockMs] when it starts: a late timer passes the deadline it was
  /// armed for, and slots dated from that would already be (nearly) expired and pace nothing.
  ///
  /// One pump drains a socket's queue at a time. A sender is the caller's code and may re-enter
  /// [handleFrame] or an unsubscribe while a frame is written; the slot that frees is filled by this
  /// pump once the write returns, so the queue goes out in subscribe order, and the re-entrant call
  /// that finds a pump running returns at once. The generation is checked before every claim, so a
  /// pump whose socket was replaced mid-drain writes nothing more to it.
  ///
  /// A send that throws means the server never saw that replay, so its dropped change is still
  /// unapplied and a later delta must not advance the cursor past it: its freeze comes back, its
  /// slot is freed and it goes back to the front of the queue. A replaced socket's resend owns the
  /// queue by then, so none of that happens once the generation has moved on. Off the caller's own
  /// resend ([raiseErrors] false) the error is not rethrown: out of [handleFrame] it would end the
  /// socket read loop, and the dead socket's detach starts the next resend anyway.
  int _pumpResubscribes(LunoraFrameSender sender, int generation, {int notBeforeMs = 0, required bool raiseErrors}) {
    if (_closed || generation != _attachGeneration || (_resubscribePumping && _resubscribePumpGeneration == generation)) {
      return 0;
    }

    _resubscribePumping = true;
    _resubscribePumpGeneration = generation;

    final clock = _retryClock.elapsedMilliseconds;
    final nowMs = notBeforeMs > clock ? notBeforeMs : clock;
    var sent = 0;

    try {
      while (!_closed && generation == _attachGeneration) {
        final item = _claimResubscribe(nowMs);

        if (item == null) {
          break;
        }

        try {
          sender(item.frame);
        } on Object {
          if (!_closed && generation == _attachGeneration) {
            final paced = _pacedResends[item.id];

            // Poisoned when claimed, or a frame of the old stream was dropped while the replay was held
            // (see handleFrame), and neither a snapshot nor an identity change since has superseded the
            // change the query lacks.
            if (paced != null && identical(paced.frame, item.frame) && paced.wasPoisoned) {
              _refreeze(item.entry, item.frame);
            }

            // Held one more ack window rather than freed: nothing else pumps the line on a socket that
            // stays open, and the slot's deadline is the retry [nextSubscriptionRetryAt] reports.
            _resubscribeSlots[item.id] = _retryClock.elapsedMilliseconds + resubscribeAckTimeoutMs;

            if (identical(_subscriptions[item.id], item.entry)) {
              _requeueFirst(item.id);
            }
          }

          rethrow;
        }

        sent++;

        // A sender that unsubscribes synchronously can do so before its own subscribe frame went
        // out; follow it with another, or the server keeps a subscription this client no longer holds.
        if (!identical(_subscriptions[item.id], item.entry)) {
          sender(buildUnsubscribeFrame(item.id));
        }
      }
    } on Object {
      if (raiseErrors) {
        rethrow;
      }
    } finally {
      // A newer socket's pump owns the flag once the generation has moved on.
      if (generation == _attachGeneration) {
        _resubscribePumping = false;
      }
    }

    return sent;
  }

  /// Re-subscribes every query whose retry hint has come due by [nowMs], and returns how many it
  /// sent. [nowMs] defaults to [retryClockMs], the clock [nextSubscriptionRetryAt] is read on.
  ///
  /// A query re-subscribe is cold: the hint asks for a fresh snapshot, so the stored resume cursor and
  /// epoch are cleared first; a shape re-subscribes from its checkpoint and epoch. Nothing is sent, and nothing is due, while no socket is attached,
  /// because detaching cancels every pending retry. A sender that throws stops the batch and the
  /// retries not yet written stay due; a sender that closes, detaches or replaces the socket stops
  /// it too.
  ///
  /// It also frees each slot of [resendSubscriptions]' pacing that has gone unanswered past its
  /// deadline, and sends (and counts) the queued re-subscribes that then fit. Those keep their
  /// resume cursor.
  ///
  /// Past the deadline [nextSubscriptionRetryAt] reports for them, it writes (without counting) the
  /// unsubscribes and whisper leaves owed because their write threw, which otherwise wait for the
  /// next frame written on the socket.
  int retryDueSubscriptions({int? nowMs}) {
    final sender = _send;

    // A call made from the sender of one writing what is owed returns at once: the replies that write
    // hears decide the due retries.
    if (sender == null || _owedFlushing) {
      return 0;
    }

    final now = nowMs ?? _retryClock.elapsedMilliseconds;
    final generation = _attachGeneration;
    final owed = _attachment;

    final dueAt = _owedFlushAt;

    if (dueAt != null && dueAt <= now && owed != null) {
      _owedFlushAt = null;
      _owedFlushing = true;

      final bool flushed;

      try {
        flushed = _flushOwed(owed);
      } finally {
        _owedFlushing = false;
      }

      // A drain under way writes only what its own frames need, so what is still owed keeps the
      // deadline that came due rather than waiting a fresh ack window.
      if (!flushed && (_owedUnsubscribes.isNotEmpty || _owedWhisperLeaves.isNotEmpty)) {
        _owedFlushAt ??= dueAt;
      }

      // An owed write may have closed the client or attached a replacement, whose due retries are its own.
      if (_closed || generation != _attachGeneration) {
        return 0;
      }
    }

    // Built before any is sent, for the reason [resendSubscriptions] gives.
    final frames = <(String, Map<String, Object?>)>[];

    for (final id in _retries.takeDue(now)) {
      final entry = _subscriptions[id];

      if (entry == null) {
        // A shape view resumes from its checkpoint, as a reconnect's resend does.
        if (_shapeRegistry.resubscribeFrame(id) case final shapeFrame?) {
          frames.add((id, shapeFrame));
        }

        continue;
      }

      entry.cursor = null;
      entry.epoch = null;
      frames.add((id, buildSubscribeFrame(id, entry.functionPath, entry.args)));
    }

    var sent = 0;

    for (var index = 0; index < frames.length; index++) {
      final (id, frame) = frames[index];

      if (_closed || generation != _attachGeneration) {
        break;
      }

      if (!_subscriptions.containsKey(id) && !_shapeRegistry.isOpen(id)) {
        continue;
      }

      try {
        sender(frame);
      } catch (_) {
        // Unless the socket has changed since, which cancels every retry, the frames not written stay
        // due; a newer hint or an unsubscribe has already decided the rest.
        if (!_closed && generation == _attachGeneration) {
          for (final (unsent, _) in frames.skip(index)) {
            if (_subscriptions.containsKey(unsent) || _shapeRegistry.isOpen(unsent)) {
              _retries.restore(unsent, now);
            }
          }
        }

        rethrow;
      }

      sent++;
    }

    // Pumped only now: a slot claimed before a write above threw would keep its slot and lose its
    // freeze without ever going out. A socket attached while the frames above were written has its
    // own pacing, which this run must neither expire nor drain onto the socket it captured.
    if (_closed || generation != _attachGeneration) {
      return sent;
    }

    for (final id in _unsentReplays) {
      final deadline = _resubscribeSlots[id];

      // Its replay still waits behind an owed whisper leave: no answer to it is late yet.
      if (deadline != null && deadline <= now) {
        _resubscribeSlots[id] = now + resubscribeAckTimeoutMs;
      }
    }
    _resubscribeSlots.removeWhere((_, deadline) => deadline <= now);

    return sent + _pumpResubscribes(sender, generation, notBeforeMs: now, raiseErrors: true);
  }

  /// The current reading of the clock [nextSubscriptionRetryAt] and [retryDueSubscriptions] use, in
  /// milliseconds. A caller arms its timer for `nextSubscriptionRetryAt - retryClockMs` from now.
  int get retryClockMs => _retryClock.elapsedMilliseconds;

  /// The earliest pending retry, paced re-subscribe or owed frame deadline on [retryClockMs]'s clock,
  /// or null when none is pending. A caller arms its timer for the difference to [retryClockMs], and
  /// re-arms after each fire.
  int? get nextSubscriptionRetryAt {
    if (_owedUnsubscribes.isNotEmpty || _owedWhisperLeaves.isNotEmpty) {
      // Owed frames ride ahead of the next frame written. On a socket that stays idle they go out one
      // ack window after this is first read, so a write that keeps throwing is not retried in a loop.
      // Paying the last of them forgets the deadline; see [_dropPaidOwedDeadline].
      _owedFlushAt ??= _retryClock.elapsedMilliseconds + resubscribeAckTimeoutMs;
    }

    int? next;

    for (final deadline in <int>[..._retries.deadlines.values, ..._resubscribeSlots.values, if (_owedFlushAt case final owedAt?) owedAt]) {
      if (next == null || deadline < next) {
        next = deadline;
      }
    }

    return next;
  }

  /// The server's retry hint on a subscription error, in milliseconds and clamped to
  /// [maxRetryAfterMs], or null when it names no delay this client can honour. A bool is not a
  /// `num`, so `true` is refused as well.
  static int? _retryHintMs(Map<String, Object?> envelope) {
    final delay = envelope['retryAfterMs'];

    if (delay is! num || !delay.isFinite || delay < 0) {
      return null;
    }

    return (delay < maxRetryAfterMs ? delay : maxRetryAfterMs).round();
  }

  // ─── Whisper and rooms ────────────────────────────────────────────────────

  /// Joins [topic] and calls [listener] with every whisper sent to it, from any
  /// member. The join goes out now if a socket is attached, and again after each
  /// reconnect. Returns the handle that leaves it; the last listener to leave
  /// sends `whisper_unsubscribe`.
  ///
  /// A denied join is silent. [onError] receives the refusals the shard does
  /// report: `NOT_IMPLEMENTED` for a topic its delivery mode cannot serve, and
  /// `TOO_MANY_WHISPER_TOPICS` when the socket has used its 256 whisper
  /// authorizations (one per distinct topic joined and per distinct non-room
  /// topic sent to, since a room send is authorized on each message and takes
  /// none; a reconnect resets them), which every joined topic receives. A
  /// listener that joins a topic after this socket's `NOT_IMPLEMENTED` refusal
  /// of it is handed that refusal too; `TOO_MANY_WHISPER_TOPICS` reaches only
  /// the listeners registered when it arrives.
  ///
  /// A join whose write throws takes its registration with it before the throw
  /// propagates; since the join may have reached the shard, a leave is written
  /// when no listener is left. A join written for a listener after its call
  /// returned (one that waited for a leave in flight) can only fail later: the
  /// topic's [onError] callbacks then receive a [whisperJoinFailed] error,
  /// unless the socket it was written to has been replaced, and the topic stays
  /// unjoined until the next listener on it, whose call writes the join again,
  /// or the next attach.
  LunoraUnsubscribe whisperSubscribe(String topic, LunoraDataCallback listener, {LunoraErrorCallback? onError}) {
    final listeners = _whisperListeners[topic];
    // This registration's own, so a refusal checks this registration is still open even when
    // another one passed the same onError.
    final handler = onError == null ? null : _WhisperErrorHandler(onError);

    if (handler != null) {
      (_whisperErrorCallbacks[topic] ??= <_WhisperErrorHandler>[]).add(handler);
    }

    if (listeners == null) {
      _whisperListeners[topic] = <LunoraDataCallback>[listener];

      final sender = _send;

      if (sender != null) {
        _syncWhisperTopic(topic, sender, _attachGeneration, (listener: listener, onError: handler));
      }
    } else {
      listeners.add(listener);

      final sender = _send;
      final state = _whisperMemberships[topic];
      // A join that failed after its caller returned left the topic unjoined with listeners on it.
      final retrying = sender != null && state != null && state.generation == _attachGeneration && state.failed && state.joined != true;

      if (retrying) {
        _syncWhisperTopic(topic, sender, _attachGeneration, (listener: listener, onError: handler));
      }

      // A call that wrote the join has heard that join's verdict on the frame path already.
      final kept = retrying ? null : _whisperRefusals[topic];
      final refusal = kept != null && kept.$1 == _attachGeneration ? kept.$2 : null;

      if (refusal != null && onError != null) {
        try {
          onError(refusal);
        } on Object {
          // Isolated as on the frame path: a throwing onError must not fail the join.
        }
      }
    }

    var subscribed = true;

    return () {
      if (!subscribed || !_whisperListeners.containsKey(topic)) {
        return;
      }

      subscribed = false;

      final sender = _send;

      if (_leaveWhisper(topic, listener, handler) && sender != null) {
        _syncWhisperTopic(topic, sender, _attachGeneration);
      }
    };
  }

  /// Makes [topic] joined on the socket of attach [generation] exactly while it has listeners.
  ///
  /// The sender is the caller's code and can join or leave [topic] while it writes, so membership
  /// writes are serialised per topic and socket: a change made while one is written writes nothing
  /// itself, and the writer, once its frame returns, compares the topic's listeners with the last
  /// frame written and writes again until they agree. A leave and a join then never land in the
  /// opposite order to the changes that asked for them.
  ///
  /// The first write is this caller's own, and its error is rethrown, with its stack, once the
  /// topic is put right; a later one is written on behalf of other changes, so its error is
  /// dropped. When the first write is [registration]'s join, a failure takes [registration] with it.
  void _syncWhisperTopic(
    String topic,
    LunoraFrameSender sender,
    int generation, [
    ({LunoraDataCallback listener, _WhisperErrorHandler? onError})? registration,
  ]) {
    var state = _whisperMemberships[topic];

    if (state == null || state.generation != generation) {
      state = _whisperMemberships[topic] = _WhisperMembership(generation);
    }

    // A listener change, so a frame the socket refused may be asked for again.
    state.failed = false;

    if (state.writing) {
      return;
    }

    state.writing = true;

    Object? error;
    StackTrace? stack;
    Object? deferredJoinError;
    // The registrations the failed join was written for: one opened during a later write gets its own join.
    var deferredJoinTargets = const <_WhisperErrorHandler>[];
    var first = true;

    try {
      while (generation == _attachGeneration) {
        final joining = _whisperListeners.containsKey(topic);

        if (joining == state.joined || (joining && state.failed)) {
          break;
        }

        if (joining) {
          // The refusal kept for an earlier join is not this one's verdict.
          _whisperRefusals.remove(topic);
          // Taken before the join is written, which writes owed leaves ahead of itself.
          _owedWhisperLeaves.remove(topic);
          _dropPaidOwedDeadline();
        }

        try {
          sender(joining ? buildWhisperSubscribeFrame(topic) : buildWhisperUnsubscribeFrame(topic));
          state.joined = joining;
        } on Object catch (caught, trace) {
          if (joining) {
            // The join may have reached the shard before it threw: unknown, so the next turn writes a
            // leave when no listener is left and a join otherwise.
            state.joined = null;
            // Taking the registration is a listener change: the ones left, if any, still need their join.
            state.failed = !first || registration == null;
          } else {
            // The leave may have reached the shard before it threw, so the topic counts as left: the
            // next listener writes the join, and a duplicate join is harmless. After a join that may
            // have reached it too, the leave is owed to the socket.
            if (state.joined == null && generation == _attachGeneration) {
              _owedWhisperLeaves.add(topic);
            }

            state.joined = false;
          }

          if (first) {
            if (registration != null) {
              _leaveWhisper(topic, registration.listener, registration.onError);
            }

            error = caught;
            stack = trace;
          } else if (joining) {
            // A join written for listeners whose own calls returned: nobody else would hear of it.
            deferredJoinError = caught;
            deferredJoinTargets = List<_WhisperErrorHandler>.of(_whisperErrorCallbacks[topic] ?? const <_WhisperErrorHandler>[]);
          }
        }

        first = false;
      }
    } finally {
      state.writing = false;

      if (state.joined != true && !_whisperListeners.containsKey(topic) && identical(_whisperMemberships[topic], state)) {
        _whisperMemberships.remove(topic);
      }
    }

    // A failure on a socket the sender has since replaced is not the current listeners' to hear.
    if (deferredJoinError != null && generation == _attachGeneration) {
      final failure = LunoraSubscriptionError(whisperJoinFailed, '$deferredJoinError');

      for (final handler in deferredJoinTargets) {
        // An earlier callback may have closed this registration; it hears nothing after its close.
        if (!handler.active) {
          continue;
        }

        try {
          handler.onError(failure);
        } on Object {
          // Isolated as on the frame path: one throwing onError must not keep the failure from the rest.
        }
      }
    }

    if (error == null) {
      return;
    }

    final current = _send;

    // A socket the sender attached while the join was written rejoined the topic for the
    // registration the failure just took.
    if (registration != null && current != null && generation != _attachGeneration) {
      try {
        _syncWhisperTopic(topic, current, _attachGeneration);
      } on Object {
        // Secondary to the join's own failure, which is what the caller gets.
      }
    }

    Error.throwWithStackTrace(error, stack!);
  }

  /// Writes [frame] on [attachment]'s socket, the oldest owed whisper leave first. One owed leave per
  /// frame, so a leave that keeps throwing costs each frame one write; it stays owed and [frame] is
  /// written anyway, its own outcome being its caller's. A frame the leave's sender call writes is
  /// queued behind it, except a whisper: being ephemeral, that is reported unsent. Returns false,
  /// writing nothing, when the leave's sender call replaced, detached or closed the socket (the next
  /// socket's resend carries what still matters), or dropped what [frame] subscribes.
  bool _writeFrame(_Attachment attachment, Map<String, Object?> frame) {
    if (attachment.draining) {
      if (frame['type'] == 'whisper') {
        return false;
      }

      attachment.queued.add(frame);
      _holdFreeze(frame);

      return true;
    }

    final generation = attachment.generation;

    if (generation == _attachGeneration && _owedUnsubscribes.isNotEmpty) {
      // A re-subscribe written behind the unsubscribe is not out yet: a frame of the old stream
      // handled meanwhile must not move its query's cursor.
      _holdFreeze(frame);
      _writeOwedUnsubscribe(attachment, _takeOwedUnsubscribe());

      // Its sender call may have replaced the socket or dropped what [frame] subscribes.
      if (generation != _attachGeneration || !_frameStillWanted(frame)) {
        return false;
      }

      _liftFreeze(frame);
    }

    if (generation != _attachGeneration || _owedWhisperLeaves.isEmpty) {
      attachment.sender(frame);

      return true;
    }

    attachment.draining = true;
    // A re-subscribe written behind the leave is not out yet: a frame of the old stream handled
    // meanwhile must not move its query's cursor.
    _holdFreeze(frame);

    try {
      _writeOwedLeave(_owedWhisperLeaves.first, attachment.sender, generation);

      if (generation != _attachGeneration) {
        return false;
      }

      final wanted = _frameStillWanted(frame);

      if (wanted) {
        _liftFreeze(frame);
        attachment.sender(frame);
      }

      return wanted;
    } finally {
      _writeQueued(attachment);
    }
  }

  /// Writes the frames queued during [attachment]'s owed leave. Held until the queue is empty, so a
  /// frame written meanwhile queues behind them rather than overtaking them. Stops at a retired socket:
  /// the next socket's resend carries what still matters.
  void _writeQueued(_Attachment attachment) {
    try {
      while (attachment.draining && attachment.generation == _attachGeneration && attachment.queued.isNotEmpty) {
        final later = attachment.queued.removeAt(0);

        if (!_frameStillWanted(later)) {
          continue;
        }

        if (later['type'] == 'whisper_subscribe' && _owedWhisperLeaves.isNotEmpty) {
          // A leave that threw earlier in this queue may hold the slot this join needs.
          _writeOwedLeave(_owedWhisperLeaves.first, attachment.sender, attachment.generation);

          if (attachment.generation != _attachGeneration) {
            break;
          }
        } else if ((later['type'] == 'subscribe' || later['type'] == 'shape_subscribe') && _owedUnsubscribes.isNotEmpty) {
          // Likewise an unsubscribe that threw earlier, for the subscription slot this one needs.
          _writeOwedUnsubscribe(attachment, _takeOwedUnsubscribe());

          if (attachment.generation != _attachGeneration) {
            break;
          }

          if (!_frameStillWanted(later)) {
            continue;
          }
        }

        // Only now: a frame of the old stream handled while a write above was under way must not move
        // the cursor of a re-subscribe still waiting behind it.
        _liftFreeze(later);

        try {
          attachment.sender(later);
        } on Object catch (caught) {
          // Its caller has returned, so what its writer recorded is undone instead.
          _queuedFrameFailed(attachment, later, caught);
        }
      }
    } finally {
      attachment.draining = false;
      attachment.queued.clear();
    }
  }

  /// Writes every owed unsubscribe and whisper leave on [attachment]'s socket, and returns whether it
  /// ran. Skipped while a drain is under way: it writes what is owed ahead of its own frames.
  bool _flushOwed(_Attachment attachment) {
    final generation = attachment.generation;

    if (attachment.draining || generation != _attachGeneration) {
      return false;
    }

    final unsubscribes = _owedUnsubscribes.length;
    final topics = List<String>.of(_owedWhisperLeaves);

    // A frame written meanwhile queues behind these, as behind an owed leave.
    attachment.draining = true;

    try {
      // Counted, not drained: one that throws is owed again, at the back.
      for (var index = 0; index < unsubscribes && generation == _attachGeneration && _owedUnsubscribes.isNotEmpty; index++) {
        _writeOwedUnsubscribe(attachment, _takeOwedUnsubscribe());
      }

      for (final topic in topics) {
        _writeOwedLeave(topic, attachment.sender, generation);
      }
    } finally {
      _writeQueued(attachment);
    }

    return true;
  }

  bool _frameStillWanted(Map<String, Object?> frame) => switch (frame['type']) {
        'subscribe' => _subscriptions.containsKey(frame['id']),
        'shape_subscribe' => _shapeRegistry.isOpen(frame['id']! as String),
        _ => true,
      };

  /// The paced re-subscribe [frame] is, when its query still waits on it.
  ({_Subscription entry, bool wasPoisoned})? _pacedResend(Map<String, Object?> frame) {
    if (frame['type'] != 'subscribe') {
      return null;
    }

    final paced = _pacedResends[frame['id']];
    final entry = _subscriptions[frame['id']];

    return paced == null || entry == null || !identical(paced.frame, frame) ? null : (entry: entry, wasPoisoned: paced.wasPoisoned);
  }

  /// Freezes a queued re-subscribe's query again until the frame goes out.
  void _holdFreeze(Map<String, Object?> frame) {
    final paced = _pacedResend(frame);

    if (paced == null) {
      return;
    }

    _unsentReplays.add(frame['id']! as String);

    if (paced.wasPoisoned) {
      paced.entry.poisoned = true;
    }
  }

  /// Freezes the query of a replay [frame] whose write threw after an old-stream frame was dropped
  /// for it. A frame of the old stream handled while the write was under way may have moved the base
  /// and the cursor past the change the query lacks, together. Rewound alone, the cursor would no
  /// longer describe the base a mutation's confirmation is checked against; left, a resume from it
  /// would skip the change. So both stay and the next replay asks for a snapshot. A cursor an identity
  /// change cleared meanwhile stays clear the same way.
  void _refreeze(_Subscription entry, Map<String, Object?> frame) {
    final query = frame['query']! as Map<String, Object?>;

    entry.poisoned = true;

    if (entry.cursor != query['sinceSeq'] || entry.epoch != query['sinceEpoch']) {
      entry.snapshotOwed = true;
    }
  }

  /// Lifts the freeze [_holdFreeze] put back, as [frame] goes out.
  void _liftFreeze(Map<String, Object?> frame) {
    final paced = _pacedResend(frame);

    if (paced == null) {
      return;
    }

    _unsentReplays.remove(frame['id']);

    if (paced.wasPoisoned) {
      paced.entry.poisoned = false;
    }
  }

  /// Undoes what the writer of a queued frame that threw recorded: it counted the frame written. A
  /// paced re-subscribe goes back to the front of the line with its freeze, and another query
  /// subscribe is due for retry, each as one whose own write threw. A join counts as failed, so
  /// whispers to the room are refused until a listener writes it again, and the topic's listeners
  /// hear [whisperJoinFailed]; a leave is owed, as one that threw in its writer's turn. A later frame
  /// of the topic still queued decides the membership instead.
  void _queuedFrameFailed(_Attachment attachment, Map<String, Object?> frame, Object caught) {
    final kind = frame['type'];

    if (attachment.generation != _attachGeneration) {
      return;
    }

    if (kind == 'subscribe') {
      final id = frame['id']! as String;

      if (!_subscriptions.containsKey(id)) {
        return;
      }

      final paced = _pacedResend(frame);

      if (paced == null) {
        // A slot it held would otherwise wait out the ack deadline of a frame never sent.
        _releaseResubscribeSlot(id);
        _retries.restore(id, _retryClock.elapsedMilliseconds);

        return;
      }

      _pacedResends.remove(id);
      _unsentReplays.remove(id);

      if (paced.wasPoisoned) {
        _refreeze(paced.entry, frame);
      }

      // Its slot is held one more ack window rather than freed: nothing else pumps the line on a
      // socket that stays open, and the slot's deadline is the retry [nextSubscriptionRetryAt] reports.
      _resubscribeSlots[id] = _retryClock.elapsedMilliseconds + resubscribeAckTimeoutMs;
      _requeueFirst(id);

      return;
    }

    if (kind == 'unsubscribe' || kind == 'shape_unsubscribe') {
      final id = frame['id']! as String;

      // Its close has returned: the server would keep the subscription until the next reconnect.
      if (!_subscriptions.containsKey(id) && !_shapeRegistry.isOpen(id)) {
        _owedUnsubscribes[id] = frame;
      }

      return;
    }

    if (kind == 'shape_subscribe') {
      // A shape whose write threw is not re-sent, so its error callback hears it.
      try {
        _shapeRegistry.reportError(frame['id']! as String, LunoraSubscriptionError(null, 'shape subscribe was not written: $caught'));
      } on Object {
        // Isolated as on the frame path: a throwing onError must not end the drain.
      }

      return;
    }

    bool membership(Map<String, Object?> later) => later['type'] == 'whisper_subscribe' || later['type'] == 'whisper_unsubscribe';

    if (!membership(frame)) {
      return;
    }

    final topic = frame['topic']! as String;

    if (attachment.queued.any((later) => later['topic'] == topic && membership(later))) {
      return;
    }

    if (kind == 'whisper_unsubscribe') {
      // Owed even when the writer has dropped the topic's record with its last listener.
      _owedWhisperLeaves.add(topic);
    }

    final state = _whisperMemberships[topic];

    if (state == null || state.generation != attachment.generation) {
      return;
    }

    if (kind == 'whisper_unsubscribe') {
      state.joined = false;

      return;
    }

    state
      ..joined = null
      ..failed = true;

    final failure = LunoraSubscriptionError(whisperJoinFailed, '$caught');

    for (final handler in List<_WhisperErrorHandler>.of(_whisperErrorCallbacks[topic] ?? const <_WhisperErrorHandler>[])) {
      // An earlier callback may have replaced the socket, whose rejoin answers for itself.
      if (attachment.generation != _attachGeneration) {
        return;
      }

      // An earlier callback may have closed this registration; it hears nothing after its close.
      if (!handler.active) {
        continue;
      }

      try {
        handler.onError(failure);
      } on Object {
        // Isolated as on the frame path: one throwing onError must not keep the failure from the rest.
      }
    }
  }

  /// Takes the oldest owed unsubscribe off the owed frames, to write it.
  Map<String, Object?> _takeOwedUnsubscribe() {
    final frame = _owedUnsubscribes.remove(_owedUnsubscribes.keys.first)!;

    _dropPaidOwedDeadline();

    return frame;
  }

  /// Forgets the owed-frame deadline once the last owed frame is paid or superseded, so the next debt
  /// waits a whole ack window of its own instead of inheriting a deadline that may have passed. One
  /// whose write throws is owed again and arms a fresh one.
  void _dropPaidOwedDeadline() {
    if (_owedUnsubscribes.isEmpty && _owedWhisperLeaves.isEmpty) {
      _owedFlushAt = null;
    }
  }

  /// Owed again when it throws, at the back; its own failure is not the frame's caller's.
  void _writeOwedUnsubscribe(_Attachment attachment, Map<String, Object?> frame) {
    try {
      attachment.sender(frame);
    } on Object {
      if (attachment.generation == _attachGeneration) {
        _owedUnsubscribes.putIfAbsent(frame['id']! as String, () => frame);
      }
    }
  }

  void _writeOwedLeave(String topic, LunoraFrameSender sender, int generation) {
    if (generation != _attachGeneration || !_owedWhisperLeaves.remove(topic)) {
      return;
    }

    _dropPaidOwedDeadline();

    var state = _whisperMemberships[topic];

    if (state == null || state.generation != generation) {
      state = _whisperMemberships[topic] = _WhisperMembership(generation);
    }

    // Unknown again, so the topic's writer writes the leave, or the join a listener added since asks
    // for, in order with every other membership frame of the topic.
    state.joined = null;

    try {
      _syncWhisperTopic(topic, sender, generation);
    } on Object {
      // A leave that threw again is owed again, for the next frame.
    }
  }

  /// A topic whose last membership frame on the socket of attach [generation] differs from its
  /// listeners, and that no write is under way for nor was refused, or null when none is.
  String? _nextWhisperChange(int generation) {
    if (generation != _attachGeneration) {
      return null;
    }

    for (final topic in <String>{..._whisperListeners.keys, ..._whisperMemberships.keys}) {
      final state = _whisperMemberships[topic];
      final current = state != null && state.generation == generation ? state : null;

      if (current != null && (current.writing || current.failed)) {
        continue;
      }

      if (_whisperListeners.containsKey(topic) != (current == null ? false : current.joined)) {
        return topic;
      }
    }

    return null;
  }

  /// Removes one registration's callbacks from [topic], by identity, and forgets
  /// the topic with its last listener. Returns whether that was the last.
  bool _leaveWhisper(String topic, LunoraDataCallback listener, _WhisperErrorHandler? onError) {
    final current = _whisperListeners[topic];

    if (current == null) {
      return false;
    }

    _removeIdentical(current, listener);

    if (onError != null) {
      onError.active = false;

      final errorCallbacks = _whisperErrorCallbacks[topic];

      if (errorCallbacks != null) {
        _removeIdentical(errorCallbacks, onError);
      }
    }

    if (current.isNotEmpty) {
      return false;
    }

    _whisperListeners.remove(topic);
    _whisperErrorCallbacks.remove(topic);
    _whisperRefusals.remove(topic);

    return true;
  }

  static void _removeIdentical<T extends Object>(List<T> list, T value) {
    final index = list.indexWhere((entry) => identical(entry, value));

    if (index >= 0) {
      list.removeAt(index);
    }
  }

  /// Sends [data] to [topic]'s other members. Returns false, and sends nothing,
  /// when no socket is attached: a whisper is transient, so it is not queued. A
  /// room topic (`room:<name>`) with listeners here also returns false while its
  /// join is not yet written on the attached socket (it waits for a leave in
  /// flight, or failed): the shard drops a room message from a socket that has
  /// not joined the room.
  bool whisper(String topic, Object? data) {
    final sender = _send;

    if (sender == null || (topic.startsWith('room:') && _whisperJoinPending(topic))) {
      return false;
    }

    return sender(buildWhisperFrame(topic, data));
  }

  /// Whether [topic] has listeners but no join written on the attached socket. A
  /// write in flight may be a leave, with the join to follow it.
  bool _whisperJoinPending(String topic) {
    if (!_whisperListeners.containsKey(topic)) {
      return false;
    }

    final state = _whisperMemberships[topic];

    return state == null || state.generation != _attachGeneration || state.writing || state.joined != true;
  }

  /// Joins the room [name] (the topic `room:<name>`) and returns a handle to
  /// send to it and to leave it. It does not wait for an acknowledgement.
  /// [onError] is [whisperSubscribe]'s.
  LunoraRoom connectRoom(String name, LunoraDataCallback listener, {LunoraErrorCallback? onError}) {
    final topic = 'room:$name';

    return LunoraRoom._(this, topic, whisperSubscribe(topic, listener, onError: onError));
  }

  /// The `onError` callbacks an id-less error frame reaches. Whisper frames
  /// carry no id. The socket's authorization cap reaches every topic, whether
  /// or not the frame names one; `NOT_IMPLEMENTED` reaches the topic it names,
  /// and is kept for the listeners that join it later. No other id-less error
  /// is a whisper verdict.
  List<_WhisperErrorHandler> _whisperRefused(Object? topic, LunoraSubscriptionError error) {
    if (error.code == 'TOO_MANY_WHISPER_TOPICS') {
      return <_WhisperErrorHandler>[for (final handlers in _whisperErrorCallbacks.values) ...handlers];
    }

    if (error.code == 'NOT_IMPLEMENTED' && topic is String) {
      if (_whisperListeners.containsKey(topic)) {
        _whisperRefusals[topic] = (_attachGeneration, error);
      }

      return List<_WhisperErrorHandler>.of(_whisperErrorCallbacks[topic] ?? const <_WhisperErrorHandler>[]);
    }

    return const <_WhisperErrorHandler>[];
  }

  // ─── Inbound frames ───────────────────────────────────────────────────────

  /// Applies one server frame and returns its type. Unknown types are ignored,
  /// per the protocol's forward-compatibility rule.
  ///
  /// It applies a frame whatever socket it came from. Frames read from a socket go through the
  /// [LunoraFrameHandler] [attachSocket] returned for it instead, which ignores them once that
  /// socket is detached or replaced.
  String? handleFrame(String raw) => _handleFrame(raw, null);

  /// [handleFrame], ignoring the frame when [generation] is set and the socket of that attach
  /// generation is no longer the attached one.
  String? _handleFrame(String raw, int? generation) {
    // A superseded socket's late frame belongs to subscriptions the next socket has re-sent:
    // applying it would move their cursor, and it would free a slot the new socket's re-subscribe
    // still holds.
    if (generation != null && (_closed || generation != _attachGeneration)) {
      return null;
    }

    if (raw == 'lunora-ping' || raw == 'lunora-pong') {
      return null;
    }

    final Object? parsed;

    try {
      parsed = jsonDecode(raw);
    } on FormatException {
      // Non-JSON frames are ignored by the client parser, not fatal.
      return null;
    }

    if (parsed is! Map<String, Object?>) {
      return null;
    }

    // ANY frame bearing a re-sent subscription's id proves the server has taken it off its plate: an
    // `ack`, but equally the `error` that refuses it or a `data` that overtakes its ack. Releasing
    // here rather than per type keeps an unanticipated frame, or a case that returns early, from
    // stalling the drain.
    final id = parsed['id'];
    final pacedSender = _send;
    final pacedGeneration = _attachGeneration;
    // Except a slot held by a replay not yet on the socket, waiting its turn after its write threw or
    // queued behind an owed whisper leave: the frame answers the stream the replay never reached.
    final released = id is String && !_resubscribeQueued.contains(id) && !_unsentReplays.contains(id) && _releaseResubscribeSlot(id);

    try {
      return _dispatch(parsed);
    } finally {
      // Pumped once this frame is applied, whichever case returns: a write the pump makes can replace
      // the socket, and a frame read before that must not land after the new socket's.
      if (released && pacedSender != null) {
        _pumpResubscribes(pacedSender, pacedGeneration, raiseErrors: false);
      }
    }
  }

  String? _dispatch(Map<String, Object?> frame) {
    final kind = frame['type'] is String ? frame['type'] as String : null;
    final id = frame['id'] is String ? frame['id'] as String : null;

    // The server answered this subscription, so a retry it was waiting on is moot. A `data`, `delta`,
    // `resume` or `settled` cancels it only once applied, below: one that cannot be applied answers
    // nothing, and the retry's snapshot is what unfreezes the subscription. `error` cancels only by
    // carrying no hint, which the error case decides.
    if (id != null && kind == 'ack') {
      _retries.cancel(id);
    }

    // A frame of the old stream, handled while the query's replay waits behind an owed write: applied,
    // it would move the base and cursor past the position the replay was built to resume from.
    if (_unsentReplays.contains(id) && (kind == 'data' || kind == 'delta' || kind == 'resume' || kind == 'settled')) {
      // Dropped, it is a change the query lacks: a replay that then fails leaves it frozen, as one
      // poisoned before, so a later frame cannot move the cursor past the gap.
      final paced = _pacedResends[id];

      if (paced != null) {
        _pacedResends[id!] = (frame: paced.frame, wasPoisoned: true);
      }

      return kind;
    }

    switch (kind) {
      case 'data':
      case 'delta':
        final entry = id == null ? null : _subscriptions[id];

        // A poisoned subscription ignores later deltas. Only a `data` frame clears the
        // poison, and it does so after its payload decodes (below), so a malformed
        // snapshot leaves the stale base and the cursor where they were.
        if (entry != null && entry.poisoned && kind != 'data') {
          return kind;
        }

        // The older of two seeds of one subscription (a re-sent subscribe), landing last: applied, it rolls
        // the value and the resume cursor back. It answers nothing, so a pending retry stays armed. Cursors
        // compare only within one epoch, and only against a value the subscription holds.
        if (kind == 'data' && entry != null && entry.hasServerBase) {
          final seedCursor = frame['cursor'];
          final heldCursor = entry.serverCursor;
          final seedEpoch = frame['epoch'];

          if (seedCursor is int && heldCursor != null && seedEpoch is String && seedEpoch == entry.epoch && seedCursor < heldCursor) {
            return kind;
          }
        }

        Object? value;

        try {
          value = decodeWire(frame['data'] ?? frame['delta']);
        } on WireFormatException catch (error) {
          // A malformed payload belongs on the subscription's error callback,
          // not on the socket read loop's stack. Letting it escape ended that
          // loop — and with it every OTHER subscription on this client — over one
          // bad frame.
          entry?.pendingRun = null;

          // A refused run frame is a lost row change, like an unmergeable one: freeze so the cursor
          // stays before it, reported once, when the freeze starts.
          if (entry != null && kind == 'delta') {
            entry.poisoned = true;
            entry.onError?.call(LunoraSubscriptionError('WIRE_DECODE_FAILED', error.message));

            return kind;
          }

          entry?.onError?.call(LunoraSubscriptionError('INVALID_FRAME', error.message));

          return 'error';
        }

        // A `delta` that is a row change merges into the server base, not the
        // displayed value, which may carry an optimistic overlay re-folded below.
        // `data` wins when both are present, as it does for the decode above.
        if (frame['data'] == null && entry != null && isMutationDelta(value)) {
          // With no base, or a committed null, the row change cannot merge and is held like any other.
          // Merged onto the held run when there is one, so a run builds on itself and not on the committed base.
          final held = entry.pendingRun;
          final merged = held != null
              ? applyDelta(held, value! as Map<String, Object?>)
              : entry.hasServerBase
                  ? applyDelta(entry.serverBase, value! as Map<String, Object?>)
                  : null;

          // Unmergeable against a base we hold. The reference re-snapshots here;
          // this port has no resubscribe-for-snapshot path, so the previous value
          // is kept. The cursor is NOT advanced, and the subscription is poisoned:
          // a later frame of the same run carries the cursor, and honouring it
          // would resume past this change. Poisoned deltas are ignored until a
          // `data` frame or a resend, so a reconnect replays from before it.
          if (merged == null) {
            entry.poisoned = true;
            entry.pendingRun = null;
            // Reported once, when the freeze starts: an app that stays silent shows a stale list.
            entry.onError
                ?.call(LunoraSubscriptionError('delta_unmergeable', 'row change could not be merged; subscription frozen until a snapshot or resubscribe'));

            return kind;
          }

          // `more` holds the frame: nothing publishes and no cursor, epoch or layer moves until
          // the run's last frame, so a drop mid-run resumes from before the whole run.
          if (frame['more'] == true) {
            entry.pendingRun = merged;

            return kind;
          }

          entry.pendingRun = null;
          value = merged;
        }

        if (entry != null) {
          // Order matters, and matches the reference client: record the
          // authoritative value, advance the cursor, drop the layers the server
          // has now confirmed, and only then display the base re-folded through
          // whatever is still pending. Notifying before the drop would show the
          // confirmed write twice — once in the new base and once in its own
          // overlay.
          if (kind == 'data') {
            // A snapshot is authoritative, so it supersedes the dropped change, and a replay whose
            // write then fails keeps this snapshot's base and cursor together.
            entry
              ..poisoned = false
              ..snapshotOwed = false;

            final paced = _pacedResends[id];

            if (paced != null) {
              _pacedResends[id!] = (frame: paced.frame, wasPoisoned: false);
            }
          }

          // Whatever is held was built on a base this frame replaces or settles.
          entry.pendingRun = null;

          entry.serverBase = value;
          entry.hasServerBase = true;
          _retries.cancel(id);
          _advance(entry, frame);
          dropConfirmedLayers(entry, entry.serverCursor);
          notifyTarget(entry, foldOptimistic(value, entry.layers));
        }

        return kind;
      case 'resume':
      case 'settled':
        final entry = id == null ? null : _subscriptions[id];

        if (entry != null && entry.poisoned) {
          return kind;
        }

        if (entry != null) {
          // A resume restarts the stream the run was part of. A `settled` frame mid-run
          // discards it too, and must not advance the cursor: the run's frames were never
          // taken, so a resume from past them would skip the whole run. It freezes the
          // subscription as well, until a `data` frame or a resend.
          final heldRun = entry.pendingRun != null;

          entry.pendingRun = null;

          if (kind == 'settled' && heldRun) {
            entry.poisoned = true;

            return kind;
          }

          _retries.cancel(id);
          _advance(entry, frame);

          // A `resume`/`settled` frame advances the cursor without a value
          // change — but a write whose result was byte-identical for this query
          // still committed at or under that cursor, so its layer is now
          // confirmed. Sweeping here too is what stops a no-visible-change write
          // leaving its overlay stuck forever.
          if (dropConfirmedLayers(entry, entry.serverCursor)) {
            notifyTarget(entry, foldOptimistic(entry.serverBase, entry.layers));
          }
        }

        return kind;
      case 'error':
        final envelope = frame['error'];
        final coded = envelope is Map<String, Object?> ? envelope : const <String, Object?>{};

        // The session expired. This is the credential's news, not the query's, so
        // it notifies and reaches no subscription, whether or not it has an id.
        if (coded['code'] == 'TOKEN_EXPIRED') {
          _notifyTokenExpired();

          return kind;
        }

        final detail = LunoraErrorDetail(coded);
        final error = LunoraSubscriptionError(
          coded['code'] is String ? coded['code'] as String : null,
          frame['message'] is String
              ? frame['message'] as String
              : coded['message'] is String
                  ? coded['message'] as String
                  : 'subscription error',
          detail.data,
          detail.hint,
          detail.why,
          detail.docsUrl,
        );

        if (id != null) {
          // A hint re-sends a query (cold) or a shape (from its checkpoint) once, replacing any pending
          // retry; no hint cancels it, since a retry cannot fix what the server has given up on. A
          // refusal for sending frames too fast is re-sent a bounded number of times in a row, then
          // stays reported.
          if (_subscriptions.containsKey(id) || _shapeRegistry.isOpen(id)) {
            final delay = _retryHintMs(coded);

            if (delay == null) {
              _retries.cancel(id);
            } else {
              // A late frame from a detached or closed socket must not arm a retry no sender can fire.
              _retries.refuse(id, _retryClock.elapsedMilliseconds + delay, rateLimited: error.code == 'TOO_MANY_FRAMES', armable: _send != null);
            }
          }

          _subscriptions[id]?.onError?.call(error);
          _shapeRegistry.reportError(id, error);
        } else if (!frame.containsKey('id')) {
          for (final handler in _whisperRefused(frame['topic'], error)) {
            // An earlier callback of this frame may have closed this registration; it hears nothing after its close.
            if (!handler.active) {
              continue;
            }

            try {
              handler.onError(error);
            } on Object {
              // The cap refusal reaches every joined topic: one handler must not keep it
              // from the rest, nor end frame handling.
            }
          }
        }

        return kind;
      case 'complete':
        // NON-DESTRUCTIVE, and that is the whole point: removing the entry
        // takes it out of the map `resendSubscriptions` walks, so the query
        // froze for the life of the process across every future reconnect, with
        // nothing reported. Fan a cancellation to the listener and leave the
        // registration in place; the next reconnect resubscribes it.
        const cancelled = LunoraSubscriptionError('SUBSCRIPTION_CANCELLED', 'subscription was cancelled by the server');

        if (id != null) {
          _subscriptions[id]?.onError?.call(cancelled);
        }

        return kind;
      case 'pokeStart':
        _shapeRegistry.beginPoke(frame);

        return kind;
      case 'pokePart':
        _shapeRegistry.bufferPokePart(frame);

        return kind;
      case 'pokeEnd':
        _shapeRegistry.applyPoke(frame, sender: _send);

        return kind;
      case 'whisper':
        final topic = frame['topic'];
        final listeners = topic is String && topic.isNotEmpty ? _whisperListeners[topic] : null;

        if (listeners == null) {
          return kind;
        }

        final Object? value;

        try {
          value = decodeWire(frame['data']);
        } on WireFormatException {
          // Dropped. A payload that does not decode is not the read loop's failure.
          return kind;
        }

        // A copy, so a listener that leaves its topic mid-delivery does not
        // change the list being walked.
        for (final listener in List<LunoraDataCallback>.of(listeners)) {
          // An app listener must not end frame handling, nor skip the listeners after it.
          try {
            listener(value);
          } on Object {
            // Deliberately not rethrown: see above.
          }
        }

        return kind;
      default:
        return kind;
    }
  }

  /// Record a frame's resume watermark — only when it IS one. A cursor that is
  /// not an integer, or an epoch that is not a string, is not a position in the
  /// changelog, and storing it verbatim resent `sinceSeq: "9"` on reconnect.
  void _advance(_Subscription entry, Map<String, Object?> frame) {
    final cursor = frame['cursor'];
    final epoch = frame['epoch'];

    if (cursor is int) {
      entry.cursor = cursor;
    }
    if (epoch is String) {
      entry.epoch = epoch;
    }
  }

  /// Replay one shard's queued writes, oldest first.
  ///
  /// Called for you on the transition to connected; public because a caller that
  /// knows connectivity came back some other way may want to trigger it. See
  /// [OfflineReplayer], which owns the ordering and classification rules.
  ///
  /// Returns the milliseconds the server asked the caller to wait before
  /// flushing again, when a replay came back rate-limited, and null otherwise.
  /// The client enforces it too — a flush inside the window is a no-op — so this
  /// is for a caller that schedules its own retry.
  Future<int?> flushOfflineQueue({String? shardKey}) => _replayer.flush(shardKey: shardKey);

  // ─── Optimistic updates ───────────────────────────────────────────────────

  /// Register this write's optimistic layers and return their settle handles,
  /// in application order.
  List<OptimisticLayerHandle> _applyOptimistic(String functionPath, Object? args, LunoraOptimistic? optimistic, LunoraOptimisticUpdate? update) {
    final handles = <OptimisticLayerHandle>[];

    if (optimistic != null) {
      // EVERY subscription on this exact query, not just one — see [_matching].
      for (final entry in _matching(functionPath, args)) {
        final handle = applyOptimisticLayer(entry, optimistic);

        if (handle != null) {
          handles.add(handle);
        }
      }
    }

    if (update != null) {
      final own = <OptimisticLayerHandle>[];

      try {
        update(_LocalStore(this, own), args);
      } on Object {
        // A throwing update unwinds ONLY its own writes, most recent first, and
        // is swallowed — a buggy optimistic update must not fail the mutation
        // and must not leave a partial patch live.
        rollbackOptimistic(own);

        return handles;
      }

      handles.addAll(own);
    }

    return handles;
  }

  /// Every subscription watching `(functionPath, args)`.
  ///
  /// The single most subtle rule in this file — which queries a prediction
  /// applies to — so it lives in one place. The reference client de-duplicates
  /// subscriptions by key and therefore always finds at most one; this transport
  /// gives each `subscribe` call its own id, matching its sibling ports, so a
  /// query two widgets are watching has two states and both must see it.
  List<_Subscription> _matching(String functionPath, Object? args) {
    final key = lunoraSubscriptionKey(functionPath, args);

    return <_Subscription>[
      for (final entry in _subscriptions.values)
        if (entry.argsKey == key) entry
    ];
  }

  // ─── Offline queue ────────────────────────────────────────────────────────

  Future<Object?> _enqueue(
    String functionPath,
    Object? args,
    String? shardKey,
    String id,
    List<OptimisticLayerHandle> handles,
    bool Function()? precondition,
  ) {
    final completer = Completer<Object?>();

    _queue.enqueue(
      QueuedMutation(
        id: id,
        functionPath: functionPath,
        args: args,
        shardKey: shardKey,
        // Bound at enqueue so the write can only ever replay as whoever issued
        // it — see [flushOfflineQueue].
        identity: transport.identityFingerprint(),
        // Stamped at enqueue and replayed under, so a write queued by this
        // session keeps its dedup namespace across a restart.
        clientId: transport.clientId,
        completer: completer,
        precondition: precondition,
        onCommit: (cursor) {
          for (final handle in handles) {
            handle.confirm(cursor);
          }
        },
        onReject: (_) => rollbackOptimistic(handles),
      ),
    );

    return completer.future;
  }
}

/// One [LunoraClient.whisperSubscribe] call's `onError`.
class _WhisperErrorHandler {
  _WhisperErrorHandler(this.onError);

  final LunoraErrorCallback onError;

  /// Cleared when the registration is removed, so a refusal already being fanned out skips it
  /// without searching the topic's list.
  bool active = true;
}

/// One attached socket's sender, and the owed whisper leave being written on it, for
/// [LunoraClient._writeFrame].
class _Attachment {
  _Attachment(this.sender, this.generation);

  final LunoraFrameSender sender;
  final int generation;

  /// Set while an owed leave is written, and then the frames [queued] behind it: a frame its sender
  /// calls write meanwhile is queued and written after it, in order, since the shard caps the topics a
  /// socket may join and the leave may hold the slot a join needs.
  bool draining = false;
  final List<Map<String, Object?>> queued = <Map<String, Object?>>[];
}

/// One topic's membership on one attached socket, for [LunoraClient._syncWhisperTopic].
class _WhisperMembership {
  _WhisperMembership(this.generation);

  final int generation;

  /// The last frame written for the topic, true for a join. A join that throws sets it to null, since
  /// the join may have reached the shard first, so the writer then writes whichever frame the
  /// listeners left ask for; a leave that throws clears it for the same reason, and after an unknown
  /// join leaves the topic in the client's owed leaves.
  bool? joined = false;

  /// Set while a writer is writing; a change made meanwhile is written by it.
  bool writing = false;

  /// The last join threw, so the writer stops until a listener change asks again.
  bool failed = false;
}

/// A joined room, from [LunoraClient.connectRoom].
class LunoraRoom {
  LunoraRoom._(this._client, this.topic, this._leave);

  final LunoraClient _client;

  /// The whisper topic this room is joined on, `room:<name>`.
  final String topic;

  final LunoraUnsubscribe _leave;

  bool _closed = false;

  /// Sends [message] to the room's other members. False when it was not sent:
  /// no socket is attached, the room's join is not yet written on it, or the
  /// room has been closed; see [LunoraClient.whisper].
  bool send(Object? message) => !_closed && _client.whisper(topic, message);

  /// Leaves the room. Calling it again does nothing.
  void close() {
    _closed = true;
    _leave();
  }
}

/// The store handed to a mutation's [LunoraOptimisticUpdate].
///
/// Every `setQuery` registers a constant layer through the same engine the
/// per-call `optimistic` transform uses, so the whole multi-query patch rebases
/// onto incoming frames and settles together on the write's commit cursor.
class _LocalStore implements OptimisticLocalStore {
  _LocalStore(this._client, this._handles);

  final LunoraClient _client;

  /// The handles THIS update produced, kept apart from the mutation's own so a
  /// throwing update can unwind exactly its own writes and nothing else.
  final List<OptimisticLayerHandle> _handles;

  @override
  Object? getQuery(String functionPath, {Object? args}) {
    final matches = _client._matching(functionPath, args);

    // Any match will do: they are all watching the same query, so their
    // displayed values agree.
    return matches.isEmpty ? null : matches.first.lastValue;
  }

  @override
  List<({Object? args, Object? value})> getAllQueries(String functionPath) => <({Object? args, Object? value})>[
        for (final entry in _client._subscriptions.values)
          if (entry.functionPath == functionPath) (args: entry.args, value: entry.lastValue),
      ];

  @override
  void setQuery(String functionPath, Object? value, {Object? args}) {
    for (final entry in _client._matching(functionPath, args)) {
      // A CONSTANT layer — see `optimistic.dart` for what that masks.
      final handle = applyOptimisticLayer(entry, (_) => value);

      if (handle != null) {
        _handles.add(handle);
      }
    }
  }
}

/// The stable subscription key for a call, as `protocol/README.md` §3 defines
/// it. Exposed because a caller de-duplicating its own subscriptions needs the
/// same key the server and the reference client compute.
///
/// Absent args key as `{}`, which is what actually goes on the wire — every
/// frame builder sends `args ?? {}`. Without the normalisation a subscription
/// opened with no args and a mutation fired with an empty map would compute
/// different keys for the same query, and an optimistic update would silently
/// find nothing to patch.
String lunoraSubscriptionKey(String functionPath, Object? args, {String? shardKey}) =>
    '$functionPath::${stableWireKey(args ?? const <String, Object?>{})}::${shardKey ?? ''}';
