/// WebSocket frames and the shape/poke protocol.
///
/// Part of the conformance suite; `conformance.dart` owns `main()`.
library;

import 'dart:async';
import 'dart:convert';

import 'package:lunora/lunora.dart';

import 'harness.dart';

// ─── WebSocket frames ────────────────────────────────────────────────────────

void caseClientFrameBuilders() {
  covers('client_frame_builders');

  final frames = fixture('ws-frames.json')['clientFrames'] as Map<String, Object?>;

  equals(canonical(LunoraClient.buildConnectFrame(clientId: 'client-test')), canonical(frames['connect-with-page-delta-caps']),
      'connect frame announces pageDelta');
  // protocol/README.md 5.1: the session credential is sent in connect, and only when held.
  equals(
    LunoraClient.buildConnectFrame(clientId: 'client-test', token: 'sess-SECRET-1')['token'],
    'sess-SECRET-1',
    'connect carries the session credential as token',
  );
  check(!LunoraClient.buildConnectFrame(clientId: 'client-test').containsKey('token'), 'connect omits token when no session credential is held');
  equals(
    canonical(LunoraClient.buildConnectFrame(clientId: 'client-test', context: <String, Object?>{'roomId': 'general'})),
    canonical(<String, Object?>{
      ...frames['connect-with-context']! as Map<String, Object?>,
      'caps': <Object?>['pageDelta']
    }),
    'connect frame with context',
  );
  equals(
    canonical(LunoraClient.buildSubscribeFrame('sub_1', 'messages:list', <String, Object?>{'channel': 'general'})),
    canonical(frames['subscribe-cold']),
    'cold subscribe frame',
  );
  equals(
    canonical(
      LunoraClient.buildSubscribeFrame('sub_1', 'messages:list', <String, Object?>{'channel': 'general'}, sinceSeq: 12, sinceEpoch: 'e1'),
    ),
    canonical(frames['subscribe-resume']),
    'resume subscribe frame',
  );
  equals(canonical(LunoraClient.buildUnsubscribeFrame('sub_1')), canonical(frames['unsubscribe']), 'unsubscribe frame');
}

void caseServerFrameConsumer() {
  covers('server_frame_consumer');
  covers('complete_frame_cancels_without_dropping_the_subscription');

  var cancellations = 0;

  for (final testCase in objectList(fixture('ws-frames.json')['serverFrames'])) {
    final sent = <Map<String, Object?>>[];
    final client = LunoraClient(url: 'https://app.example');
    attachRecording(client, sent);
    final seen = <Object?>[];
    final errors = <LunoraSubscriptionError>[];

    client.subscribe(
      'messages:list',
      args: <String, Object?>{'channel': 'general'},
      onData: seen.add,
      onError: errors.add,
    );
    sent.clear();

    final expect = testCase['expect'] as Map<String, Object?>;
    final kind = client.handleFrame(jsonEncode(testCase['frame']));

    equals(kind, expect['kind'], 'frame kind for ${testCase['name']}');

    if (expect.containsKey('valueWire')) {
      equals(seen.length, 1, 'onData should fire once for ${testCase['name']}');
      equals(canonical(encodeWire(seen.first)), canonical(expect['valueWire']), 'delivered value for ${testCase['name']}');
    }

    if (expect['kind'] == 'error') {
      equals(errors.length, 1, 'onError should fire once for ${testCase['name']}');
      equals(errors.first.code, expect['code'], 'error code for ${testCase['name']}');
      final error = errors.first;
      expectErrorDetail(expect, error.data, error.hint, error.why, error.docsUrl, testCase['name']);
    }

    // Cancelled AND kept. Removing the entry takes it out of the map
    // `resendSubscriptions` walks, which froze the query across every future
    // reconnect with nothing reported.
    if (expect['resendsAfterReconnect'] == true) {
      cancellations += 1;
      equals(errors.length, 1, 'a complete frame cancels once');
      equals(errors.first.code, expect['code'], 'cancellation code');
      equals(errors.first.message, expect['message'], 'cancellation message');
      client.resendSubscriptions();
      equals(
        jsonEncode(sent.where((frame) => frame['type'] == 'subscribe').map((frame) => frame['id']).toList()),
        jsonEncode(<Object?>[expect['id']]),
        'the cancelled subscription is resent on reconnect',
      );
    }
  }

  // A conditional assertion that never runs is worse than none: without this,
  // renaming the fixture key would leave every suite green.
  equals(cancellations, 1, 'serverFrames must carry one cancelling case');
}

/// `pageDeltaFrames`: each case seeds the subscription with `baseWire` as a
/// `data` frame, applies `frame`, and expects the published value to be the row
/// change merged into the base, never the `{ key, op, table, row }` envelope.
void casePageDeltaFramesMergeIntoTheBase() {
  final cases = objectList(fixture('ws-frames.json')['pageDeltaFrames']);

  equals(cases.length, 9, 'pageDeltaFrames must carry its nine cases');

  for (final testCase in cases) {
    final name = testCase['name'];
    final frame = testCase['frame'] as Map<String, Object?>;
    final expect = testCase['expect'] as Map<String, Object?>;
    final client = LunoraClient(url: 'https://app.example')..attachSocket((_) {});
    final seen = <Object?>[];

    client.subscribe('messages:list', args: <String, Object?>{'channel': 'general'}, onData: seen.add);
    pushData(client, frame['id']! as String, testCase['baseWire']);
    seen.clear();

    equals(client.handleFrame(jsonEncode(frame)), expect['kind'], 'frame kind for $name');
    equals(seen.length, 1, 'onData should fire once for $name');
    equals(canonical(encodeWire(seen.isEmpty ? null : seen.first)), canonical(expect['valueWire']), 'merged value for $name');
  }
}

/// A row change that cannot be merged is not published, and it poisons the
/// subscription: later row changes wait for a snapshot.
void caseUnmergeableRowDeltaKeepsThePreviousValue() {
  final client = LunoraClient(url: 'https://app.example')..attachSocket((_) {});
  final seen = <Object?>[];
  final change = <String, Object?>{'key': 'm1', 'op': 'update', 'table': 'messages'};

  client.subscribe('messages:list', onData: seen.add);

  // No base yet: the row change cannot merge into nothing, so it is held and not published.
  client.handleFrame(jsonEncode(<String, Object?>{'type': 'delta', 'id': 'sub_1', 'delta': change}));
  equals(seen.length, 0, 'a row change with no base is held, not published');

  pushData(client, 'sub_1', <Object?>[
    <String, Object?>{'_id': 'm1', '_creationTime': 1, 'text': 'one'},
  ]);
  seen.clear();

  // An update with no `row` cannot be spliced in.
  client.handleFrame(jsonEncode(<String, Object?>{'type': 'delta', 'id': 'sub_1', 'delta': change}));
  equals(seen.length, 0, 'an unmergeable row change is not published over the base');

  // The refused change poisons the subscription, so a later mergeable change is
  // ignored rather than merged over the base.
  client.handleFrame(
    jsonEncode(<String, Object?>{
      'type': 'delta',
      'id': 'sub_1',
      'delta': <String, Object?>{
        ...change,
        'row': <String, Object?>{'_id': 'm1', '_creationTime': 1, 'text': 'ONE'},
      },
    }),
  );
  equals(seen.length, 0, 'a poisoned subscription ignores a later row change');

  // A snapshot clears the poison and is published as it arrived.
  pushData(client, 'sub_1', <Object?>[
    <String, Object?>{'_id': 'm1', '_creationTime': 1, 'text': 'ONE'},
  ]);
  equals(
    canonical(seen),
    canonical(<Object?>[
      <Object?>[
        <String, Object?>{'_id': 'm1', '_creationTime': 1, 'text': 'ONE'},
      ],
    ]),
    'a snapshot clears the poison',
  );
}

/// One subscription on a recording client, seeded with the case's `seedFrame`.
/// [seen] and [errors] collect what the callbacks were told; both are emptied
/// after the seed so a step only sees its own.
class _FrameCase {
  _FrameCase(Map<String, Object?> testCase, {String? authSubject}) : client = LunoraClient(url: 'https://app.example', authSubject: authSubject) {
    attachRecording(client, sent);
    client.subscribe('messages:list', args: <String, Object?>{'channel': 'general'}, onData: seen.add, onError: errors.add);
    client.handleFrame(jsonEncode(testCase['seedFrame']));
    seen.clear();
    errors.clear();
    sent.clear();
  }

  final LunoraClient client;
  final sent = <Map<String, Object?>>[];
  final seen = <Object?>[];
  final errors = <LunoraSubscriptionError>[];

  /// Feeds [frame] and returns the error codes it raised, with `seen` holding only what it published.
  List<String?> feed(Object? frame) {
    seen.clear();
    errors.clear();
    client.handleFrame(jsonEncode(frame));

    return errors.map((error) => error.code).toList();
  }
}

/// Plays a fixture's `steps`: a `frame` step asserts its publish count, its
/// published value when given, and exactly the error codes it names when it
/// names any; a `resume` step asserts the position the next resend asks for.
void _playFrameSteps(_FrameCase run, Object? steps, Object? name) {
  for (final step in objectList(steps)) {
    final resume = step['resume'];

    if (resume is Map<String, Object?>) {
      run.sent.clear();
      run.client.resendSubscriptions();

      final subscribe = run.sent.singleWhere((frame) => frame['type'] == 'subscribe')['query']! as Map<String, Object?>;

      equals(subscribe['sinceSeq'], resume['sinceSeq'], 'resent sinceSeq for $name');
      equals(subscribe['sinceEpoch'], resume['sinceEpoch'], 'resent sinceEpoch for $name');
      continue;
    }

    final codes = run.feed(step['frame']);

    equals(run.seen.length, step['publishes'], 'publish count for $name');

    if (step.containsKey('errors')) {
      equals(jsonEncode(codes), jsonEncode(step['errors']), 'error codes for $name');
    }

    if (step.containsKey('valueWire')) {
      equals(canonical(encodeWire(run.seen.single)), canonical(step['valueWire']), 'published value for $name');
    }
  }
}

/// Plays every case under the fixture key [key] through the shared step loop.
void _playFrameCases(String key, int count) {
  final cases = objectList(fixture('ws-frames.json')[key]);

  equals(cases.length, count, '$key must carry its $count cases');

  for (final testCase in cases) {
    _playFrameSteps(_FrameCase(testCase), testCase['steps'], testCase['name']);
  }
}

/// `pageDeltaPoisonCases`: an unmergeable row change poisons the subscription, so
/// a later delta in the run neither publishes nor moves the resume position, a
/// resend asks for the pre-change position, and a `data` frame clears the poison.
/// The freezing frame raises `delta_unmergeable` once.
void casePoisonedSubscriptionFreezesTheResumeCursor() => _playFrameCases('pageDeltaPoisonCases', 3);

/// `pageDeltaRunCases`: a delta marked `more` is held, not published, and the run
/// commits once on its last frame; a data frame or a resend discards what is held.
void casePageDeltaRunIsHeldUntilItsLastFrame() => _playFrameCases('pageDeltaRunCases', 5);

/// `undecodableDeltaRunCases`: a delta frame the decoder refuses discards the held run and
/// freezes the subscription, reports `WIRE_DECODE_FAILED` once, and leaves the cursor and epoch put.
void caseUndecodableRunFrameFreezesTheSubscription() => _playFrameCases('undecodableDeltaRunCases', 2);

/// `identityChangeEvictionCases`: changing identity drops the cached base and the
/// freeze with the cursor, so a row change cannot merge onto rows the new identity
/// was never shown, and a frozen subscription resumes tracking its position.
void caseIdentityChangeEvictsTheBaseAndThePoison() {
  final cases = objectList(fixture('ws-frames.json')['identityChangeEvictionCases']);

  equals(cases.length, 2, 'identityChangeEvictionCases must carry its two cases');

  for (final testCase in cases) {
    final name = testCase['name'];
    final change = testCase['identityChange']! as Map<String, Object?>;
    final run = _FrameCase(testCase, authSubject: change['from'] as String?);

    if (testCase.containsKey('freezeFrame')) {
      final codes = run.feed(testCase['freezeFrame']);

      equals(jsonEncode(codes), jsonEncode(testCase['freezeErrors']), 'freeze error codes for $name');
    }

    run.client.authSubject = change['to'] as String?;
    _playFrameSteps(run, testCase['steps'], name);
  }
}

// ─── resend while detached ───────────────────────────────────────────────────

/// A resend with no socket attached sends nothing, so it must not lift a freeze:
/// the position it would have resumed from has not been asked for yet.
void casePoisonedSubscriptionStaysFrozenWhenTheResendCannotRun() {
  final testCase = objectList(fixture('ws-frames.json')['pageDeltaPoisonCases']).first;
  final run = _FrameCase(testCase);

  run.feed((testCase['steps']! as List<Object?>).cast<Map<String, Object?>>().first['frame']);
  run.client.detachSocket();
  run.client.resendSubscriptions();

  final later = <String, Object?>{
    'id': 'sub_1',
    'type': 'delta',
    'delta': <String, Object?>{
      'key': 'm2',
      'op': 'update',
      'table': 'messages',
      'row': <String, Object?>{'_id': 'm2', '_creationTime': 1002, 'text': 'TWO'},
    },
    'cursor': 9,
    'epoch': 'e1',
  };

  run.feed(later);
  equals(run.seen.length, 0, 'a subscription still frozen after a resend that could not run ignores a later delta');

  attachRecording(run.client, run.sent);
  run.client.resendSubscriptions();
  equals(
    (run.sent.singleWhere((frame) => frame['type'] == 'subscribe')['query']! as Map<String, Object?>)['sinceSeq'],
    5,
    'and the next resend still names the position before the frozen change',
  );
}

/// A resend whose write throws did not reach the server, so the position it would
/// have resumed from was never asked for: the subscription stays frozen.
void casePoisonedSubscriptionStaysFrozenWhenTheResendThrows() {
  final testCase = objectList(fixture('ws-frames.json')['pageDeltaPoisonCases']).first;
  final run = _FrameCase(testCase);

  run.feed((testCase['steps']! as List<Object?>).cast<Map<String, Object?>>().first['frame']);

  // Swapping the socket for one that refuses every write; `attachSocket` itself writes `connect`.
  var failing = false;
  run.client.attachSocket((frame) {
    if (failing) {
      throw StateError('socket closed');
    }
  });
  failing = true;

  var threw = false;

  try {
    run.client.resendSubscriptions();
  } on StateError {
    threw = true;
  }

  equals(threw, true, 'the failed write reaches the caller');
  failing = false;

  run.feed(<String, Object?>{
    'id': 'sub_1',
    'type': 'delta',
    'delta': <String, Object?>{
      'key': 'm2',
      'op': 'update',
      'table': 'messages',
      'row': <String, Object?>{'_id': 'm2', '_creationTime': 1002, 'text': 'TWO'},
    },
    'cursor': 9,
    'epoch': 'e1',
  });
  equals(run.seen.length, 0, 'a subscription whose resend threw is still frozen and ignores a later delta');

  run.client.attachSocket(run.sent.add);
  run.sent.clear();
  run.client.resendSubscriptions();
  equals(
    (run.sent.singleWhere((frame) => frame['type'] == 'subscribe')['query']! as Map<String, Object?>)['sinceSeq'],
    5,
    'and the next resend still names the position before the frozen change',
  );
}

/// The `Stream` form of a live query: same subscription, same decode, same order
/// as the callback form.
Future<void> caseSubscriptionStreamYieldsFrameValuesInOrder() async {
  covers('subscription_stream_yields_frame_values_in_order');

  final case_ = fixture('ws-frames.json')['watch']! as Map<String, Object?>;
  final client = LunoraClient(url: 'https://app.example')..attachSocket((_) {});
  // A queued iterator, not `await for`: the frames are fed from this same
  // isolate, so the loop has to be driven one `moveNext()` at a time.
  final events = StreamIterator<Object?>(client.watch('messages:list', args: <String, Object?>{'channel': 'general'}));
  final seen = <Object?>[];

  for (final frame in case_['frames']! as List<Object?>) {
    // moveNext() BEFORE the frame, and deliberately so: `watch` opens its
    // subscription on first listen, and a StreamIterator does not listen until
    // moveNext() is called. Feeding the frame first therefore pushed it at a
    // client with no such subscription registered, it was dropped, and the
    // await that followed never completed — which is how this case hung and
    // took the other 53 with it.
    final next = events.moveNext();

    client.handleFrame(jsonEncode(frame));

    equals(await next, true, 'the stream delivers a value per frame');
    seen.add(events.current);
  }

  // Cancelling tears the subscription down, so nothing is left registered
  // against a client the consumer has finished with.
  await events.cancel();

  equals(canonical(encodeWire(seen)), canonical(case_['yielded']), "the stream yields the frames' values, in order");
}

// ─── Shapes ──────────────────────────────────────────────────────────────────

void caseShapeSubscribeFrame() {
  covers('shape_subscribe_frame');

  final shape = fixture('ws-frames.json')['shape'] as Map<String, Object?>;
  final frame = LunoraClient.buildShapeSubscribeFrame('shape_1', 'roomMessages', args: <String, Object?>{'room': 'general'});

  equals(canonical(frame), canonical(shape['shape-subscribe-cold']), 'shape subscribe frame');
}

void casePokeSequenceMaterialisesRows() {
  covers('poke_sequence_materialises_rows');

  final shape = fixture('ws-frames.json')['shape'] as Map<String, Object?>;
  final sequence = shape['pokeSequence'] as List<Object?>;
  final client = LunoraClient(url: 'https://app.example')..attachSocket((_) {});
  final delivered = <List<Object?>>[];

  client.subscribeShape('roomMessages', args: <String, Object?>{'room': 'general'}, onRows: delivered.add);

  for (final entry in sequence) {
    client.handleFrame(jsonEncode(entry));
  }

  equals(delivered.length, 1, 'a poke applies atomically at pokeEnd');
  equals(canonical(delivered.last), canonical(shape['expectedRows']), 'materialised rows');
}

/// A manifest case: every port asserts it against the shared fixture's
/// `resetPokeSequence`. It starts from the cold-seed state on purpose — a re-seed
/// is inserts-only, so `m1` leaves the shape with no delete op behind it, and a
/// client that merges renders it for the rest of its life.
/// A buffer is only released at its `pokeEnd`. A socket that drops mid-poke never
/// sends one, so its buffer would be retained for the life of the client — one
/// leak per reconnect, and unbounded against a peer that opens pokes it never
/// closes.
///
/// Asserted black-box: an evicted poke behaves exactly like one that was never
/// opened, which is the only form of this all eight ports can share.
void casePendingPokeBuffersAreBounded() {
  covers('pending_poke_buffers_are_bounded');

  final client = LunoraClient(url: 'https://app.example')..attachSocket((_) {});
  final delivered = <List<Object?>>[];

  client.subscribeShape('roomMessages', args: <String, Object?>{'room': 'general'}, onRows: delivered.add);

  // A poke opened, part-filled, then abandoned when the socket dropped.
  client.handleFrame(jsonEncode(<String, Object?>{'type': 'pokeStart', 'pokeId': 'stale'}));
  client.handleFrame(
    jsonEncode(<String, Object?>{
      'type': 'pokePart',
      'pokeId': 'stale',
      'shapeId': 'shape_1',
      'rowsPatch': <Object?>[
        <String, Object?>{'op': 'insert', 'key': 'ghost', 'value': 'ghost-row'},
      ],
    }),
  );

  for (var index = 0; index < maxPendingPokes; index++) {
    client.handleFrame(jsonEncode(<String, Object?>{'type': 'pokeStart', 'pokeId': 'filler-$index'}));
  }

  // The abandoned buffer is gone, so its late pokeEnd is a no-op.
  client.handleFrame(jsonEncode(<String, Object?>{'type': 'pokeEnd', 'pokeId': 'stale'}));

  equals(delivered.length, 0, 'the ghost row of an evicted poke must never reach the view');

  // ...and eviction is oldest-first, not a blanket drop: a live poke still applies.
  final newest = 'filler-${maxPendingPokes - 1}';

  client.handleFrame(
    jsonEncode(<String, Object?>{
      'type': 'pokePart',
      'pokeId': newest,
      'shapeId': 'shape_1',
      'rowsPatch': <Object?>[
        <String, Object?>{'op': 'insert', 'key': 'm1', 'value': 'kept'},
      ],
    }),
  );
  client.handleFrame(jsonEncode(<String, Object?>{'type': 'pokeEnd', 'pokeId': newest}));

  equals(delivered.length, 1, 'the newest buffer must survive and apply');
  equals(canonical(delivered.last), canonical(<Object?>['kept']), 'the surviving poke applies its rows');
}

void caseResetPokeReplacesTheView() {
  covers('shape_reset_poke_replaces_membership');

  final shape = fixture('ws-frames.json')['shape'] as Map<String, Object?>;
  final client = LunoraClient(url: 'https://app.example')..attachSocket((_) {});
  final delivered = <List<Object?>>[];

  client.subscribeShape('roomMessages', args: <String, Object?>{'room': 'general'}, onRows: delivered.add);

  for (final entry in shape['pokeSequence']! as List<Object?>) {
    client.handleFrame(jsonEncode(entry));
  }

  equals(canonical(delivered.last), canonical(shape['expectedRows']), 'materialised rows');

  for (final entry in shape['resetPokeSequence']! as List<Object?>) {
    client.handleFrame(jsonEncode(entry));
  }

  // m1 left the shape while this client was away, and the re-seed says so by
  // omission — it carries no delete, only the rows that are still members.
  equals(canonical(delivered.last), canonical(shape['resetExpectedRows']), 'a reset poke replaces the view');
}

/// A view keeps insertion order across deletes: survivors stay put, an absent
/// key's delete is a no-op, and a key deleted then set again in one poke moves
/// to the end.
void caseShapeDeletesKeepSurvivorOrder() {
  final client = LunoraClient(url: 'https://app.example')..attachSocket((_) {});
  final delivered = <List<Object?>>[];

  client.subscribeShape('s', onRows: delivered.add);

  void poke(String pokeId, int checkpoint, List<String> operations) {
    final patch = <Object?>[
      for (final operation in operations)
        if (operation.split(':') case [final op, final key])
          <String, Object?>{
            'op': op,
            'key': key,
            if (op == 'upsert') 'value': <String, Object?>{'_id': key}
          },
    ];

    client
      ..handleFrame(jsonEncode(<String, Object?>{'type': 'pokeStart', 'pokeId': pokeId}))
      ..handleFrame(jsonEncode(<String, Object?>{'type': 'pokePart', 'pokeId': pokeId, 'shapeId': 'shape_1', 'rowsPatch': patch}))
      ..handleFrame(jsonEncode(<String, Object?>{'type': 'pokeEnd', 'pokeId': pokeId, 'checkpoint': checkpoint}));
  }

  List<Object?> ids() => <Object?>[for (final row in delivered.last) (row! as Map<String, Object?>)['_id']];

  poke('p1', 1, <String>['upsert:a', 'upsert:b', 'upsert:c', 'upsert:d']);
  equals(canonical(ids()), canonical(<Object?>['a', 'b', 'c', 'd']), 'seed order');

  poke('p2', 2, <String>['delete:b', 'delete:zzz', 'delete:d']);
  equals(canonical(ids()), canonical(<Object?>['a', 'c']), 'survivors keep their order after deletes');

  poke('p3', 3, <String>['delete:a', 'upsert:c', 'upsert:a', 'upsert:e']);
  equals(canonical(ids()), canonical(<Object?>['c', 'a', 'e']), 'a key deleted and set again in one poke moves to the end');
}

/// An identity switch blanks what a query's subscriber displays: the previous identity's rows must not stay on
/// screen until the new identity's snapshot arrives.
void caseIdentitySwitchBlanksTheDisplayedQueryValue() {
  final client = LunoraClient(url: 'https://app.example');
  final seen = <Object?>[];
  final handle = client.attachSocket((_) {});

  client.subscribe('f:q', args: <String, Object?>{}, onData: seen.add);
  handle(jsonEncode({
    'id': 'sub_1',
    'type': 'data',
    'data': {'n': 1},
    'cursor': 3,
    'epoch': 'e'
  }));

  client.authSubject = 'u1';
  client.authSubject = 'u1';
  equals(seen.length, 1, 'a first sign-in and a same identity publish nothing');

  client.authSubject = 'u2';
  equals(seen.length, 2, 'a switch publishes once');
  equals(seen[1], null, 'a switch blanks the displayed value');
}

/// A shape subscriber that throws while an identity switch is evicting must not leave a query holding the
/// previous identity's rows.
void caseIdentitySwitchEvictsEverythingEvenWhenAShapeCallbackThrows() {
  final client = LunoraClient(url: 'https://app.example');
  final seen = <Object?>[];
  final handle = client.attachSocket((_) {});

  client.authSubject = 'u1';
  client.subscribe('f:q', args: <String, Object?>{}, onData: seen.add);
  client.subscribeShape('s', onRows: (rows) {
    if (rows.isEmpty) {
      throw StateError('shape subscriber failed');
    }
  });
  handle(jsonEncode({
    'id': 'sub_1',
    'type': 'data',
    'data': {'n': 1},
    'cursor': 3,
    'epoch': 'e'
  }));

  client.authSubject = 'u2';

  equals(seen.length, 2, 'the query subscriber is still told');
  equals(seen[1], null, 'with the blank value');
}

/// A switch drops the previous identity's pending optimistic layers with its rows.
void caseIdentitySwitchDropsThePendingLayers() {
  final client = LunoraClient(url: 'https://app.example', offlineQueue: OfflineQueue(queueBeforeFirstConnect: true));
  final seen = <Object?>[];
  final handle = client.attachSocket((_) {});

  client.authSubject = 'u1';
  client.subscribe('f:q', args: <String, Object?>{}, onData: seen.add);
  handle(jsonEncode({
    'id': 'sub_1',
    'type': 'data',
    'data': [
      {'_id': 'x'}
    ],
    'cursor': 3,
    'epoch': 'e'
  }));
  client.detachSocket(1006, '');

  // A transform that ignores the current value and carries rows read under the first identity.
  unawaited(
    client
        .mutation('f:q',
            args: <String, Object?>{},
            optimistic: (_) => [
                  {'_id': 'x'},
                  {'_id': 'opt'}
                ])
        .then<void>((_) {}, onError: (Object _) {}),
  );

  client.authSubject = 'u2';

  equals(seen.last, null, 'a switch drops the pending layers');
  client.close();
}

void casePokePartsDoNotApplyBeforePokeEnd() {
  covers('poke_parts_do_not_apply_before_poke_end');

  final shape = fixture('ws-frames.json')['shape'] as Map<String, Object?>;
  final sequence = shape['pokeSequence'] as List<Object?>;
  final client = LunoraClient(url: 'https://app.example')..attachSocket((_) {});
  var fired = 0;

  client.subscribeShape('roomMessages', onRows: (_) => fired += 1);

  for (final entry in sequence.take(sequence.length - 1)) {
    client.handleFrame(jsonEncode(entry));
  }

  equals(fired, 0, 'the view would be torn if parts applied before pokeEnd');
}

/// A reconnect has to re-subscribe the SHAPE views too.
///
/// `resendSubscriptions` walked only the query registry, so after the first
/// socket drop every `subscribeShape` view stopped receiving pokes for the rest
/// of the process's life, and nothing said so.
void caseShapeSubscriptionsResendAfterReconnect() {
  covers('shape_subscriptions_resend_after_reconnect');

  final client = LunoraClient(url: 'https://app.example')..attachSocket((_) {});

  client.subscribe('messages:list', args: <String, Object?>{'channel': 'general'});
  client.subscribeShape('roomMessages', args: <String, Object?>{'room': 'general'});

  // The cursors a resume carries are written by the frame handler, so they have
  // to exist before the resend is built.
  client.handleFrame(jsonEncode(<String, Object?>{'type': 'data', 'id': 'sub_1', 'data': <Object?>[], 'cursor': 9, 'epoch': 'e1'}));
  client.handleFrame(jsonEncode(<String, Object?>{'type': 'pokeStart', 'pokeId': 'poke-1', 'epoch': 'e1'}));
  client.handleFrame(jsonEncode(<String, Object?>{'type': 'pokePart', 'pokeId': 'poke-1', 'shapeId': 'shape_1', 'reset': true, 'rowsPatch': <Object?>[]}));
  client.handleFrame(jsonEncode(<String, Object?>{'type': 'pokeEnd', 'pokeId': 'poke-1', 'checkpoint': 5, 'epoch': 'e1'}));

  final resent = <Map<String, Object?>>[];

  attachRecording(client, resent);
  client.resendSubscriptions();

  equals(canonical(<Object?>[for (final frame in resent) frame['type']]), canonical(<Object?>['subscribe', 'shape_subscribe']), 'BOTH registries resend');

  if (resent.length != 2) {
    return;
  }

  equals((resent[0]['query']! as Map<String, Object?>)['sinceSeq'], 9, 'the query frame carries its resume cursor');
  equals(resent[1]['id'], 'shape_1', 'the shape frame is addressed at the live view');
  equals((resent[1]['shape']! as Map<String, Object?>)['name'], 'roomMessages', 'the shape frame names the shape');
  equals(canonical((resent[1]['shape']! as Map<String, Object?>)['args']), canonical(<String, Object?>{'room': 'general'}), 'and carries its args');
  equals(resent[1]['sinceCheckpoint'], 5, 'the shape resumes from the checkpoint it materialised');
  equals(resent[1]['sinceEpoch'], 'e1', 'and from the epoch it saw');
}

void caseDetachedSubscriptionIsHeldUntilReattach() {
  // Not a manifest case: adding it to protocol/conformance-cases.json would make
  // all 8 ports required to cover it.
  final client = LunoraClient(url: 'https://app.example');
  final dead = <Map<String, Object?>>[];
  final live = <Map<String, Object?>>[];

  attachRecording(client, dead);
  client.detachSocket();

  client.subscribe('messages:list', args: <String, Object?>{'channel': 'general'});

  equals(dead.length, 0, 'a subscription made while detached is not written to the dead socket');

  attachRecording(client, live);
  client.resendSubscriptions();

  equals(live.length, 1, 'reattaching resends the held subscription once');
  equals(live.isEmpty ? null : live.first['type'], 'subscribe', 'as a subscribe frame');
}

/// A payload the codec refuses must not end the socket read loop.
///
/// It reaches THAT subscription's error callback coded `INVALID_FRAME`; letting
/// it escape `handleFrame` killed the caller's loop and with it every other
/// subscription on the client, over one bad frame.
void caseRefusedPayloadReachesTheSubscriptionNotTheReadLoop() {
  covers('server_frame_consumer');

  final client = LunoraClient(url: 'https://app.example')..attachSocket((_) {});
  final errors = <LunoraSubscriptionError>[];
  final second = <Object?>[];

  client.subscribe('messages:list', onError: errors.add);
  client.subscribe('messages:other', onData: second.add);

  // A bigint tag whose payload is not a number — the codec rejects it.
  final Object? kind = client.handleFrame(
    jsonEncode(<String, Object?>{
      'type': 'data',
      'id': 'sub_1',
      'data': <String, Object?>{
        'amount': <Object?>[wireTag, 'bigint', 'not-a-number'],
      },
    }),
  );

  equals(kind, 'error', 'the refusal is reported as an error frame rather than thrown');
  equals(errors.length, 1, 'the refusal reaches the addressed subscription');
  equals(errors.isEmpty ? null : errors.first.code, 'INVALID_FRAME', 'coded so a consumer can classify it');

  pushData(client, 'sub_2', <Object?>['still here']);

  equals(
      canonical(second),
      canonical(<Object?>[
        <Object?>['still here'],
      ]),
      'every OTHER subscription keeps delivering');
}

/// Feeds every frame of [sequence] through the read loop's entry point.
void _feed(LunoraClient client, Object? sequence) {
  for (final frame in sequence! as List<Object?>) {
    client.handleFrame(jsonEncode(frame));
  }
}

/// The view a shape holds right now, read back through the only public window
/// onto it: a poke carrying an empty, non-reset part re-delivers the view as is.
List<Object?> _shapeView(LunoraClient client, List<List<Object?>> delivered) {
  _feed(client, <Object?>[
    <String, Object?>{'type': 'pokeStart', 'pokeId': 'probe'},
    <String, Object?>{'type': 'pokePart', 'pokeId': 'probe', 'shapeId': 'shape_1', 'rowsPatch': <Object?>[]},
    <String, Object?>{'type': 'pokeEnd', 'pokeId': 'probe'},
  ]);

  return delivered.removeLast();
}

/// A poke is applied WHOLE or not at all, per shape: a row the codec refuses
/// leaves the view, its checkpoint and its callbacks exactly as they were, and
/// reaches the shape's error callback instead of escaping the read loop.
void caseShapePokeWithUndecodableRowIsRefusedWhole() {
  covers('shape_poke_with_undecodable_row_is_refused_whole');

  final shape = fixture('ws-frames.json')['shape']! as Map<String, Object?>;
  final client = LunoraClient(url: 'https://app.example')..attachSocket((_) {});
  final delivered = <List<Object?>>[];
  final errors = <LunoraSubscriptionError>[];

  client.subscribeShape('roomMessages', args: <String, Object?>{'room': 'general'}, onRows: delivered.add, onError: errors.add);
  _feed(client, shape['pokeSequence']);
  delivered.clear();

  try {
    _feed(client, shape['undecodableRowPokeSequence']);
  } on Object catch (error) {
    failures.add('an undecodable row escaped the read loop: $error');
  }

  equals(delivered.length, 0, 'no rows callback fires for the refused poke');
  equals(canonical(errors.map((error) => error.code).toList()), canonical(<Object?>[shape['undecodableRowErrorCode']]), 'the shape is told once, coded');
  equals(canonical(_shapeView(client, delivered)), canonical(shape['expectedRows']), 'the view is untouched: no reset clear, no row applied');

  final resent = <Map<String, Object?>>[];

  attachRecording(client, resent);
  client.resendSubscriptions();
  equals(resent.single['sinceCheckpoint'], shape['undecodableRowResendCheckpoint'], 'the checkpoint did not advance past rows the view never held');
  equals(resent.single['sinceEpoch'], 'e1', 'nor did the epoch');

  // The server believes it delivered the refused rows, so its next part is
  // based on checkpoint 12 while the view is at 5: a gap, which re-seeds the
  // shape cold instead of splicing m5 onto a stale view.
  resent.clear();
  _feed(client, shape['gapPokeSequence']);

  equals(canonical(delivered), canonical(<Object?>[shape['gapExpectedRows']]), 'a gap empties the view and tells its callback []');
  equals(canonical(resent.map((frame) => frame['type']).toList()), canonical(<Object?>['shape_subscribe']), 'a gap re-subscribes the shape at once');

  if (resent.length == 1) {
    equals(resent.single['id'], 'shape_1', 'the re-subscribe is for the gapped shape');
    check(!resent.single.containsKey('sinceCheckpoint') && !resent.single.containsKey('sinceEpoch'), 'the gap re-subscribe is cold');
  }

  resent.clear();
  client.resendSubscriptions();
  check(!resent.single.containsKey('sinceCheckpoint') && !resent.single.containsKey('sinceEpoch'), 'a later resend is cold too');

  // The counterweight: a poke based on the checkpoint the view IS at applies.
  final contiguous = LunoraClient(url: 'https://app.example')..attachSocket((_) {});
  final contiguousRows = <List<Object?>>[];

  contiguous.subscribeShape('roomMessages', args: <String, Object?>{'room': 'general'}, onRows: contiguousRows.add);
  _feed(contiguous, shape['pokeSequence']);
  _feed(contiguous, shape['contiguousPokeSequence']);
  equals(canonical(contiguousRows.last), canonical(shape['contiguousExpectedRows']), 'a contiguous based poke applies without a re-seed');
}

/// No frame shape can make the read loop's entry point raise, and none of these
/// touches a live subscription — including a STRING cursor, which is not one.
void caseMalformedFramesAreIgnoredWithoutRaising() {
  covers('malformed_frames_are_ignored_without_raising');

  final case_ = fixture('ws-frames.json')['malformedFrames']! as Map<String, Object?>;
  final client = LunoraClient(url: 'https://app.example')..attachSocket((_) {});
  final seen = <Object?>[];

  client.subscribe('messages:list', args: const <String, Object?>{}, onData: seen.add, onError: (_) => seen.add('error'));
  client.handleFrame(jsonEncode(case_['setupFrame']));
  seen.clear();

  for (final frame in case_['frames']! as List<Object?>) {
    try {
      client.handleFrame(jsonEncode(frame));
    } on Object catch (error) {
      failures.add('frame ${jsonEncode(frame)} raised $error');
    }
  }

  equals(seen.length, 0, 'no malformed frame reaches sub_1');

  final resent = <Map<String, Object?>>[];

  attachRecording(client, resent);
  client.resendSubscriptions();

  final query = resent.single['query']! as Map<String, Object?>;

  equals(query['sinceSeq'], case_['resendSinceSeq'], 'the resume cursor is untouched');
  equals(query['sinceEpoch'], case_['resendSinceEpoch'], 'and so is the epoch');
}

/// `close()` finishes every live `watch()` stream: the value delivered before
/// it still arrives, then the stream is done — a `StreamBuilder` is not left
/// waiting on a client that will never feed it again.
Future<void> caseSubscriptionStreamEndsOnClose() async {
  covers('subscription_stream_ends_on_close');

  final client = LunoraClient(url: 'https://app.example')..attachSocket((_) {});
  final events = StreamIterator<Object?>(client.watch('messages:list', args: const <String, Object?>{}));
  final first = events.moveNext();

  pushData(client, 'sub_1', <String, Object?>{'n': 1});
  client.close();

  equals(await first.timeout(const Duration(seconds: 2), onTimeout: () => false), true, 'the value delivered before close arrives');
  equals(canonical(events.current), canonical(<String, Object?>{'n': 1}), 'and it is that value');
  equals(await events.moveNext().timeout(const Duration(seconds: 2), onTimeout: () => true), false, 'then the stream ends');
}

/// Changing the identity FROM a set value retires what that identity left live:
/// every resume cursor and epoch, and every shape view (its callbacks told
/// `[]`). A first sign-in and a re-assertion of the same identity evict nothing.
void caseIdentityChangeEvictsPreviousSession() {
  covers('identity_change_evicts_previous_session');

  final case_ = fixture('ws-frames.json')['identityChange']! as Map<String, Object?>;
  final shape = fixture('ws-frames.json')['shape']! as Map<String, Object?>;
  final retained = case_['retained']! as Map<String, Object?>;
  final evicted = case_['evicted']! as Map<String, Object?>;

  for (final transition in objectList(case_['transitions'])) {
    final what = '${transition['from']} -> ${transition['to']}';
    final client = LunoraClient(url: 'https://app.example', authSubject: transition['from'] as String?)..attachSocket((_) {});
    final delivered = <List<Object?>>[];

    client
      ..subscribe('messages:list', args: const <String, Object?>{})
      ..subscribeShape('roomMessages', args: <String, Object?>{'room': 'general'}, onRows: delivered.add);
    client.handleFrame(jsonEncode(case_['queryFrame']));
    _feed(client, shape['pokeSequence']);
    delivered.clear();

    client.authSubject = transition['to'] as String?;

    final notified = List<List<Object?>>.of(delivered);
    final resent = <Map<String, Object?>>[];

    attachRecording(client, resent);
    client.resendSubscriptions();

    final query = resent.firstWhere((frame) => frame['type'] == 'subscribe')['query']! as Map<String, Object?>;
    final shapeFrame = resent.firstWhere((frame) => frame['type'] == 'shape_subscribe');
    final view = _shapeView(client, delivered);

    if (transition['evicts'] == true) {
      check(!query.containsKey('sinceSeq') && !query.containsKey('sinceEpoch'), '$what: the query resubscribes cold');
      check(!shapeFrame.containsKey('sinceCheckpoint') && !shapeFrame.containsKey('sinceEpoch'), '$what: the shape resubscribes cold');
      equals(canonical(view), canonical(evicted['shapeRows']), '$what: the shape view is emptied');
      equals(canonical(notified), canonical(<Object?>[evicted['shapeCallbackRows']]), '$what: and its callbacks are told so');
    } else {
      equals(query['sinceSeq'], retained['sinceSeq'], '$what: the query keeps its cursor');
      equals(query['sinceEpoch'], retained['sinceEpoch'], '$what: and its epoch');
      equals(shapeFrame['sinceCheckpoint'], retained['sinceCheckpoint'], '$what: the shape keeps its checkpoint');
      equals(view.length, retained['shapeRowCount'], '$what: and its rows');
      equals(notified.length, 0, '$what: and no callback is told anything');
    }
  }
}
