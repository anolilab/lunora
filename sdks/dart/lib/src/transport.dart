/// The HTTP half of the client: where a deployment lives, who is calling, and
/// how one request is made.
///
/// Its own file because none of it is stateful in the way the rest of the client
/// is. It holds the origin, the injected poster and the two auth fields, and
/// every method over them is either pure or one round trip — so the replay
/// engine can take a transport and a queue as its two collaborators instead of
/// half a dozen injected closures.
library;

import 'dart:convert';

import 'errors.dart';
import 'offline_queue.dart' show nextMutationId;
import 'wire.dart';

/// The single endpoint every query/mutation/action posts to.
const String lunoraRpcPath = '/_lunora/rpc';

/// The batched-RPC endpoint, used only to replay a queued flush of more than one
/// write. See `protocol/README.md` §4.3.
const String lunoraRpcBatchPath = '/_lunora/rpc-batch';

/// Hard cap on entries in one batch, mirroring the worker's own. A Durable
/// Object replays a batch sequentially on its single thread, so an unbounded one
/// would pin a shard; a longer flush is chunked.
const int lunoraMaxBatchEntries = 500;

/// Byte budget for one batch body: the worker's own 1 MiB cap
/// (`packages/runtime/src/body-readers.ts`) less 64 KiB of headroom, written as
/// the subtraction so the derivation stays visible.
///
/// The entry cap alone is blind to size: 500 writes carrying bytes or long text
/// exceed a megabyte, the worker answers `413 PAYLOAD_TOO_LARGE`, and a
/// whole-batch coded envelope is a verdict on every entry — so a count-only
/// chunker settles 500 durable writes `rejected` that would each have committed
/// alone. The headroom covers the request line, the headers and the JSON framing
/// the per-entry estimate does not weigh. See `protocol/README.md` §4.3.
const int lunoraMaxBatchBytes = 1048576 - 65536;

/// The live-subscription endpoint.
const String lunoraWsPath = '/_lunora/ws';

/// One HTTP response, as the injected poster reports it.
class LunoraHttpResponse {
  const LunoraHttpResponse(this.status, this.body);

  final int status;
  final String body;
}

/// Performs one POST. Injected so the conformance suite runs with no network and
/// a consumer keeps its own HTTP stack, timeouts and retries.
typedef LunoraHttpPoster = Future<LunoraHttpResponse> Function(String url, Map<String, String> headers, String body);

/// What one RPC returned: the decoded value, and the CDC cursor the write
/// committed at when the server echoed one.
typedef LunoraRpcOutcome = ({Object? result, int? commitCursor});

/// The origin, the credentials and the one request shape everything else is
/// built from.
class LunoraTransport {
  LunoraTransport({required String url, this.post, String? authToken, String? authSubject, String? clientId})
      : baseUrl = url,
        _authSubject = authSubject,
        _authToken = null,
        clientId = clientId ?? _randomId() {
    if (authToken != null) {
      this.authToken = authToken;
    }
  }

  final String baseUrl;
  final LunoraHttpPoster? post;

  /// The bearer token sent on every RPC. Rotate it at any time; the next call
  /// picks it up. A token names the user it belongs to, so it is refused unless
  /// [authSubject] is set first (a [StateError]; the token is not set).
  String? get authToken => _authToken;

  set authToken(String? value) {
    if (value != null && _authSubject == null) {
      throw StateError('a token needs its identity: set authSubject before authToken');
    }

    _authToken = value;
    _tokenSubject = _authSubject;
  }

  String? _authToken;

  /// The [authSubject] in place when [authToken] was last set: whose token it is.
  String? _tokenSubject;

  /// Whether the current token, if any, was set under the current [authSubject].
  /// False between the two halves of an account switch, once the new subject is
  /// set and its token is not.
  bool get tokenMatchesSubject => _authToken == null || _tokenSubject == _authSubject;

  /// A stable subject — a user id — identifying who the client is acting as: the
  /// identity a queued write is stamped with. It is required while a token is
  /// set, and clearing it under a token is refused (a [StateError]).
  String? get authSubject => _authSubject;

  set authSubject(String? value) {
    if (value == null && _authToken != null) {
      throw StateError('the identity cannot be cleared while a token is set: set authToken to null first');
    }

    _authSubject = value;
  }

  String? _authSubject;

  /// Identifies THIS client to the server's idempotency bookkeeping.
  ///
  /// Load-bearing for exactly-once, and only visible when it is missing. The
  /// shard namespaces a caller's idempotency row by its verified user id, and an
  /// ANONYMOUS caller has none — so it falls back to this id, and with neither it
  /// cannot deduplicate at all. Every retry path in the offline queue would then
  /// re-apply a write the server had already committed.
  ///
  /// Minted per client unless supplied. A queued write is stamped with the id
  /// that ISSUED it and replays under that one, so a restart cannot move a
  /// pending write into a different namespace.
  final String clientId;

  /// Whether a request can be made at all.
  bool get canSend => post != null;

  /// Builds the `POST /_lunora/rpc` body. `shardKey` is omitted when null, which
  /// routes to the default shard.
  static Map<String, Object?> buildRpcBody(String functionPath, Object? args, {String? shardKey}) {
    final body = <String, Object?>{'args': encodeWire(args ?? const <String, Object?>{}), 'functionPath': functionPath};

    // Empty means ABSENT, not "the shard named `''`". The runtime disagrees — it
    // takes any string as a named shard and routes `''` to its own Durable
    // Object — while this client treats `''` and null as one shard everywhere it
    // matches a subscription or drains the queue (see `sameShard`). Sending it
    // would split those two views: a write submitted with `''` would replay
    // against a different shard than the subscription it updated.
    if (shardKey != null && shardKey.isNotEmpty) {
      body['shardKey'] = shardKey;
    }

    return body;
  }

  /// Returns the decoded result, or throws [LunoraApiException].
  ///
  /// [body] is the parsed JSON body, or null when it was not JSON. [status] is
  /// required for correctness, not diagnostics: `protocol/README.md` §4.2 says a
  /// non-2xx whose body carries no `error` envelope surfaces as an INTERNAL
  /// transport error. Without it a 502 with body `{"message":"…"}` returns null
  /// and throws nothing — the caller believes its mutation committed.
  static Object? parseRpcResponse(Object? body, {required int status}) {
    final error = replyError(body, status: status);

    if (error != null) {
      throw error;
    }

    return decodeResult((body! as Map<String, Object?>)['result']);
  }

  /// What a reply says went wrong, or null when it is a readable success.
  ///
  /// The ONE classification every path shares — a direct call, a lone replay, a
  /// whole-batch reply and a batch slot — so a durable write's fate cannot depend
  /// on how many siblings were queued with it:
  ///
  /// - A CODED envelope is the server's verdict, whatever the status: a coded
  ///   5xx is terminal, and the transient codes are recognised by code alone
  ///   (`isTransientFailure`).
  /// - A 413 without one is still `PAYLOAD_TOO_LARGE`, and terminal: an edge or
  ///   proxy refuses an oversized body with its own page before the worker can
  ///   answer, and re-queueing the identical body parks the queue forever.
  /// - Anything else without one — a non-2xx, or a body that is not a JSON
  ///   object — never came from a Lunora function, so it is transport: coded
  ///   `INTERNAL` and marked transient, never a language exception.
  static LunoraApiException? replyError(Object? body, {required int status}) {
    final envelope = body is Map<String, Object?> ? body['error'] : null;

    if (envelope is Map<String, Object?>) {
      return LunoraApiException(
        envelope['code'] is String ? envelope['code'] as String : 'INTERNAL',
        envelope['message'] is String ? envelope['message'] as String : 'request failed',
        _decodeData(envelope['data']),
      );
    }

    if (status == 413) {
      return const LunoraApiException(payloadTooLarge, 'HTTP 413 without an error envelope');
    }

    if (status < 200 || status > 299) {
      return LunoraApiException('INTERNAL', 'HTTP $status without an error envelope', null, true);
    }

    if (body is! Map<String, Object?>) {
      return LunoraApiException('INTERNAL', 'HTTP $status with a body that is not a JSON object', null, true);
    }

    return null;
  }

  /// An envelope's `data`, or null when it does not decode: the code and message
  /// are the verdict, and a detail the codec refuses must not turn it into a
  /// throw that loses it.
  static Object? _decodeData(Object? data) {
    try {
      return data == null ? null : decodeWire(data);
    } on WireFormatException {
      return null;
    }
  }

  /// A success's `result`, or [wireDecodeFailed] when it does not decode.
  static Object? decodeResult(Object? result) {
    try {
      return decodeWire(result);
    } on WireFormatException catch (error) {
      throw LunoraApiException(wireDecodeFailed, 'the call committed but its result cannot be wire-decoded: ${error.message}');
    }
  }

  /// Reads a response body as JSON, or null when it is not JSON. An empty body
  /// reads as `{}`.
  static Object? readBody(String body) {
    try {
      return body.isEmpty ? const <String, Object?>{} : jsonDecode(body);
    } on FormatException {
      return null;
    }
  }

  /// The headers every request carries.
  ///
  /// [token] is the bearer to send; a replay passes the one its pass was gated
  /// on, every other call passes the live [authToken].
  Map<String, String> requestHeaders({required String? token, String? mutationId, String? issuedBy}) {
    final headers = <String, String>{'content-type': 'application/json', 'x-lunora-client-id': issuedBy ?? clientId};

    if (token != null) {
      headers['authorization'] = 'Bearer $token';
    }
    // Per-entry in a batch, never on the outer request: a batch is one transport
    // hop but its entries are dispatched as independent single calls.
    if (mutationId != null) {
      headers['x-lunora-mutation-id'] = mutationId;
    }

    return headers;
  }

  /// Make one RPC. [issuedBy] overrides the client id, which a REPLAY needs: a
  /// restored write must land in the namespace that issued it.
  Future<LunoraRpcOutcome> rpc(String functionPath, {Object? args, String? shardKey, String? mutationId, String? issuedBy}) async {
    final outcome = await rpcUndecoded(functionPath, token: authToken, args: args, shardKey: shardKey, mutationId: mutationId, issuedBy: issuedBy);

    return (result: decodeResult(outcome.result), commitCursor: outcome.commitCursor);
  }

  /// [rpc] with the result left in its WIRE form, so a replay can decide what a
  /// committed write whose result does not decode means for it (it is still
  /// committed) instead of meeting the decode failure as an exception.
  Future<LunoraRpcOutcome> rpcUndecoded(String functionPath,
      {required String? token, Object? args, String? shardKey, String? mutationId, String? issuedBy}) async {
    final poster = post;

    if (poster == null) {
      throw const LunoraApiException('INTERNAL', 'no HTTP poster configured');
    }

    final response = await poster(
      join(lunoraRpcPath),
      requestHeaders(token: token, mutationId: mutationId, issuedBy: issuedBy),
      jsonEncode(buildRpcBody(functionPath, args, shardKey: shardKey)),
    );
    final body = readBody(response.body);
    final error = replyError(body, status: response.status);

    if (error != null) {
      throw error;
    }

    final success = body! as Map<String, Object?>;
    final cursor = success['commitCursor'];

    return (result: success['result'], commitCursor: cursor is int ? cursor : null);
  }

  /// The identity a queued write is stamped with, and gated on at replay: the
  /// subject, or null when none is set. A token is never the identity. An
  /// [authSubject] is stored as given: a user id identifies, it does not
  /// authenticate, so there is nothing there to protect.
  String? identityFingerprint() {
    final subject = authSubject;

    return subject == null ? null : 'subj:$subject';
  }

  /// The socket URL: the origin with its scheme swapped, plus the shard and,
  /// when given, the admin [ticket] as `?token=`. The session credential is
  /// never a URL parameter: it goes in `buildConnectFrame`'s `token`.
  String wsUrl({String? shardKey, String? ticket}) {
    var endpoint = join(lunoraWsPath);

    if (endpoint.startsWith('https://')) {
      endpoint = 'wss://${endpoint.substring('https://'.length)}';
    } else if (endpoint.startsWith('http://')) {
      endpoint = 'ws://${endpoint.substring('http://'.length)}';
    }

    final params = <String>[
      if (shardKey != null && shardKey.isNotEmpty) 'shard=${Uri.encodeQueryComponent(shardKey)}',
      if (ticket != null) 'token=${Uri.encodeQueryComponent(ticket)}',
    ];

    if (params.isEmpty) {
      return endpoint;
    }

    return '$endpoint${endpoint.contains('?') ? '&' : '?'}${params.join('&')}';
  }

  String join(String path) => '${baseUrl.endsWith('/') ? baseUrl.substring(0, baseUrl.length - 1) : baseUrl}$path';

  /// A process-unique id for [clientId] when the caller supplies none.
  static String _randomId() => nextMutationId();
}
