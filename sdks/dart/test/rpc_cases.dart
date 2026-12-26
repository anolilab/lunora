/// The HTTP RPC envelope.
///
/// Part of the conformance suite; `conformance.dart` owns `main()`.
library;

import 'package:lunora/lunora.dart';

import 'harness.dart';

// ─── RPC ─────────────────────────────────────────────────────────────────────

/// An EMPTY shard key is absent, not the shard named `''`.
///
/// The runtime takes any string as a named shard and gives `''` its own Durable
/// Object, while this client treats `''` and null as one shard wherever it
/// matches a subscription or drains the queue. Sending it split those two views:
/// a single-call replay of a queued write landed on one Durable Object and a
/// BATCHED replay of that same write on another, with the optimistic overlay
/// tracking neither. Both builders that carry a shard key are asserted, because
/// normalising one and not the other is the same split.
void caseEmptyShardKeyIsOmitted() {
  covers('empty_shard_key_is_omitted');

  for (final absent in <String?>[null, '']) {
    final body = LunoraClient.buildRpcBody('messages:send', const <String, Object?>{}, shardKey: absent);

    check(!body.containsKey('shardKey'), 'shard key ${absent.toString()} must not reach the RPC body');
  }

  final named = LunoraClient.buildRpcBody('messages:send', const <String, Object?>{}, shardKey: 'room-1');

  equals(named['shardKey'], 'room-1', 'a real shard key still rides the body');

  final client = LunoraClient(url: 'https://app.example');

  for (final absent in <String?>[null, '']) {
    check(!client.wsUrl(shardKey: absent).contains('shard='), 'shard key ${absent.toString()} must not name a shard on the socket');
  }

  equals(client.wsUrl(shardKey: ''), client.wsUrl(), 'an empty shard key is byte-identical to sending none');
  check(client.wsUrl(shardKey: 'room-1').contains('shard='), 'a real shard key still rides the socket URL');

  // protocol/README.md 6: the URL carries only the admin ticket, as ?token=.
  equals(
    canonical(Uri.parse(client.wsUrl(ticket: 'tkt-1')).queryParametersAll),
    canonical(<String, List<String>>{
      'token': ['tkt-1'],
    }),
    'the ticket is the only ?token= on the socket',
  );
  equals(
    canonical(Uri.parse(client.wsUrl(shardKey: 'room-1', ticket: 'tkt-1')).queryParametersAll),
    canonical(<String, List<String>>{
      'shard': ['room-1'],
      'token': ['tkt-1'],
    }),
    'a shard and a ticket are the only query parameters',
  );
  equals(client.wsUrl(), 'wss://app.example/_lunora/ws', 'no credential, no query on the socket URL');
}

void caseRpcRequestBodies() {
  covers('rpc_request_bodies');

  final request = fixture('rpc.json')['request'] as Map<String, Object?>;

  for (final testCase in objectList(request['cases'])) {
    final args = testCase.containsKey('args') ? testCase['args'] : decodeWire(testCase['argsWire']);
    final body = LunoraClient.buildRpcBody(testCase['functionPath'] as String, args, shardKey: testCase['shardKey'] as String?);

    equals(canonical(body), canonical(testCase['body']), 'rpc body for ${testCase['name']}');
  }
}

void caseRpcResponses() {
  covers('rpc_responses');

  final document = fixture('rpc.json');

  for (final testCase in objectList(document['responseOk'])) {
    final response = testCase['response'] as Map<String, Object?>;
    final value = LunoraClient.parseRpcResponse(response, status: 200);

    equals(canonical(encodeWire(value)), canonical(response['result']), 'rpc result for ${testCase['name']}');
  }

  for (final testCase in objectList(document['responseError'])) {
    final response = testCase['response'] as Map<String, Object?>;

    try {
      LunoraClient.parseRpcResponse(response, status: 400);
      failures.add('${testCase['name']} — expected a LunoraApiException, got none');
    } on LunoraApiException catch (error) {
      equals(error.code, testCase['code'], 'error code for ${testCase['name']}');
      equals(error.message, testCase['message'], 'error message for ${testCase['name']}');

      if (testCase.containsKey('dataWire')) {
        equals(canonical(encodeWire(error.data)), canonical(testCase['dataWire']), 'error data for ${testCase['name']}');
      }

      // `data` the codec refuses is dropped; the coded verdict stands.
      if (testCase['dataDropped'] == true) {
        equals(error.data, null, 'undecodable error data is dropped for ${testCase['name']}');
      }

      expectErrorDetail(testCase, error.data, error.hint, error.why, error.docsUrl, testCase['name']);
    }
  }
}

void caseNon2xxWithoutErrorEnvelopeFails() {
  covers('non_2xx_without_error_envelope_fails');

  // protocol/README.md §4.2. Without the status check this returned a null
  // result and threw nothing — the caller believes its mutation committed. The
  // fixture's non-object `error` slots are the other half: a slot holding a
  // string, a null or an array is not an envelope either, and a port reading one
  // without a type check throws its LANGUAGE's error rather than
  // LunoraApiException — which is why this catches the SDK's own type rather
  // than using `throws`, whose `on Object` would accept either.
  for (final testCase in objectList(fixture('rpc.json')['responseTransportError'])) {
    final response = testCase['response'] as Map<String, Object?>;

    try {
      LunoraClient.parseRpcResponse(response, status: testCase['status'] as int);
      failures.add('${testCase['name']} — expected a LunoraApiException, got none');
    } on LunoraApiException catch (error) {
      equals(error.code, testCase['code'], 'error code for ${testCase['name']}');
      // Nothing reached the shard, so a queued write must be replayed rather
      // than dropped — the batch path already says so.
      equals(error.transient, true, 'transient for ${testCase['name']}');
    }
  }
}

/// A response the RPC cannot read a result OR an error envelope out of — a body
/// that is not JSON, or JSON that is not an object — fails with this SDK's own
/// error type, coded, never with a language exception. `{}` stays a valid void
/// result.
Future<void> caseRpcUnreadableSuccessBodyRaisesSdkError() async {
  covers('rpc_unreadable_success_body_raises_sdk_error');

  LunoraClient over(int status, String body) => LunoraClient(url: 'https://app.example', post: (url, headers, sent) async => LunoraHttpResponse(status, body));

  for (final testCase in objectList(fixture('rpc.json')['unreadableSuccessBody'])) {
    final client = over(testCase['status']! as int, testCase['rawBody']! as String);
    final calls = <String, Future<Object?> Function()>{
      'query': () => client.query('messages:list'),
      'mutation': () => client.mutation('messages:send'),
      'action': () => client.action('messages:notify'),
    };

    for (final call in calls.entries) {
      final what = '${call.key} over ${testCase['name']}';

      try {
        await call.value();
        failures.add('$what — expected a LunoraApiException, got a result');
      } on LunoraApiException catch (error) {
        equals(error.code, testCase['code'], 'error code for $what');
      } on Object catch (error) {
        failures.add('$what — a ${error.runtimeType} escaped instead of a LunoraApiException: $error');
      }
    }
  }

  equals(await over(200, '{}').query('messages:list'), null, 'an empty object is a void result');
}

/// The bearer token never reaches a printed value.
void caseAuthTokenRedactedWhenPrinted() {
  covers('auth_token_redacted_when_printed');

  const token = 'lunora-secret-7f3a9c'; // secret-scanner:allow -- test fixture
  final client = LunoraClient(url: 'https://app.example', authSubject: 'user-1', authToken: token);

  for (final (what, printed) in <(String, String)>[
    ('client', client.toString()),
    ('client interpolated', '$client'),
    ('transport', client.transport.toString()),
    ('offline queue', client.offlineQueue.toString()),
    ('safeToString', Error.safeToString(client)),
  ]) {
    check(!printed.contains(token), '$what printed the auth token: $printed');
  }
}
