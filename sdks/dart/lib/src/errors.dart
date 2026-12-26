/// The coded errors the transport raises.
///
/// Their own file because both the client and the offline queue raise them, and
/// the queue must not import the client — the client imports the queue.
library;

import 'wire.dart';

/// A coded error: either an RPC error envelope from the server, or one of the
/// client-side terminal verdicts the offline queue produces.
///
/// The `code` is load-bearing beyond diagnostics. A replay classifies a failure
/// by whether it carries one: a coded error means the server answered and
/// rejected the write, which is terminal; an uncoded throw is a transport
/// failure, which is transient and re-queues.
class LunoraApiException implements Exception {
  const LunoraApiException(this.code, this.message, [this.data, this.transient = false, this.cause, this.hint, this.why, this.docsUrl]);

  final String code;
  final String message;
  final Object? data;

  /// The server's advice for a reader, each null when the envelope carried none
  /// or one of the wrong type. A hint sent as a list of lines is one string, the
  /// lines joined by a newline.
  final String? hint;
  final String? why;
  final String? docsUrl;

  /// The transport error behind a refusal that was raised instead of the raw
  /// throw, so the caller can still see why the write never reached the server.
  final Object? cause;

  /// The call never reached a verdict: a reply carrying no error envelope at all
  /// (an edge error page, a WAF block, a proxy, a body that is not a JSON
  /// object) other than a 413.
  ///
  /// Set where the reply is still in scope, because nothing downstream can
  /// recover it: [code] alone cannot tell an `INTERNAL` a function returned from
  /// the `INTERNAL` this client synthesises for a body that never came from one.
  /// A CODED envelope never sets it, whatever its status: a coded 5xx is the
  /// server's verdict, and is classified by its code alone on every replay path.
  final bool transient;

  @override
  String toString() => '$code: $message';
}

/// A subscription-scoped error the server pushed. [data] is the wire-decoded
/// `data` of the frame; [hint], [why] and [docsUrl] are as on
/// [LunoraApiException].
class LunoraSubscriptionError {
  const LunoraSubscriptionError(this.code, this.message, [this.data, this.hint, this.why, this.docsUrl]);

  final String? code;
  final String message;
  final Object? data;
  final String? hint;
  final String? why;
  final String? docsUrl;

  @override
  String toString() => '${code ?? 'ERROR'}: $message';
}

/// The `data`, `hint`, `why` and `docsUrl` an error envelope or frame carries.
///
/// A field of the wrong type is absent rather than an error: it is advice for a
/// reader, and a malformed one must not hide the code. Data the codec refuses is
/// dropped for the same reason.
class LunoraErrorDetail {
  LunoraErrorDetail(Map<String, Object?> envelope)
      : data = _decodeData(envelope['data']),
        hint = _hint(envelope['hint']),
        why = envelope['why'] is String ? envelope['why'] as String : null,
        docsUrl = envelope['docsUrl'] is String ? envelope['docsUrl'] as String : null;

  final Object? data;
  final String? hint;
  final String? why;
  final String? docsUrl;

  static Object? _decodeData(Object? data) {
    try {
      return data == null ? null : decodeWire(data);
    } on WireFormatException {
      return null;
    }
  }

  static String? _hint(Object? hint) {
    if (hint is String) {
      return hint;
    }

    if (hint is List<Object?> && hint.every((line) => line is String)) {
      return hint.join('\n');
    }

    return null;
  }
}

/// The queue was over `maxItems` and dropped its oldest entry.
const String offlineQueueOverflow = 'OFFLINE_QUEUE_OVERFLOW';

/// A queued write's `precondition` returned false just before replay, so the
/// write was discarded instead of being sent against state it no longer suits.
const String offlinePreconditionFailed = 'OFFLINE_PRECONDITION_FAILED';

/// An `onlineOnly` write was refused because the connection is not live, so it
/// was never queued, persisted or sent.
const String offlineNotQueued = 'OFFLINE_NOT_QUEUED';

/// A whisper join written for a listener after its `whisperSubscribe` call
/// returned failed, so the topic is not joined; see
/// `LunoraClient.whisperSubscribe`.
const String whisperJoinFailed = 'WHISPER_JOIN_FAILED';

/// The client was closed with writes still queued.
const String clientClosed = 'CLIENT_CLOSED';

/// A queued write's issuing identity no longer matches the client's, so it was
/// discarded rather than replayed as somebody else.
const String offlineIdentityChanged = 'OFFLINE_IDENTITY_CHANGED';

/// A queued write's args cannot be wire-encoded, so it can never succeed and was
/// settled terminally instead of re-queued.
///
/// Coded rather than surfaced as the raw codec exception, matching the sibling
/// ports: every other terminal drop here carries a code, and a consumer
/// classifying by exception type would need each language's codec error
/// hierarchy to spot this one.
const String offlineWriteUnencodable = 'OFFLINE_WRITE_UNENCODABLE';

/// Per-slot codes a batch reply uses for a shard or transport failure rather
/// than an application verdict — the server never decided anything about the
/// write.
///
/// They are the batch's counterpart of an uncoded throw on the single-call path,
/// and the distinction is load-bearing: a replay treats every OTHER coded error
/// as terminal, so without this list a shard that was briefly unreachable would
/// permanently reject a durable write the server never even saw.
const Set<String> transientBatchErrorCodes = <String>{'DELIVERY_FENCED', 'IDENTITY_UNAVAILABLE', 'SHARD_ERROR', 'SHARD_UNAVAILABLE'};

/// Codes that say "not now" rather than "no".
///
/// A rate-limited replay is the one verdict a durable queue must never honour:
/// the write is perfectly valid and the server is asking for it later, so
/// dropping it loses data for being punctual. The delay comes from the
/// envelope's `data.retryAfterMs` — see `protocol/fixtures/rpc.json`'s
/// `responseError.with-data`.
const Set<String> rateLimitErrorCodes = <String>{'TOO_MANY_REQUESTS'};

/// The worker's answer to a request body over its 1 MiB cap
/// (`packages/runtime/src/body-readers.ts`).
///
/// Coded, so it arrives as a whole-batch envelope — and every OTHER coded
/// envelope is a verdict on every entry in the batch, while this one is a verdict
/// on none of them.
const String payloadTooLarge = 'PAYLOAD_TOO_LARGE';

/// A restored record's args are not readable as wire values — the store was
/// corrupted, or written by an incompatible build.
///
/// Terminal: the record is purged and settled under this code rather than
/// replayed with substitute args, which would commit a DIFFERENT write than the
/// caller made.
const String offlineWriteUndecodable = 'OFFLINE_WRITE_UNDECODABLE';

/// A persisted write was stamped under another version than the queue's, so it
/// was purged rather than replayed against a schema it was not written for.
///
/// Terminal, and reported through `onSettled` with no awaiter: the caller that
/// queued it did not survive the restart, so this is the only report it gets.
const String offlineVersionStale = 'OFFLINE_VERSION_STALE';

/// The server answered with a success whose `result` does not wire-decode.
///
/// The write COMMITTED — only its value is unreadable — so a replay settles it
/// committed and attaches this error rather than retrying it, which could only
/// return the same undecodable result forever. A direct call throws it: the
/// caller cannot be handed a value, but it must be able to tell this apart from
/// a transport failure, where the write may never have reached the server.
const String wireDecodeFailed = 'WIRE_DECODE_FAILED';

/// Whether a failed replay may be retried, or is a verdict on the write.
///
/// ONE predicate for the single-call and batch replay paths alike. An uncoded
/// throw is a transport failure and always transient. A coded one is transient
/// when no envelope was read ([LunoraApiException.transient]), when the shard
/// never reached the write, when the server asked for it later, or when it
/// refused the credential rather than the write ([authReplayErrorCodes]) — and a coded
/// envelope is judged by its code alone, never by the HTTP status it came with.
bool isTransientFailure(Object error) =>
    error is! LunoraApiException ||
    error.transient ||
    transientBatchErrorCodes.contains(error.code) ||
    rateLimitErrorCodes.contains(error.code) ||
    authReplayErrorCodes.contains(error.code);

/// Codes that refused the CREDENTIAL, not the write.
///
/// A write queued offline replays with whatever bearer the client held when it
/// went offline, which has very often expired by the time it reconnects.
/// Settling the write on that refusal destroys the user's own durable write
/// over a problem one token refresh fixes, so it HOLDS: it stays queued and
/// persisted, and replays on the next flush — which setting a fresh token
/// starts by itself on every connected shard (see `LunoraClient.authToken`).
const Set<String> authReplayErrorCodes = <String>{'TOKEN_EXPIRED', 'UNAUTHENTICATED', 'UNAUTHORIZED'};

/// The longest delay a rate limit may hold a flush off for, matching the
/// reference client's own clamp.
///
/// The hint is the server's, but the ceiling is the client's: a limiter that
/// names an hour — a misconfiguration, a bug, a hostile intermediary — would
/// otherwise strand every durable write on the queue for that hour with nothing
/// able to shorten it.
const int maxRetryAfterMs = 60000;

/// How many times in a row a subscribe refused for sending frames too fast is re-sent at the
/// server's hint before the refusal stays reported and nothing more is sent. Any answer to the id
/// restarts the count.
const int maxRateLimitRetries = 5;

/// The first wait of a hintless replay backoff, doubled per consecutive answered
/// failure up to [maxRetryAfterMs] — the reference's `BASE_REPLAY_RETRY_DELAY_MS`.
const int baseReplayRetryDelayMs = 1000;

/// The wait before retrying a transient refusal that named no delay: exponential
/// in [attempt] (1-based), capped at [maxRetryAfterMs], then jittered across the
/// top half of that ceiling so clients refused by one limiter do not come back
/// in lockstep. [random] returns a value in `[0, 1)`.
int replayBackoffMs(int attempt, double Function() random) {
  final exponent = attempt < 1 ? 0 : (attempt - 1 > 16 ? 16 : attempt - 1);
  final raw = baseReplayRetryDelayMs * (1 << exponent);
  final ceiling = raw < maxRetryAfterMs ? raw : maxRetryAfterMs;

  return (ceiling * (0.5 + random() * 0.5)).round();
}

/// How long a rate-limited replay asks the caller to wait, if the envelope said,
/// clamped to [maxRetryAfterMs].
///
/// Null when the server named no delay — the caller then picks its own backoff
/// rather than hammering.
///
/// `protocol/README.md` §4.3 also allows the hint to arrive as a `Retry-After`
/// HEADER in whole seconds. This port cannot read it: the injected
/// [LunoraHttpPoster] surfaces `(status, body)` only, and widening that contract
/// to carry headers would change every consumer's poster for a value the RPC
/// plane's rate-limit envelope already carries.
int? retryAfterMs(Object error) {
  if (error is! LunoraApiException || !rateLimitErrorCodes.contains(error.code)) {
    return null;
  }

  final data = error.data;
  final delay = data is Map<String, Object?> ? data['retryAfterMs'] : null;

  if (delay is! int || delay <= 0) {
    return null;
  }

  return delay < maxRetryAfterMs ? delay : maxRetryAfterMs;
}
