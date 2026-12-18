/// The WebSocket session: the `connect` frame, the close codes that drive token
/// expiry, and whisper rooms.
///
/// Part of the conformance suite; `conformance.dart` owns `main()`.
library;

import 'dart:convert';

import 'package:lunora/lunora.dart';

import 'harness.dart';

Map<String, Object?> _frameGoldens() => fixture('ws-frames.json')['clientFrames']! as Map<String, Object?>;

/// A connect golden as the client now writes it: this port merges row deltas, so
/// every connect announces `pageDelta` (and never `refreshBatch`, which it does
/// not handle).
Map<String, Object?> _announcing(Object? golden) => <String, Object?>{
      ...golden! as Map<String, Object?>,
      'caps': <Object?>['pageDelta']
    };

// ─── Connect ─────────────────────────────────────────────────────────────────

/// `connect` opens every socket, before any subscription or whisper join, and
/// carries the session credential as `token`. That credential is not the RPC
/// bearer, and neither one ever appears in the socket URL.
void caseConnectFrameFirstAndCarriesSessionToken() {
  covers('connect_frame_first_and_carries_session_token');

  final frames = _frameGoldens();

  equals(
    canonical(LunoraClient.buildConnectFrame(clientId: 'client-test', token: 'session-token')),
    canonical(_announcing(frames['connect-with-token'])),
    'the connect builder carries the session credential',
  );
  equals(
    canonical(LunoraClient.buildConnectFrame(clientId: 'client-test', context: <String, Object?>{'roomId': 'general'}, token: 'session-token')),
    canonical(_announcing(frames['connect-with-token-and-context'])),
    'and with a context alongside it',
  );

  final sent = <Map<String, Object?>>[];
  final client = LunoraClient(url: 'https://app.example', authSubject: 'user-1', authToken: 'rpc-bearer', clientId: 'client-test')
    ..sessionToken = 'session-token'
    ..subscribe('messages:list', args: <String, Object?>{'channel': 'general'});

  client.attachSocket(sent.add);
  client.resendSubscriptions();

  equals(canonical(sent.first), canonical(_announcing(frames['connect-with-token'])), 'frame 0 is connect, carrying the session credential as token');
  equals(sent[1]['type'], 'subscribe', 'the subscription goes out after connect');

  final anonymous = <Map<String, Object?>>[];

  LunoraClient(url: 'https://app.example', clientId: 'client-test').attachSocket(anonymous.add);

  equals(canonical(anonymous.single), canonical(frames['connect-with-page-delta-caps']), 'with no session credential, connect is the plain frame');
  check(!anonymous.single.containsKey('token'), 'and carries no token key at all');

  for (final url in <String>[client.wsUrl(), client.wsUrl(ticket: 'ticket-1')]) {
    check(!url.contains('session-token') && !url.contains('rpc-bearer'), 'neither credential rides the socket URL: $url');
  }
}

/// protocol/README.md section 6: `?token=` carries the admin ticket and nothing
/// else. The session credential travels in `connect`, so it is never a URL
/// parameter, with or without a ticket.
void caseWsUrlCarriesOnlyTheAdminTicket() {
  covers('ws_url_carries_only_the_admin_ticket');

  final client = LunoraClient(url: 'https://app.example', authSubject: 'user-1', authToken: 'rpc-bearer')..sessionToken = 'session-token';

  equals(canonical(Uri.parse(client.wsUrl()).queryParametersAll), canonical(<String, List<String>>{}), 'no ticket, so no ?token= on the socket URL');
  equals(
    canonical(Uri.parse(client.wsUrl(ticket: 'ticket-1')).queryParametersAll),
    canonical(<String, List<String>>{
      'token': ['ticket-1'],
    }),
    'the ticket is the only ?token=',
  );
}

/// The connection context rides `connect` when the socket is attached with one,
/// and is omitted otherwise.
void caseAttachSocketCarriesConnectionContext() {
  covers('attach_socket_carries_connection_context');

  final frames = _frameGoldens();
  final withContext = <Map<String, Object?>>[];

  LunoraClient(url: 'https://app.example', clientId: 'client-test').attachSocket(withContext.add, context: <String, Object?>{'roomId': 'general'});

  equals(canonical(withContext.single), canonical(_announcing(frames['connect-with-context'])), 'the connect frame carries the context');

  final bare = <Map<String, Object?>>[];

  LunoraClient(url: 'https://app.example', clientId: 'client-test').attachSocket(bare.add);

  check(!bare.single.containsKey('context'), 'without a context, connect omits it');
  equals(canonical(bare.single), canonical(frames['connect-with-page-delta-caps']), 'and is otherwise the plain connect frame');
}

// ─── Token expiry ────────────────────────────────────────────────────────────

/// Every entry in `closeSequences` is driven through the port's own calls: a
/// socket open is `attachSocket`, a close is `detachSocket(code, reason)`, an
/// inbound frame is `handleFrame`, and a credential change is the session
/// setter. The counts are the reference client's.
void caseCloseCodesDriveTokenExpiry() {
  covers('close_codes_drive_token_expiry');

  final sequences = fixture('ws-frames.json')['closeSequences']! as Map<String, Object?>;

  for (final testCase in objectList(sequences['cases'])) {
    final name = testCase['name'];
    var notifications = 0;
    var subscriptionErrors = 0;
    var credentials = 0;

    final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');

    // Registered first and throwing: the counting listener after it must still run,
    // and the close and the frame must still be handled.
    client
      ..onTokenExpired(() => throw StateError('a listener that fails'))
      ..onTokenExpired(() => notifications += 1)
      ..subscribe('messages:list', onError: (_) => subscriptionErrors += 1);

    for (final step in objectList(testCase['steps'])) {
      if (step.containsKey('attach')) {
        client.attachSocket((_) {});
      } else if (step.containsKey('frame')) {
        client.handleFrame(jsonEncode(step['frame']));
      } else if (step.containsKey('close')) {
        final close = step['close']! as Map<String, Object?>;

        client.detachSocket(close['code']! as int, close['reason']! as String);
      } else if (step.containsKey('credentialChange')) {
        credentials += 1;
        client.sessionToken = 'session-$credentials';
      }
    }

    equals(notifications, testCase['tokenExpiredNotifications'], 'token-expired notifications for $name');

    if (testCase.containsKey('subscriptionErrors')) {
      equals(subscriptionErrors, testCase['subscriptionErrors'], 'subscription errors for $name');
    }
  }
}

// ─── Whisper and rooms ───────────────────────────────────────────────────────

/// A whisper topic is joined with `whisper_subscribe` and left with
/// `whisper_unsubscribe`, and a whisper is sent with its wire-encoded data. An
/// inbound whisper reaches its topic's listeners only, and a malformed one
/// reaches none and raises nothing.
void caseWhisperFramesJoinSendAndDeliver() {
  covers('whisper_frames_join_send_and_deliver');

  final document = fixture('ws-frames.json');
  final frames = _frameGoldens();
  final whisper = document['whisperFrames']! as Map<String, Object?>;

  equals(canonical(LunoraClient.buildWhisperSubscribeFrame('room:general')), canonical(frames['whisper-subscribe']), 'the join builder');
  equals(canonical(LunoraClient.buildWhisperUnsubscribeFrame('room:general')), canonical(frames['whisper-unsubscribe']), 'the leave builder');
  equals(
    canonical(LunoraClient.buildWhisperFrame('room:general', <String, Object?>{'text': 'hi'})),
    canonical(frames['whisper-send']),
    'the whisper builder wire-encodes its data',
  );

  final sent = <Map<String, Object?>>[];
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');

  attachRecording(client, sent);

  final leave = client.whisperSubscribe('room:general', (_) {});

  equals(canonical(sent.single), canonical(frames['whisper-subscribe']), 'the first listener on a topic sends whisper_subscribe');

  check(client.whisper('room:general', <String, Object?>{'text': 'hi'}), 'a whisper is sent while a socket is attached');
  equals(canonical(sent.last), canonical(frames['whisper-send']), 'the whisper carries its topic and wire-encoded data');

  final joined = sent.length;
  final room = client.connectRoom('general', (_) {});

  equals(sent.length, joined, 'a second listener on a joined topic sends no second join');
  check(room.send('ping'), 'a room sends while attached');
  equals(sent.last['topic'], 'room:general', 'a room sends on room:<name>');

  room.close();
  equals(sent.last['type'], 'whisper', 'leaving the room leaves the topic joined, since another listener remains');

  leave();
  equals(canonical(sent.last), canonical(frames['whisper-unsubscribe']), 'the last listener to leave sends whisper_unsubscribe');

  client.detachSocket();
  check(!client.whisper('room:general', 'after close'), 'a whisper with no socket attached is refused, not queued');

  for (final testCase in objectList(whisper['serverFrames'])) {
    final name = testCase['name'];
    final delivered = <Object?>[];
    final inbound = LunoraClient(url: 'https://app.example')..attachSocket((_) {});

    inbound.whisperSubscribe('room:general', delivered.add);
    inbound.handleFrame(jsonEncode(testCase['frame']));

    final expected = <Object?>[
      for (final entry in objectList(testCase['delivered']))
        if (entry['topic'] == 'room:general') entry['value'],
    ];

    equals(canonical(delivered), canonical(expected), 'values delivered to room:general for $name');
  }
}

/// A closed room refuses sends, even while another listener keeps its topic joined.
void caseClosedRoomRefusesSends() {
  final sent = <Map<String, Object?>>[];
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');

  attachRecording(client, sent);

  final room = client.connectRoom('general', (_) {});

  client.whisperSubscribe('room:general', (_) {});
  room.close();

  check(!room.send('after close'), 'a closed room must report its send as not sent');
  check(sent.every((frame) => frame['type'] != 'whisper'), 'and must write no whisper frame after close');
}

/// An id-less refusal naming a topic reaches that topic's `onError` and no other topic's.
void caseTopicRefusalReachesOnlyThatTopicsOnError() {
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');
  final cursorErrors = <LunoraSubscriptionError>[];
  final typingErrors = <LunoraSubscriptionError>[];

  client
    ..whisperSubscribe('cursors', (_) {}, onError: cursorErrors.add)
    ..whisperSubscribe('typing', (_) {}, onError: typingErrors.add);
  client.handleFrame(jsonEncode(<String, Object?>{
    'code': 'NOT_IMPLEMENTED',
    'error': <String, Object?>{'code': 'NOT_IMPLEMENTED', 'docsUrl': 'https://lunora.sh/docs/errors#not_implemented', 'message': 'unsupported'},
    'topic': 'cursors',
    'type': 'error',
  }));

  equals(
    canonical(<Object?>[
      for (final error in cursorErrors) <Object?>[error.code, error.message]
    ]),
    canonical(<Object?>[
      <Object?>['NOT_IMPLEMENTED', 'unsupported'],
    ]),
    "a topic's refusal reaches that topic's onError",
  );
  check(typingErrors.isEmpty, "a topic's refusal reaches no other topic's onError");
}

/// A listener joining a topic the shard already refused hears that refusal once,
/// since it sends no join of its own, and leaving the topic forgets it.
void caseTopicRefusalReachesALaterListenerUntilTheTopicIsLeft() {
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');
  final firstErrors = <String?>[];
  final secondErrors = <String?>[];
  final rejoinedErrors = <String?>[];
  final leaveFirst = client.whisperSubscribe('cursors', (_) {}, onError: (error) => firstErrors.add(error.code));

  client.handleFrame(jsonEncode(<String, Object?>{
    'code': 'NOT_IMPLEMENTED',
    'error': <String, Object?>{'code': 'NOT_IMPLEMENTED', 'message': 'unsupported'},
    'topic': 'cursors',
    'type': 'error',
  }));

  final leaveSecond = client.whisperSubscribe('cursors', (_) {}, onError: (error) => secondErrors.add(error.code));

  equals(canonical(firstErrors), canonical(<Object?>['NOT_IMPLEMENTED']), 'the first listener hears the refusal once');
  equals(canonical(secondErrors), canonical(<Object?>['NOT_IMPLEMENTED']), 'a later listener hears the refusal the topic already got, once');

  leaveFirst();
  leaveSecond();

  // The topic is joined afresh, so neither its first listener nor a later one hears the old verdict.
  for (var i = 0; i < 2; i++) {
    client.whisperSubscribe('cursors', (_) {}, onError: (error) => rejoinedErrors.add(error.code));
  }

  check(rejoinedErrors.isEmpty, 'a refusal is forgotten once its topic is left');
}

/// A join whose write throws takes its registration with it, so its `onError`
/// never hears a later refusal.
void caseFailedJoinTakesItsRegistrationWithIt() {
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');
  final failedErrors = <String?>[];
  final joinedErrors = <String?>[];
  var failures = 1;

  client.attachSocket((frame) {
    if (frame['type'] == 'whisper_subscribe' && failures > 0) {
      failures--;

      throw StateError('socket closed');
    }
  });

  var threw = false;

  try {
    client.whisperSubscribe('cursors', (_) {}, onError: (error) => failedErrors.add(error.code));
  } on StateError {
    threw = true;
  }

  check(threw, 'the failed join reaches the caller');
  client
    ..whisperSubscribe('cursors', (_) {}, onError: (error) => joinedErrors.add(error.code))
    ..handleFrame(jsonEncode(<String, Object?>{
      'code': 'NOT_IMPLEMENTED',
      'error': <String, Object?>{'code': 'NOT_IMPLEMENTED', 'message': 'unsupported'},
      'topic': 'cursors',
      'type': 'error',
    }));

  check(failedErrors.isEmpty, "a failed join's onError is gone");
  equals(canonical(joinedErrors), canonical(<Object?>['NOT_IMPLEMENTED']), "the joined listener's onError hears the refusal");
}

/// A join that throws may have reached the shard first, so with no listener
/// left the topic's leave is written on the same socket.
void caseFailedJoinThatReachedTheSocketIsLeft() {
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');
  final written = <Map<String, Object?>>[];

  client.attachSocket((frame) {
    written.add(frame);

    if (frame['type'] == 'whisper_subscribe') {
      throw StateError('write timed out');
    }
  });

  var threw = false;

  try {
    client.whisperSubscribe('cursors', (_) {});
  } on StateError {
    threw = true;
  }

  check(threw, 'the failed join reaches the caller');
  equals(canonical(written.last), canonical(LunoraClient.buildWhisperUnsubscribeFrame('cursors')), 'the possibly forwarded join is left');
}

/// A refusal reaches no registration an earlier callback of the same frame closed.
void caseRefusalSkipsARegistrationAnEarlierCallbackClosed() {
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');
  final heard = <String?>[];
  final leaves = <LunoraUnsubscribe>[];

  client.whisperSubscribe('cursors', (_) {}, onError: (_) => leaves.first());
  leaves.add(client.whisperSubscribe('cursors', (_) {}, onError: (error) => heard.add(error.code)));
  client.handleFrame(jsonEncode(<String, Object?>{
    'code': 'NOT_IMPLEMENTED',
    'error': <String, Object?>{'code': 'NOT_IMPLEMENTED', 'message': 'unsupported'},
    'topic': 'cursors',
    'type': 'error',
  }));

  check(heard.isEmpty, 'the closed registration hears nothing');
}

/// A refusal reaches no registration of a client an earlier callback of the same frame closed.
void caseRefusalSkipsRegistrationsOfAClientAnEarlierCallbackClosed() {
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');
  final heard = <String?>[];

  client
    ..whisperSubscribe('cursors', (_) {}, onError: (_) => client.close())
    ..whisperSubscribe('typing', (_) {}, onError: (error) => heard.add(error.code))
    ..handleFrame(jsonEncode(<String, Object?>{
      'code': 'TOO_MANY_WHISPER_TOPICS',
      'error': <String, Object?>{'code': 'TOO_MANY_WHISPER_TOPICS', 'message': 'cap reached'},
      'type': 'error',
    }));

  check(heard.isEmpty, 'a registration the close dropped hears nothing');
}

/// A deferred join failure reaches no registration an earlier callback closed.
void caseDeferredJoinFailureSkipsARegistrationAnEarlierCallbackClosed() {
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');
  final heard = <String?>[];
  final leaves = <LunoraUnsubscribe>[];

  client.attachSocket((frame) {
    if (frame['type'] == 'whisper_unsubscribe') {
      client.whisperSubscribe('cursors', (_) {}, onError: (_) => leaves.first());
      leaves.add(client.whisperSubscribe('cursors', (_) {}, onError: (error) => heard.add(error.code)));
    } else if (frame['type'] == 'whisper_subscribe' && leaves.isNotEmpty) {
      throw StateError('socket closed');
    }
  });
  client.whisperSubscribe('cursors', (_) {})();

  check(heard.isEmpty, 'the closed registration hears nothing');
}

/// A deferred join failure reaches no registration opened after it, whose own join went through.
void caseDeferredJoinFailureSkipsARegistrationOpenedAfterIt() {
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');
  final heard = <String?>[];
  LunoraUnsubscribe? closeWaiting;
  var leaves = 0;
  var joins = 0;

  client.attachSocket((frame) {
    if (frame['type'] == 'whisper_unsubscribe') {
      leaves += 1;

      if (leaves == 1) {
        closeWaiting = client.whisperSubscribe('cursors', (_) {}, onError: (error) => heard.add(error.code));
      } else if (leaves == 2) {
        client.whisperSubscribe('cursors', (_) {}, onError: (error) => heard.add(error.code));
      }
    } else if (frame['type'] == 'whisper_subscribe') {
      joins += 1;

      // The deferred join, written for the waiting listener, which leaves before it fails.
      if (joins == 2) {
        closeWaiting!();

        throw StateError('socket closed');
      }
    }
  });
  client.whisperSubscribe('cursors', (_) {})();

  equals(joins, 3, 'the replacement writes its own join');
  check(heard.isEmpty, 'the replacement hears nothing of the earlier join');
}

/// A join that throws after the sender attached a replacement socket, which
/// rejoined the topic, leaves the topic on that socket: it has no listener left.
void caseFailedJoinLeavesTheTopicAReplacementRejoined() {
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');
  final replacement = <Map<String, Object?>>[];

  client.attachSocket((frame) {
    if (frame['type'] == 'whisper_subscribe') {
      client.attachSocket(replacement.add);

      throw StateError('socket closed');
    }
  });

  var threw = false;

  try {
    client.whisperSubscribe('cursors', (_) {});
  } on StateError {
    threw = true;
  }

  check(threw, 'the failed join reaches the caller');
  equals(
    canonical(replacement.map((frame) => frame['type']).toList()),
    canonical(<Object?>['connect', 'whisper_subscribe', 'whisper_unsubscribe']),
    'the replacement socket rejoined the topic and leaves it again',
  );
  equals(canonical(replacement.last), canonical(LunoraClient.buildWhisperUnsubscribeFrame('cursors')), 'the leave names the topic');
}

/// A join that throws after the sender attached a replacement socket whose leave
/// throws too reaches the caller with its own error and stack: the leave is
/// secondary.
void caseFailedLeaveAfterAFailedJoinRethrowsTheJoinError() {
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');

  client.attachSocket((frame) {
    if (frame['type'] == 'whisper_subscribe') {
      client.attachSocket((sent) {
        if (sent['type'] == 'whisper_unsubscribe') {
          throw ArgumentError('leave failed');
        }
      });

      throw StateError('join failed');
    }
  });

  Object? thrown;
  StackTrace? stack;

  try {
    client.whisperSubscribe('cursors', (_) {});
  } on Object catch (error, trace) {
    thrown = error;
    stack = trace;
  }

  check(thrown is StateError && thrown.message == 'join failed', 'the join error reaches the caller, got $thrown');
  check('$stack'.contains('caseFailedLeaveAfterAFailedJoinRethrowsTheJoinError'), "it keeps the sender's stack");
}

/// A refusal read from a socket a later attach has replaced reaches no listener,
/// for either whisper code, and is not kept for one that joins afterwards.
void caseRefusalFromAReplacedSocketReachesNobody() {
  for (final code in <String>['NOT_IMPLEMENTED', 'TOO_MANY_WHISPER_TOPICS']) {
    final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');
    final heard = <String?>[];

    client.whisperSubscribe('cursors', (_) {}, onError: (error) => heard.add(error.code));

    final oldSocket = client.attachSocket((_) {});

    client.attachSocket((_) {});
    oldSocket(
      jsonEncode(<String, Object?>{
        'error': <String, Object?>{'code': code, 'message': 'refused'},
        'topic': 'cursors',
        'type': 'error',
      }),
    );
    client.whisperSubscribe('cursors', (_) {}, onError: (error) => heard.add(error.code));

    check(heard.isEmpty, "a replaced socket's $code reaches no listener, got $heard");
  }
}

/// A client whose `cursors` join threw after it was written, and whose corrective leave threw too.
LunoraClient _owingClient(List<Map<String, Object?>> written, {int leaveFailures = 1, void Function(LunoraClient, Map<String, Object?>)? onWrite}) {
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');
  final failures = <String, int>{'whisper_subscribe': 1, 'whisper_unsubscribe': leaveFailures};

  client.attachSocket((frame) {
    written.add(frame);

    final type = frame['type']! as String;

    if ((failures[type] ?? 0) > 0) {
      failures[type] = failures[type]! - 1;
      throw StateError('$type failed');
    }

    onWrite?.call(client, frame);
  });

  Object? caught;

  try {
    client.whisperSubscribe('cursors', (_) {});
  } on StateError catch (error) {
    caught = error;
  }

  equals('$caught', 'Bad state: whisper_subscribe failed', "the caller hears its join's error");
  equals(
    canonical(written.map((frame) => frame['type']).toList()),
    canonical(<Object?>['connect', 'whisper_subscribe', 'whisper_unsubscribe']),
    'the join and its leave threw',
  );
  written.clear();

  return client;
}

/// A leave that threw after a join that may have reached the shard is owed: the next frame on the
/// socket writes it first, and one that throws again stays owed without stopping that frame.
void caseOwedLeaveIsWrittenBeforeTheNextFrameOnTheSocket() {
  final written = <Map<String, Object?>>[];
  final client = _owingClient(written, leaveFailures: 2);

  check(client.whisper('typing', 'first'), 'a frame whose owed leave threw is still written');
  check(client.whisper('typing', 'second'), 'and the next one');
  client.whisper('typing', 'third');

  final leave = LunoraClient.buildWhisperUnsubscribeFrame('cursors');

  equals(
    canonical(written),
    canonical(<Object?>[
      leave,
      LunoraClient.buildWhisperFrame('typing', 'first'),
      leave,
      LunoraClient.buildWhisperFrame('typing', 'second'),
      LunoraClient.buildWhisperFrame('typing', 'third')
    ]),
    'the owed leave goes out ahead of the next frame, once it lands',
  );
}

/// A join of an owed topic takes the owed leave back: it is never written after the join.
void caseJoinSupersedesAnOwedLeave() {
  final written = <Map<String, Object?>>[];
  final client = _owingClient(written)..whisperSubscribe('cursors', (_) {});

  client.whisper('typing', 'hi');

  equals(
    canonical(written),
    canonical(<Object?>[LunoraClient.buildWhisperSubscribeFrame('cursors'), LunoraClient.buildWhisperFrame('typing', 'hi')]),
    'the join, and no leave after it',
  );
}

/// A drain writes only what its own frames need: what it leaves owed is still due at the deadline that
/// came due during it, not a fresh ack window later.
void caseOwedFlushDueDuringADrainKeepsItsDeadline() {
  final written = <Map<String, Object?>>[];
  int? due;
  final client = _owingClient(written, leaveFailures: 2, onWrite: (client, frame) {
    if (frame['type'] == 'whisper' && due == null) {
      // The leave ahead of this frame threw again, so it is owed, and its deadline comes due mid-drain.
      due = client.nextSubscriptionRetryAt;
      client.retryDueSubscriptions(nowMs: due);
    }
  });

  client.whisper('typing', 'hi');
  written.clear();
  client.retryDueSubscriptions(nowMs: due);

  equals(canonical(written), canonical(<Object?>[LunoraClient.buildWhisperUnsubscribeFrame('cursors')]), 'the owed leave goes out at that deadline');
}

/// A join made by the sender while the owed leave is written follows that leave.
void caseJoinMadeWhileAnOwedLeaveIsWrittenFollowsIt() {
  final written = <Map<String, Object?>>[];
  final client = _owingClient(written, onWrite: (client, frame) {
    if (frame['type'] == 'whisper_unsubscribe') {
      client.whisperSubscribe('cursors', (_) {});
    }
  });

  client.whisper('typing', 'hi');

  equals(
    canonical(written),
    canonical(<Object?>[
      LunoraClient.buildWhisperUnsubscribeFrame('cursors'),
      LunoraClient.buildWhisperSubscribeFrame('cursors'),
      LunoraClient.buildWhisperFrame('typing', 'hi')
    ]),
    'the leave, then the join',
  );
}

/// A new socket starts with no owed leaves: the server dropped the old socket's memberships.
void caseNewSocketDropsTheOwedLeaves() {
  final written = <Map<String, Object?>>[];
  final client = _owingClient(written);
  final replacement = <Map<String, Object?>>[];

  client
    ..attachSocket(replacement.add)
    ..whisper('typing', 'hi');

  equals(canonical(replacement.map((frame) => frame['type']).toList()), canonical(<Object?>['connect', 'whisper']), 'the new socket gets no owed leave');
  check(written.isEmpty, 'nor does the old one');
}

/// Each frame writes at most one owed leave, the oldest, and one that throws again goes to the back:
/// a room that keeps failing costs each frame one write and starves no other owed leave.
void caseEachFrameWritesOneOwedLeaveInTurn() {
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');
  final written = <Map<String, Object?>>[];

  client.attachSocket((frame) {
    written.add(frame);

    final type = frame['type']! as String;

    // Every join, and every leave of the three topics, keeps throwing.
    if (type == 'whisper_subscribe' || type == 'whisper_unsubscribe') {
      throw StateError('$type failed');
    }
  });

  for (final topic in <String>['a', 'b', 'c']) {
    try {
      client.whisperSubscribe(topic, (_) {});
    } on StateError {
      // Expected: the join and its leave threw, so the leave is owed.
    }
  }

  written.clear();

  for (final word in <String>['one', 'two', 'three']) {
    client.whisper('typing', word);
  }

  equals(
    canonical(written.map((frame) => frame['type']).toList()),
    canonical(<Object?>['whisper_unsubscribe', 'whisper', 'whisper_unsubscribe', 'whisper', 'whisper_unsubscribe', 'whisper']),
    'one owed leave per frame',
  );
  equals(
    canonical((<Object?>[for (var index = 0; index < written.length; index += 2) written[index]['topic']])..sort((a, b) => '$a'.compareTo('$b'))),
    canonical(<Object?>['a', 'b', 'c']),
    'every owed leave gets its turn',
  );
}

/// A frame whose owed leave's sender replaced the socket is not handed to the retired sender.
void caseFrameWhoseOwedLeaveReplacedTheSocketIsNotWrittenOnIt() {
  final written = <Map<String, Object?>>[];
  final replacement = <Map<String, Object?>>[];
  final client = _owingClient(written, onWrite: (client, frame) {
    if (frame['type'] == 'whisper_unsubscribe') {
      client.attachSocket(replacement.add);
    }
  });

  check(!client.whisper('typing', 'hi'), 'the frame was not written');
  equals(canonical(written), canonical(<Object?>[LunoraClient.buildWhisperUnsubscribeFrame('cursors')]), 'the retired socket got only the leave');
  equals(canonical(replacement.map((frame) => frame['type']).toList()), canonical(<Object?>['connect']), 'nor did the new one get it');
}

/// A frame the owed leave's own sender call writes goes out after that leave returns: the shard caps
/// a socket's topics, and the leave may hold the slot a join needs.
void caseFrameWrittenFromInsideAnOwedLeaveFollowsIt() {
  final written = <Map<String, Object?>>[];
  final events = <String>[];
  final client = _owingClient(written, onWrite: (client, frame) {
    events.add('written ${frame['type']}');

    if (frame['type'] == 'whisper_unsubscribe') {
      client.whisperSubscribe('room:b', (_) {});
    }

    events.add('returned ${frame['type']}');
  });

  events.clear();
  client.whisper('typing', 'hi');

  equals(
    canonical(events),
    canonical(<Object?>[
      'written whisper_unsubscribe',
      'returned whisper_unsubscribe',
      'written whisper',
      'returned whisper',
      'written whisper_subscribe',
      'returned whisper_subscribe',
    ]),
    'the join waits for the leave',
  );
}

/// A room joined from inside an owed leave and closed by the frame that follows the leave is left
/// after its queued join, not before it.
void caseRoomClosedBehindItsQueuedJoinIsLeftAfterIt() {
  final written = <Map<String, Object?>>[];
  final rooms = <LunoraUnsubscribe>[];
  final client = _owingClient(written, onWrite: (client, frame) {
    if (frame['type'] == 'whisper_unsubscribe' && frame['topic'] == 'cursors') {
      rooms.add(client.whisperSubscribe('room:b', (_) {}));
    } else if (frame['type'] == 'whisper' && rooms.isNotEmpty) {
      rooms.removeLast()();
    }
  });

  client.whisper('typing', 'hi');

  equals(
    canonical(written.map((frame) => '${frame['type']} ${frame['topic']}').toList()),
    canonical(<Object?>['whisper_unsubscribe cursors', 'whisper typing', 'whisper_subscribe room:b', 'whisper_unsubscribe room:b']),
    'the leave follows the join it undoes',
  );
}

/// A queued join that throws counts as failed, so the room refuses whispers, and the next listener
/// writes the join again.
void caseQueuedJoinThatThrowsCountsAsFailed() {
  final written = <Map<String, Object?>>[];
  final heard = <String?>[];
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');
  final failures = <String, int>{'whisper_subscribe': 1, 'whisper_unsubscribe': 1, 'room:b': 1};

  client.attachSocket((frame) {
    written.add(frame);

    final key = frame['type'] == 'whisper_subscribe' && frame['topic'] == 'room:b' ? 'room:b' : frame['type']! as String;

    if ((failures[key] ?? 0) > 0) {
      failures[key] = failures[key]! - 1;
      throw StateError('$key failed');
    }

    if (frame['type'] == 'whisper_unsubscribe' && frame['topic'] == 'cursors') {
      client.whisperSubscribe('room:b', (_) {}, onError: (error) => heard.add(error.code));
    }
  });

  try {
    client.whisperSubscribe('cursors', (_) {});
  } on StateError {
    // The join and its corrective leave threw, so the leave is owed.
  }

  client.whisper('typing', 'hi');

  equals(canonical(heard), canonical(<Object?>[whisperJoinFailed]), "the room's listener hears its join failed");
  check(!client.whisper('room:b', 'x'), 'the room is not joined');
  written.clear();
  client.whisperSubscribe('room:b', (_) {});
  equals(canonical(written), canonical(<Object?>[LunoraClient.buildWhisperSubscribeFrame('room:b')]), 'the next listener writes the join again');
  check(client.whisper('room:b', 'x'), 'the room is joined now');
}

/// A queued leave that throws for a room its last listener closed is owed, though the writer has
/// dropped the room's record: the next frame writes it first.
void caseQueuedLeaveThatThrowsForAClosedRoomIsOwed() {
  final written = <Map<String, Object?>>[];
  final rooms = <LunoraUnsubscribe>[];
  var raised = false;
  final client = _owingClient(written, onWrite: (client, frame) {
    if (frame['type'] == 'whisper_unsubscribe' && frame['topic'] == 'cursors') {
      rooms.add(client.whisperSubscribe('room:b', (_) {}));
    } else if (frame['type'] == 'whisper' && rooms.isNotEmpty) {
      rooms.removeLast()();
    } else if (frame['type'] == 'whisper_unsubscribe' && frame['topic'] == 'room:b' && !raised) {
      raised = true;
      throw StateError('leave failed');
    }
  });

  client.whisper('typing', 'hi');
  written.clear();
  client.whisper('typing', 'again');

  equals(
    canonical(written.map((frame) => '${frame['type']} ${frame['topic']}').toList()),
    canonical(<Object?>['whisper_unsubscribe room:b', 'whisper typing']),
    'the owed leave goes first',
  );
}

/// A queued live-query subscribe that throws is due for retry, as one whose own write threw.
void caseQueuedQuerySubscribeThatThrowsIsDueForRetry() {
  final written = <Map<String, Object?>>[];
  var raised = false;
  final client = _owingClient(written, onWrite: (client, frame) {
    if (frame['type'] == 'whisper_unsubscribe' && frame['topic'] == 'cursors') {
      client.subscribe('messages:list', args: <String, Object?>{}, onData: (_) {});
    } else if (frame['type'] == 'subscribe' && !raised) {
      raised = true;
      throw StateError('subscribe failed');
    }
  });

  client.whisper('typing', 'hi');
  written.clear();

  equals(client.retryDueSubscriptions(), 1, 'one query was due');
  equals(canonical(written.map((frame) => frame['type']).toList()), canonical(<Object?>['subscribe']), 'the query is subscribed again');
}

/// A whisper written from inside an owed leave is reported unsent rather than queued: it is ephemeral.
void caseWhisperWrittenDuringAnOwedLeaveIsReportedUnsent() {
  final written = <Map<String, Object?>>[];
  final results = <bool>[];
  final client = _owingClient(written, onWrite: (client, frame) {
    if (frame['type'] == 'whisper_unsubscribe' && frame['topic'] == 'cursors') {
      results.add(client.whisper('typing', 'inside'));
    }
  });

  client.whisper('typing', 'hi');

  equals(canonical(results), canonical(<Object?>[false]), 'the whisper was not sent');
  equals(written.where((frame) => frame['type'] == 'whisper').length, 1, 'only the frame that wrote the leave went out');
}

/// A queued leave that throws is written again before the next queued join: at the shard's cap, it
/// holds the slot that join needs.
void caseQueuedLeaveThatThrowsIsWrittenAgainBeforeTheNextQueuedJoin() {
  final written = <Map<String, Object?>>[];
  final rooms = <String, LunoraUnsubscribe>{};
  var raised = false;
  final client = _owingClient(written, leaveFailures: 2, onWrite: (client, frame) {
    if (frame['type'] == 'whisper_unsubscribe' && frame['topic'] == 'cursors') {
      rooms.remove('x')!();
      client.whisperSubscribe('room:y', (_) {});
    } else if (frame['type'] == 'whisper_unsubscribe' && frame['topic'] == 'room:x' && !raised) {
      raised = true;
      throw StateError('leave failed');
    }
  });

  rooms['x'] = client.whisperSubscribe('room:x', (_) {});
  written.clear();
  client.whisper('typing', 'hi');

  equals(
    canonical(written.map((frame) => '${frame['type']} ${frame['topic']}').toList()),
    canonical(
        <Object?>['whisper_unsubscribe cursors', 'whisper typing', 'whisper_unsubscribe room:x', 'whisper_unsubscribe room:x', 'whisper_subscribe room:y']),
    'the leave goes out again before the join',
  );
}

/// A shape closed behind its queued subscribe is not subscribed.
void caseShapeClosedBehindItsQueuedSubscribeIsNotSubscribed() {
  final written = <Map<String, Object?>>[];
  final client = _owingClient(written, onWrite: (client, frame) {
    if (frame['type'] == 'whisper_unsubscribe' && frame['topic'] == 'cursors') {
      client.subscribeShape('messages')();
    }
  });

  client.whisper('typing', 'hi');

  check(written.every((frame) => frame['type'] != 'shape_subscribe'), 'no shape_subscribe went out');
}

/// A paced re-subscribe queued behind an owed leave keeps its query frozen while it waits and after
/// it throws, so a later delta cannot move the cursor past the dropped change.
void caseQueuedResendKeepsItsQueryFrozen() {
  final testCase = objectList(fixture('ws-frames.json')['pageDeltaPoisonCases']).first;
  final steps = objectList(testCase['steps']);
  final later = jsonEncode(steps[1]['frame']);
  final written = <Map<String, Object?>>[];
  final seen = <Object?>[];
  var armed = false;
  var raised = false;
  final client = _owingClient(written, leaveFailures: 2, onWrite: (client, frame) {
    if (armed && frame['type'] == 'whisper_unsubscribe' && frame['topic'] == 'cursors') {
      // The re-subscribe is still queued: the dropped change is still unapplied.
      client
        ..resendSubscriptions()
        ..handleFrame(later);
    } else if (armed && frame['type'] == 'subscribe' && !raised) {
      raised = true;
      throw StateError('subscribe failed');
    }
  });

  client
    ..subscribe('messages:list', args: <String, Object?>{}, onData: seen.add)
    ..handleFrame(jsonEncode(testCase['seedFrame']))
    ..handleFrame(jsonEncode(steps[0]['frame']));
  armed = true;
  seen.clear();
  client
    ..whisper('typing', 'hi')
    ..handleFrame(later);

  equals(seen.length, 0, 'the cursor stays frozen while the re-subscribe waits and after it threw');
}

/// A queued paced re-subscribe that throws keeps a retry deadline, and the retry at it sends it again.
void caseQueuedResendThatThrowsIsRetried() {
  final written = <Map<String, Object?>>[];
  var armed = false;
  var raised = false;
  final client = _owingClient(written, leaveFailures: 2, onWrite: (client, frame) {
    if (armed && frame['type'] == 'whisper_unsubscribe' && frame['topic'] == 'cursors') {
      client.resendSubscriptions();
    } else if (armed && frame['type'] == 'subscribe' && !raised) {
      raised = true;
      throw StateError('subscribe failed');
    }
  });

  client.subscribe('messages:list', args: <String, Object?>{}, onData: (_) {});
  armed = true;
  client.whisper('typing', 'hi');

  final deadline = client.nextSubscriptionRetryAt;
  check(deadline != null, 'the failed re-subscribe reports when to try again');
  written.clear();
  client.retryDueSubscriptions(nowMs: deadline);

  equals(written.map((frame) => frame['type']).toList().join(','), 'subscribe', 'the retry sent it again');
}

/// A paced re-subscribe written behind an owed leave stays frozen until the leave is out, so an old
/// settled handled meanwhile cannot move its cursor, and a replay that then throws resumes from it.
void caseResendBehindAnOwedLeaveKeepsItsCursor() {
  final testCase = objectList(fixture('ws-frames.json')['pageDeltaPoisonCases']).first;
  final steps = objectList(testCase['steps']);
  final written = <Map<String, Object?>>[];
  final settled = <String>[];
  var armed = false;
  var raised = false;
  // The second leave throws during subscribe, so the leave is still owed when the replays go out.
  final client = _owingClient(written, leaveFailures: 2, onWrite: (client, frame) {
    if (frame['type'] == 'whisper_unsubscribe' && frame['topic'] == 'cursors' && settled.isNotEmpty) {
      client.handleFrame(settled.removeLast());
    } else if (armed && frame['type'] == 'subscribe' && !raised) {
      raised = true;
      throw StateError('subscribe failed');
    }
  });

  client
    ..subscribe('messages:list', args: <String, Object?>{}, onData: (_) {})
    ..handleFrame(jsonEncode(testCase['seedFrame']))
    ..handleFrame(jsonEncode(steps[0]['frame']));
  final id = written.firstWhere((frame) => frame['type'] == 'subscribe')['id'];
  settled.add(jsonEncode(<String, Object?>{'cursor': 10000, 'id': id, 'type': 'settled'}));
  armed = true;
  written.clear();

  try {
    client.resendSubscriptions();
  } on StateError {
    // The replay's own failure.
  }
  client.resendSubscriptions();

  final replays = written.where((frame) => frame['type'] == 'subscribe').map(jsonEncode).toList();
  equals(replays.length, 2, 'both replays went out');
  equals(replays[1], replays[0], 'the next replay resumes from the same cursor');
}

/// A replay that throws after an old-stream frame was dropped while it was held leaves its query
/// frozen, so a later settled cannot move the cursor past the dropped change.
void caseReplayThatThrowsAfterAnOldStreamFrameWasDroppedKeepsItsQueryFrozen() {
  final written = <Map<String, Object?>>[];
  var armed = false;
  var raised = false;
  Object? id;
  final client = _owingClient(written, leaveFailures: 2, onWrite: (client, frame) {
    if (!armed) {
      return;
    }

    if (frame['type'] == 'whisper_unsubscribe' && frame['topic'] == 'cursors') {
      // Dropped: the replay waits behind this leave.
      client.handleFrame(jsonEncode(<String, Object?>{
        'cursor': 7,
        'delta': ['older'],
        'id': id,
        'type': 'delta'
      }));
    } else if (frame['type'] == 'subscribe' && !raised) {
      raised = true;
      // Answered by the old stream before the write fails: it must not move the cursor either.
      client.handleFrame(jsonEncode(<String, Object?>{'cursor': 9, 'id': id, 'type': 'settled'}));
      throw StateError('subscribe failed');
    }
  })
    ..subscribe('messages:list', args: <String, Object?>{}, onData: (_) {});
  id = written.firstWhere((frame) => frame['type'] == 'subscribe')['id'];
  client.handleFrame(jsonEncode(<String, Object?>{
    'cursor': 5,
    'data': ['seed'],
    'id': id,
    'type': 'data'
  }));
  written.clear();
  armed = true;

  try {
    client.resendSubscriptions();
  } on StateError {
    // The replay's own failure.
  }
  armed = false;
  client
    ..handleFrame(jsonEncode(<String, Object?>{'cursor': 10, 'id': id, 'type': 'settled'}))
    ..resendSubscriptions();

  final replays = written.where((frame) => frame['type'] == 'subscribe').toList();
  equals((replays[1]['query']! as Map<String, Object?>)['sinceSeq'], null, 'the next replay asks for a snapshot, not a resume past the dropped change');
}

/// A replay that throws after an old-stream delta was applied during its write keeps that delta with
/// its cursor, which a mutation's confirmation is checked against, and asks for a snapshot next.
void caseReplayThatThrowsAfterAnOldStreamDeltaAppliedAsksForASnapshot() {
  final written = <Map<String, Object?>>[];
  var armed = false;
  var raised = false;
  Object? id;
  final client = _owingClient(written, leaveFailures: 2, onWrite: (client, frame) {
    if (!armed) {
      return;
    }

    if (frame['type'] == 'whisper_unsubscribe' && frame['topic'] == 'cursors') {
      // Dropped: the replay waits behind this leave.
      client.handleFrame(jsonEncode(<String, Object?>{
        'cursor': 7,
        'delta': ['older'],
        'id': id,
        'type': 'delta'
      }));
    } else if (frame['type'] == 'subscribe' && !raised) {
      raised = true;
      // Applied by the old stream before the write fails.
      client.handleFrame(jsonEncode(<String, Object?>{
        'cursor': 9,
        'delta': ['newer'],
        'id': id,
        'type': 'delta'
      }));
      throw StateError('subscribe failed');
    }
  })
    ..subscribe('messages:list', args: <String, Object?>{}, onData: (_) {});
  id = written.firstWhere((frame) => frame['type'] == 'subscribe')['id'];
  client.handleFrame(jsonEncode(<String, Object?>{
    'cursor': 5,
    'data': ['seed'],
    'id': id,
    'type': 'data'
  }));
  written.clear();
  armed = true;

  try {
    client.resendSubscriptions();
  } on StateError {
    // The replay's own failure.
  }
  armed = false;
  client.resendSubscriptions();

  final replays = written.where((frame) => frame['type'] == 'subscribe').toList();
  equals((replays[1]['query']! as Map<String, Object?>)['sinceSeq'], null, 'the next replay asks for a snapshot');
}

/// A held replay whose owed write changes the identity, then hears the old stream, resumes from
/// nothing when it throws: the dropped frame does not bring the previous identity's position back.
void caseHeldReplayThatThrowsAfterAnIdentityChangeIsRebuiltCold() {
  final written = <Map<String, Object?>>[];
  var armed = false;
  Object? id;
  final client = _owingClient(written, leaveFailures: 2, onWrite: (client, frame) {
    if (!armed) {
      return;
    }

    if (frame['type'] == 'whisper_unsubscribe' && frame['topic'] == 'cursors') {
      client
        ..authSubject = 'bob'
        // The old stream, dropped while the replay waits behind this leave.
        ..handleFrame(jsonEncode(<String, Object?>{
          'cursor': 7,
          'delta': ['older'],
          'epoch': 'e1',
          'id': id,
          'type': 'delta'
        }));
    } else if (frame['type'] == 'subscribe') {
      armed = false;
      throw StateError('subscribe failed');
    }
  })
    ..authSubject = 'alice'
    ..subscribe('messages:list', args: <String, Object?>{}, onData: (_) {});
  id = written.firstWhere((frame) => frame['type'] == 'subscribe')['id'];
  client.handleFrame(jsonEncode(<String, Object?>{
    'cursor': 5,
    'data': ['seed'],
    'epoch': 'e1',
    'id': id,
    'type': 'data'
  }));
  written.clear();
  armed = true;

  try {
    client.resendSubscriptions();
  } on StateError {
    // The replay's own failure.
  }
  client.resendSubscriptions();

  final query = written.lastWhere((frame) => frame['type'] == 'subscribe')['query']! as Map<String, Object?>;
  equals(query['sinceSeq'], null, "the new identity's replay resumes from nothing");
  equals(query['sinceEpoch'], null, 'nor from its epoch');
}

/// A replay that throws after a snapshot reached its query keeps that snapshot: the snapshot already
/// holds the change the query lacked, so the cursor is not rolled back under it.
void caseReplayThatThrowsAfterASnapshotKeepsTheSnapshotsCursor() {
  final written = <Map<String, Object?>>[];
  var armed = false;
  var raised = false;
  Object? id;
  final client = _owingClient(written, leaveFailures: 2, onWrite: (client, frame) {
    if (!armed) {
      return;
    }

    if (frame['type'] == 'whisper_unsubscribe' && frame['topic'] == 'cursors') {
      // Dropped: the replay waits behind this leave.
      client.handleFrame(jsonEncode(<String, Object?>{
        'cursor': 7,
        'delta': ['older'],
        'id': id,
        'type': 'delta'
      }));
    } else if (frame['type'] == 'subscribe' && !raised) {
      raised = true;
      client.handleFrame(jsonEncode(<String, Object?>{
        'cursor': 9,
        'data': ['new'],
        'id': id,
        'type': 'data'
      }));
      throw StateError('subscribe failed');
    }
  })
    ..subscribe('messages:list', args: <String, Object?>{}, onData: (_) {});
  id = written.firstWhere((frame) => frame['type'] == 'subscribe')['id'];
  client.handleFrame(jsonEncode(<String, Object?>{
    'cursor': 5,
    'data': ['seed'],
    'id': id,
    'type': 'data'
  }));
  written.clear();
  armed = true;

  try {
    client.resendSubscriptions();
  } on StateError {
    // The replay's own failure.
  }
  armed = false;
  client
    ..handleFrame(jsonEncode(<String, Object?>{'cursor': 10, 'id': id, 'type': 'settled'}))
    ..resendSubscriptions();

  final replays = written.where((frame) => frame['type'] == 'subscribe').toList();
  equals((replays[1]['query']! as Map<String, Object?>)['sinceSeq'], 10, 'the query moves on from the snapshot');
}

/// A replay that throws after the identity changed resumes from nothing: the previous identity's
/// position is not restored.
void caseReplayThatThrowsAfterAnIdentityChangeIsRebuiltCold() {
  final written = <Map<String, Object?>>[];
  var armed = false;
  var raised = false;
  Object? id;
  final client = _owingClient(written, leaveFailures: 2, onWrite: (client, frame) {
    if (!armed) {
      return;
    }

    if (frame['type'] == 'whisper_unsubscribe' && frame['topic'] == 'cursors') {
      // Dropped: the replay waits behind this leave.
      client.handleFrame(jsonEncode(<String, Object?>{
        'cursor': 7,
        'delta': ['older'],
        'id': id,
        'type': 'delta'
      }));
    } else if (frame['type'] == 'subscribe' && !raised) {
      raised = true;
      client.authSubject = 'bob';
      throw StateError('subscribe failed');
    }
  })
    ..authSubject = 'alice'
    ..subscribe('messages:list', args: <String, Object?>{}, onData: (_) {});
  id = written.firstWhere((frame) => frame['type'] == 'subscribe')['id'];
  client.handleFrame(jsonEncode(<String, Object?>{
    'cursor': 5,
    'data': ['seed'],
    'id': id,
    'type': 'data'
  }));
  written.clear();
  armed = true;

  try {
    client.resendSubscriptions();
  } on StateError {
    // The replay's own failure.
  }
  armed = false;
  client.resendSubscriptions();

  final replays = written.where((frame) => frame['type'] == 'subscribe').toList();
  equals((replays[1]['query']! as Map<String, Object?>)['sinceSeq'], null, "the next replay does not resume the old identity's position");
}

/// The same for a replay queued behind the owed leave.
void caseQueuedReplayThatThrowsAfterAnOldStreamFrameWasDroppedKeepsItsQueryFrozen() {
  final written = <Map<String, Object?>>[];
  var armed = false;
  var raised = false;
  Object? id;
  final client = _owingClient(written, leaveFailures: 2, onWrite: (client, frame) {
    if (!armed) {
      return;
    }

    if (frame['type'] == 'whisper_unsubscribe' && frame['topic'] == 'cursors') {
      // Dropped: the replay is queued behind this leave.
      client
        ..resendSubscriptions()
        ..handleFrame(jsonEncode(<String, Object?>{
          'cursor': 7,
          'delta': ['older'],
          'id': id,
          'type': 'delta'
        }));
    } else if (frame['type'] == 'subscribe' && !raised) {
      raised = true;
      // Answered by the old stream before the write fails: it must not move the cursor either.
      client.handleFrame(jsonEncode(<String, Object?>{'cursor': 9, 'id': id, 'type': 'settled'}));
      throw StateError('subscribe failed');
    }
  })
    ..subscribe('messages:list', args: <String, Object?>{}, onData: (_) {});
  id = written.firstWhere((frame) => frame['type'] == 'subscribe')['id'];
  client.handleFrame(jsonEncode(<String, Object?>{
    'cursor': 5,
    'data': ['seed'],
    'id': id,
    'type': 'data'
  }));
  armed = true;
  client.whisper('typing', 'hi');
  armed = false;
  client.handleFrame(jsonEncode(<String, Object?>{'cursor': 10, 'id': id, 'type': 'settled'}));

  final deadline = client.nextSubscriptionRetryAt;
  written.clear();
  client.retryDueSubscriptions(nowMs: deadline);

  final replay = written.firstWhere((frame) => frame['type'] == 'subscribe');
  equals((replay['query']! as Map<String, Object?>)['sinceSeq'], null, 'the next replay asks for a snapshot, not a resume past the dropped change');
}

/// A replay that throws after its cleanup dropped an old-stream frame is written at its own retry
/// deadline: nothing else pumps the line on a socket that stays open.
void caseReplayThatThrowsAfterItsCleanupDroppedAFrameIsWrittenAtTheRetryDeadline() {
  final written = <Map<String, Object?>>[];
  var armed = false;
  var raised = false;
  Object? id;
  final client = _owingUnsubscribeClient(
    written,
    leaveFailures: 3,
    before: (client) => client.subscribe('messages:list', args: <String, Object?>{}, onData: (_) {}),
    onWrite: (client, frame) {
      if (!armed) {
        return;
      }

      final query = frame['query'];

      if (frame['type'] == 'unsubscribe') {
        // Dropped: the replay waits behind this unsubscribe.
        client.handleFrame(jsonEncode(<String, Object?>{
          'cursor': 7,
          'delta': ['older'],
          'id': id,
          'type': 'delta'
        }));
      } else if (frame['type'] == 'subscribe' && query is Map && query.containsKey('sinceSeq') && !raised) {
        raised = true;
        throw StateError('subscribe failed');
      }
    },
  );

  id = 'sub_1';
  client.handleFrame(jsonEncode(<String, Object?>{
    'cursor': 5,
    'data': ['seed'],
    'id': id,
    'type': 'data'
  }));
  armed = true;

  try {
    client.resendSubscriptions();
  } on StateError {
    // The replay's own failure.
  }

  check(raised, 'the replay threw');

  final deadline = client.nextSubscriptionRetryAt;

  check(deadline != null, 'the failed replay has a retry deadline of its own');
  written.clear();
  client.retryDueSubscriptions(nowMs: deadline);

  final replays = written.where((frame) => frame['type'] == 'subscribe').map((frame) => (frame['query']! as Map<String, Object?>)['sinceSeq']);

  equals(replays.join(','), '5', 'the replay goes out at its deadline, from before the dropped change');
}

/// While a replay waits behind an owed leave, the old stream's data, delta, resume and settled frames
/// leave its base and cursor alone; the replay's own answer, handled before its write returns, applies.
void caseOldStreamFramesLeaveAReplayHeldBehindAnOwedLeaveAlone() {
  final written = <Map<String, Object?>>[];
  final seen = <Object?>[];
  var armed = false;
  Object? id;
  final client = _owingClient(written, leaveFailures: 2, onWrite: (client, frame) {
    if (!armed) {
      return;
    }

    if (frame['type'] == 'whisper_unsubscribe' && frame['topic'] == 'cursors') {
      for (final old in <Map<String, Object?>>[
        {
          'cursor': 7,
          'data': ['old'],
          'type': 'data'
        },
        {
          'cursor': 8,
          'delta': ['older'],
          'type': 'delta'
        },
        {'cursor': 9, 'type': 'resume'},
        {'cursor': 10, 'type': 'settled'},
      ]) {
        client.handleFrame(jsonEncode(<String, Object?>{...old, 'id': id}));
      }
    } else if (frame['type'] == 'subscribe') {
      client.handleFrame(jsonEncode(<String, Object?>{
        'cursor': 20,
        'data': ['new'],
        'id': id,
        'type': 'data'
      }));
    }
  })
    ..subscribe('messages:list', args: <String, Object?>{}, onData: seen.add);
  id = written.firstWhere((frame) => frame['type'] == 'subscribe')['id'];
  client.handleFrame(jsonEncode(<String, Object?>{
    'cursor': 5,
    'data': ['seed'],
    'id': id,
    'type': 'data'
  }));
  seen.clear();
  written.clear();
  armed = true;

  client.resendSubscriptions();

  equals(jsonEncode(seen), '[["new"]]', "only the replay's own answer is delivered");
  final replay = written.firstWhere((frame) => frame['type'] == 'subscribe');
  equals((replay['query']! as Map<String, Object?>)['sinceSeq'], 5, 'the replay resumes from the cursor it was built with');

  final next = <Map<String, Object?>>[];
  client
    ..attachSocket(next.add)
    ..resendSubscriptions();
  final resumed = next.firstWhere((frame) => frame['type'] == 'subscribe');
  equals((resumed['query']! as Map<String, Object?>)['sinceSeq'], 20, "the replay's answer moved the cursor");
}

/// A frame of the old stream does not free the slot of a replay still queued behind an owed leave.
void caseFrameForAQueuedResendKeepsItsSlot() {
  final written = <Map<String, Object?>>[];
  final before = <int?>[];
  final after = <int?>[];
  Object? id;
  final client = _owingClient(written, leaveFailures: 2, onWrite: (client, frame) {
    if (frame['type'] == 'whisper_unsubscribe' && frame['topic'] == 'cursors') {
      client.resendSubscriptions();
      before.add(client.nextSubscriptionRetryAt);
      client.handleFrame(jsonEncode(<String, Object?>{'id': id, 'type': 'ack'}));
      after.add(client.nextSubscriptionRetryAt);
    }
  })
    ..subscribe('messages:list', args: <String, Object?>{}, onData: (_) {});
  id = written.firstWhere((frame) => frame['type'] == 'subscribe')['id'];
  client.whisper('typing', 'hi');

  check(before.single != null && after.single == before.single, 'the slot is still held, before $before after $after');
}

/// A queued unsubscribe that throws is owed, and written before the next frame on the socket.
void caseQueuedUnsubscribeThatThrowsIsWrittenFirst() {
  final written = <Map<String, Object?>>[];
  final closes = <LunoraUnsubscribe>[];
  var raised = false;
  // The second leave throws during subscribe, so the leave is still owed when the whisper goes out.
  final client = _owingClient(written, leaveFailures: 2, onWrite: (client, frame) {
    if (frame['type'] == 'whisper_unsubscribe' && frame['topic'] == 'cursors' && closes.isNotEmpty) {
      closes.removeLast()();
    } else if (frame['type'] == 'unsubscribe' && !raised) {
      raised = true;
      throw StateError('unsubscribe failed');
    }
  });

  closes.add(client.subscribe('messages:list', args: <String, Object?>{}, onData: (_) {}));
  client.whisper('typing', 'hi');
  written.clear();
  client.whisper('typing', 'again');

  equals(written.map((frame) => frame['type']).join(','), 'unsubscribe,whisper', 'the owed unsubscribe goes first');
}

/// An owed unsubscribe whose write replaces the socket keeps the frame behind it off that socket.
void caseOwedUnsubscribeThatReplacesTheSocketKeepsTheFrameOffIt() {
  final written = <Map<String, Object?>>[];
  final closes = <LunoraUnsubscribe>[];
  var raised = false;
  var replace = false;
  final client = _owingClient(written, leaveFailures: 2, onWrite: (client, frame) {
    if (frame['type'] == 'whisper_unsubscribe' && frame['topic'] == 'cursors' && closes.isNotEmpty) {
      closes.removeLast()();
    } else if (frame['type'] == 'unsubscribe' && !raised) {
      raised = true;
      throw StateError('unsubscribe failed');
    } else if (frame['type'] == 'unsubscribe' && replace) {
      replace = false;
      client.attachSocket((_) {});
    }
  });

  closes.add(client.subscribe('messages:list', args: <String, Object?>{}, onData: (_) {}));
  client.whisper('typing', 'hi');
  replace = true;
  written.clear();

  check(!client.whisper('typing', 'again'), 'the whisper was not written');
  equals(written.map((frame) => frame['type']).join(','), 'unsubscribe', 'only the owed unsubscribe reached the old socket');
}

/// A drain writes an owed unsubscribe before a queued subscribe, which may need its slot.
void caseDrainWritesAnOwedUnsubscribeBeforeAQueuedSubscribe() {
  final written = <Map<String, Object?>>[];
  final closes = <LunoraUnsubscribe>[];
  var raised = false;
  final client = _owingClient(written, leaveFailures: 2, onWrite: (client, frame) {
    if (frame['type'] == 'whisper_unsubscribe' && frame['topic'] == 'cursors' && closes.isNotEmpty) {
      closes.removeLast()();
      client.subscribe('messages:other', args: <String, Object?>{}, onData: (_) {});
    } else if (frame['type'] == 'unsubscribe' && !raised) {
      raised = true;
      throw StateError('unsubscribe failed');
    }
  });

  closes.add(client.subscribe('messages:list', args: <String, Object?>{}, onData: (_) {}));
  written.clear();
  client.whisper('typing', 'hi');

  equals(written.map((frame) => frame['type']).join(','), 'whisper_unsubscribe,whisper,unsubscribe,unsubscribe,subscribe', 'the owed unsubscribe goes first');
}

/// A paced re-subscribe queued behind an owed leave stays frozen while an owed unsubscribe goes out
/// ahead of it, so an old delta handled meanwhile cannot move its cursor past the dropped change.
void caseQueuedResendStaysFrozenWhileAnOwedUnsubscribeGoesAhead() {
  final testCase = objectList(fixture('ws-frames.json')['pageDeltaPoisonCases']).first;
  final steps = objectList(testCase['steps']);
  final later = jsonEncode(steps[1]['frame']);
  final written = <Map<String, Object?>>[];
  final closes = <LunoraUnsubscribe>[];
  final seen = <Object?>[];
  var armed = false;
  var unsubscribes = 0;
  // The leave throws again on both subscribes, so it is still owed when the whisper goes out.
  final client = _owingClient(written, leaveFailures: 3, onWrite: (client, frame) {
    if (armed && frame['type'] == 'whisper_unsubscribe' && frame['topic'] == 'cursors') {
      closes.removeLast()();
      client.resendSubscriptions();
    } else if (armed && frame['type'] == 'unsubscribe' && ++unsubscribes == 1) {
      throw StateError('unsubscribe failed');
    } else if (armed && frame['type'] == 'unsubscribe') {
      client.handleFrame(later);
    }
  });

  client
    ..subscribe('messages:list', args: <String, Object?>{}, onData: seen.add)
    ..handleFrame(jsonEncode(testCase['seedFrame']))
    ..handleFrame(jsonEncode(steps[0]['frame']));
  closes.add(client.subscribe('messages:other', args: <String, Object?>{}, onData: (_) {}));
  armed = true;
  seen.clear();
  client.whisper('typing', 'hi');

  equals(unsubscribes, 2, 'the unsubscribe threw in the queue and went out again ahead of the replay');
  equals(seen.length, 0, 'the cursor stays frozen while the owed unsubscribe goes out ahead of the queued replay');
}

/// A client owing the unsubscribe of a query closed while a whisper's owed leave was written, whose
/// queued write threw; no whisper leave is owed after it. [before] runs first, and each frame it writes
/// needs one more leave failure, so the leave is still owed when the whisper goes out.
LunoraClient _owingUnsubscribeClient(
  List<Map<String, Object?>> written, {
  int leaveFailures = 2,
  void Function(LunoraClient)? before,
  void Function(LunoraClient, Map<String, Object?>)? onWrite,
}) {
  final closes = <LunoraUnsubscribe>[];
  var raised = false;
  final client = _owingClient(written, leaveFailures: leaveFailures, onWrite: (client, frame) {
    if (frame['type'] == 'whisper_unsubscribe' && frame['topic'] == 'cursors' && closes.isNotEmpty) {
      closes.removeLast()();
    } else if (frame['type'] == 'unsubscribe' && !raised) {
      raised = true;
      throw StateError('unsubscribe failed');
    } else {
      onWrite?.call(client, frame);
    }
  });

  before?.call(client);
  closes.add(client.subscribe('messages:gone', args: <String, Object?>{}, onData: (_) {}));
  client.whisper('typing', 'hi');
  check(raised, 'the queued unsubscribe threw');
  written.clear();

  return client;
}

/// A paced re-subscribe written behind an owed unsubscribe stays frozen until it goes out.
void caseResendBehindAnOwedUnsubscribeStaysFrozen() {
  final testCase = objectList(fixture('ws-frames.json')['pageDeltaPoisonCases']).first;
  final steps = objectList(testCase['steps']);
  final later = jsonEncode(steps[1]['frame']);
  final written = <Map<String, Object?>>[];
  final seen = <Object?>[];
  var armed = false;
  final client = _owingUnsubscribeClient(
    written,
    leaveFailures: 3,
    before: (client) => client
      ..subscribe('messages:list', args: <String, Object?>{}, onData: seen.add)
      ..handleFrame(jsonEncode(testCase['seedFrame']))
      ..handleFrame(jsonEncode(steps[0]['frame'])),
    onWrite: (client, frame) {
      if (armed && frame['type'] == 'unsubscribe') {
        client.handleFrame(later);
      }
    },
  );

  armed = true;
  seen.clear();
  client.resendSubscriptions();

  equals(seen.length, 0, 'the cursor stays frozen until the replay is out');
}

/// An owed unsubscribe goes out at the retry deadline it reports, on a socket nothing else is written on.
void caseOwedUnsubscribeGoesOutAtItsRetryDeadline() {
  final written = <Map<String, Object?>>[];
  final client = _owingUnsubscribeClient(written);

  final deadline = client.nextSubscriptionRetryAt;
  check(deadline != null, 'an owed frame has a deadline');
  client.retryDueSubscriptions(nowMs: deadline! - 1);
  equals(written.length, 0, 'not before it');
  client.retryDueSubscriptions(nowMs: deadline);

  equals(written.map((frame) => frame['type']).join(','), 'unsubscribe', 'the owed unsubscribe went out');
  check(client.nextSubscriptionRetryAt == null, 'nothing is owed any more');
}

/// An owed leave that throws at its retry deadline is owed again, and goes out at the next.
void caseOwedLeaveThatThrowsAtItsRetryDeadlineIsTriedAgain() {
  final written = <Map<String, Object?>>[];
  final client = _owingClient(written, leaveFailures: 2);

  client.retryDueSubscriptions(nowMs: client.nextSubscriptionRetryAt);
  equals(written.map((frame) => frame['type']).join(','), 'whisper_unsubscribe', 'the leave was tried');
  final next = client.nextSubscriptionRetryAt;
  check(next != null, 'it threw, so it is owed again');
  client.retryDueSubscriptions(nowMs: next);

  equals(written.map((frame) => frame['type']).join(','), 'whisper_unsubscribe,whisper_unsubscribe', 'it went out at the next');
  check(client.nextSubscriptionRetryAt == null, 'nothing is owed any more');
}

/// A frame of the old stream does not free the slot of a queued replay whose write threw, so it does not
/// send the replay early: it is back in line, and the slot's deadline is its retry.
void caseFrameForAQueuedResendThatThrewKeepsItsSlot() {
  final written = <Map<String, Object?>>[];
  var armed = false;
  var raised = false;
  final client = _owingClient(written, leaveFailures: 2, onWrite: (client, frame) {
    if (armed && frame['type'] == 'whisper_unsubscribe' && frame['topic'] == 'cursors') {
      client.resendSubscriptions();
    } else if (armed && frame['type'] == 'subscribe' && !raised) {
      raised = true;
      throw StateError('subscribe failed');
    }
  })
    ..subscribe('messages:list', args: <String, Object?>{}, onData: (_) {});
  final id = written.firstWhere((frame) => frame['type'] == 'subscribe')['id'];
  armed = true;
  client.whisper('typing', 'hi');

  written.clear();
  client.handleFrame(jsonEncode(<String, Object?>{'id': id, 'type': 'ack'}));

  equals(written.map((frame) => frame['type']).join(','), '', 'the replay waits for its retry deadline, not the old stream');
}

/// An owed write that attaches a replacement socket ends the retry run that flushed it: a hint already
/// due on the replacement stays pending for the replacement's own run.
void caseOwedFlushThatReplacesTheSocketLeavesTheReplacementsRetry() {
  final written = <Map<String, Object?>>[];
  final replacement = <Map<String, Object?>>[];
  final client = _owingUnsubscribeClient(written, onWrite: (client, frame) {
    if (frame['type'] == 'unsubscribe' && replacement.isEmpty) {
      final handle = client.attachSocket(replacement.add);
      client.subscribe('messages:list', args: <String, Object?>{}, onData: (_) {});
      final id = replacement.firstWhere((sent) => sent['type'] == 'subscribe')['id'];
      handle(jsonEncode(<String, Object?>{
        'id': id,
        'type': 'error',
        'error': <String, Object?>{'code': 'SUBSCRIPTION_REFRESH_FAILED', 'message': 'refresh failed', 'retryAfterMs': 0},
      }));
    }
  });

  client.retryDueSubscriptions(nowMs: client.nextSubscriptionRetryAt);
  final due = client.nextSubscriptionRetryAt;
  check(due != null, "the replacement's retry is still pending");
  replacement.clear();
  equals(client.retryDueSubscriptions(nowMs: due), 1, 'the replacement retries its query');
  equals(replacement.map((frame) => frame['type']).join(','), 'subscribe', 'on the replacement');
}

/// An owed frame a later frame pays takes its deadline with it: a frame owed after it, before the
/// deadline is read again, waits a whole ack window rather than going out at the old deadline.
void caseOwedFramePaidByALaterFrameTakesItsDeadlineWithIt() {
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');
  final written = <Map<String, Object?>>[];
  final failures = <String, int>{};

  client.attachSocket((frame) {
    written.add(frame);

    final type = frame['type']! as String;

    if ((failures[type] ?? 0) > 0) {
      failures[type] = failures[type]! - 1;
      throw StateError('$type failed');
    }
  });

  void owe(String topic) {
    failures
      ..['whisper_subscribe'] = 1
      ..['whisper_unsubscribe'] = 1;

    try {
      client.whisperSubscribe(topic, (_) {});
    } on StateError {
      // The join and its corrective leave threw, so the leave is owed.
    }
  }

  owe('cursors');
  final armed = client.nextSubscriptionRetryAt;
  check(armed != null, 'the owed leave has a deadline');
  written.clear();
  client.whisper('typing', 'hi');
  equals(written.map((frame) => frame['type']).join(','), 'whisper_unsubscribe,whisper', 'the whisper paid the owed leave');
  owe('room:b');
  written.clear();

  client.retryDueSubscriptions(nowMs: armed);

  equals(written.map((frame) => frame['type']).join(','), '', 'a frame owed after the last one was paid waits a whole ack window');
}

/// A replacement socket's owed frames wait a whole ack window: the deadline armed on the old socket is
/// not carried over.
void caseOwedFrameOnAReplacementSocketGetsAFreshDeadline() {
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');
  final failures = <String, int>{};

  void sender(Map<String, Object?> frame) {
    final type = frame['type']! as String;

    if ((failures[type] ?? 0) > 0) {
      failures[type] = failures[type]! - 1;
      throw StateError('$type failed');
    }
  }

  void owe(String topic) {
    failures
      ..['whisper_subscribe'] = 1
      ..['whisper_unsubscribe'] = 1;

    try {
      client.whisperSubscribe(topic, (_) {});
    } on StateError {
      // The join and its corrective leave threw, so the leave is owed.
    }
  }

  client.attachSocket(sender);
  owe('cursors');
  final stale = client.nextSubscriptionRetryAt;
  check(stale != null, 'the owed leave has a deadline');

  // Past the millisecond the old deadline was armed in, so a fresh one is later than it.
  final armedAt = client.retryClockMs;
  while (client.retryClockMs == armedAt) {}

  client.attachSocket(sender);
  owe('room:b');
  final fresh = client.nextSubscriptionRetryAt;

  check(fresh != null && fresh > stale!, 'the replacement waits its own ack window, $fresh after $stale');
}

/// A queued join's failure reaches no listener once an earlier listener's onError replaced the socket.
void caseQueuedJoinFailureStopsAtAReplacedSocket() {
  final written = <Map<String, Object?>>[];
  final heard = <String?>[];
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');
  final failures = <String, int>{'whisper_subscribe': 1, 'whisper_unsubscribe': 1, 'room:b': 1};

  client.attachSocket((frame) {
    written.add(frame);

    final key = frame['type'] == 'whisper_subscribe' && frame['topic'] == 'room:b' ? 'room:b' : frame['type']! as String;

    if ((failures[key] ?? 0) > 0) {
      failures[key] = failures[key]! - 1;
      throw StateError('$key failed');
    }

    if (frame['type'] == 'whisper_unsubscribe' && frame['topic'] == 'cursors') {
      client
        ..whisperSubscribe('room:b', (_) {}, onError: (error) => client.attachSocket((_) {}))
        ..whisperSubscribe('room:b', (_) {}, onError: (error) => heard.add(error.code));
    }
  });

  try {
    client.whisperSubscribe('cursors', (_) {});
  } on StateError {
    // The join and its corrective leave threw, so the leave is owed.
  }

  client.whisper('typing', 'hi');

  check(heard.isEmpty, 'the second listener joined again on the replacement, heard $heard');
}

/// The retry timer does not expire the slot of a replay still queued behind an owed leave.
void caseQueuedResendKeepsItsSlotPastItsAckDeadline() {
  final written = <Map<String, Object?>>[];
  final before = <int?>[];
  final after = <int?>[];
  final client = _owingClient(written, onWrite: (client, frame) {
    if (frame['type'] == 'whisper_unsubscribe' && frame['topic'] == 'cursors') {
      client.resendSubscriptions();
      before.add(client.nextSubscriptionRetryAt);
      client.retryDueSubscriptions(nowMs: client.retryClockMs + 3600000);
      after.add(client.nextSubscriptionRetryAt);
    }
  });

  client.subscribe('messages:list', args: <String, Object?>{}, onData: (_) {});

  check(before.single != null && after.single != null, 'a replay not yet written keeps its slot, before $before after $after');
}

/// A queued shape subscribe that throws reaches the shape's onError.
void caseQueuedShapeSubscribeThatThrowsReachesItsErrorCallback() {
  final written = <Map<String, Object?>>[];
  final errors = <LunoraSubscriptionError>[];
  final client = _owingClient(written, onWrite: (client, frame) {
    if (frame['type'] == 'whisper_unsubscribe' && frame['topic'] == 'cursors') {
      client.subscribeShape('messages', args: <String, Object?>{}, onRows: (_) {}, onError: errors.add);
    } else if (frame['type'] == 'shape_subscribe') {
      throw StateError('shape_subscribe failed');
    }
  });

  client.whisper('typing', 'hi');

  equals(errors.length, 1, 'the shape hears its subscribe was not written');
}

/// Frames queued behind an owed leave stop at a socket the frame before them retired: the new
/// socket's resend carries the room's join.
void caseQueuedFramesStopAtARetiredSocket() {
  for (final retiring in <String>['whisper', 'whisper_subscribe']) {
    final written = <Map<String, Object?>>[];
    final replacement = <Map<String, Object?>>[];
    final client = _owingClient(written, onWrite: (client, frame) {
      if (frame['type'] == 'whisper_unsubscribe' && frame['topic'] == 'cursors') {
        client
          ..whisperSubscribe('room:b', (_) {})
          ..whisper('typing', 'queued');
      } else if (frame['type'] == retiring && replacement.isEmpty) {
        client.attachSocket(replacement.add);
      }
    });

    client.whisper('typing', 'hi');

    final kept = retiring == 'whisper' ? 2 : 3;

    equals(written.length, kept, 'nothing after the frame retiring it ($retiring) reaches the old socket');
    check(
      replacement.any((frame) => frame['type'] == 'whisper_subscribe' && frame['topic'] == 'room:b'),
      'the new socket joins the room itself',
    );
  }
}

/// A socket attached while an old one writes its owed leave writes its own owed leave too.
void caseReplacementSocketWritesItsOwnOwedLeaveWhileTheOldOneWrites() {
  final written = <Map<String, Object?>>[];
  final replacement = <Map<String, Object?>>[];
  final failures = <String, int>{'whisper_subscribe': 1, 'whisper_unsubscribe': 1};

  void replacementSender(Map<String, Object?> frame) {
    replacement.add(frame);

    final type = frame['type']! as String;

    if ((failures[type] ?? 0) > 0) {
      failures[type] = failures[type]! - 1;
      throw StateError('$type failed');
    }
  }

  _owingClient(written, onWrite: (client, frame) {
    if (frame['type'] != 'whisper_unsubscribe') {
      return;
    }

    client.attachSocket(replacementSender);

    try {
      client.whisperSubscribe('other', (_) {});
    } on StateError {
      // Expected: the join and its leave threw on the new socket, so it owes the leave.
    }

    replacement.clear();
    client.whisper('typing', 'new');
  }).whisper('typing', 'old');

  equals(
    canonical(replacement),
    canonical(<Object?>[LunoraClient.buildWhisperUnsubscribeFrame('other'), LunoraClient.buildWhisperFrame('typing', 'new')]),
    "the new socket's owed leave goes out ahead of its frame",
  );
}

/// A join that throws after a second listener joined the topic while it was
/// written is sent again: that listener sent no join of its own.
void caseFailedJoinIsRetriedForAListenerThatJoinedDuringIt() {
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');
  final written = <Map<String, Object?>>[];
  LunoraUnsubscribe? leaveSecond;

  client.attachSocket((frame) {
    written.add(frame);

    if (frame['type'] == 'whisper_subscribe' && written.length == 2) {
      leaveSecond = client.whisperSubscribe('cursors', (_) {});

      throw StateError('socket closed');
    }
  });

  var threw = false;

  try {
    client.whisperSubscribe('cursors', (_) {});
  } on StateError {
    threw = true;
  }

  check(threw, 'the failed join reaches the caller');
  equals(
    canonical(written.map((frame) => frame['type']).toList()),
    canonical(<Object?>['connect', 'whisper_subscribe', 'whisper_subscribe']),
    'the join is sent again for the listener that remains',
  );
  leaveSecond!();
  equals(canonical(written.last), canonical(LunoraClient.buildWhisperUnsubscribeFrame('cursors')), 'its leave then leaves the topic');
}

/// A listener that joins while the leave of a failed join is written, from
/// inside the sender, gets its join after that leave: the topic ends joined.
void caseListenerJoiningDuringTheCompensatingLeaveEndsTheTopicJoined() {
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');
  final replacement = <Map<String, Object?>>[];

  void replacing(Map<String, Object?> frame) {
    // It joins before the leave being written lands, so its join must follow that leave.
    if (frame['type'] == 'whisper_unsubscribe' && replacement.length == 2) {
      client.whisperSubscribe('cursors', (_) {});
    }

    replacement.add(frame);
  }

  client.attachSocket((frame) {
    if (frame['type'] == 'whisper_subscribe') {
      client.attachSocket(replacing);

      throw StateError('socket closed');
    }
  });

  var threw = false;

  try {
    client.whisperSubscribe('cursors', (_) {});
  } on StateError {
    threw = true;
  }

  check(threw, 'the failed join reaches the caller');
  equals(
    canonical(replacement.map((frame) => frame['type']).toList()),
    canonical(<Object?>['connect', 'whisper_subscribe', 'whisper_unsubscribe', 'whisper_subscribe']),
    'the new listener is joined after the leave',
  );
  equals(canonical(replacement.last), canonical(LunoraClient.buildWhisperSubscribeFrame('cursors')), 'the last frame joins the topic');
}

/// A listener that leaves from inside the sender of the join written for it
/// after a failed join leaves the topic after that join lands.
void caseListenerClosedDuringTheCorrectiveJoinEndsTheTopicLeft() {
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');
  final written = <Map<String, Object?>>[];
  final leaves = <LunoraUnsubscribe>[];

  client.attachSocket((frame) {
    if (frame['type'] == 'whisper_subscribe' && written.length == 1) {
      // A second listener joins while the first join is written, and that join fails.
      leaves.add(client.whisperSubscribe('cursors', (_) {}));
      written.add(frame);

      throw StateError('socket closed');
    }

    // It leaves while the join made on its behalf is written, before that join lands.
    if (frame['type'] == 'whisper_subscribe' && leaves.isNotEmpty) {
      leaves.removeLast()();
    }

    written.add(frame);
  });

  var threw = false;

  try {
    client.whisperSubscribe('cursors', (_) {});
  } on StateError {
    threw = true;
  }

  check(threw, 'the failed join reaches the caller');
  equals(canonical(written.last), canonical(LunoraClient.buildWhisperUnsubscribeFrame('cursors')), 'the last frame leaves the topic');
  equals(
    canonical(written.map((frame) => frame['type']).toList()),
    canonical(<Object?>['connect', 'whisper_subscribe', 'whisper_subscribe', 'whisper_unsubscribe']),
    'the leave follows the join written for the listener',
  );
}

/// A listener that joins from inside the sender while a leave is written waits
/// for that leave. When its join then fails, its onError hears of it, and the
/// next listener on the topic writes the join again.
void caseFailedDeferredJoinIsReportedAndRetriedByTheNextListener() {
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');
  final written = <Map<String, Object?>>[];
  final errors = <String?>[];
  var failing = true;

  client.attachSocket((frame) {
    written.add(frame);

    if (frame['type'] == 'whisper_unsubscribe') {
      client.whisperSubscribe('cursors', (_) {}, onError: (error) => errors.add(error.code));
    } else if (frame['type'] == 'whisper_subscribe' && written.length == 4 && failing) {
      failing = false;

      throw StateError('socket closed');
    }
  });
  client.whisperSubscribe('cursors', (_) {})();

  equals(
    canonical(written.map((frame) => frame['type']).toList()),
    canonical(<Object?>['connect', 'whisper_subscribe', 'whisper_unsubscribe', 'whisper_subscribe']),
    'the deferred join follows the leave',
  );
  equals(canonical(errors), canonical(<Object?>[whisperJoinFailed]), 'the waiting listener hears its join failed');

  client.whisperSubscribe('cursors', (_) {});

  equals(
    canonical(written.skip(4).map((frame) => frame['type']).toList()),
    canonical(<Object?>['whisper_subscribe']),
    'the next listener writes the join again',
  );
}

/// A subscribe that rewrites a failed join hears that join's verdict, not the
/// refusal the failed attempt got, and the rewritten join forgets that refusal
/// for later listeners too.
void caseRetriedJoinDoesNotReplayTheFailedAttemptsRefusal() {
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');
  final written = <Map<String, Object?>>[];
  final waitingErrors = <String?>[];
  final retryErrors = <String?>[];
  final laterErrors = <String?>[];
  late LunoraFrameHandler handle;

  handle = client.attachSocket((frame) {
    written.add(frame);

    if (frame['type'] == 'whisper_unsubscribe') {
      client.whisperSubscribe('cursors', (_) {}, onError: (error) => waitingErrors.add(error.code));
    } else if (frame['type'] == 'whisper_subscribe' && written.length == 4) {
      // The deferred join is refused, then its write fails.
      handle(_cursorsRefusal);

      throw StateError('socket closed');
    }
  });
  client.whisperSubscribe('cursors', (_) {})();

  equals(canonical(waitingErrors), canonical(<Object?>['NOT_IMPLEMENTED', whisperJoinFailed]), 'the waiting listener hears both');

  client
    ..whisperSubscribe('cursors', (_) {}, onError: (error) => retryErrors.add(error.code))
    ..whisperSubscribe('cursors', (_) {}, onError: (error) => laterErrors.add(error.code));

  equals(canonical(written.skip(4).map((frame) => frame['type']).toList()), canonical(<Object?>['whisper_subscribe']), 'the retry writes the join');
  check(retryErrors.isEmpty, "the retry hears its own join's verdict, not the failed one's: $retryErrors");
  check(laterErrors.isEmpty, "the rewritten join forgot the failed one's refusal: $laterErrors");
}

/// A refusal the sender delivers while a subscribe rewrites a failed join
/// reaches that subscribe's onError once, on the frame path, and is not
/// replayed to it as well.
void caseRefusalOfARetriedJoinIsHeardOnce() {
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');
  final written = <Map<String, Object?>>[];
  final retryErrors = <String?>[];
  late LunoraFrameHandler handle;

  handle = client.attachSocket((frame) {
    written.add(frame);

    if (frame['type'] == 'whisper_unsubscribe') {
      client.whisperSubscribe('cursors', (_) {});
    } else if (frame['type'] == 'whisper_subscribe' && written.length == 4) {
      throw StateError('socket closed');
    } else if (frame['type'] == 'whisper_subscribe' && written.length == 5) {
      handle(_cursorsRefusal);
    }
  });
  client.whisperSubscribe('cursors', (_) {})();
  client.whisperSubscribe('cursors', (_) {}, onError: (error) => retryErrors.add(error.code));

  equals(canonical(retryErrors), canonical(<Object?>['NOT_IMPLEMENTED']), 'the retried join refusal is heard once');
}

/// A deferred join whose write throws after the sender attached a new socket
/// failed on the old one: the listeners, now joined on the new socket, do not
/// hear of it.
void caseJoinFailureOnAReplacedSocketIsNotReported() {
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');
  final written = <Map<String, Object?>>[];
  final rewritten = <Map<String, Object?>>[];
  final errors = <String?>[];

  client.attachSocket((frame) {
    written.add(frame);

    if (frame['type'] == 'whisper_unsubscribe') {
      client.whisperSubscribe('cursors', (_) {}, onError: (error) => errors.add(error.code));
    } else if (frame['type'] == 'whisper_subscribe' && written.length == 4) {
      client.attachSocket(rewritten.add);

      throw StateError('socket closed');
    }
  });
  client.whisperSubscribe('cursors', (_) {})();

  equals(canonical(rewritten.map((frame) => frame['type']).toList()), canonical(<Object?>['connect', 'whisper_subscribe']), 'the new socket joins the topic');
  check(errors.isEmpty, "the old socket's failure reaches no listener: $errors");
}

/// A leave whose write throws may have reached the shard, so reopening the
/// topic writes the join again rather than trusting the topic still joined.
void caseFailedLeaveLeavesTheTopicToBeJoinedAgain() {
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');
  final written = <Map<String, Object?>>[];

  client.attachSocket((frame) {
    written.add(frame);

    if (frame['type'] == 'whisper_unsubscribe') {
      throw StateError('socket closed');
    }
  });

  final leave = client.whisperSubscribe('cursors', (_) {});
  var threw = false;

  try {
    leave();
  } on StateError {
    threw = true;
  }

  check(threw, "the leave's failure reaches its caller");

  client.whisperSubscribe('cursors', (_) {});

  equals(canonical(written.last), canonical(<String, Object?>{'topic': 'cursors', 'type': 'whisper_subscribe'}), 'the reopened topic is joined');
}

final String _cursorsRefusal = jsonEncode(<String, Object?>{
  'error': <String, Object?>{'code': 'NOT_IMPLEMENTED', 'message': 'unsupported'},
  'topic': 'cursors',
  'type': 'error',
});

/// A room opened from inside the sender while its topic's leave is written
/// waits for that leave to join, and a send made before the join is written
/// is refused rather than written ahead of it.
void caseRoomSendDoesNotOvertakeAJoinWaitingForALeave() {
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');
  final written = <Map<String, Object?>>[];
  final rooms = <LunoraRoom>[];
  final sent = <bool>[];

  client.attachSocket((frame) {
    written.add(frame);

    if (frame['type'] == 'whisper_unsubscribe') {
      rooms.add(client.connectRoom('lobby', (_) {}));
      sent.add(rooms.last.send('hi'));
    }
  });
  client.connectRoom('lobby', (_) {}).close();

  equals(canonical(sent), canonical(<Object?>[false]), 'the send before the join is refused');
  equals(
    canonical(written.map((frame) => frame['type']).toList()),
    canonical(<Object?>['connect', 'whisper_subscribe', 'whisper_unsubscribe', 'whisper_subscribe']),
    'nothing is written ahead of the join',
  );
  check(rooms.first.send('hi'), 'a send after the join goes out');
  equals(written.last['type'], 'whisper', 'the send follows the join');
}

/// Only `NOT_IMPLEMENTED` is a verdict on the topic a frame names. The cap
/// refusal reaches every topic even when the frame names one, and is not kept;
/// any other id-less code reaches no whisper onError.
void caseOnlyNotImplementedIsATopicVerdict() {
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');
  final cursorErrors = <String?>[];
  final typingErrors = <String?>[];
  final lateErrors = <String?>[];

  client
    ..whisperSubscribe('cursors', (_) {}, onError: (error) => cursorErrors.add(error.code))
    ..whisperSubscribe('typing', (_) {}, onError: (error) => typingErrors.add(error.code))
    ..handleFrame(jsonEncode(<String, Object?>{
      'error': <String, Object?>{'code': 'INTERNAL', 'message': 'boom'},
      'topic': 'cursors',
      'type': 'error',
    }))
    ..whisperSubscribe('cursors', (_) {}, onError: (error) => lateErrors.add(error.code))
    ..handleFrame(jsonEncode(<String, Object?>{
      'error': <String, Object?>{'code': 'TOO_MANY_WHISPER_TOPICS', 'message': 'cap reached'},
      'topic': 'cursors',
      'type': 'error',
    }))
    ..whisperSubscribe('cursors', (_) {}, onError: (error) => lateErrors.add(error.code));

  equals(canonical(cursorErrors), canonical(<Object?>['TOO_MANY_WHISPER_TOPICS']), 'the named topic hears the cap only');
  equals(canonical(typingErrors), canonical(<Object?>['TOO_MANY_WHISPER_TOPICS']), 'every other topic hears the cap');
  equals(canonical(lateErrors), canonical(<Object?>['TOO_MANY_WHISPER_TOPICS']), 'neither is kept for a later listener');
}

/// The topic-less cap refusal reaches every joined topic, a left topic's `onError`
/// goes with it, and an id-less error that is not a whisper verdict reaches none.
void caseTopicCapRefusalReachesEveryTopicUntilItIsLeft() {
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');
  final cursorErrors = <String?>[];
  final typingErrors = <String?>[];
  final roomErrors = <String?>[];

  client.whisperSubscribe('cursors', (_) {}, onError: (error) => cursorErrors.add(error.code));
  final leaveTyping = client.whisperSubscribe('typing', (_) {}, onError: (error) => typingErrors.add(error.code));

  client.connectRoom('general', (_) {}, onError: (error) => roomErrors.add(error.code));
  leaveTyping();
  client
    ..handleFrame(jsonEncode(<String, Object?>{
      'code': 'TOO_MANY_WHISPER_TOPICS',
      'error': <String, Object?>{'code': 'TOO_MANY_WHISPER_TOPICS', 'message': 'cap reached'},
      'type': 'error',
    }))
    ..handleFrame(jsonEncode(<String, Object?>{
      'error': <String, Object?>{'code': 'INTERNAL', 'message': 'boom'},
      'type': 'error',
    }));

  equals(canonical(cursorErrors), canonical(<Object?>['TOO_MANY_WHISPER_TOPICS']), 'the cap refusal reaches a joined topic once');
  equals(canonical(roomErrors), canonical(<Object?>['TOO_MANY_WHISPER_TOPICS']), 'the cap refusal reaches a joined room once');
  check(typingErrors.isEmpty, "a left topic's onError is gone");
}

/// One topic's `onError` throwing neither keeps the socket-wide cap refusal from
/// another topic's nor ends frame handling, so the next frame is still handled.
void caseThrowingOnErrorDoesNotStopTheCapRefusalOrTheNextFrame() {
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');
  final heard = <Object?>[];

  client
    ..whisperSubscribe('cursors', (_) {}, onError: (_) => throw StateError('application onError failed'))
    ..whisperSubscribe('typing', heard.add, onError: (error) => heard.add(error.code))
    ..handleFrame(jsonEncode(<String, Object?>{
      'code': 'TOO_MANY_WHISPER_TOPICS',
      'error': <String, Object?>{'code': 'TOO_MANY_WHISPER_TOPICS', 'message': 'cap reached'},
      'type': 'error',
    }))
    ..handleFrame(jsonEncode(<String, Object?>{'data': 'hi', 'topic': 'typing', 'type': 'whisper'}));

  equals(canonical(heard), canonical(<Object?>['TOO_MANY_WHISPER_TOPICS', 'hi']), 'a throwing onError must not stop the cap refusal or the next frame');
}

/// A listener that throws does not stop the others on its topic from receiving the frame.
void caseThrowingWhisperListenerDoesNotEndDispatch() {
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');
  final received = <Object?>[];

  client
    ..whisperSubscribe('room:general', (_) => throw StateError('a listener that fails'))
    ..whisperSubscribe('room:general', received.add);
  client.handleFrame(jsonEncode(<String, Object?>{'type': 'whisper', 'topic': 'room:general', 'data': 'hi'}));

  equals(canonical(received), canonical(<Object?>['hi']), 'the listener after a throwing one still receives the whisper');
}

/// A connect write that throws leaves the client offline: nothing is sent through the failed socket.
void caseFailedConnectLeavesTheClientOffline() {
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');

  try {
    client.attachSocket((_) => throw StateError('the socket is gone'));
  } on StateError {
    // The write failed, as the sender reported.
  }

  check(!client.whisper('room:general', 'after a failed connect'), 'the client must stay offline after a failed connect');
}

/// A sender that detaches during the attach's joins stops the remaining joins from being written.
void caseSupersededAttachWritesNoMoreJoins() {
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');
  final sent = <Map<String, Object?>>[];

  client
    ..whisperSubscribe('room:a', (_) {})
    ..whisperSubscribe('room:b', (_) {});
  client.attachSocket((frame) {
    sent.add(frame);
    if (frame['type'] == 'whisper_subscribe') {
      client.detachSocket();
    }
  });

  equals(sent.where((frame) => frame['type'] == 'whisper_subscribe').length, 1, 'a detach during the joins stops the remaining joins');
}

/// A topic a sender registers while connect is written is joined on that attach, not left unjoined.
void caseTopicRegisteredDuringConnectIsJoined() {
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');
  final sent = <Map<String, Object?>>[];

  client.attachSocket((frame) {
    sent.add(frame);
    if (frame['type'] == 'connect') {
      client.whisperSubscribe('room:general', (_) {});
    }
  });

  equals(
    canonical(<Object?>[for (final frame in sent) frame['type'] == 'whisper_subscribe' ? frame['topic'] : frame['type']]),
    canonical(<Object?>['connect', 'room:general']),
    'the topic registered during connect is joined after it',
  );
}

/// A sender that closes the client during connect leaves it closed: nothing is sent afterwards.
void caseCloseDuringConnectLeavesTheClientClosed() {
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');

  client.attachSocket((frame) {
    if (frame['type'] == 'connect') {
      client.close();
    }
  });

  check(!client.whisper('room:general', 'after close'), 'a client closed during connect must not send');
}

/// Every reconnect joins each registered topic again, straight after `connect`.
void caseWhisperTopicsRejoinAfterReconnect() {
  covers('whisper_topics_rejoin_after_reconnect');

  final rejoin = (fixture('ws-frames.json')['whisperFrames']! as Map<String, Object?>)['rejoinOnReconnect']! as List<Object?>;
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test');

  client.whisperSubscribe('room:general', (_) {});

  for (final open in <String>['first', 'second']) {
    final sent = <Map<String, Object?>>[];

    client.attachSocket(sent.add);

    equals(canonical(<Object?>[for (final frame in sent) frame['type']]), canonical(<Object?>['connect', 'whisper_subscribe']),
        '$open open: connect, then the join');
    equals(canonical(<Object?>[for (final frame in sent.skip(1)) frame['topic']]), canonical(rejoin), '$open open: rejoins room:general');

    client.detachSocket();
  }
}
