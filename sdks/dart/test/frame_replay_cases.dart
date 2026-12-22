/// Replays `protocol/fixtures/frame-replay.json` through this port and compares with the reference.
///
/// Each case drives one fresh client through its steps and checks what the reference client observably did:
/// every callback in order, and every subscription frame sent. The file's `$comment` defines the step vocabulary.
///
/// Part of the conformance suite; `conformance.dart` owns `main()`.
library;

import 'dart:convert';

import 'package:lunora/lunora.dart';

import 'harness.dart';

/// The three frames a `generatedPoke` step stands for.
List<Map<String, Object?>> _expandGeneratedPoke(Map<String, Object?> poke) {
  final rowsPatch = <Map<String, Object?>>[];

  for (final ops in objectList(poke['ops'])) {
    final step = (ops['step'] as int?) ?? 1;

    for (var index = ops['from']! as int; index <= (ops['to']! as int); index += step) {
      final key = 'm$index';

      if (ops['op'] == 'delete') {
        rowsPatch.add(<String, Object?>{'key': key, 'op': 'delete', 'table': 'messages'});
      } else {
        rowsPatch.add(<String, Object?>{
          'key': key,
          'op': ops['op'],
          'table': 'messages',
          'value': <String, Object?>{'_id': key, 'n': index, if (ops.containsKey('text')) 'text': ops['text']},
        });
      }
    }
  }

  final start = <String, Object?>{'type': 'pokeStart', 'pokeId': poke['pokeId']};
  final part = <String, Object?>{'type': 'pokePart', 'pokeId': poke['pokeId'], 'shapeId': poke['shapeId'], 'rowsPatch': rowsPatch};
  final end = <String, Object?>{'type': 'pokeEnd', 'pokeId': poke['pokeId']};

  if (poke.containsKey('epoch')) {
    start['epoch'] = poke['epoch'];
    end['epoch'] = poke['epoch'];
  }

  if (poke['reset'] == true) {
    part['reset'] = true;
  }

  if (poke.containsKey('checkpoint')) {
    end['checkpoint'] = poke['checkpoint'];
  }

  return <Map<String, Object?>>[start, part, end];
}

/// Drives [testCase] through one client and returns what it observably did.
Map<String, Object?> _replay(Map<String, Object?> testCase, List<String> subscriptionFrameTypes) {
  final wire = <Map<String, Object?>>[];
  final events = <Map<String, Object?>>[];
  final handles = <String, LunoraUnsubscribe>{};
  final client = LunoraClient(url: 'https://app.example', clientId: 'client-test')..attachSocket(wire.add);

  List<Map<String, Object?>> subscriptionFrames() => wire.where((frame) => subscriptionFrameTypes.contains(frame['type'])).toList();
  String lastSentId(String kind) => subscriptionFrames().lastWhere((frame) => frame['type'] == kind)['id']! as String;
  Object? rowsOf(List<Object?> rows) =>
      testCase['compareRowsBy'] == '_id' ? <Object?>[for (final row in rows) (row! as Map<String, Object?>)['_id']] : encodeWire(rows);

  for (final step in objectList(testCase['steps'])) {
    if (step.containsKey('subscribe')) {
      final spec = step['subscribe']! as Map<String, Object?>;
      final holder = <String, String>{};

      final handle = client.subscribe(
        spec['functionPath']! as String,
        args: spec['args'],
        onData: (value) => events.add(<String, Object?>{'id': holder['id'], 'value': encodeWire(value)}),
        onError: (error) => events.add(<String, Object?>{'error': error.code, 'id': holder['id']}),
      );

      holder['id'] = lastSentId('subscribe');
      handles[holder['id']!] = handle;
    } else if (step.containsKey('subscribeShape')) {
      final spec = step['subscribeShape']! as Map<String, Object?>;
      final holder = <String, String>{};

      final handle = client.subscribeShape(
        spec['name']! as String,
        args: spec['args'],
        onRows: (rows) => events.add(<String, Object?>{'id': holder['id'], 'rows': rowsOf(rows)}),
        onError: (error) => events.add(<String, Object?>{'error': error.code, 'id': holder['id']}),
      );

      holder['id'] = lastSentId('shape_subscribe');
      handles[holder['id']!] = handle;
    } else if (step.containsKey('unsubscribe')) {
      handles[step['unsubscribe']! as String]!();
    } else if (step.containsKey('unsubscribeShape')) {
      handles[step['unsubscribeShape']! as String]!();
    } else if (step.containsKey('frame')) {
      client.handleFrame(jsonEncode(step['frame']));
    } else if (step.containsKey('generatedPoke')) {
      for (final frame in _expandGeneratedPoke(step['generatedPoke']! as Map<String, Object?>)) {
        client.handleFrame(jsonEncode(frame));
      }
    } else if (step.containsKey('elapse')) {
      client.retryDueSubscriptions(nowMs: client.retryClockMs + (step['elapse']! as int));
    } else if (step['reconnect'] == true) {
      client
        ..detachSocket()
        ..attachSocket(wire.add)
        ..resendSubscriptions();
    } else {
      throw StateError('unknown step $step');
    }
  }

  client.close();

  return <String, Object?>{'events': events, 'sent': subscriptionFrames()};
}

void caseFrameReplayMatchesReference() {
  covers('frame_replay_matches_reference');

  final replay = fixture('frame-replay.json');
  final types = (replay['subscriptionFrameTypes']! as List<Object?>).cast<String>();
  final cases = objectList(replay['cases']);

  check(cases.isNotEmpty, 'frame-replay.json must carry cases');

  for (final testCase in cases) {
    try {
      equals(canonical(_replay(testCase, types)), canonical(testCase['expect']), 'frame replay case ${testCase['name']}');
    } on Object catch (error) {
      failures.add('frame replay case ${testCase['name']} threw: $error');
    }
  }
}
