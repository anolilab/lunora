/// The live-query retry hint: a subscription error's `retryAfterMs` schedules one
/// cold re-subscribe of its query, which the caller pulls through
/// `retryDueSubscriptions` at `nextSubscriptionRetryAt`.
///
/// Asserted against the `subscriptionRetry` and `rateLimitRetry` goldens in `protocol/fixtures/ws-frames.json`.
/// `subscriptionRetry` is not in `conformance-cases.json` yet, so only the case that replays its golden
/// re-subscribe calls `covers`; the refused-subscribe case is required there and does too.
///
/// Part of the conformance suite; `conformance.dart` owns `main()`.
library;

import 'dart:convert';

import 'package:lunora/lunora.dart';

import 'harness.dart';

Map<String, Object?> _retryGoldens() => fixture('ws-frames.json')['subscriptionRetry']! as Map<String, Object?>;

/// A client with `sub_1` subscribed on an open socket, holding the golden seed frame and nothing else.
LunoraClient _openSubscribed(Map<String, Object?> retry, List<Map<String, Object?>> sent, List<LunoraSubscriptionError> errors) {
  final client = LunoraClient(url: 'https://app.example');

  attachRecording(client, sent);
  client.subscribe('messages:list', args: <String, Object?>{'channel': 'general'}, onError: errors.add);
  sent.clear();
  client.handleFrame(jsonEncode(retry['seedFrame']));

  return client;
}

/// [_openSubscribed] with the golden hint delivered, so the retry is pending.
LunoraClient _hinted(Map<String, Object?> retry, List<Map<String, Object?>> sent) {
  final client = _openSubscribed(retry, sent, <LunoraSubscriptionError>[]);

  client.handleFrame(jsonEncode(retry['hintFrame']));

  return client;
}

/// The golden hint's error, with its delay replaced.
Map<String, Object?> _hintWithDelay(Object? retryAfterMs) => <String, Object?>{
      'id': 'sub_1',
      'type': 'error',
      'error': <String, Object?>{'code': 'SUBSCRIPTION_REFRESH_FAILED', 'message': 'refresh failed', 'retryAfterMs': retryAfterMs},
    };

/// The golden hint schedules exactly one cold re-subscribe at its deadline. Nothing is sent before it,
/// the frame sent at it is the cold subscribe golden, and it does not fire again.
void caseSubscriptionRetryFiresOneColdResubscribeAtTheHint() {
  covers('subscription_retry_hint_resubscribes_once');

  final retry = _retryGoldens();
  final sent = <Map<String, Object?>>[];
  final client = _hinted(retry, sent);
  final due = client.nextSubscriptionRetryAt;

  if (due == null) {
    check(false, 'the golden hint must schedule a retry');

    return;
  }

  equals(client.retryDueSubscriptions(nowMs: due - 1), 0, 'nothing may be sent before the retry is due');
  check(sent.isEmpty, 'nothing may be sent before the retry is due');
  equals(client.retryDueSubscriptions(nowMs: due), 1, 'the retry must send exactly one frame when due');
  equals(canonical(sent), canonical(<Object?>[retry['retryFrame']]), 'the retry must be the cold subscribe golden, with no resume cursor');
  equals(client.retryDueSubscriptions(nowMs: due + 60000), 0, 'a fired retry must not fire again');
  equals(client.nextSubscriptionRetryAt, null, 'no retry may remain pending once it has fired');
}

/// The hint is scheduled, and the error callback still fires once with the server's code.
void caseSubscriptionRetryLeavesTheErrorCallbackAsBefore() {
  final retry = _retryGoldens();
  final errors = <LunoraSubscriptionError>[];
  final client = _openSubscribed(retry, <Map<String, Object?>>[], errors);

  client.handleFrame(jsonEncode(retry['hintFrame']));

  equals(errors.length, 1, 'the error callback must still fire once for a hinted error');
  equals(errors.isEmpty ? null : errors.first.code, 'SUBSCRIPTION_REFRESH_FAILED', 'the error callback must still receive the server code');
  check(client.nextSubscriptionRetryAt != null, 'the hint must still schedule the retry alongside the callback');
}

/// A newer hint for the same subscription replaces the pending deadline, so the old one fires nothing.
void caseSubscriptionRetryLaterHintReplacesThePendingOne() {
  final retry = _retryGoldens();
  final sent = <Map<String, Object?>>[];
  final client = _hinted(retry, sent);
  final first = client.nextSubscriptionRetryAt!;

  client.handleFrame(jsonEncode(retry['laterHintFrame']));

  final second = client.nextSubscriptionRetryAt!;

  check(second > first, 'a later hint must push the pending retry later');
  equals(client.retryDueSubscriptions(nowMs: first), 0, 'the replaced retry must not fire at its old deadline');
  check(sent.isEmpty, 'the replaced retry must not send');
  equals(client.retryDueSubscriptions(nowMs: second), 1, 'the replacing retry must fire at its new deadline');
}

/// Each answering frame cancels the pending retry, so nothing is sent even far past its deadline.
void caseSubscriptionRetryCancelledByAnsweringFrames() {
  final retry = _retryGoldens();

  for (final cancel in objectList(retry['cancelFrames'])) {
    final sent = <Map<String, Object?>>[];
    final client = _hinted(retry, sent);
    final due = client.nextSubscriptionRetryAt!;

    client.handleFrame(jsonEncode(cancel['frame']));

    equals(client.nextSubscriptionRetryAt, null, 'a ${cancel['name']} frame must cancel the pending retry');
    equals(client.retryDueSubscriptions(nowMs: due + 60000), 0, 'a cancelled ${cancel['name']} retry must never send');
    check(sent.isEmpty, 'a cancelled ${cancel['name']} retry must not send');
  }
}

/// No hint, a hint that is not a finite number at or above zero, and a TOKEN_EXPIRED frame all schedule nothing.
void caseSubscriptionRetryIgnoresFramesWithoutAValidHint() {
  final retry = _retryGoldens();

  for (final rejected in objectList(retry['noRetryFrames'])) {
    final client = _openSubscribed(retry, <Map<String, Object?>>[], <LunoraSubscriptionError>[]);

    client.handleFrame(jsonEncode(rejected['frame']));

    equals(client.nextSubscriptionRetryAt, null, 'a ${rejected['name']} error must schedule no retry');
  }
}

/// An unsubscribe, a socket detach, a socket attach and close each cancel the pending retry.
void caseSubscriptionRetryCancelledByUnsubscribeSocketAndClose() {
  final retry = _retryGoldens();
  final sent = <Map<String, Object?>>[];
  final client = LunoraClient(url: 'https://app.example');

  attachRecording(client, sent);

  final unsubscribe = client.subscribe('messages:list', args: <String, Object?>{'channel': 'general'}, onError: (_) {});

  client.handleFrame(jsonEncode(retry['seedFrame']));
  client.handleFrame(jsonEncode(retry['hintFrame']));
  unsubscribe();

  equals(client.nextSubscriptionRetryAt, null, 'an unsubscribe must cancel the pending retry');

  final detached = _hinted(retry, <Map<String, Object?>>[]);

  detached.detachSocket();

  equals(detached.nextSubscriptionRetryAt, null, 'a socket detach must cancel the pending retry');

  final reattached = _hinted(retry, <Map<String, Object?>>[]);

  reattached.attachSocket((_) {});

  equals(reattached.nextSubscriptionRetryAt, null, 'a socket attach must cancel the pending retry');

  final closed = _hinted(retry, <Map<String, Object?>>[]);

  closed.close();

  equals(closed.nextSubscriptionRetryAt, null, 'closing the client must cancel the pending retry');
}

/// A late hint from a detached or closed socket arms nothing: no sender could fire it, and the
/// deadline would stay due until the next attach, or forever after close.
void caseSubscriptionRetryLateHintAfterDetachOrCloseSchedulesNothing() {
  final retry = _retryGoldens();
  final detached = _openSubscribed(retry, <Map<String, Object?>>[], <LunoraSubscriptionError>[]);

  detached.detachSocket();
  detached.handleFrame(jsonEncode(retry['hintFrame']));

  equals(detached.nextSubscriptionRetryAt, null, 'a hint arriving after detach must not arm a retry');

  final closed = _openSubscribed(retry, <Map<String, Object?>>[], <LunoraSubscriptionError>[]);

  closed.close();
  closed.handleFrame(jsonEncode(retry['hintFrame']));

  equals(closed.nextSubscriptionRetryAt, null, 'a hint arriving after close must not arm a retry');
}

Map<String, Object?> _limitedGoldens() => fixture('ws-frames.json')['rateLimitRetry']! as Map<String, Object?>;

/// An attached client holding `sub_1` (`shape == false`) or `shape_1`, with what it sent cleared; a
/// resumed shape has applied the shape poke sequence first.
LunoraClient _openRefusable(
    {required bool shape, required bool resume, required List<Map<String, Object?>> sent, required List<LunoraSubscriptionError> errors}) {
  final client = LunoraClient(url: 'https://app.example');

  attachRecording(client, sent);

  if (!shape) {
    client.subscribe('messages:list', args: <String, Object?>{'channel': 'general'}, onError: errors.add);
  } else {
    client.subscribeShape('roomMessages', args: <String, Object?>{'room': 'general'}, onRows: (_) {}, onError: errors.add);

    if (resume) {
      final pokes = (fixture('ws-frames.json')['shape']! as Map<String, Object?>)['pokeSequence']! as List<Object?>;

      for (final frame in pokes) {
        client.handleFrame(jsonEncode(frame));
      }
    }
  }

  sent.clear();

  return client;
}

/// A `subscribe` or `shape_subscribe` the shard refused for the socket's frame budget is re-sent once at the
/// hint, a bounded number of times in a row, and an answer or an unsubscribe starts the count over.
void caseSubscribeRefusedForRateIsRetriedAtTheHint() {
  covers('subscribe_refused_for_rate_is_retried_at_the_hint');

  final golden = _limitedGoldens();
  final delay = golden['retryAfterMs']! as int;
  final attempts = golden['maxAttempts']! as int;
  final resets = golden['resetFrames']! as List<Object?>;

  // One retry at the hint: cold for a query and a fresh shape, from the checkpoint for a resumed one.
  for (final (shape, resume) in <(bool, bool)>[(false, false), (true, false), (true, true)]) {
    final sent = <Map<String, Object?>>[];
    final errors = <LunoraSubscriptionError>[];
    final client = _openRefusable(shape: shape, resume: resume, sent: sent, errors: errors);
    final retryFrame = golden[!shape ? 'queryRetryFrame' : (resume ? 'shapeResumeRetryFrame' : 'shapeColdRetryFrame')];
    final before = client.retryClockMs;

    client.handleFrame(jsonEncode(golden[shape ? 'shapeRefusalFrame' : 'queryRefusalFrame']));

    final after = client.retryClockMs;
    final due = client.nextSubscriptionRetryAt;

    check(due != null, 'the refusal must schedule a retry');
    equals(canonical(errors.map((error) => error.code).toList()), canonical(<String?>['TOO_MANY_FRAMES']), 'the refusal still reaches the subscriber once');
    check(due != null && due >= before + delay && due <= after + delay, 'the deadline is the hint from now');
    equals(client.retryDueSubscriptions(nowMs: (due ?? 0) - 1), 0, 'not before the hint');
    equals(sent.length, 0, 'nothing is sent before the hint has elapsed');
    equals(client.retryDueSubscriptions(nowMs: due), 1, 'one frame at the hint');
    equals(canonical(sent), canonical(<Object?>[retryFrame]), 'the retry is the golden frame');
    equals(client.retryDueSubscriptions(nowMs: (due ?? 0) + 60000), 0, 'the retry fires once');
    equals(client.nextSubscriptionRetryAt, null, 'nothing remains pending');
  }

  // Bounded: after maxAttempts re-sends the next refusal is reported and schedules nothing.
  for (final shape in <bool>[false, true]) {
    final sent = <Map<String, Object?>>[];
    final errors = <LunoraSubscriptionError>[];
    final client = _openRefusable(shape: shape, resume: false, sent: sent, errors: errors);
    final refusal = jsonEncode(golden[shape ? 'shapeRefusalFrame' : 'queryRefusalFrame']);

    for (var attempt = 0; attempt < attempts; attempt++) {
      client.handleFrame(refusal);

      final due = client.nextSubscriptionRetryAt;

      check(due != null, 'a refusal within the bound schedules a retry');
      equals(client.retryDueSubscriptions(nowMs: due), 1, 'and it is sent');
    }

    equals(sent.length, attempts, 'maxAttempts re-sends');

    client.handleFrame(refusal);

    equals(client.nextSubscriptionRetryAt, null, 'past the bound nothing is scheduled');
    equals(client.retryDueSubscriptions(nowMs: client.retryClockMs + 3600000), 0, 'past the bound nothing is sent');
    equals(sent.length, attempts, 'the sent count is unchanged past the bound');
    equals(errors.length, attempts + 1, 'every refusal was reported');
  }

  // Only a rate-limit refusal is counted: a refresh-failure hint always schedules a retry.
  final hinted = _openRefusable(shape: false, resume: false, sent: <Map<String, Object?>>[], errors: <LunoraSubscriptionError>[]);

  for (var attempt = 0; attempt < attempts + 2; attempt++) {
    hinted.handleFrame(jsonEncode(_retryGoldens()['hintFrame']));

    check(hinted.nextSubscriptionRetryAt != null, 'only a rate-limit refusal is counted');
  }

  // The app's own limiter's code on a refresh failure is a refresh-failure hint too: every one is reported
  // and its retry is never ended by the bound.
  for (final shape in <bool>[false, true]) {
    final sent = <Map<String, Object?>>[];
    final errors = <LunoraSubscriptionError>[];
    final client = _openRefusable(shape: shape, resume: false, sent: sent, errors: errors);
    final appRefusal = jsonEncode(golden[shape ? 'shapeAppRefusalFrame' : 'queryAppRefusalFrame']);

    for (var attempt = 0; attempt < attempts + 2; attempt++) {
      client.handleFrame(appRefusal);

      final due = client.nextSubscriptionRetryAt;

      check(due != null, "the app's own limiter's hint is never ended by the bound");
      equals(client.retryDueSubscriptions(nowMs: due), 1, 'and it is sent');
    }

    equals(sent.length, attempts + 2, 'every app-level refusal is re-sent');
    equals(canonical(errors.map((error) => error.code).toList()), canonical(List<String?>.filled(attempts + 2, 'TOO_MANY_REQUESTS')), 'and reported');
  }

  // Its seed refused by the same limiter arrives with no hint: reported once, nothing scheduled.
  for (final shape in <bool>[false, true]) {
    final sent = <Map<String, Object?>>[];
    final errors = <LunoraSubscriptionError>[];
    final client = _openRefusable(shape: shape, resume: false, sent: sent, errors: errors);

    client.handleFrame(jsonEncode(golden[shape ? 'shapeAppSeedRefusalFrame' : 'queryAppSeedRefusalFrame']));

    equals(client.nextSubscriptionRetryAt, null, 'a hint-less refusal schedules nothing');
    equals(client.retryDueSubscriptions(nowMs: client.retryClockMs + 3600000), 0, 'nothing is re-sent');
    equals(sent.length, 0, 'and nothing was sent');
    equals(canonical(errors.map((error) => error.code).toList()), canonical(<String?>['TOO_MANY_REQUESTS']), 'reported once');
  }

  // An answer to the id restarts the count.
  for (final entry in resets) {
    final reset = entry! as Map<String, Object?>;
    final shape = reset['kind'] == 'shape';
    final sent = <Map<String, Object?>>[];
    final client = _openRefusable(shape: shape, resume: false, sent: sent, errors: <LunoraSubscriptionError>[]);
    final refusal = jsonEncode(golden[shape ? 'shapeRefusalFrame' : 'queryRefusalFrame']);

    // `delta`, `resume` and `settled` only apply to a subscription that holds a base.
    if (!shape) {
      client.handleFrame(jsonEncode(golden['querySeedFrame']));
    }

    for (var attempt = 0; attempt < attempts; attempt++) {
      client.handleFrame(refusal);
      client.retryDueSubscriptions(nowMs: client.nextSubscriptionRetryAt);
    }

    client.handleFrame(jsonEncode(reset['frame']));
    sent.clear();

    for (var attempt = 0; attempt < attempts; attempt++) {
      client.handleFrame(refusal);

      final due = client.nextSubscriptionRetryAt;

      check(due != null, 'the count starts over after ${reset['name']}');
      client.retryDueSubscriptions(nowMs: due);
    }

    equals(sent.length, attempts, 'a full bound of retries after the answer');
  }

  // A new socket owes its retries afresh, whether or not the old one was detached first.
  for (final shape in <bool>[false, true]) {
    for (final detachFirst in <bool>[true, false]) {
      final client = _openRefusable(shape: shape, resume: false, sent: <Map<String, Object?>>[], errors: <LunoraSubscriptionError>[]);
      final refusal = jsonEncode(golden[shape ? 'shapeRefusalFrame' : 'queryRefusalFrame']);

      for (var attempt = 0; attempt < attempts; attempt++) {
        client.handleFrame(refusal);
        client.retryDueSubscriptions(nowMs: client.nextSubscriptionRetryAt);
      }

      client.handleFrame(refusal);
      check(client.nextSubscriptionRetryAt == null, 'the bound is spent');

      if (detachFirst) {
        client.detachSocket();
      }

      client.attachSocket((_) {});
      client.handleFrame(refusal);
      check(client.nextSubscriptionRetryAt != null, 'a new socket owes its retries afresh');
    }
  }

  // Unsubscribing and detaching both cancel a pending shape retry.
  final sent = <Map<String, Object?>>[];
  final client = LunoraClient(url: 'https://app.example');

  attachRecording(client, sent);

  final unsubscribe = client.subscribeShape('roomMessages', args: <String, Object?>{'room': 'general'}, onRows: (_) {});

  client.handleFrame(jsonEncode(golden['shapeRefusalFrame']));
  sent.clear();
  unsubscribe();

  equals(client.nextSubscriptionRetryAt, null, 'an unsubscribe cancels the retry');
  equals(client.retryDueSubscriptions(nowMs: client.retryClockMs + 3600000), 0, 'nothing is re-sent for an unsubscribed shape');
  equals(canonical(sent.map((frame) => frame['type']).toList()), canonical(<Object?>['shape_unsubscribe']), 'only the shape_unsubscribe was sent');

  client.subscribeShape('roomMessages', args: <String, Object?>{'room': 'general'}, onRows: (_) {});
  client.handleFrame(jsonEncode(<String, Object?>{...(golden['shapeRefusalFrame']! as Map<String, Object?>), 'id': 'shape_2'}));
  client.detachSocket();

  equals(client.nextSubscriptionRetryAt, null, 'a detach cancels the pending retry');
}

/// A hint above [maxRetryAfterMs] is clamped to it: a 3600000 ms hint is due well before an hour.
void caseSubscriptionRetryClampedToMaxRetryAfter() {
  final retry = _retryGoldens();
  final client = _openSubscribed(retry, <Map<String, Object?>>[], <LunoraSubscriptionError>[]);

  client.handleFrame(jsonEncode(_hintWithDelay(3600000)));

  // The clock starts at client construction, so an unclamped deadline (3600000 + a few ms) is past
  // this instant, and a clamped one (60000 + a few ms) is not.
  equals(client.retryDueSubscriptions(nowMs: 3599999), 1, 'a 3600000 ms hint must be clamped to maxRetryAfterMs');
}

/// An attached client whose `sub_1` and `sub_2` each hold a pending retry, writing through [sender].
LunoraClient _twoHinted(LunoraFrameSender sender) {
  final client = LunoraClient(url: 'https://app.example')..attachSocket(sender);

  for (final channel in <String>['a', 'b']) {
    client.subscribe('messages:list', args: <String, Object?>{'channel': channel});
  }

  for (final id in <String>['sub_1', 'sub_2']) {
    client.handleFrame(jsonEncode(<String, Object?>{..._hintWithDelay(5000), 'id': id}));
  }

  return client;
}

/// A sender that throws stops the batch, and the retries it never wrote stay due.
void caseSubscriptionRetryFailedWriteKeepsUnsentRetriesDue() {
  var failing = false;
  var subscribes = 0;
  final client = _twoHinted((frame) {
    if (frame['type'] != 'subscribe') {
      return;
    }

    if (failing) {
      failing = false;

      throw StateError('socket write failed');
    }

    subscribes++;
  });
  final later = client.retryClockMs + 10000;

  subscribes = 0;
  failing = true;

  var threw = false;

  try {
    client.retryDueSubscriptions(nowMs: later);
  } on StateError {
    threw = true;
  }

  check(threw, "the sender's failure must reach the caller");
  check(client.retryDueSubscriptions(nowMs: later) == 2, 'both retries must stay due after a failed write');
  check(subscribes == 2, 'both retries must be written once the socket accepts them');
}

/// A sender that detaches the socket stops the batch: the rest would go to a socket that is gone.
void caseSubscriptionRetryDetachMidBatchStopsRetries() {
  var armed = false;
  var subscribes = 0;
  late final LunoraClient client;

  client = _twoHinted((frame) {
    if (armed && frame['type'] == 'subscribe') {
      subscribes++;
      client.detachSocket();
    }
  });
  armed = true;

  final sent = client.retryDueSubscriptions(nowMs: client.retryClockMs + 10000);

  check(sent == 1 && subscribes == 1, 'a detached socket must take no more retries, sent=$sent subscribes=$subscribes');
}

/// The deadline is read on a clock the caller can see, so a timer armed for the difference fires at the hint.
void caseSubscriptionRetryDeadlineIsOnThePublicClock() {
  final retry = _retryGoldens();
  final sent = <Map<String, Object?>>[];
  final client = _hinted(retry, sent);
  final due = client.nextSubscriptionRetryAt!;
  final wait = due - client.retryClockMs;

  check(wait > 4000 && wait <= 5000, 'the wait to the deadline must be the hint, got $wait');
}

/// A delta that cannot be decoded was not applied, so it answers nothing and the retry stays pending.
void caseSubscriptionRetryKeptByAnUndecodableDelta() {
  final client = _hinted(_retryGoldens(), <Map<String, Object?>>[]);

  client.handleFrame(jsonEncode(<String, Object?>{
    'cursor': 13,
    'delta': <Object?>[wireTag, 'bigint', 'not-a-number'],
    'id': 'sub_1',
    'type': 'delta',
  }));

  check(client.nextSubscriptionRetryAt != null, 'a delta that was not applied answers nothing');
}

/// A settled that cuts off a held run freezes the subscription, and a frozen one ignores a resume:
/// neither answers it, so the retry whose snapshot recovers it stays pending.
void caseSubscriptionRetryKeptByASettledThatCutsOffARun() {
  final retry = _retryGoldens();
  final client = _openSubscribed(retry, <Map<String, Object?>>[], <LunoraSubscriptionError>[]);

  client.handleFrame('{"cursor":13,"data":[{"_id":"m1"}],"epoch":"e1","id":"sub_1","type":"data"}');
  client.handleFrame(jsonEncode(retry['hintFrame']));
  client.handleFrame('{"delta":{"key":"m2","op":"insert","row":{"_id":"m2"},"table":"messages"},"id":"sub_1","more":true,"type":"delta"}');

  client.handleFrame('{"cursor":14,"epoch":"e1","id":"sub_1","type":"settled"}');
  check(client.nextSubscriptionRetryAt != null, 'a settled that freezes the subscription must keep the retry');

  client.handleFrame('{"cursor":14,"epoch":"e1","id":"sub_1","type":"resume"}');
  check(client.nextSubscriptionRetryAt != null, 'a resume a frozen subscription ignores must keep the retry');
}

/// A due retry whose query an owed whisper leave's sender cancels is not sent: the unsubscribe went
/// out, and a subscribe after it would reopen a query the client no longer tracks.
void caseSubscriptionRetryCancelledByAnOwedLeaveIsNotSent() {
  final retry = _retryGoldens();
  final client = LunoraClient(url: 'https://app.example');
  final sent = <Map<String, Object?>>[];
  final failures = <String, int>{'whisper_subscribe': 1, 'whisper_unsubscribe': 1};
  LunoraUnsubscribe? unsubscribe;

  client.attachSocket((frame) {
    sent.add(frame);

    final type = frame['type']! as String;

    if ((failures[type] ?? 0) > 0) {
      failures[type] = failures[type]! - 1;
      throw StateError('$type failed');
    }

    if (type == 'whisper_unsubscribe') {
      unsubscribe?.call();
    }
  });
  unsubscribe = client.subscribe('messages:list', args: <String, Object?>{'channel': 'general'});
  client
    ..handleFrame(jsonEncode(retry['seedFrame']))
    ..handleFrame(jsonEncode(retry['hintFrame']));

  final due = client.nextSubscriptionRetryAt;

  try {
    // The join and its leave throw, so the leave is owed to the next frame: the retry.
    client.whisperSubscribe('cursors', (_) {});
  } on StateError {
    // Expected.
  }

  sent.clear();

  if (due == null) {
    check(false, 'the golden hint must schedule a retry');

    return;
  }

  client.retryDueSubscriptions(nowMs: due);

  equals(
    canonical(sent.map((frame) => frame['type']).toList()),
    canonical(<Object?>['whisper_unsubscribe', 'unsubscribe']),
    'no subscribe follows the unsubscribe',
  );
}

/// A retry call made from the sender of one writing what is owed leaves the due retries to it: the
/// replies that write hears decide them.
void caseSubscriptionRetryCallDuringTheOwedFlushLeavesTheDueRetryToIt() {
  final retry = _retryGoldens();
  final client = LunoraClient(url: 'https://app.example');
  final sent = <Map<String, Object?>>[];
  final failures = <String, int>{'whisper_subscribe': 1, 'whisper_unsubscribe': 1};
  final ack = (retry['cancelFrames']! as List<Object?>).cast<Map<String, Object?>>().firstWhere((c) => c['name'] == 'ack')['frame'];
  int? inner;
  var later = 0;

  client.attachSocket((frame) {
    sent.add(frame);

    final type = frame['type']! as String;

    if ((failures[type] ?? 0) > 0) {
      failures[type] = failures[type]! - 1;
      throw StateError('$type failed');
    }

    if (type == 'whisper_unsubscribe') {
      inner = client.retryDueSubscriptions(nowMs: later);
      client.handleFrame(jsonEncode(ack));
    }
  });
  client.subscribe('messages:list', args: <String, Object?>{'channel': 'general'});
  client
    ..handleFrame(jsonEncode(retry['seedFrame']))
    ..handleFrame(jsonEncode(retry['hintFrame']));

  try {
    // The join and its leave throw, so the leave is owed.
    client.whisperSubscribe('cursors', (_) {});
  } on StateError {
    // Expected.
  }

  client.nextSubscriptionRetryAt;
  later = client.retryClockMs + 3600000;
  sent.clear();

  equals(client.retryDueSubscriptions(nowMs: later), 0, 'the ack decides the retry');
  equals(inner, 0, 'the overlapping call sends nothing');
  equals(
    canonical(sent.map((frame) => frame['type']).toList()),
    canonical(<Object?>['whisper_unsubscribe']),
    'no subscribe goes out',
  );
}
