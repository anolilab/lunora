package dev.lunora

import java.io.File
import java.math.BigInteger
import java.util.Collections
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.concurrent.thread

/**
 * Protocol-conformance tests: drive the Kotlin SDK against the shared golden
 * fixtures in `protocol/fixtures/`, the same files the TypeScript client and
 * every other Lunora port are tested against.
 *
 * Plain assertions rather than a test framework, so the suite needs no
 * dependency resolution — run it with `kotlin ConformanceTestKt`.
 */
private var checks = 0

/**
 * Manifest case names recorded by the cases that actually ran. The evidence is
 * produced by executing the case, not by a hand-kept list of names this suite
 * claims to cover.
 */
private val covered = linkedSetOf<String>()

/** Internal, not file-private, so the sibling case file shares one counter. */
internal fun check(condition: Boolean, message: String) {
    checks++

    if (!condition) throw AssertionError(message)
}

/** Records that the running case exercises the manifest case [name]. */
internal fun covers(name: String) {
    covered.add(name)
}

/**
 * Fails if this run did not exercise every case in
 * `protocol/conformance-cases.json`.
 *
 * The suite is a plain `main`, so the end of it is the after-all hook: the
 * recorded set comes from the cases that ran, the expected set from the
 * manifest, and neither is enumerated here.
 */
private fun assertManifestCovered() {
    val manifest = Json.parse(File(fixturesDir().parentFile, "conformance-cases.json").readText()) as Map<*, *>
    val required = manifest["required"] as? List<*>

    check(!required.isNullOrEmpty(), "the manifest must list at least one required case")

    val missing = required.orEmpty().filterNot { covered.contains(it) }

    check(
        missing.isEmpty(),
        "protocol/conformance-cases.json requires cases this suite did not run: $missing " +
            "(add a covers() call to the case that asserts it)",
    )
}

internal fun fixturesDir(): File {
    var directory = File("").absoluteFile

    repeat(8) {
        val candidate = File(directory, "protocol/fixtures")

        if (candidate.isDirectory) return candidate

        directory = directory.parentFile ?: return@repeat
    }

    error("could not locate protocol/fixtures")
}

internal fun fixture(name: String): Map<*, *> = Json.parse(File(fixturesDir(), name).readText()) as Map<*, *>

/** Canonical text form so two structures compare independent of key order. */
private fun canonical(value: Any?): String = Key.stableStringify(value)

/**
 * Renders a value the way `Client.kt` puts it on the socket, with `Json.write`. Separate from
 * [canonical], which is free to normalise: `stableStringify` spells every number the ECMAScript
 * way, so `1.0` and `1` compare EQUAL through it — the divergence a round-trip case exists to
 * catch. Dart's dates went out as `1700000000000.0` for exactly that reason, on a green suite.
 */
private fun wireText(value: Any?): String = Json.write(value)

private fun wireCodecRoundTrip() {
    covers("wire_codec_round_trip")

    val cases = fixture("wire-codec.json")["cases"] as List<*>

    check(cases.size > 10, "fixture should carry the full case set")

    for (entry in cases) {
        val testCase = entry as Map<*, *>
        val encoded = testCase["encoded"]
        val roundTripped = Wire.encode(Wire.decode(encoded))
        // A handful of shapes are legitimately not fixed points — a bare [TAG]
        // array is escaped on the way out, an Undefined object field is dropped
        // — and carry the expected re-encoding.
        val expected = if (testCase.containsKey("reencoded")) testCase["reencoded"] else encoded

        check(canonical(roundTripped) == canonical(expected), "round-trip mismatch for ${testCase["name"]}")
        // And again as the BYTES the transport sends: a round-trip assertion
        // measured on a string the transport never sends cannot see the
        // divergence it exists to catch.
        check(wireText(roundTripped) == wireText(expected), "wire-text mismatch for ${testCase["name"]}")
    }
}

private fun undefinedIsDistinctFromNull() {
    covers("undefined_is_distinct_from_null")

    val encoded = Wire.encode(
        WireValue.Obj(listOf("dropped" to WireValue.Undefined, "kept" to WireValue.Null)),
    ) as Map<*, *>

    check(!encoded.containsKey("dropped"), "an Undefined object field must be dropped, matching JSON.stringify")
    check(encoded.containsKey("kept"), "a null object field must be kept")

    // In an array position the slot must survive, or every later element shifts.
    val inArray = Wire.encode(WireValue.Arr(listOf(WireValue.Undefined, WireValue.Num(1.0)))) as List<*>

    check((inArray[0] as List<*>)[1] == "undefined", "array-position undefined must stay tagged")
}

private fun overLongBigIntRejected() {
    covers("over_long_bigint_rejected")

    val overLong = "9".repeat(Wire.MAX_BIGINT_DIGITS + 1)

    check(rejects(listOf(Wire.TAG, "bigint", overLong)), "an over-long bigint must be rejected")
    check(rejects(listOf(Wire.TAG, "bigint", "12x4")), "a non-numeric bigint must be rejected")
    check(Wire.decode(listOf(Wire.TAG, "bigint", "-42")) == WireValue.BigInt(BigInteger("-42")), "-42 should decode")
}

private fun rejects(value: Any?): Boolean = try {
    Wire.decode(value)
    false
} catch (error: WireFormatException) {
    // ONLY the codec's own type counts. This used to catch RuntimeException,
    // which was wider than the codec — `decodeBytes` wraps Base64's
    // IllegalArgumentException — so a regression letting a raw JDK exception
    // escape `Wire.decode` still read as a rejection, while a caller catching
    // WireFormatException caught nothing.
    true
}

/**
 * Walks the shared rejection list.
 *
 * The list is data (`protocol/fixtures/wire-codec.json`), not a per-suite
 * invention: a rejection each port hard-codes for itself is a rejection only
 * some ports have, which is how one of them ended up accepting a truncated
 * base64 payload as valid short bytes.
 */
private fun malformedValuesRejected() {
    covers("malformed_values_rejected")

    val rejected = fixture("wire-codec.json")["rejected"] as? List<*>

    check(!rejected.isNullOrEmpty(), "the fixture must carry a rejection list")

    for (entry in rejected.orEmpty()) {
        val testCase = entry as Map<*, *>

        check(rejects(testCase["encoded"]), "${testCase["name"]} must be rejected")
    }

    val decoded = Wire.decode(listOf(Wire.TAG, "bytes", "AQID"))

    check(
        decoded is WireValue.Bytes && decoded.data.contentEquals(byteArrayOf(1, 2, 3)),
        "well-formed bytes must still decode",
    )

    // A bare [TAG] is NOT malformed: it is the forward-compat shape, and the
    // reference hands it back as an ordinary array.
    check(Wire.decode(listOf(Wire.TAG)) == WireValue.Arr(listOf(WireValue.Text(Wire.TAG))), "a bare tag array decodes as an array")
}

/**
 * An integer a `Double` cannot hold exactly must not silently become a
 * different integer on the wire.
 *
 * [WireValue.Num] IS a `Double`, so this port cannot carry such an integer
 * through the codec at all — the exposure is the decode side, where a JSON
 * parser could hand over a `Long`. That is refused rather than narrowed.
 */
private fun exactIntegerRangeEnforced() {
    covers("exact_integer_range_enforced")

    val maximum = 9007199254740991L

    check(Wire.encode(WireValue.Num(maximum.toDouble())) == maximum.toDouble(), "the largest exact integer encodes")
    check(rejects(maximum + 1), "a Long past the exact Double range must be refused, not narrowed")
    check(rejects(-maximum - 1), "a Long past the exact Double range must be refused, not narrowed")

    // BigInt is the way across, and it keeps every digit.
    check(
        canonical(Wire.encode(WireValue.BigInt(BigInteger("9007199254740992")))) ==
            canonical(listOf(Wire.TAG, "bigint", "9007199254740992")),
        "BigInt carries the value the number range refuses",
    )
}

/**
 * An EMPTY shard key is absent, not the shard named `""`.
 *
 * The runtime takes any string as a named shard and gives `""` its own Durable
 * Object, while this client treats `""` and null as one shard wherever it
 * matches a subscription or drains the queue. Sending it split those two views:
 * a single-call replay of a queued write landed on one Durable Object and a
 * BATCHED replay of that same write on another, with the optimistic overlay
 * tracking neither. Both builders that carry a shard key are asserted, because
 * normalising one and not the other is the same split.
 */
private fun emptyShardKeyIsOmitted() {
    covers("empty_shard_key_is_omitted")

    for (absent in listOf(null, "")) {
        check(
            !Client.buildRpcBody("messages:send", WireValue.Obj(emptyList()), absent).containsKey("shardKey"),
            "shard key $absent must not reach the RPC body",
        )
    }

    check(
        Client.buildRpcBody("messages:send", WireValue.Obj(emptyList()), "room-1")["shardKey"] == "room-1",
        "a real shard key still rides the body",
    )

    val client = Client("https://app.example", null)

    for (absent in listOf(null, "")) {
        check(!client.wsUrl(absent).contains("shard="), "shard key $absent must not name a shard on the socket")
    }

    check(client.wsUrl("") == client.wsUrl(null), "an empty shard key is byte-identical to sending none")
    check(client.wsUrl("room-1").contains("shard="), "a real shard key still rides the socket URL")
}

/**
 * The session credential rides the `connect` frame and never the socket URL, which
 * carries only the admin ticket. `connect` is what every open sends first, so a
 * reconnect re-presents the credential resolved at that moment. Each assertion
 * here fails if the session value is appended to the URL.
 */
private fun socketCredentialsStayOutOfTheUrl() {
    var session = "session-one"
    val client = Client("https://app.example", null)

    client.wsToken = { session }
    client.wsTicket = { "ticket-one" }

    val first = mutableListOf<Map<String, Any?>>()

    client.attachSocket { first.add(it) }

    check(first[0]["type"] == "connect", "connect must be the first frame an open sends")
    check(first[0]["token"] == "session-one", "connect must carry the session credential as token")
    check(first[0]["clientId"] == client.clientId, "attachSocket's connect must carry the client id")
    check(
        client.wsUrl("room-1") == "wss://app.example/_lunora/ws?shard=room-1&token=ticket-one",
        "the ticket must be the only thing in the socket URL's token parameter",
    )
    check(!client.wsUrl("room-1").contains("session-one"), "the session credential must not appear in the socket URL on the first open")

    session = "session-two"

    val reconnect = mutableListOf<Map<String, Any?>>()

    client.attachSocket { reconnect.add(it) }

    check(
        reconnect[0]["type"] == "connect" && reconnect[0]["token"] == "session-two",
        "a reconnect must send connect first, with the freshly resolved credential",
    )
    check(
        !client.wsUrl("room-1").contains("session-two") && !client.wsUrl("room-1").contains("session-one"),
        "the session credential must not appear in the socket URL on a reconnect",
    )

    val withContext = mutableListOf<Map<String, Any?>>()

    client.attachSocket(mapOf("tenant" to "acme")) { withContext.add(it) }

    check(withContext[0]["context"] == mapOf("tenant" to "acme"), "attachSocket's connect must carry the connection context")

    // A detach made while a replacement socket's connect frame is going out must stand.
    val detached = Client("https://app.example", null)

    detached.attachSocket { }
    detached.attachSocket { frame ->
        if (frame["type"] == "connect") {
            detached.detachSocket()
        }
    }

    check(!detached.online(), "a detach during the replacement's connect must not be undone by that attach")

    // A write made while a replacement socket's connect frame is going out must not reach the socket it replaces.
    val replaced = mutableListOf<Map<String, Any?>>()
    val racing = Client("https://app.example", null)

    racing.attachSocket { replaced.add(it) }

    val beforeReplacement = replaced.size

    racing.attachSocket { frame ->
        if (frame["type"] == "connect") {
            racing.subscribe("messages:list", WireValue.Obj(emptyList()), null)
        }
    }

    check(
        replaced.size == beforeReplacement,
        "a write during the replacement's connect must not reach the replaced socket",
    )

    val bare = Client("https://app.example", null)
    val unset = mutableListOf<Map<String, Any?>>()

    bare.attachSocket { unset.add(it) }

    check(
        unset[0]["type"] == "connect" && !unset[0].containsKey("token"),
        "connect must omit token when no session credential is held",
    )
    check(bare.wsUrl(null) == "wss://app.example/_lunora/ws", "with no ticket the socket URL carries no token parameter")
}

/** The golden connect frame plus the `caps` this client announces now that it merges row deltas. */
private fun withPageDeltaCaps(golden: Any?): Map<String, Any?> =
    LinkedHashMap<String, Any?>((golden as Map<*, *>).entries.associate { it.key.toString() to it.value }).also {
        it["caps"] = listOf("pageDelta")
    }

private fun connectFrameFirstAndCarriesSessionToken() {
    covers("connect_frame_first_and_carries_session_token")

    val golden = fixture("ws-frames.json")["clientFrames"] as Map<*, *>
    val client = Client("https://app.example", null, authToken = "rpc-bearer", identity = "user-a")

    client.clientId = "client-test"
    client.wsToken = { "session-token" }
    client.subscribe("messages:list", WireValue.Obj(listOf("channel" to WireValue.Text("general"))), null)
    client.whisperSubscribe("room:general") { }

    val sent = mutableListOf<Map<String, Any?>>()

    client.attachSocket { sent.add(it) }
    client.resendSubscriptions()

    check(sent[0]["type"] == "connect", "frame 0 of an open must be connect, got ${sent[0]["type"]}")
    check(
        canonical(sent[0]) == canonical(withPageDeltaCaps(golden["connect-with-token"])),
        "the connect frame must match connect-with-token, announcing pageDelta",
    )
    check(sent[1]["type"] == "whisper_subscribe", "a topic registered before attach must rejoin right after connect")
    check(sent[2]["type"] == "subscribe" && sent[2]["id"] == "sub_1", "a subscription registered before attach must follow connect")
    check(
        canonical(Client.buildConnectFrame("client-test", mapOf("roomId" to "general"), "session-token")) ==
            canonical(golden["connect-with-token-and-context"]),
        "connect-with-token-and-context",
    )
    check(!client.wsUrl("room-1").contains("session-token"), "the session credential must not appear in the socket URL")
    check(!client.wsUrl("room-1").contains("rpc-bearer"), "the RPC bearer must not appear in the socket URL")

    // The RPC bearer is a different credential: with no session credential set, connect
    // omits token rather than falling back to it.
    val bearerOnly = Client("https://app.example", null, authToken = "rpc-bearer", identity = "user-a")
    val bearerFrames = mutableListOf<Map<String, Any?>>()

    bearerOnly.clientId = "client-test"
    bearerOnly.attachSocket { bearerFrames.add(it) }

    check(
        canonical(bearerFrames[0]) == canonical(golden["connect-with-page-delta-caps"]),
        "with no session credential connect must omit token and announce only pageDelta",
    )
    check(!bearerFrames[0].containsKey("token"), "the RPC bearer must never travel as connect.token")
}

private fun wsUrlCarriesOnlyTheAdminTicket() {
    covers("ws_url_carries_only_the_admin_ticket")

    val client = Client("https://app.example", null, authToken = "rpc-bearer", identity = "user-a")

    client.wsToken = { "session-token" }
    client.wsTicket = { "ticket-one" }

    val url = client.wsUrl("room-1")

    check(url == "wss://app.example/_lunora/ws?shard=room-1&token=ticket-one", "the ticket is the only token parameter: $url")
    check(!url.contains("session-token") && !url.contains("rpc-bearer"), "no other credential may reach the URL: $url")

    client.wsTicket = { null }

    check(client.wsUrl(null) == "wss://app.example/_lunora/ws", "with no ticket the URL carries no token parameter: ${client.wsUrl(null)}")
}

private fun attachSocketCarriesConnectionContext() {
    covers("attach_socket_carries_connection_context")

    val golden = fixture("ws-frames.json")["clientFrames"] as Map<*, *>
    val client = Client("https://app.example")

    client.clientId = "client-test"

    val withContext = mutableListOf<Map<String, Any?>>()

    client.attachSocket(mapOf("roomId" to "general")) { withContext.add(it) }

    check(
        canonical(withContext[0]) == canonical(withPageDeltaCaps(golden["connect-with-context"])),
        "connect must carry the context in the connect-with-context shape, announcing pageDelta",
    )

    val without = mutableListOf<Map<String, Any?>>()

    client.attachSocket { without.add(it) }

    check(
        canonical(without[0]) == canonical(golden["connect-with-page-delta-caps"]),
        "connect without a context must match the bare pageDelta connect shape",
    )
    check(!without[0].containsKey("context"), "connect must omit context when none is given")
}

private fun closeCodesDriveTokenExpiry() {
    covers("close_codes_drive_token_expiry")

    val cases = (fixture("ws-frames.json")["closeSequences"] as Map<*, *>)["cases"] as List<*>

    // The fixture's full set. A shorter list means cases were dropped, not that the run is faster.
    check(cases.size == 10, "closeSequences must carry its full case set, got ${cases.size}")

    var casesWithErrors = 0

    for (entry in cases) {
        val testCase = entry as Map<*, *>
        val name = testCase["name"]
        val client = Client("https://app.example")
        val sent = mutableListOf<Map<String, Any?>>()
        val errors = mutableListOf<SubscriptionError>()
        var credential = 0
        var notified = 0

        client.wsToken = { "session-$credential" }

        // Registered first: an observer that throws must neither stop the count nor break detach or frame handling.
        client.onTokenExpired { throw IllegalStateException("a failing observer") }
        client.onTokenExpired { notified++ }
        client.subscribe("messages:list", WireValue.Obj(emptyList()), null, { errors.add(it) })

        for (step in testCase["steps"] as List<*>) {
            val action = step as Map<*, *>

            when {
                action.containsKey("attach") -> {
                    val before = sent.size

                    client.attachSocket { sent.add(it) }

                    check(sent[before]["type"] == "connect", "an open must send connect first ($name)")
                }

                action.containsKey("close") -> {
                    val close = action["close"] as Map<*, *>

                    client.detachSocket(count(close["code"]), close["reason"] as String)

                    check(!client.online(), "every close leaves the client offline ($name)")
                }

                action.containsKey("frame") -> client.handleFrame(Json.write(action["frame"]))

                action.containsKey("credentialChange") -> {
                    credential++
                    client.wsToken = { "session-$credential" }
                }

                else -> throw AssertionError("unknown step in $name: $action")
            }
        }

        check(notified == count(testCase["tokenExpiredNotifications"]), "token-expired notifications for $name: $notified")

        if (testCase.containsKey("subscriptionErrors")) {
            casesWithErrors++

            check(errors.size == count(testCase["subscriptionErrors"]), "subscription errors for $name: ${errors.size}")
        }
    }

    // A guard against a renamed key: without it, dropping subscriptionErrors from the fixture would pass.
    check(casesWithErrors == 2, "closeSequences must carry two cases that assert subscriptionErrors, got $casesWithErrors")
}

private fun whisperFramesJoinSendAndDeliver() {
    covers("whisper_frames_join_send_and_deliver")

    val golden = fixture("ws-frames.json")
    val clientFrames = golden["clientFrames"] as Map<*, *>
    val whisper = golden["whisperFrames"] as Map<*, *>
    val payload = WireValue.Obj(listOf("text" to WireValue.Text("hi")))

    check(canonical(Client.buildWhisperSubscribeFrame("room:general")) == canonical(clientFrames["whisper-subscribe"]), "whisper-subscribe")
    check(canonical(Client.buildWhisperUnsubscribeFrame("room:general")) == canonical(clientFrames["whisper-unsubscribe"]), "whisper-unsubscribe")
    check(canonical(Client.buildWhisperFrame("room:general", payload)) == canonical(clientFrames["whisper-send"]), "whisper-send")

    // No socket attached: a send is refused, not queued.
    check(!Client("https://app.example").whisper("room:general", payload), "whisper must report false without a socket")

    val client = Client("https://app.example")
    val sent = mutableListOf<Map<String, Any?>>()

    client.attachSocket { sent.add(it) }

    val leave = client.whisperSubscribe("room:general") { }

    check(canonical(sent.last()) == canonical(clientFrames["whisper-subscribe"]), "joining an attached topic sends whisper_subscribe")

    val room = client.connectRoom("general") { }

    check(sent.count { it["type"] == "whisper_subscribe" } == 1, "a second listener on a topic must not join it again")
    check(room.send(payload), "a room send over an attached socket must succeed")
    check(canonical(sent.last()) == canonical(clientFrames["whisper-send"]), "a room send must match whisper-send")

    room.close()

    check(sent.none { it["type"] == "whisper_unsubscribe" }, "leaving while another listener remains must not unsubscribe")

    leave()

    check(canonical(sent.last()) == canonical(clientFrames["whisper-unsubscribe"]), "the last listener leaving sends whisper_unsubscribe")

    val frameCount = sent.size

    leave()

    check(sent.size == frameCount, "a second leave is a no-op")

    for (entry in whisper["serverFrames"] as List<*>) {
        val testCase = entry as Map<*, *>
        val receiver = Client("https://app.example")
        val delivered = mutableListOf<Pair<String, WireValue>>()

        receiver.attachSocket { }
        receiver.whisperSubscribe("room:general") { delivered.add("room:general" to it) }
        receiver.handleFrame(Json.write(testCase["frame"]))

        val expected = testCase["delivered"] as List<*>

        check(delivered.size == expected.size, "delivered count for ${testCase["name"]}: ${delivered.size}")

        for ((index, want) in expected.withIndex()) {
            val wanted = want as Map<*, *>

            check(delivered[index].first == wanted["topic"], "delivered topic for ${testCase["name"]}")
            check(canonical(Wire.encode(delivered[index].second)) == canonical(wanted["value"]), "delivered value for ${testCase["name"]}")
        }
    }

    // A topic's frames reach its own listeners only.
    val routed = Client("https://app.example")
    val general = mutableListOf<WireValue>()
    val other = mutableListOf<WireValue>()
    val otherFrame = (whisper["serverFrames"] as List<*>).first { (it as Map<*, *>)["name"] == "other_topic_not_delivered" } as Map<*, *>

    routed.attachSocket { }
    routed.whisperSubscribe("room:general") { general.add(it) }
    routed.whisperSubscribe("room:other") { other.add(it) }
    routed.handleFrame(Json.write(otherFrame["frame"]))

    check(general.isEmpty() && other.size == 1, "room:other frames must reach only room:other's listeners: ${general.size}/${other.size}")
}

private fun supersededAttachStopsWritingJoins() {
    val sent = mutableListOf<Map<String, Any?>>()
    val client = Client("https://app.example")

    client.clientId = "client-test"
    client.whisperSubscribe("room:a") { }
    client.whisperSubscribe("room:b") { }
    client.attachSocket { frame ->
        sent.add(frame)

        if (frame["type"] == "whisper_subscribe") client.detachSocket()
    }

    check(sent.count { it["type"] == "whisper_subscribe" } == 1, "a detach during the joins must stop the remaining joins")
}

private fun failedWhisperUnsubscribeCanBeRetried() {
    val sent = mutableListOf<Map<String, Any?>>()
    var refuse = true
    val client = Client("https://app.example")

    client.attachSocket { frame ->
        if (frame["type"] == "whisper_unsubscribe" && refuse) {
            refuse = false
            throw IllegalStateException("write refused")
        }

        sent.add(frame)
    }

    val leave = client.whisperSubscribe("room:general") { }
    val refused = runCatching { leave() }.isFailure

    check(refused, "the refused unsubscribe must surface to the caller")

    leave()

    check(sent.any { it["type"] == "whisper_unsubscribe" }, "the retried leave must write whisper_unsubscribe")
}

private fun duplicateTokenExpiryRegistrationsUnregisterSeparately() {
    var notified = 0
    val listener: () -> Unit = { notified++ }
    val client = Client("https://app.example")

    val first = client.onTokenExpired(listener)

    client.onTokenExpired(listener)
    first()
    first()
    client.attachSocket { }
    client.detachSocket(4001, null)

    check(notified == 1, "a second registration of the same function must survive the first handle being called twice")
}

private fun closedRoomRefusesSends() {
    val sent = mutableListOf<Map<String, Any?>>()
    val client = Client("https://app.example")

    client.clientId = "client-test"
    client.attachSocket { sent.add(it) }

    val room = client.connectRoom("general") { }

    client.whisperSubscribe("room:general") { }
    room.close()

    check(!room.send(WireValue.Text("after close")), "a closed room must report its send as not sent")
    check(sent.none { it["type"] == "whisper" }, "and must write no whisper frame after close")
}

private fun topicRefusalReachesOnlyThatTopicsOnError() {
    val client = Client("https://app.example")
    val cursorErrors = mutableListOf<SubscriptionError>()
    val typingErrors = mutableListOf<SubscriptionError>()

    client.whisperSubscribe("cursors", onError = { cursorErrors.add(it) }) { }
    client.whisperSubscribe("typing", onError = { typingErrors.add(it) }) { }
    client.handleFrame(
        Json.write(
            mapOf(
                "code" to "NOT_IMPLEMENTED",
                "error" to
                    mapOf(
                        "code" to "NOT_IMPLEMENTED",
                        "docsUrl" to "https://lunora.sh/docs/errors#not_implemented",
                        "message" to "unsupported",
                    ),
                "topic" to "cursors",
                "type" to "error",
            ),
        ),
    )

    check(
        cursorErrors == listOf(SubscriptionError("NOT_IMPLEMENTED", "unsupported", docsUrl = "https://lunora.sh/docs/errors#not_implemented")),
        "a topic's refusal must reach that topic's onError, got $cursorErrors",
    )
    check(typingErrors.isEmpty(), "a topic's refusal must reach no other topic's onError")
}

private fun topicRefusalReachesALaterListenerUntilTheTopicIsLeft() {
    val client = Client("https://app.example")
    val firstErrors = mutableListOf<String?>()
    val secondErrors = mutableListOf<String?>()
    val rejoinedErrors = mutableListOf<String?>()
    val refusal = mapOf(
        "code" to "NOT_IMPLEMENTED",
        "error" to mapOf("code" to "NOT_IMPLEMENTED", "message" to "unsupported"),
        "topic" to "cursors",
        "type" to "error",
    )

    val leaveFirst = client.whisperSubscribe("cursors", onError = { firstErrors.add(it.code) }) { }
    client.handleFrame(Json.write(refusal))
    // A second listener sends no join of its own, so it hears the verdict the topic already got.
    val leaveSecond = client.whisperSubscribe("cursors", onError = { secondErrors.add(it.code) }) { }

    check(
        firstErrors == listOf("NOT_IMPLEMENTED") && secondErrors == listOf("NOT_IMPLEMENTED"),
        "a later listener must hear the topic's refusal once, as the first did, got $firstErrors and $secondErrors",
    )

    leaveFirst()
    leaveSecond()
    // The topic is joined afresh, so neither its first listener nor a later one hears the old verdict.
    repeat(2) { client.whisperSubscribe("cursors", onError = { rejoinedErrors.add(it.code) }) { } }

    check(rejoinedErrors.isEmpty(), "a refusal must be forgotten once its topic is left, got $rejoinedErrors")
}

private fun failedJoinTakesItsListenerWithIt() {
    val client = Client("https://app.example")
    val failedErrors = mutableListOf<String?>()
    val joinedErrors = mutableListOf<String?>()
    var failures = 1

    client.attachSocket { frame ->
        if (frame["type"] == "whisper_subscribe" && failures-- > 0) throw IllegalStateException("socket closed")
    }

    val threw =
        try {
            client.whisperSubscribe("cursors", onError = { failedErrors.add(it.code) }) { }
            false
        } catch (expected: IllegalStateException) {
            true
        }

    check(threw, "a failed join must reach the caller")
    client.whisperSubscribe("cursors", onError = { joinedErrors.add(it.code) }) { }
    client.handleFrame(
        Json.write(
            mapOf(
                "code" to "NOT_IMPLEMENTED",
                "error" to mapOf("code" to "NOT_IMPLEMENTED", "message" to "unsupported"),
                "topic" to "cursors",
                "type" to "error",
            ),
        ),
    )

    check(failedErrors.isEmpty(), "a failed join's onError must be gone, got $failedErrors")
    check(joinedErrors == listOf("NOT_IMPLEMENTED"), "the joined listener's onError must hear the refusal, got $joinedErrors")
}

/**
 * A join that throws after its sender attached a replacement socket, which rejoined the topic, leaves the topic on
 * that socket: no listener is left on it.
 */
private fun failedJoinLeavesTheTopicAReplacementRejoined() {
    val client = Client("https://app.example")
    val replacement = mutableListOf<Any?>()

    client.attachSocket { frame ->
        if (frame["type"] == "whisper_subscribe") {
            client.attachSocket { sent -> replacement.add(sent["type"]) }

            throw IllegalStateException("socket closed")
        }
    }

    try {
        client.whisperSubscribe("cursors") { }
    } catch (expected: IllegalStateException) {
        // The failed join reaches the caller.
    }

    check(
        replacement == listOf("connect", "whisper_subscribe", "whisper_unsubscribe"),
        "the replacement must leave the topic it rejoined, got $replacement",
    )
}

/**
 * A refusal decoded under one socket and routed once a re-attach has replaced it reaches no onError, for either
 * whisper code, and is not kept for the topic's later listeners: the listeners registered by then belong to the
 * replacement. The routing step is called directly, with the generation the frame was read under, because the window
 * between decoding and routing cannot be entered from outside.
 */
private fun refusalReadBeforeAReattachReachesNobody() {
    val route = Client::class.java.getDeclaredMethod(
        "whisperRefused",
        Any::class.java,
        SubscriptionError::class.java,
        Long::class.javaObjectType,
        Set::class.java,
        Map::class.java,
        Map::class.java,
    )

    route.isAccessible = true

    for (code in listOf("NOT_IMPLEMENTED", "TOO_MANY_WHISPER_TOPICS")) {
        val client = Client("https://app.example")
        val heard = mutableListOf<String?>()

        client.whisperSubscribe("cursors", onError = { heard.add(it.code) }) { }
        client.attachSocket { }
        client.attachSocket { }
        // Generation 1 is the first socket's; the second attach made it 2.
        val refused = route.invoke(client, "cursors", SubscriptionError(code, "refused"), 1L, null, null, null) as List<*>

        check(refused.isEmpty(), "a replaced socket's $code must be routed to no listener, got $refused")
        client.whisperSubscribe("cursors", onError = { heard.add(it.code) }) { }

        check(heard.isEmpty(), "a replaced socket's $code must reach no listener, got $heard")
    }
}

/**
 * A sender can hand the client the shard's answer to a join before the write returns. That refusal is kept for the
 * topic's later listeners like any other, not forgotten as the join completes.
 */
private fun refusalDeliveredDuringTheJoinWriteIsKept() {
    val client = Client("https://app.example")
    val firstErrors = mutableListOf<String?>()
    val lateErrors = mutableListOf<String?>()

    client.attachSocket { frame ->
        if (frame["type"] == "whisper_subscribe") {
            client.handleFrame(
                Json.write(
                    mapOf(
                        "code" to "NOT_IMPLEMENTED",
                        "error" to mapOf("code" to "NOT_IMPLEMENTED", "message" to "unsupported"),
                        "topic" to frame["topic"],
                        "type" to "error",
                    ),
                ),
            )
        }
    }
    client.whisperSubscribe("cursors", onError = { firstErrors.add(it.code) }) { }
    client.whisperSubscribe("cursors", onError = { lateErrors.add(it.code) }) { }

    check(firstErrors == listOf("NOT_IMPLEMENTED"), "the joining listener must hear the refusal, got $firstErrors")
    check(lateErrors == listOf("NOT_IMPLEMENTED"), "a later listener must hear the refusal, got $lateErrors")
}

/**
 * A topic refusal held during a write, after which the sender leaves the topic and joins it afresh, answered the left
 * membership: the new listener hears only its own join's answer.
 */
private fun heldRefusalReachesNoMembershipJoinedAfterIt() {
    val client = Client("https://app.example")
    val firstErrors = mutableListOf<String?>()
    val rejoinedErrors = mutableListOf<String?>()
    var reopened = false
    val leave = client.whisperSubscribe("cursors", onError = { firstErrors.add(it.code) }) { }

    client.attachSocket { frame ->
        if (frame["type"] == "whisper_subscribe" && !reopened) {
            reopened = true
            client.handleFrame(
                Json.write(
                    mapOf(
                        "error" to mapOf("code" to "NOT_IMPLEMENTED", "message" to "unsupported"),
                        "topic" to "cursors",
                        "type" to "error",
                    ),
                ),
            )
            leave()
            client.whisperSubscribe("cursors", onError = { rejoinedErrors.add(it.code) }) { }
        }
    }

    check(rejoinedErrors.isEmpty(), "a fresh join must not hear the left membership's refusal, got $rejoinedErrors")
    check(firstErrors.isEmpty(), "a left listener must hear nothing, got $firstErrors")
}

/** A refusal handler that closes another room keeps that room's handler from hearing it. */
private fun refusalReachesNoRoomAnEarlierHandlerClosed() {
    val client = Client("https://app.example")
    val heard = mutableListOf<String?>()
    var typing: Client.Room? = null

    client.attachSocket { }
    client.connectRoom("cursors", onError = { typing?.close() }) { }
    typing = client.connectRoom("typing", onError = { heard.add(it.code) }) { }
    client.handleFrame(Json.write(mapOf("error" to mapOf("code" to "TOO_MANY_WHISPER_TOPICS", "message" to "cap reached"), "type" to "error")))

    check(heard.isEmpty(), "a room closed by an earlier handler must hear nothing, got $heard")
}

/** A refusal handler that closes its own room returns, and the room hears nothing later. */
private fun refusalHandlerCanCloseItsOwnRoom() {
    val client = Client("https://app.example")
    val heard = mutableListOf<String?>()
    var cursors: Client.Room? = null
    val cap = Json.write(mapOf("error" to mapOf("code" to "TOO_MANY_WHISPER_TOPICS", "message" to "cap reached"), "type" to "error"))

    client.attachSocket { }
    cursors =
        client.connectRoom("cursors", onError = {
            heard.add(it.code)
            cursors?.close()
        }) { }
    client.handleFrame(cap)
    client.handleFrame(cap)

    check(heard == listOf("TOO_MANY_WHISPER_TOPICS"), "a room its own handler closed must hear only that refusal, got $heard")
}

/**
 * A room closed on another thread while its refusal is between the active check and `onError`. The close must not
 * return before the callback has run: once it has, the caller tears down what the callback uses. The dispatcher is
 * held at that point until the close is waiting for it, or has returned.
 */
private fun closeOnAnotherThreadWaitsForACheckedRefusal() {
    val client = Client("https://app.example")
    val checked = CountDownLatch(1)
    val closeWaitingOrReturned = CountDownLatch(1)
    val closeReturned = AtomicBoolean()
    val heardAfterClose = mutableListOf<Boolean>()

    client.attachSocket { }
    val cursors = client.connectRoom("cursors", onError = { heardAfterClose.add(closeReturned.get()) }) { }
    client.whisperRefusalChecked = {
        checked.countDown()
        closeWaitingOrReturned.await()
    }
    client.whisperLeaveAwaitingRefusal = { closeWaitingOrReturned.countDown() }

    val closer =
        thread {
            checked.await()
            cursors.close()
            closeReturned.set(true)
            closeWaitingOrReturned.countDown()
        }

    client.handleFrame(Json.write(mapOf("error" to mapOf("code" to "TOO_MANY_WHISPER_TOPICS", "message" to "cap reached"), "type" to "error")))
    closer.join()

    check(
        heardAfterClose == listOf(false),
        "a refusal checked before a close on another thread must run before that close returns, got (heard after close) $heardAfterClose",
    )
}

/**
 * Two threads deliver refusals for two rooms of one client, and each callback, once the other has started, closes the
 * other's room. A close made inside one of the client's refusal callbacks does not wait for the other room's callback,
 * which waits on its own close: both deliveries return, and both rooms are left.
 */
private fun refusalsOnTwoThreadsClosingEachOthersRoomBothFinish() {
    val client = Client("https://app.example")
    val bothStarted = CountDownLatch(2)
    val left = ConcurrentHashMap.newKeySet<Any?>()
    val rooms = arrayOfNulls<Client.Room>(2)

    client.attachSocket { frame -> if (frame["type"] == "whisper_unsubscribe") left.add(frame["topic"]) }

    for (index in 0..1) {
        rooms[index] =
            client.connectRoom(if (index == 0) "a" else "b", onError = {
                bothStarted.countDown()
                bothStarted.await()
                rooms[1 - index]?.close()
            }) { }
    }

    val deliveries = listOf("room:a", "room:b").map { topic -> thread { client.handleFrame(notImplemented(topic)) } }

    deliveries.forEach { it.join() }

    check(left == setOf("room:a", "room:b"), "both rooms must be left once both callbacks have closed the other's, got $left")
}

/**
 * Room a's refusal callback hands a refusal for room b to a worker thread and waits for it. The worker's delivery must
 * not wait for a's callback to return.
 */
private fun refusalCallbackCanWaitForAWorkerHandlingAnotherRefusal() {
    val client = Client("https://app.example")
    val heard = Collections.synchronizedList(mutableListOf<String>())
    val workerReturned = AtomicBoolean()

    client.attachSocket { }
    client.connectRoom("a", onError = {
        heard.add("a")
        thread {
            client.handleFrame(notImplemented("room:b"))
            workerReturned.set(true)
        }.join()
    }) { }
    client.connectRoom("b", onError = { heard.add("b") }) { }
    client.handleFrame(notImplemented("room:a"))

    check(
        heard == listOf("a", "b") && workerReturned.get(),
        "both callbacks must run and the worker's delivery return, got $heard (worker returned ${workerReturned.get()})",
    )
}

/**
 * The first listener's refusal callback attaches a new socket. The second listener survives the reconnect and is
 * rejoined by the new socket, so the old socket's refusal must not reach it.
 */
private fun refusalSkipsAListenerOnceANewSocketIsAttached() {
    val client = Client("https://app.example")
    val secondErrors = mutableListOf<String?>()

    client.attachSocket { }
    client.whisperSubscribe("cursors", onError = { client.attachSocket { } }) { }
    client.whisperSubscribe("cursors", onError = { secondErrors.add(it.code) }) { }
    client.handleFrame(notImplemented("cursors"))

    check(secondErrors.isEmpty(), "a listener rejoined by a new socket must not hear the old socket's refusal, got $secondErrors")
}

private fun notImplemented(topic: String): String =
    Json.write(mapOf("error" to mapOf("code" to "NOT_IMPLEMENTED", "message" to "unsupported"), "topic" to topic, "type" to "error"))

/**
 * A refusal the sender hands over during an attach whose rejoin then throws belongs to a socket that never came up:
 * it is not replayed to a listener added while offline.
 */
private fun refusalQueuedDuringAFailedAttachIsNotReplayed() {
    val client = Client("https://app.example")
    val lateErrors = mutableListOf<String?>()

    client.whisperSubscribe("cursors", onError = { }) { }

    val failed = runCatching {
        client.attachSocket { frame ->
            if (frame["type"] == "whisper_subscribe") {
                client.handleFrame(
                    Json.write(
                        mapOf(
                            "error" to mapOf("code" to "NOT_IMPLEMENTED", "message" to "unsupported"),
                            "topic" to "cursors",
                            "type" to "error",
                        ),
                    ),
                )

                throw IllegalStateException("socket closed")
            }
        }
    }.isFailure

    client.whisperSubscribe("cursors", onError = { lateErrors.add(it.code) }) { }

    check(failed, "the failed rejoin must surface to the caller")
    check(lateErrors.isEmpty(), "a failed attach's refusal must not be replayed, got $lateErrors")
}

/**
 * A sender that reattaches itself during a rejoin, then fails that rejoin, has installed a replacement: the failed
 * attach must not take the replacement's sender with it.
 */
private fun failedRejoinKeepsAReattachOfTheSameSender() {
    val client = Client("https://app.example")
    var reattached = false
    lateinit var socket: (Map<String, Any?>) -> Unit

    client.whisperSubscribe("cursors") { }
    socket = { frame ->
        if (frame["type"] == "whisper_subscribe" && !reattached) {
            reattached = true
            client.attachSocket(sender = socket)

            throw IllegalStateException("socket closed")
        }
    }

    val failed = runCatching { client.attachSocket(sender = socket) }.isFailure

    check(failed, "the failed rejoin must surface to the caller")
    check(client.online(), "the replacement attach must stay online")
    check(client.whisper("cursors", WireValue.Text("hi")), "the replacement must still send")
}

/**
 * A sender that closes a later room while an earlier one is rejoined has left that room: the attach must not join it
 * again on the socket it was just left on, nor keep a join attempt for it.
 */
private fun roomClosedDuringAnEarlierRejoinIsNotRejoined() {
    val client = Client("https://app.example")
    val frames = mutableListOf<String>()

    client.whisperSubscribe("first") { }
    val closeSecond = client.whisperSubscribe("second") { }

    client.attachSocket { frame ->
        if (frame["type"] != "connect") frames.add("${frame["type"]} ${frame["topic"]}")
        if (frame["type"] == "whisper_subscribe" && frame["topic"] == "first") closeSecond()
    }

    @Suppress("UNCHECKED_CAST")
    val attempts = Client::class.java.getDeclaredField("whisperJoinAttempts").apply { isAccessible = true }.get(client) as Map<String, Any>

    check(
        frames == listOf("whisper_subscribe first", "whisper_unsubscribe second"),
        "a room closed during an earlier rejoin must not be rejoined, got $frames",
    )
    check("second" !in attempts, "a closed room must hold no join attempt, got ${attempts.keys}")
}

/**
 * A join that hands over a refusal and then throws, with another listener left on the topic, is retried by an
 * enclosing sender callback before the held refusal is applied. The retry gets its own verdict: the failed attempt's
 * reaches neither its listeners nor a later one.
 */
private fun failedJoinRefusalReachesNoRetry() {
    val client = Client("https://app.example")
    val heard = mutableListOf<String>()
    var nested = false
    var failJoin = true

    client.attachSocket { frame ->
        if (frame["type"] != "whisper_subscribe") return@attachSocket

        if (frame["topic"] == "outer" && !nested) {
            nested = true
            runCatching { client.whisperSubscribe("cursors", onError = { }) { } }
            client.whisperSubscribe("cursors", onError = { heard.add("retry") }) { }
        } else if (frame["topic"] == "cursors" && failJoin) {
            failJoin = false
            client.handleFrame(
                Json.write(
                    mapOf(
                        "error" to mapOf("code" to "NOT_IMPLEMENTED", "message" to "unsupported"),
                        "topic" to "cursors",
                        "type" to "error",
                    ),
                ),
            )
            client.whisperSubscribe("cursors", onError = { heard.add("other") }) { }

            throw IllegalStateException("socket closed")
        }
    }
    client.whisperSubscribe("outer") { }
    client.whisperSubscribe("cursors", onError = { heard.add("late") }) { }

    check(heard.isEmpty(), "a failed join's refusal must reach no retry or later listener, got $heard")
}

/** A refusal held during the old socket's join, applied after the sender re-attached, reaches nobody. */
private fun refusalHeldAcrossAReattachReachesNobody() {
    val client = Client("https://app.example")
    val heard = mutableListOf<String?>()

    client.attachSocket { frame ->
        if (frame["type"] == "whisper_subscribe") {
            client.handleFrame(
                Json.write(
                    mapOf(
                        "error" to mapOf("code" to "NOT_IMPLEMENTED", "message" to "unsupported"),
                        "topic" to "cursors",
                        "type" to "error",
                    ),
                ),
            )
            client.attachSocket { }
        }
    }
    client.whisperSubscribe("cursors", onError = { error -> heard.add(error.code) }) { }
    client.whisperSubscribe("cursors", onError = { error -> heard.add(error.code) }) { }

    check(heard.isEmpty(), "an old socket's held refusal must reach nobody, got $heard")
}

/** A cap refusal held during a write reaches the listeners registered when it arrived, not one added after it. */
private fun capRefusalHeldDuringAWriteSkipsListenersAddedAfterIt() {
    val client = Client("https://app.example")
    val cursorErrors = mutableListOf<String?>()
    val typingErrors = mutableListOf<String?>()

    client.attachSocket { frame ->
        if (frame["type"] == "whisper_subscribe" && frame["topic"] == "cursors") {
            client.handleFrame(
                Json.write(mapOf("error" to mapOf("code" to "TOO_MANY_WHISPER_TOPICS", "message" to "cap reached"), "type" to "error")),
            )
            client.whisperSubscribe("typing", onError = { error -> typingErrors.add(error.code) }) { }
        }
    }
    client.whisperSubscribe("cursors", onError = { error -> cursorErrors.add(error.code) }) { }

    check(cursorErrors == listOf("TOO_MANY_WHISPER_TOPICS"), "the listener registered on arrival hears it, got $cursorErrors")
    check(typingErrors.isEmpty(), "a listener added after the cap refusal arrived must not hear it, got $typingErrors")
}

/**
 * A refusal the sender hands over from inside the join write reaches onError once the client's lock is released, so
 * an onError that waits on another thread using the client does not deadlock. The wait is bounded, so a regression
 * fails instead of hanging.
 */
private fun refusalDeliveredDuringTheJoinWriteRunsOnErrorWithTheLockReleased() {
    val client = Client("https://app.example")
    val outcome = mutableListOf<String?>()

    client.attachSocket { frame ->
        if (frame["type"] == "whisper_subscribe") {
            client.handleFrame(
                Json.write(
                    mapOf(
                        "code" to "NOT_IMPLEMENTED",
                        "error" to mapOf("code" to "NOT_IMPLEMENTED", "message" to "unsupported"),
                        "topic" to frame["topic"],
                        "type" to "error",
                    ),
                ),
            )
        }
    }
    client.whisperSubscribe("cursors", onError = { error ->
        val other = Thread { client.online() }

        other.start()
        other.join(5_000)
        outcome.add(if (other.isAlive) "blocked" else error.code)
    }) { }

    check(outcome == listOf("NOT_IMPLEMENTED"), "onError must run with the client's lock released, got $outcome")
}

/**
 * Only `NOT_IMPLEMENTED` is a verdict on the topic a frame names. The cap refusal reaches every topic even when the
 * frame names one, and is not kept; any other id-less code reaches no whisper onError.
 */
private fun onlyNotImplementedIsATopicVerdict() {
    val client = Client("https://app.example")
    val cursorErrors = mutableListOf<String?>()
    val typingErrors = mutableListOf<String?>()
    val lateErrors = mutableListOf<String?>()

    client.whisperSubscribe("cursors", onError = { cursorErrors.add(it.code) }) { }
    client.whisperSubscribe("typing", onError = { typingErrors.add(it.code) }) { }
    client.handleFrame(Json.write(mapOf("error" to mapOf("code" to "INTERNAL", "message" to "boom"), "topic" to "cursors", "type" to "error")))
    client.whisperSubscribe("cursors", onError = { lateErrors.add(it.code) }) { }
    client.handleFrame(
        Json.write(
            mapOf(
                "error" to mapOf("code" to "TOO_MANY_WHISPER_TOPICS", "message" to "cap reached"),
                "topic" to "cursors",
                "type" to "error",
            ),
        ),
    )
    client.whisperSubscribe("cursors", onError = { lateErrors.add(it.code) }) { }

    check(
        cursorErrors == listOf("TOO_MANY_WHISPER_TOPICS") &&
            typingErrors == listOf("TOO_MANY_WHISPER_TOPICS") &&
            lateErrors == listOf("TOO_MANY_WHISPER_TOPICS"),
        "only the cap refusal must reach whisper onErrors, got $cursorErrors, $typingErrors and $lateErrors",
    )
}

private fun topicCapRefusalReachesEveryTopicUntilItIsLeft() {
    val client = Client("https://app.example")
    val cursorErrors = mutableListOf<String?>()
    val typingErrors = mutableListOf<String?>()
    val roomErrors = mutableListOf<String?>()

    client.whisperSubscribe("cursors", onError = { cursorErrors.add(it.code) }) { }
    val leaveTyping = client.whisperSubscribe("typing", onError = { typingErrors.add(it.code) }) { }
    client.connectRoom("general", onError = { roomErrors.add(it.code) }) { }
    leaveTyping()

    val cap = mapOf("code" to "TOO_MANY_WHISPER_TOPICS", "error" to mapOf("code" to "TOO_MANY_WHISPER_TOPICS", "message" to "cap reached"), "type" to "error")

    client.handleFrame(Json.write(cap))
    // An id-less error that is not a whisper verdict reaches no whisper callback.
    client.handleFrame(Json.write(mapOf("error" to mapOf("code" to "INTERNAL", "message" to "boom"), "type" to "error")))

    check(
        cursorErrors == listOf("TOO_MANY_WHISPER_TOPICS") && roomErrors == listOf("TOO_MANY_WHISPER_TOPICS"),
        "the cap refusal must reach every joined topic once, got $cursorErrors and $roomErrors",
    )
    check(typingErrors.isEmpty(), "a left topic's onError must be gone")
}

private fun throwingOnErrorDoesNotStopTheCapRefusalOrTheNextFrame() {
    val client = Client("https://app.example")
    val heard = mutableListOf<Any?>()

    client.whisperSubscribe("cursors", onError = { throw IllegalStateException("application onError failed") }) { }
    client.whisperSubscribe("typing", onError = { heard.add(it.code) }) { heard.add(it) }
    client.handleFrame(
        Json.write(
            mapOf(
                "code" to "TOO_MANY_WHISPER_TOPICS",
                "error" to mapOf("code" to "TOO_MANY_WHISPER_TOPICS", "message" to "cap reached"),
                "type" to "error",
            ),
        ),
    )
    client.handleFrame(Json.write(mapOf("data" to "hi", "topic" to "typing", "type" to "whisper")))

    check(
        heard == listOf("TOO_MANY_WHISPER_TOPICS", WireValue.Text("hi")),
        "a throwing onError must not stop the cap refusal or the next frame, got $heard",
    )
}

// Compile coverage: the listener passed as the second positional argument, as before onError existed.
private fun twoArgumentWhisperFormsTakeTheListenerPositionally() {
    val client = Client("https://app.example")
    val heard = mutableListOf<WireValue>()
    val listener: (WireValue) -> Unit = { heard.add(it) }

    val leave = client.whisperSubscribe("room:general", listener)
    val room = client.connectRoom("other", listener)

    client.handleFrame(Json.write(mapOf("data" to "hi", "topic" to "room:general", "type" to "whisper")))
    client.handleFrame(Json.write(mapOf("data" to "there", "topic" to "room:other", "type" to "whisper")))
    leave()
    room.close()

    check(heard == listOf(WireValue.Text("hi"), WireValue.Text("there")), "the positional listener must receive its topic's whispers, got $heard")
}

private fun whisperTopicsRejoinAfterReconnect() {
    covers("whisper_topics_rejoin_after_reconnect")

    val rejoin = (fixture("ws-frames.json")["whisperFrames"] as Map<*, *>)["rejoinOnReconnect"] as List<*>
    val client = Client("https://app.example")

    client.whisperSubscribe("room:general") { }

    val opens = mutableListOf<List<Map<String, Any?>>>()

    repeat(2) {
        val sent = mutableListOf<Map<String, Any?>>()

        client.attachSocket { sent.add(it) }
        client.detachSocket()
        opens.add(sent)
    }

    for (sent in opens) {
        check(sent[0]["type"] == "connect", "connect opens every socket")
        check(
            sent.drop(1).map { canonical(it) } == rejoin.map { canonical(Client.buildWhisperSubscribeFrame(it as String)) },
            "every open joins each registered topic right after connect",
        )
    }

    // A topic whose last listener left is forgotten, so the next open does not rejoin it.
    val leave = client.whisperSubscribe("room:quiet") { }

    leave()

    val afterLeave = mutableListOf<Map<String, Any?>>()

    client.attachSocket { afterLeave.add(it) }

    check(afterLeave.none { it["topic"] == "room:quiet" }, "a topic left by its last listener must not rejoin")
}

private fun depthCapEnforced() {
    covers("depth_cap_enforced")

    var nested: Any? = "leaf"

    repeat(Wire.MAX_DEPTH + 2) { nested = listOf(nested) }

    check(rejects(nested), "decoding past the depth cap must be rejected")

    // The PARSER's cap is counted from the document root, and every payload
    // arrives inside an envelope — so charging the envelope against the wire
    // value's own budget refused a frame whose payload the reference encodes
    // happily. A value nested exactly MAX_DEPTH deep must still reach onData.
    var deepest: Any? = "leaf"

    repeat(Wire.MAX_DEPTH) { deepest = listOf(deepest) }

    val client = Client("https://app.example")

    client.attachSocket { }

    val seen = mutableListOf<WireValue>()

    client.subscribe("messages:list", null, seen::add)

    val envelope = linkedMapOf<String, Any?>("type" to "data", "id" to "sub_1", "data" to deepest)

    check(client.handleFrame(Json.write(envelope)) == "data", "a MAX_DEPTH value must survive its frame envelope")
    check(seen.size == 1, "and reach onData")

    // A `data` frame is ONE envelope level, and measuring the cap only there is
    // how it shipped a level short. The deepest envelope the protocol has is the
    // batch response (protocol/README.md §4.3) at four, and an offline flush that
    // could not parse its own 200 body classified a committed batch as a
    // transport failure and replayed it forever.
    val slot = linkedMapOf<String, Any?>("id" to 0, "status" to 200, "body" to linkedMapOf("result" to deepest))
    val batch = Json.write(linkedMapOf("results" to listOf(slot)))

    check(Json.parse(batch) != null, "a MAX_DEPTH value must survive the batch-response envelope")
}

/**
 * The frame parser takes exactly what `JSON.parse` takes. A number the grammar
 * refuses, or a `\u` escape with a sign or a non-ASCII digit, parsed here and
 * not in the reference client, so the two decoded one frame differently.
 */
private fun jsonParserFollowsTheGrammar() {
    fun parses(text: String): Boolean = try {
        Json.parse(text)
        true
    } catch (error: IllegalArgumentException) {
        false
    }

    val numbers = listOf("+1", "01", "-01", "00", "1.", ".5", "-.5", "1.e5", "1e", "1e+", "1E-", "-", "+", "1.5.2", "1e5e5", "\u0661")
    val escapes = listOf("\\u+041", "\\u-041", "\\u+04", "\\u004", "\\u\uFF10\uFF10\uFF14\uFF11", "\\u00G1")
    val texts = numbers.flatMap { listOf(it, "[$it]") } + escapes.flatMap { listOf("\"$it\"", "[\"$it\"]") }
    val accepted = texts.filter(::parses)

    check(accepted.isEmpty(), "non-JSON input must be refused, accepted: $accepted")

    val values = mapOf(
        "0" to 0.0,
        "10" to 10.0,
        "0.5" to 0.5,
        "-1.25e2" to -125.0,
        "1e5" to 1e5,
        "1E+5" to 1e5,
        "1e-5" to 1e-5,
        "[0,-0.0]" to listOf(0.0, -0.0),
        "\"\\u0041\"" to "A",
        "\"\\u00e9\\u00E9\"" to "\u00e9\u00e9",
        "\"\\uD83D\\uDE00\"" to "\uD83D\uDE00",
    )

    for ((text, expected) in values) {
        val parsed = Json.parse(text)

        check(parsed == expected, "$text must parse as $expected, got $parsed")
    }

    val negativeZero = Json.parse("-0") as Double

    check(negativeZero == 0.0 && 1.0 / negativeZero < 0.0, "-0 must keep its sign")
}

private fun stableWireKeyFixtures() {
    covers("stable_wire_key_fixtures")

    val document = fixture("stable-wire-key.json")

    for (entry in document["cases"] as List<*>) {
        val testCase = entry as Map<*, *>

        check(
            Key.stableWireKey(Wire.decode(testCase["args"])) == testCase["key"],
            "key for ${testCase["name"]}",
        )
    }

    for (entry in document["typed"] as List<*>) {
        val testCase = entry as Map<*, *>

        check(
            Key.stableWireKey(Wire.decode(testCase["wireArgs"])) == testCase["key"],
            "typed key for ${testCase["name"]}",
        )
    }
}

/** Expected spellings captured from a real JS engine, not derived from the spec. */
private fun formatNumberMatchesEcmaScript() {
    covers("format_number_matches_ecmascript")

    val cases = listOf(
        0.0 to "0", 3.0 to "3", 1.5 to "1.5", -2.5 to "-2.5",
        1e-5 to "0.00001", 1e-6 to "0.000001", 1e-7 to "1e-7", 1.5e-7 to "1.5e-7",
        1e-21 to "1e-21", 1e20 to "100000000000000000000", 1e21 to "1e+21",
        // An integral double past 2^53 keeps ECMAScript's shortest-digits
        // spelling rather than the exact expansion 1152921504606846976.
        1.152921504606847e18 to "1152921504606847000",
        // Negative zero keeps its sign; every integer conversion drops it.
        -0.0 to "-0",
    )

    for ((value, want) in cases) {
        check(Key.formatNumber(value) == want, "formatNumber($value) = ${Key.formatNumber(value)}, want $want")
    }
}

private fun keyOrderMatchesUtf16() {
    covers("key_order_matches_utf16")

    // The JVM's String.compareTo already compares UTF-16 code units, which is
    // exactly JavaScript's ordering.
    val rendered = Key.stableStringify(linkedMapOf("�" to 4.0, "😀" to 3.0, " " to 2.0, "A" to 1.0))

    check(rendered == "{\"A\":1,\" \":2,\"😀\":3,\"�\":4}", "key order must follow UTF-16 code units")
}

private fun stringEscapingMatchesJsonStringify() {
    covers("string_escaping_matches_json_stringify")

    check(Key.jsonString("a<b>&c") == "\"a<b>&c\"", "angle brackets and ampersand stay raw")
    check(Key.jsonString("  ") == "\"  \"", "line separators stay raw")
    check(Key.jsonString("tab\there") == "\"tab\\there\"", "control characters are escaped")

    // A lone surrogate is escaped the way JSON.stringify writes it — in the wire
    // BYTES and in the key — rather than reaching the UTF-8 encoder, which
    // substitutes `?`. A well-formed pair stays raw.
    val lone = WireValue.Obj(listOf("s" to WireValue.Text("a\uD800b"), "t" to WireValue.Text("\uDC00"), "u" to WireValue.Text("x\uD83D")))
    val wireBytes = String(Json.write(Wire.encode(lone)).toByteArray(Charsets.UTF_8), Charsets.UTF_8)

    check(wireBytes == "{\"s\":\"a\\ud800b\",\"t\":\"\\udc00\",\"u\":\"x\\ud83d\"}", "lone surrogates on the wire: $wireBytes")
    check(Key.stableWireKey(lone) == wireBytes, "and in the stable key: ${Key.stableWireKey(lone)}")
    check(Key.stableWireKey(WireValue.Text("a\uD800b")) != Key.stableWireKey(WireValue.Text("a?b")), "a lone surrogate does not key as '?'")
    check(Key.jsonString("a\uD83D\uDE00b") == "\"a\uD83D\uDE00b\"", "a well-formed pair is written as-is")
}

private fun rpcRequestBodies() {
    covers("rpc_request_bodies")

    val request = fixture("rpc.json")["request"] as Map<*, *>

    for (entry in request["cases"] as List<*>) {
        val testCase = entry as Map<*, *>
        val args = Wire.decode(if (testCase.containsKey("args")) testCase["args"] else testCase["argsWire"])
        val body = Client.buildRpcBody(testCase["functionPath"] as String, args, testCase["shardKey"] as? String)

        check(canonical(body) == canonical(testCase["body"]), "body for ${testCase["name"]}")
    }
}

private fun rpcResponses() {
    covers("rpc_responses")

    val document = fixture("rpc.json")

    for (entry in document["responseOk"] as List<*>) {
        val testCase = entry as Map<*, *>
        val response = testCase["response"] as Map<*, *>
        val value = Client.parseRpcResponse(response, 200)

        check(canonical(Wire.encode(value)) == canonical(response["result"]), "result for ${testCase["name"]}")
    }

    for (entry in document["responseError"] as List<*>) {
        val testCase = entry as Map<*, *>
        val response = testCase["response"] as Map<*, *>

        try {
            Client.parseRpcResponse(response, 400)
            check(false, "expected an ApiException for ${testCase["name"]}")
        } catch (error: ApiException) {
            check(error.code == testCase["code"], "code for ${testCase["name"]}")
            check(error.message == testCase["message"], "message for ${testCase["name"]}")

            // Undecodable `data` is dropped, never the codec's exception.
            if (testCase["dataDropped"] == true) check(error.data == null, "data dropped for ${testCase["name"]}")

            expectErrorDetail(testCase, error.data, error.hint, error.why, error.docsUrl, testCase["name"])
        }
    }
}

/** The advice an error carries beside its code: each given field equals, and `noDetail` asserts all absent. */
private fun expectErrorDetail(expect: Map<*, *>, data: WireValue?, hint: String?, why: String?, docsUrl: String?, name: Any?) {
    if (expect["noDetail"] == true) {
        check(data == null && hint == null && why == null && docsUrl == null, "malformed detail is absent for $name")
    }

    for ((key, got) in listOf("hint" to hint, "why" to why, "docsUrl" to docsUrl)) {
        (expect[key] as? String)?.let { check(got == it, "$key for $name") }
    }

    if (expect.containsKey("dataWire")) {
        check(data != null && canonical(Wire.encode(data)) == canonical(expect["dataWire"]), "data for $name")
    }
}

private fun non2xxWithoutEnvelopeThrows() {
    covers("non_2xx_without_error_envelope_fails")

    // protocol/README.md §4.2. Without the status check this returned null and
    // threw nothing — the caller believes its mutation committed. The fixture's
    // non-object `error` slots are the other half: a slot holding a string, a
    // null or an array is not an envelope either, and a port reading one without
    // a type check throws its LANGUAGE's exception rather than ApiException,
    // escaping every handler the caller wrote.
    for (entry in fixture("rpc.json")["responseTransportError"] as List<*>) {
        val testCase = entry as Map<*, *>
        val response = testCase["response"] as Map<*, *>
        val status = (testCase["status"] as Number).toInt()

        try {
            Client.parseRpcResponse(response, status)
            check(false, "expected an ApiException for ${testCase["name"]}")
        } catch (error: ApiException) {
            check(error.code == testCase["code"], "code for ${testCase["name"]}")
            // Nothing reached the shard, so a queued write must be replayed
            // rather than dropped — the batch path already says so.
            check(error.transient, "transient for ${testCase["name"]}")
        }
    }
}

private fun clientFrameBuilders() {
    covers("client_frame_builders")

    val frames = fixture("ws-frames.json")["clientFrames"] as Map<*, *>
    val args = WireValue.Obj(listOf("channel" to WireValue.Text("general")))

    check(canonical(Client.buildConnectFrame("client-test")) == canonical(frames["connect"]), "connect")
    check(
        canonical(Client.buildConnectFrame("client-test", mapOf("roomId" to "general"))) ==
            canonical(frames["connect-with-context"]),
        "connect-with-context",
    )
    check(
        canonical(Client.buildSubscribeFrame("sub_1", "messages:list", args)) == canonical(frames["subscribe-cold"]),
        "subscribe-cold",
    )
    check(
        canonical(Client.buildSubscribeFrame("sub_1", "messages:list", args, null, 12.0, "e1")) ==
            canonical(frames["subscribe-resume"]),
        "subscribe-resume",
    )
    check(canonical(Client.buildUnsubscribeFrame("sub_1")) == canonical(frames["unsubscribe"]), "unsubscribe")
}

/**
 * A row-change `delta` merges into the subscription's server base instead of reaching the
 * caller as the value; the golden cases seed a base with a `data` frame first.
 */
private fun rowDeltaFramesMergeIntoTheBase() {
    covers("row_delta_frames_merge_into_the_base")

    val cases = fixture("ws-frames.json")["pageDeltaFrames"] as List<*>

    check(cases.size == 9, "pageDeltaFrames must carry 9 cases, got ${cases.size}")

    for (entry in cases) {
        val testCase = entry as Map<*, *>
        val name = testCase["name"]
        val frame = testCase["frame"] as Map<*, *>
        val client = Client("https://app.example")
        val seen = mutableListOf<WireValue>()

        client.attachSocket { }
        client.subscribe("messages:list", null, { seen.add(it) })
        client.handleFrame(Json.write(mapOf("id" to frame["id"], "type" to "data", "data" to testCase["baseWire"])))
        seen.clear()

        val kind = client.handleFrame(Json.write(frame))
        val expect = testCase["expect"] as Map<*, *>

        check(kind == expect["kind"], "kind for $name")
        check(seen.size == 1, "onData should fire once for $name")
        check(canonical(Wire.encode(seen[0])) == canonical(expect["valueWire"]), "value for $name")
    }

    // A delta that cannot merge (a row without _id) keeps the previous value; with no base
    // the row change cannot merge into nothing, so it is held too.
    val client = Client("https://app.example")
    val seen = mutableListOf<WireValue>()
    val change = mapOf("key" to "m1", "op" to "update", "row" to mapOf("text" to "x"), "table" to "messages")

    client.attachSocket { }
    client.subscribe("messages:list", null, { seen.add(it) })
    client.handleFrame(Json.write(mapOf("id" to "sub_1", "type" to "delta", "delta" to change)))
    check(seen.isEmpty(), "a delta with no base is held, not published")

    seen.clear()
    client.handleFrame(Json.write(mapOf("id" to "sub_1", "type" to "data", "data" to listOf(mapOf("text" to "no id")))))
    seen.clear()
    client.handleFrame(Json.write(mapOf("id" to "sub_1", "type" to "delta", "delta" to change)))
    check(seen.none { canonical(Wire.encode(it)) == canonical(change) }, "an unmergeable row change must not reach the caller")
}

/**
 * Drives one fixture case's `steps` against a subscribed client. A step is a frame with the number
 * of values it publishes, a `resume` checked against the resend query, or both kinds mixed.
 *
 * A step's `errors` is the exact list of subscription error codes that frame raises; a step without
 * it asserts nothing about errors, because the fixture only states the notice where it matters.
 */
private fun runDeltaSteps(name: Any?, client: Client, steps: List<*>, seen: MutableList<WireValue>, errors: MutableList<String?>) {
    for ((index, stepEntry) in steps.withIndex()) {
        val step = stepEntry as Map<*, *>
        val label = "$name step ${index + 1}"
        val resume = step["resume"] as? Map<*, *>

        if (resume != null) {
            val resent = mutableListOf<Map<String, Any?>>()

            client.attachSocket { resent.add(it) }
            client.resendSubscriptions()

            val query = resent.first { it["type"] == "subscribe" }["query"] as Map<*, *>

            check(number(query["sinceSeq"]) == number(resume["sinceSeq"]), "$label: sinceSeq ${query["sinceSeq"]}")
            check(query["sinceEpoch"] == resume["sinceEpoch"], "$label: sinceEpoch ${query["sinceEpoch"]}")

            continue
        }

        seen.clear()
        errors.clear()
        client.handleFrame(Json.write(step["frame"]))
        check(seen.size == number(step["publishes"])?.toInt(), "$label: publishes ${seen.size}")

        if (step.containsKey("errors")) {
            check(errors == step["errors"], "$label: error codes $errors")
        }

        if (step.containsKey("valueWire")) {
            check(canonical(Wire.encode(seen[0])) == canonical(step["valueWire"]), "$label: valueWire")
        }
    }
}

/** Subscribes `messages:list` on a fresh client and delivers the case's snapshot. */
private fun seededClient(seedFrame: Any?, identity: String? = null): Triple<Client, MutableList<WireValue>, MutableList<String?>> {
    val client = Client("https://app.example", identity = identity)
    val seen = mutableListOf<WireValue>()
    val errors = mutableListOf<String?>()

    client.attachSocket { }
    client.subscribe("messages:list", null, { seen.add(it) }, { errors.add(it.code) })
    client.handleFrame(Json.write(seedFrame))
    seen.clear()

    return Triple(client, seen, errors)
}

/** Runs every case under `ws-frames.json`'s [key]: a seed snapshot, then [runDeltaSteps]. */
private fun runDeltaCases(key: String, expected: Int) {
    val cases = fixture("ws-frames.json")[key] as List<*>

    check(cases.size == expected, "$key must carry $expected cases, got ${cases.size}")

    for (entry in cases) {
        val testCase = entry as Map<*, *>
        val (client, seen, errors) = seededClient(testCase["seedFrame"])

        runDeltaSteps(testCase["name"], client, testCase["steps"] as List<*>, seen, errors)
    }
}

/**
 * An unmergeable row change poisons the subscription: later deltas neither publish nor move the
 * resume cursor, and only a `data` frame or a resubscribe clears it.
 */
private fun unmergeableRowChangeFreezesTheCursor() {
    covers("unmergeable_row_change_freezes_the_cursor")
    runDeltaCases("pageDeltaPoisonCases", 3)
}

/**
 * A resend that fails to send leaves the subscription frozen: nothing replayed the dropped change,
 * so a later delta must not publish or move the resume cursor past it.
 */
private fun failedResendKeepsTheSubscriptionFrozen() {
    val poison = (fixture("ws-frames.json")["pageDeltaPoisonCases"] as List<*>)[0] as Map<*, *>
    val steps = poison["steps"] as List<*>
    val (client, seen, errors) = seededClient(poison["seedFrame"])

    client.handleFrame(Json.write((steps[0] as Map<*, *>)["frame"]))
    check(errors == listOf<String?>("delta_unmergeable"), "the unmergeable change must freeze, got $errors")

    var closed = false

    client.attachSocket { if (closed) throw IllegalStateException("socket closed") }
    closed = true

    var failed = false

    try {
        client.resendSubscriptions()
    } catch (expected: IllegalStateException) {
        failed = true
    }

    check(failed, "the failed send must surface")

    client.handleFrame(Json.write((steps[1] as Map<*, *>)["frame"]))
    check(seen.isEmpty(), "a delta after a failed resend must not publish, got ${seen.size}")

    val query = resent(client).first { it["type"] == "subscribe" }["query"] as Map<*, *>

    check(number(query["sinceSeq"]) == 5.0, "the cursor must stay at 5, sent ${query["sinceSeq"]}")
}

/** A run of `more: true` deltas is held and publishes once, on its last frame. */
private fun deltaRunsCommitOnTheirLastFrame() {
    runDeltaCases("pageDeltaRunCases", 5)
    runDeltaCases("undecodableDeltaRunCases", 2)
}

/** Attaching a socket over a live one voids every held run: the old socket's rest of it is not coming. */
private fun attachingASocketDiscardsHeldRuns() {
    val run = ((fixture("ws-frames.json")["pageDeltaRunCases"] as List<*>)[0] as Map<*, *>)
    val steps = run["steps"] as List<*>
    val (client, seen, _) = seededClient(run["seedFrame"])

    client.handleFrame(Json.write((steps[0] as Map<*, *>)["frame"]))
    client.handleFrame(Json.write((steps[1] as Map<*, *>)["frame"]))
    client.attachSocket { }
    client.handleFrame(Json.write((steps[2] as Map<*, *>)["frame"]))
    check(seen.size == 1, "the final frame publishes once, published ${seen.size}")
    check(canonical(Wire.encode(seen[0])) != canonical((steps[2] as Map<*, *>)["valueWire"]), "rows held before the attach must not be committed")
}

/**
 * A change of identity drops the previous session's cached base and its freeze with it: the
 * base was what that identity was shown, and a freeze guards a resume cursor that is gone.
 */
private fun identityChangeEvictsTheDeltaState() {
    val cases = fixture("ws-frames.json")["identityChangeEvictionCases"] as List<*>

    check(cases.size == 2, "identityChangeEvictionCases must carry 2 cases, got ${cases.size}")

    for (entry in cases) {
        val testCase = entry as Map<*, *>
        val name = testCase["name"]
        val change = testCase["identityChange"] as Map<*, *>
        val (client, seen, errors) = seededClient(testCase["seedFrame"], change["from"] as String?)

        testCase["freezeFrame"]?.let { freeze ->
            client.handleFrame(Json.write(freeze))
            check(errors == testCase["freezeErrors"], "$name: the freeze raises ${testCase["freezeErrors"]}, got $errors")
        }

        client.identity = change["to"] as String?
        runDeltaSteps(name, client, testCase["steps"] as List<*>, seen, errors)
    }
}

private fun serverFrameConsumer() {
    covers("server_frame_consumer")
    covers("complete_frame_cancels_without_dropping_the_subscription")

    var cancellations = 0

    for (entry in fixture("ws-frames.json")["serverFrames"] as List<*>) {
        val testCase = entry as Map<*, *>
        val client = Client("https://app.example")
        val sent = mutableListOf<Map<String, Any?>>()

        client.attachSocket { sent.add(it) }

        val seen = mutableListOf<WireValue>()
        val errors = mutableListOf<SubscriptionError>()

        client.subscribe(
            "messages:list",
            WireValue.Obj(listOf("channel" to WireValue.Text("general"))),
            { seen.add(it) },
            { errors.add(it) },
        )
        sent.clear()

        val kind = client.handleFrame(Json.write(testCase["frame"]))
        val expect = testCase["expect"] as Map<*, *>

        check(kind == expect["kind"], "kind for ${testCase["name"]}")

        if (expect.containsKey("valueWire")) {
            check(seen.size == 1, "onData should fire once for ${testCase["name"]}")
            check(canonical(Wire.encode(seen[0])) == canonical(expect["valueWire"]), "value for ${testCase["name"]}")
        }

        if (expect["kind"] == "error") {
            check(errors.size == 1, "onError should fire once")
            check(errors[0].code == expect["code"], "error code")
            expectErrorDetail(expect, errors[0].data, errors[0].hint, errors[0].why, errors[0].docsUrl, testCase["name"])
        }

        // Cancelled AND kept. Removing the entry takes it out of the map
        // `resendSubscriptions` walks, which froze the query across every future
        // reconnect with nothing reported.
        if (expect["resendsAfterReconnect"] == true) {
            cancellations++
            check(errors.size == 1, "a complete frame cancels once")
            check(errors[0].code == expect["code"], "cancellation code")
            check(errors[0].message == expect["message"], "cancellation message")
            client.resendSubscriptions()
            check(
                sent.filter { it["type"] == "subscribe" }.map { it["id"] } == listOf(expect["id"]),
                "the cancelled subscription is resent on reconnect",
            )
        }
    }

    // A conditional assertion that never runs is worse than none: without this,
    // renaming the fixture key would leave every suite green.
    check(cancellations == 1, "serverFrames must carry one cancelling case")
}

/**
 * The Sequence form of a live query: same subscription, same decode, same order
 * as the callback form.
 */
private fun subscriptionStreamYieldsFrameValuesInOrder() {
    covers("subscription_stream_yields_frame_values_in_order")

    val case = fixture("ws-frames.json")["watch"] as Map<*, *>
    val client = Client("https://app.example")

    client.attachSocket { }

    // Closed at the end rather than in a `use { }`: the frames are fed from this
    // same thread, so the loop has to be driven one `next()` at a time.
    val stream = client.watch("messages:list", WireValue.Obj(listOf("channel" to WireValue.Text("general"))))
    val events = stream.iterator()
    val seen = mutableListOf<WireValue>()

    for (frame in case["frames"] as List<*>) {
        client.handleFrame(Json.write(frame))

        val event = events.next()

        check(event.error == null, "a streamed event carries a value, not an error")
        seen.add(checkNotNull(event.value))
    }

    stream.close()

    check(canonical(Wire.encode(WireValue.Arr(seen))) == canonical(case["yielded"]), "the stream yields the frames' values, in order")
    check(!events.hasNext(), "and closing ends the loop rather than blocking it forever")
}

private fun shapeSubscribeFrame() {
    covers("shape_subscribe_frame")

    val shape = fixture("ws-frames.json")["shape"] as Map<*, *>
    val args = WireValue.Obj(listOf("room" to WireValue.Text("general")))

    check(
        canonical(Client.buildShapeSubscribeFrame("shape_1", "roomMessages", args)) ==
            canonical(shape["shape-subscribe-cold"]),
        "shape-subscribe-cold",
    )
}

/**
 * A reconnect re-subscribes the SHAPES as well as the queries.
 *
 * A resend that walks only the query registry leaves every shape view subscribed
 * to a socket that no longer exists — silently, and for the rest of the process's
 * life, because a shape only ever learns of new rows through a poke.
 */
private fun shapeSubscriptionsResendAfterReconnect() {
    covers("shape_subscriptions_resend_after_reconnect")

    val client = Client("https://app.example")
    val args = WireValue.Obj(listOf("room" to WireValue.Text("general")))

    client.attachSocket { }
    client.subscribe("messages:list", WireValue.Obj(listOf("channel" to WireValue.Text("general"))), { })
    client.subscribeShape("roomMessages", args, { })

    // The cursors a resume carries are written by the frame handler, so they have
    // to exist before the resend is built.
    client.handleFrame(Json.write(mapOf("cursor" to 9, "data" to emptyList<Any?>(), "epoch" to "e1", "id" to "sub_1", "type" to "data")))
    client.handleFrame(Json.write(mapOf("epoch" to "e1", "pokeId" to "poke-1", "type" to "pokeStart")))
    client.handleFrame(Json.write(mapOf("pokeId" to "poke-1", "reset" to true, "rowsPatch" to emptyList<Any?>(), "shapeId" to "shape_1", "type" to "pokePart")))
    client.handleFrame(Json.write(mapOf("checkpoint" to 5, "epoch" to "e1", "pokeId" to "poke-1", "type" to "pokeEnd")))

    val resent = mutableListOf<Map<String, Any?>>()

    client.attachSocket { resent.add(it) }
    client.resendSubscriptions()
    check(resent.removeAt(0)["type"] == "connect", "connect opens the socket")

    check(resent.map { it["type"] } == listOf("subscribe", "shape_subscribe"), "both registries resend, queries first")
    check(((resent[0]["query"] as Map<*, *>)["sinceSeq"] as Number).toInt() == 9, "the query resumes from its tracked cursor")
    check(resent[1]["id"] == "shape_1", "the shape frame carries the registered id")

    val shape = resent[1]["shape"] as Map<*, *>

    // Name and args are only available because `subscribeShape` keeps them; a
    // registry holding the callbacks alone cannot build this frame at all.
    check(shape["name"] == "roomMessages", "and the shape's name")
    check(canonical(shape["args"]) == canonical(Wire.encode(args)), "and its args")
    check((resent[1]["sinceCheckpoint"] as Number).toInt() == 5, "resuming from the tracked checkpoint")
    check(resent[1]["sinceEpoch"] == "e1", "and the tracked epoch")
}

/**
 * A payload the codec refuses reaches the addressed subscription's error
 * callback, and goes no further.
 *
 * Thrown out of [Client.handleFrame] it ends the caller's read loop, taking every
 * OTHER subscription on the client down with it — one malformed row on one query
 * silences the whole client.
 */
private fun refusedPayloadStaysOnItsOwnSubscription() {
    val errors = mutableListOf<SubscriptionError>()
    val second = mutableListOf<WireValue>()
    val client = Client("https://app.example")

    client.attachSocket { }
    client.subscribe("messages:list", null, { }, { errors.add(it) })
    client.subscribe("messages:other", null, { second.add(it) })

    val kind = client.handleFrame("{\"data\":[\"${Wire.TAG}\",\"bigint\",\"not-a-number\"],\"id\":\"sub_1\",\"type\":\"data\"}")

    check(kind == "error", "the refused frame is reported as an error rather than thrown")
    check(errors.map { it.code } == listOf("INVALID_FRAME"), "the addressed subscription's error callback fires")

    client.handleFrame("{\"data\":[1],\"id\":\"sub_2\",\"type\":\"data\"}")

    check(second.size == 1, "and a later good frame on another subscription still delivers")
}

/** The three frames a `generatedPoke` step stands for. */
private fun expandGeneratedPoke(poke: Map<*, *>): List<Any?> {
    val rowsPatch = mutableListOf<Any?>()

    for (entry in poke["ops"] as List<*>) {
        val ops = entry as Map<*, *>
        val step = (ops["step"] as Number?)?.toInt() ?: 1

        for (index in (ops["from"] as Number).toInt()..(ops["to"] as Number).toInt() step step) {
            val key = "m$index"
            val patch = linkedMapOf<String, Any?>("key" to key, "op" to ops["op"], "table" to "messages")

            if (ops["op"] != "delete") {
                val value = linkedMapOf<String, Any?>("_id" to key, "n" to index.toDouble())

                if (ops.containsKey("text")) value["text"] = ops["text"]

                patch["value"] = value
            }

            rowsPatch.add(patch)
        }
    }

    val start = linkedMapOf<String, Any?>("type" to "pokeStart", "pokeId" to poke["pokeId"])
    val part = linkedMapOf<String, Any?>(
        "type" to "pokePart",
        "pokeId" to poke["pokeId"],
        "shapeId" to poke["shapeId"],
        "rowsPatch" to rowsPatch,
    )
    val end = linkedMapOf<String, Any?>("type" to "pokeEnd", "pokeId" to poke["pokeId"])

    if (poke.containsKey("epoch")) {
        start["epoch"] = poke["epoch"]
        end["epoch"] = poke["epoch"]
    }

    if (poke["reset"] == true) part["reset"] = true

    if (poke.containsKey("checkpoint")) end["checkpoint"] = poke["checkpoint"]

    return listOf(start, part, end)
}

private fun replayEvent(id: String?, key: String, payload: Any?): Map<String, Any?> = linkedMapOf("id" to id, key to payload)

private fun replayRowId(row: WireValue): String {
    val field = (row as WireValue.Obj).fields.first { it.first == "_id" }

    return (field.second as WireValue.Text).value
}

private fun lastSentId(sent: List<Map<String, Any?>>, type: String): String =
    checkNotNull(sent.lastOrNull { it["type"] == type }) { "no $type frame was sent" }["id"] as String

/** Drives one `frame-replay.json` case through a fresh client and returns what it did. */
private fun replayCase(replay: Map<*, *>, testCase: Map<*, *>): Map<String, Any?> {
    val frameTypes = replay["subscriptionFrameTypes"] as List<*>
    val sent = mutableListOf<Map<String, Any?>>()
    val events = mutableListOf<Any?>()
    val handles = mutableMapOf<String, () -> Unit>()
    val byId = testCase["compareRowsBy"] == "_id"
    val client = Client("https://app.example", clientId = "client-test")

    client.attachSocket { sent.add(it) }

    for (entry in testCase["steps"] as List<*>) {
        val step = entry as Map<*, *>
        var id: String? = null

        when {
            step.containsKey("subscribe") -> {
                val spec = step["subscribe"] as Map<*, *>
                val handle = client.subscribe(
                    spec["functionPath"] as String,
                    Wire.decode(spec["args"]),
                    { events.add(replayEvent(id, "value", Wire.encode(it))) },
                    { events.add(replayEvent(id, "error", it.code)) },
                )

                id = lastSentId(sent, "subscribe")
                handles[id] = handle
            }
            step.containsKey("subscribeShape") -> {
                val spec = step["subscribeShape"] as Map<*, *>
                val handle = client.subscribeShape(
                    spec["name"] as String,
                    Wire.decode(spec["args"]),
                    { rows ->
                        val shown: Any? = if (byId) {
                            rows.map { row -> replayRowId(row) }
                        } else {
                            Wire.encode(WireValue.Arr(rows))
                        }

                        events.add(replayEvent(id, "rows", shown))
                    },
                    { events.add(replayEvent(id, "error", it.code)) },
                )

                id = lastSentId(sent, "shape_subscribe")
                handles[id] = handle
            }
            step.containsKey("unsubscribe") -> checkNotNull(handles[step["unsubscribe"] as String]).invoke()
            step.containsKey("unsubscribeShape") -> checkNotNull(handles[step["unsubscribeShape"] as String]).invoke()
            step.containsKey("frame") -> client.handleFrame(Json.write(step["frame"]))
            step.containsKey("generatedPoke") ->
                for (frame in expandGeneratedPoke(step["generatedPoke"] as Map<*, *>)) client.handleFrame(Json.write(frame))
            step.containsKey("elapse") ->
                client.retryDueSubscriptions(System.nanoTime() + ((step["elapse"] as Number).toDouble() * 1_000_000L).toLong())
            step["reconnect"] == true -> {
                client.detachSocket()
                client.attachSocket { sent.add(it) }
                client.resendSubscriptions()
            }
            else -> throw AssertionError("unknown replay step $step")
        }
    }

    client.close()

    return linkedMapOf("events" to events, "sent" to sent.filter { frameTypes.contains(it["type"]) })
}

/**
 * Replays every case of `frame-replay.json` and compares the callbacks and subscription frames with
 * what the reference client did, so an ordering or dedupe rule a hand-written case does not name
 * cannot drift.
 */
private fun frameReplayMatchesReference() {
    covers("frame_replay_matches_reference")

    val replay = fixture("frame-replay.json")
    val cases = replay["cases"] as List<*>

    check(cases.isNotEmpty(), "frame-replay.json must carry cases")

    for (entry in cases) {
        val testCase = entry as Map<*, *>
        val observed = canonical(replayCase(replay, testCase))
        val expected = canonical(testCase["expect"])

        check(observed == expected, "frame replay diverges from the reference in case ${testCase["name"]}\n observed: $observed\n expected: $expected")
    }
}

private fun pokeSequenceMaterialisesRows() {
    covers("poke_sequence_materialises_rows")

    val shape = fixture("ws-frames.json")["shape"] as Map<*, *>
    val client = Client("https://app.example")

    client.attachSocket { }

    val delivered = mutableListOf<List<WireValue>>()

    client.subscribeShape("roomMessages", WireValue.Obj(listOf("room" to WireValue.Text("general"))), { delivered.add(it) })

    for (frame in shape["pokeSequence"] as List<*>) {
        client.handleFrame(Json.write(frame))
    }

    check(delivered.size == 1, "a poke applies atomically at pokeEnd")
    check(
        canonical(Wire.encode(WireValue.Arr(delivered.last()))) == canonical(shape["expectedRows"]),
        "materialised rows",
    )
}

private fun pokePartsDoNotApplyBeforePokeEnd() {
    covers("poke_parts_do_not_apply_before_poke_end")

    val shape = fixture("ws-frames.json")["shape"] as Map<*, *>
    val client = Client("https://app.example")

    client.attachSocket { }

    var fired = 0

    client.subscribeShape("roomMessages", null, { fired++ })

    val sequence = shape["pokeSequence"] as List<*>

    for (index in 0 until sequence.size - 1) {
        client.handleFrame(Json.write(sequence[index]))
    }

    check(fired == 0, "the view would be torn if parts applied before pokeEnd")
}

/**
 * A view keeps insertion order across deletes: survivors stay put, an absent key's delete is a no-op,
 * and a key deleted then set again in one poke moves to the end.
 */
private fun shapeDeletesKeepSurvivorOrder() {
    val client = Client("https://app.example")

    client.attachSocket { }

    val delivered = mutableListOf<List<WireValue>>()

    client.subscribeShape("s", null, { delivered.add(it) })

    fun poke(pokeId: String, checkpoint: Int, vararg operations: String) {
        val patch = operations.map { operation ->
            val (op, key) = operation.split(":", limit = 2)

            if (op == "upsert") mapOf("op" to op, "key" to key, "value" to mapOf("_id" to key)) else mapOf("op" to op, "key" to key)
        }

        client.handleFrame(Json.write(mapOf("type" to "pokeStart", "pokeId" to pokeId)))
        client.handleFrame(Json.write(mapOf("type" to "pokePart", "pokeId" to pokeId, "shapeId" to "shape_1", "rowsPatch" to patch)))
        client.handleFrame(Json.write(mapOf("type" to "pokeEnd", "pokeId" to pokeId, "checkpoint" to checkpoint)))
    }

    fun ids() = delivered.last().map { row -> ((row as WireValue.Obj).fields.first { it.first == "_id" }.second as WireValue.Text).value }

    poke("p1", 1, "upsert:a", "upsert:b", "upsert:c", "upsert:d")
    check(ids() == listOf("a", "b", "c", "d"), "seed order")

    poke("p2", 2, "delete:b", "delete:zzz", "delete:d")
    check(ids() == listOf("a", "c"), "survivors keep their order after deletes")

    poke("p3", 3, "delete:a", "upsert:c", "upsert:a", "upsert:e")
    check(ids() == listOf("c", "a", "e"), "a key deleted and set again in one poke moves to the end")
}

/**
 * A `reset` part carries the shape's COMPLETE membership, so the view has to be
 * dropped before the ops are applied.
 *
 * A manifest case, asserted by every port against the shared fixture's
 * `resetPokeSequence`.
 * It starts from the cold-seed state on purpose: a re-seed is inserts-only, so
 * `m1` leaves the shape with no delete op behind it, and a client that merges
 * renders it for the rest of its life.
 */

private fun resetPokeReplacesShapeMembership() {
    covers("shape_reset_poke_replaces_membership")

    val shape = fixture("ws-frames.json")["shape"] as Map<*, *>
    val client = Client("https://app.example")

    client.attachSocket { }

    val delivered = mutableListOf<List<WireValue>>()

    client.subscribeShape("roomMessages", WireValue.Obj(listOf("room" to WireValue.Text("general"))), { delivered.add(it) })

    for (frame in shape["pokeSequence"] as List<*>) {
        client.handleFrame(Json.write(frame))
    }

    check(
        canonical(Wire.encode(WireValue.Arr(delivered.last()))) == canonical(shape["expectedRows"]),
        "the cold seed lands before the re-seed",
    )

    for (frame in shape["resetPokeSequence"] as List<*>) {
        client.handleFrame(Json.write(frame))
    }

    check(
        canonical(Wire.encode(WireValue.Arr(delivered.last()))) == canonical(shape["resetExpectedRows"]),
        "a reset poke replaces the shape's membership rather than merging into it",
    )
}

/**
 * A buffer is only released at its `pokeEnd`. A socket that drops mid-poke never
 * sends one, so its buffer would be retained for the life of the client — one
 * leak per reconnect, and unbounded against a peer that opens pokes it never
 * closes.
 *
 * Asserted black-box: an evicted poke behaves exactly like one that was never
 * opened, which is the only form of this assertion all eight ports can share.
 */
private fun pendingPokeBuffersAreBounded() {
    covers("pending_poke_buffers_are_bounded")

    val client = Client("https://app.example")

    client.attachSocket { }

    val delivered = mutableListOf<List<WireValue>>()

    client.subscribeShape("roomMessages", WireValue.Obj(listOf("room" to WireValue.Text("general"))), { delivered.add(it) })

    // A poke opened, part-filled, then abandoned when the socket dropped.
    client.handleFrame("{\"type\":\"pokeStart\",\"pokeId\":\"stale\"}")
    client.handleFrame(
        "{\"type\":\"pokePart\",\"pokeId\":\"stale\",\"shapeId\":\"shape_1\"," +
            "\"rowsPatch\":[{\"op\":\"insert\",\"key\":\"ghost\",\"value\":\"ghost-row\"}]}",
    )

    for (index in 0 until MAX_PENDING_POKES) {
        client.handleFrame("{\"type\":\"pokeStart\",\"pokeId\":\"filler-" + index + "\"}")
    }

    // The abandoned buffer is gone, so its late pokeEnd is a no-op.
    client.handleFrame("{\"type\":\"pokeEnd\",\"pokeId\":\"stale\"}")

    check(delivered.isEmpty(), "the ghost row of an evicted poke must never reach the view")

    // ...and eviction is oldest-first, not a blanket drop: a live poke still applies.
    val newest = "filler-" + (MAX_PENDING_POKES - 1)

    client.handleFrame(
        "{\"type\":\"pokePart\",\"pokeId\":\"" + newest + "\",\"shapeId\":\"shape_1\"," +
            "\"rowsPatch\":[{\"op\":\"insert\",\"key\":\"m1\",\"value\":\"kept\"}]}",
    )
    client.handleFrame("{\"type\":\"pokeEnd\",\"pokeId\":\"" + newest + "\"}")

    check(delivered.size == 1, "the newest buffer must survive and apply")
    check(delivered[0] == listOf(WireValue.Text("kept")), "the surviving poke applies its rows")
}

/**
 * The topology every real consumer has: a socket read loop on one thread,
 * application code subscribing on another.
 *
 * The assertion is on the COUNT, not on the absence of a crash: an
 * unsynchronised `nextId++` hands two threads the same id, the second put
 * replaces the first, and the client silently forgets a live subscription. A
 * resend then emits fewer frames than there are subscribers — deterministic,
 * unlike waiting for a LinkedHashMap to corrupt.
 */
private fun concurrentSubscribeAndHandleFrame() {
    val threads = 4
    val perThread = 250
    val client = Client("https://app.example")

    val workers = (0 until threads).map {
        Thread { repeat(perThread) { client.subscribe("messages:list", null, {}) } }
    }

    val reader = Thread {
        repeat(threads * perThread) { call ->
            client.handleFrame("""{"type":"data","id":"sub_1","data":1,"cursor":$call}""")
        }
    }

    workers.forEach { it.start() }
    reader.start()
    workers.forEach { it.join() }
    reader.join()

    // Attached only now, counting subscribe frames alone. The resend is paced, so each re-sent
    // subscription is answered to let the next one out.
    val resent = mutableListOf<Any?>()

    client.attachSocket { if (it["type"] == "subscribe") resent.add(it["id"]) }
    client.resendSubscriptions()

    var answered = 0

    while (answered < resent.size) client.handleFrame("""{"id":"${resent[answered++]}","type":"ack"}""")

    check(resent.toSet().size == threads * perThread, "every concurrent subscribe survived with a distinct id")
}

/** A frame fixture delivered as the raw text a socket read loop hands [Client.handleFrame]. */
private fun deliver(client: Client, frames: Any?) {
    for (frame in frames as List<*>) client.handleFrame(Json.write(frame))
}

/** The frames [Client.resendSubscriptions] sends, captured through a fresh socket. */
private fun resent(client: Client): List<Map<String, Any?>> {
    val frames = mutableListOf<Map<String, Any?>>()

    client.attachSocket { frames.add(it) }
    client.resendSubscriptions()
    check(frames.removeAt(0)["type"] == "connect", "connect opens the socket")

    return frames
}

private fun number(value: Any?): Double? = (value as? Number)?.toDouble()

/**
 * A poke is applied whole or not at all, per shape: a row the codec refuses leaves
 * the view, its checkpoint and its epoch exactly as they were and reaches the
 * shape's error callback — while another shape in the same poke still applies.
 */
private fun shapePokeWithUndecodableRowIsRefusedWhole() {
    covers("shape_poke_with_undecodable_row_is_refused_whole")

    val shape = fixture("ws-frames.json")["shape"] as Map<*, *>
    val client = Client("https://app.example")
    val delivered = mutableListOf<List<WireValue>>()
    val errors = mutableListOf<SubscriptionError>()
    val other = mutableListOf<List<WireValue>>()

    client.attachSocket { }
    client.subscribeShape("roomMessages", WireValue.Obj(listOf("room" to WireValue.Text("general"))), { delivered.add(it) }, { errors.add(it) })
    client.subscribeShape("other", null, { other.add(it) })
    deliver(client, shape["pokeSequence"])

    check(delivered.size == 1, "the seed applies")

    // The fixture's sequence, plus a good part for a SECOND shape in the same poke.
    val sequence = (shape["undecodableRowPokeSequence"] as List<*>).toMutableList()
    val good = mapOf(
        "type" to "pokePart",
        "pokeId" to "p3",
        "shapeId" to "shape_2",
        "rowsPatch" to listOf(mapOf("op" to "insert", "key" to "k", "value" to "kept")),
    )

    sequence.add(sequence.size - 1, good)

    try {
        deliver(client, sequence)
    } catch (error: RuntimeException) {
        check(false, "a refused poke must not throw out of handleFrame: $error")
    }

    check(delivered.size == 1, "no rows callback fires for the refused shape")
    check(errors.map { it.code } == listOf(shape["undecodableRowErrorCode"]), "its error callback hears ${shape["undecodableRowErrorCode"]} once: $errors")
    check(other == listOf(listOf(WireValue.Text("kept"))), "the other shape in the same poke still applies")

    val frame = resent(client).first { it["id"] == "shape_1" }

    check(number(frame["sinceCheckpoint"]) == number(shape["undecodableRowResendCheckpoint"]), "the checkpoint does not advance: ${frame["sinceCheckpoint"]}")
    check(frame["sinceEpoch"] == "e1", "nor the epoch")

    // The view itself is untouched: an empty poke re-delivers it unchanged.
    deliver(
        client,
        listOf(
            mapOf("type" to "pokeStart", "pokeId" to "p-empty"),
            mapOf(
                "type" to "pokePart",
                "pokeId" to "p-empty",
                "shapeId" to "shape_1",
                "rowsPatch" to emptyList<Any?>(),
            ),
            mapOf("type" to "pokeEnd", "pokeId" to "p-empty"),
        ),
    )

    check(canonical(Wire.encode(WireValue.Arr(delivered.last()))) == canonical(shape["expectedRows"]), "the view is exactly the seed: ${delivered.last()}")

    // The server believes the refused poke landed, so the NEXT one is based on a
    // checkpoint this view never reached. It must re-seed, not splice.
    val sent = mutableListOf<Map<String, Any?>>()

    client.attachSocket { sent.add(it) }

    val before = delivered.size

    deliver(client, shape["gapPokeSequence"])

    check(delivered.size == before + 1, "the gap tells the rows callback once")
    check(canonical(Wire.encode(WireValue.Arr(delivered.last()))) == canonical(shape["gapExpectedRows"]), "that the view is empty: ${delivered.last()}")

    val cold = sent.filter { it["type"] == "shape_subscribe" && it["id"] == "shape_1" }

    check(cold.size == 1, "a shape_subscribe for shape_1 goes out right away: $sent")
    check(!cold[0].containsKey("sinceCheckpoint") && !cold[0].containsKey("sinceEpoch"), "and it is cold: ${cold[0]}")

    val later = resent(client).first { it["id"] == "shape_1" }

    check(!later.containsKey("sinceCheckpoint") && !later.containsKey("sinceEpoch"), "a later resend is cold too: $later")

    // The counterweight: a poke based on the checkpoint the view IS at applies.
    val contiguous = Client("https://app.example")
    val applied = mutableListOf<List<WireValue>>()
    val contiguousSent = mutableListOf<Map<String, Any?>>()

    contiguous.attachSocket { contiguousSent.add(it) }
    contiguous.subscribeShape("roomMessages", WireValue.Obj(listOf("room" to WireValue.Text("general"))), { applied.add(it) })
    deliver(contiguous, shape["pokeSequence"])
    contiguousSent.clear()
    deliver(contiguous, shape["contiguousPokeSequence"])

    check(
        canonical(Wire.encode(WireValue.Arr(applied.last()))) == canonical(shape["contiguousExpectedRows"]),
        "a contiguous poke applies: ${applied.last()}",
    )
    check(contiguousSent.isEmpty(), "without a re-seed: $contiguousSent")

    // A based poke on a view that has NO checkpoint yet is not a gap.
    val fresh = Client("https://app.example")
    val seeded = mutableListOf<List<WireValue>>()

    fresh.attachSocket { }
    fresh.subscribeShape("roomMessages", null, { seeded.add(it) })
    fresh.handleFrame("{\"type\":\"pokeStart\",\"pokeId\":\"b0\",\"baseCheckpoint\":0}")
    fresh.handleFrame(
        "{\"type\":\"pokePart\",\"pokeId\":\"b0\",\"shapeId\":\"shape_1\",\"rowsPatch\":[{\"op\":\"insert\",\"key\":\"a\",\"value\":1}]}",
    )
    fresh.handleFrame("{\"type\":\"pokeEnd\",\"pokeId\":\"b0\",\"checkpoint\":1}")

    check(seeded == listOf(listOf(WireValue.Num(1.0))), "a base on an unchecked view applies: $seeded")
}

/**
 * Frames shaped like nothing the server sends are ignored: none raises out of the
 * handler the read loop calls, and none touches a live subscription.
 */
private fun malformedFramesAreIgnoredWithoutRaising() {
    covers("malformed_frames_are_ignored_without_raising")

    val case = fixture("ws-frames.json")["malformedFrames"] as Map<*, *>
    val client = Client("https://app.example")
    val seen = mutableListOf<WireValue>()
    val errors = mutableListOf<SubscriptionError>()

    client.attachSocket { }
    client.subscribe("messages:list", WireValue.Obj(emptyList()), { seen.add(it) }, { errors.add(it) })
    client.handleFrame(Json.write(case["setupFrame"]))
    seen.clear()

    for (frame in case["frames"] as List<*>) {
        try {
            client.handleFrame(Json.write(frame))
        } catch (error: Throwable) {
            check(false, "handleFrame(${Json.write(frame)}) raised $error")
        }
    }

    check(seen.isEmpty() && errors.isEmpty(), "no frame reached sub_1: $seen $errors")

    val query = resent(client).first { it["id"] == "sub_1" }["query"] as Map<*, *>

    check(number(query["sinceSeq"]) == number(case["resendSinceSeq"]), "the resend still carries sinceSeq ${case["resendSinceSeq"]}: ${query["sinceSeq"]}")
    check(query["sinceEpoch"] == case["resendSinceEpoch"], "and sinceEpoch ${case["resendSinceEpoch"]}")
}

/**
 * A reply the call can read neither a result nor an envelope out of fails with the
 * SDK's own error, never the JSON parser's or a cast's.
 */
private fun rpcUnreadableSuccessBodyRaisesSdkError() {
    covers("rpc_unreadable_success_body_raises_sdk_error")

    for (entry in fixture("rpc.json")["unreadableSuccessBody"] as List<*>) {
        val case = entry as Map<*, *>
        val response = HttpResponse(count(case["status"]), case["rawBody"] as String)
        val client = Client("https://app.example", { _, _, _ -> response })

        for (verb in Verb.values()) {
            val raised = try {
                client.call(verb, "messages:list")
                null
            } catch (error: Throwable) {
                error
            }

            check(raised is ApiException && raised.code == case["code"], "${case["name"]} ($verb) raises ApiException ${case["code"]}, got $raised")
        }

        // On the offline replay the same reply is transport-shaped: re-queued.
        client.offlineQueue.enqueue(QueuedMutation("w-${case["name"]}", "messages:send", WireValue.Obj(emptyList())))

        check(client.flushOfflineQueue().requeued == listOf("w-${case["name"]}"), "${case["name"]}: a queued write is re-queued")
    }

    // `{}` stays the void result.
    check(Client("https://app.example", { _, _, _ -> HttpResponse(200, "{}") }).query("x:y") == WireValue.Null, "{} is a void result")
}

private fun count(value: Any?): Int = (value as Number).toInt()

/**
 * Under an identity a token change is a refresh, not a change of user: replacing,
 * clearing or re-setting the token evicts nothing.
 */
private fun tokenRefreshUnderAnIdentityEvictsNothing() {
    val case = fixture("ws-frames.json")["identityChange"] as Map<*, *>
    val shape = fixture("ws-frames.json")["shape"] as Map<*, *>

    for (after in listOf("token-b", null, "token-a")) {
        val label = "token-a -> $after (identity user-a)"
        val client = Client("https://app.example", authToken = "token-a", identity = "user-a")
        val rows = mutableListOf<List<WireValue>>()

        client.attachSocket { }
        client.subscribe("messages:list", WireValue.Obj(emptyList()), { })
        client.subscribeShape("roomMessages", WireValue.Obj(listOf("room" to WireValue.Text("general"))), { rows.add(it) })
        client.handleFrame(Json.write(case["queryFrame"]))
        deliver(client, shape["pokeSequence"])

        client.authToken = after

        val frames = resent(client)
        val query = frames.first { it["id"] == "sub_1" }["query"] as Map<*, *>
        val shapeFrame = frames.first { it["id"] == "shape_1" }

        check(query.containsKey("sinceSeq"), "$label: query resume cursor kept: $query")
        check(shapeFrame.containsKey("sinceCheckpoint"), "$label: shape checkpoint kept: $shapeFrame")
        check(rows.last().isNotEmpty(), "$label: shape rows kept")
    }
}

/** `close()` ends an open pull stream: the loop yields what was delivered, then returns. */
private fun subscriptionStreamEndsOnClose() {
    covers("subscription_stream_ends_on_close")

    val client = Client("https://app.example")

    client.attachSocket { }

    val stream = client.watch("messages:list")
    val yielded = java.util.Collections.synchronizedList(mutableListOf<WireValue?>())
    val consumer = Thread { for (event in stream) yielded.add(event.value) }

    consumer.isDaemon = true
    consumer.start()
    client.handleFrame("{\"type\":\"data\",\"id\":\"sub_1\",\"data\":1}")
    client.close()
    consumer.join(2000)

    check(!consumer.isAlive, "the stream ends within 2 s of close() instead of blocking forever")
    check(yielded == listOf(WireValue.Num(1.0)), "after yielding the delivered value: $yielded")
}

/**
 * A change FROM a set identity evicts the previous session's resume cursors and
 * shape views; a first set and a same-value set evict nothing.
 */
private fun identityChangeEvictsPreviousSession() {
    covers("identity_change_evicts_previous_session")

    val case = fixture("ws-frames.json")["identityChange"] as Map<*, *>
    val shape = fixture("ws-frames.json")["shape"] as Map<*, *>
    val retained = case["retained"] as Map<*, *>
    val evicted = case["evicted"] as Map<*, *>

    for (raw in case["transitions"] as List<*>) {
        val transition = raw as Map<*, *>
        val label = "${transition["from"]} -> ${transition["to"]}"
        val client = Client("https://app.example", identity = transition["from"] as String?)
        val rows = mutableListOf<List<WireValue>>()

        client.attachSocket { }
        client.subscribe("messages:list", WireValue.Obj(emptyList()), { })
        client.subscribeShape("roomMessages", WireValue.Obj(listOf("room" to WireValue.Text("general"))), { rows.add(it) })
        client.handleFrame(Json.write(case["queryFrame"]))
        deliver(client, shape["pokeSequence"])

        val before = rows.size

        client.identity = transition["to"] as String?

        val frames = resent(client)
        val query = frames.first { it["id"] == "sub_1" }["query"] as Map<*, *>
        val shapeFrame = frames.first { it["id"] == "shape_1" }

        if (transition["evicts"] == true) {
            check(!query.containsKey("sinceSeq") && !query.containsKey("sinceEpoch"), "$label: the query resubscribes cold: $query")
            check(!shapeFrame.containsKey("sinceCheckpoint") && !shapeFrame.containsKey("sinceEpoch"), "$label: and the shape: $shapeFrame")
            check(rows.size == before + 1, "$label: the shape callback is told")
            check(canonical(Wire.encode(WireValue.Arr(rows.last()))) == canonical(evicted["shapeCallbackRows"]), "$label: that its view is empty")
        } else {
            check(
                number(query["sinceSeq"]) == number(retained["sinceSeq"]) && query["sinceEpoch"] == retained["sinceEpoch"],
                "$label: the query keeps its cursor: $query",
            )
            check(number(shapeFrame["sinceCheckpoint"]) == number(retained["sinceCheckpoint"]), "$label: the shape keeps its checkpoint: $shapeFrame")
            check(rows.size == before && rows.last().size == count(retained["shapeRowCount"]), "$label: and its rows")
        }
    }
}

/** The bearer token never reaches a printed value. */
private fun authTokenRedactedWhenPrinted() {
    covers("auth_token_redacted_when_printed")

    val token = "lunora-secret-7f3a9c" // secret-scanner:allow -- test fixture
    val client = Client("https://app.example", authToken = token, identity = "user-a")
    val options = SubmitOptions("messages:send")

    for (rendered in listOf(client.toString(), "$client", String.format("%s", client), options.toString(), client.offlineQueue.toString())) {
        check(!rendered.contains(token), "the token leaked into $rendered")
    }
}

fun main() {
    wireCodecRoundTrip()
    undefinedIsDistinctFromNull()
    overLongBigIntRejected()
    malformedValuesRejected()
    depthCapEnforced()
    jsonParserFollowsTheGrammar()
    exactIntegerRangeEnforced()
    stableWireKeyFixtures()
    formatNumberMatchesEcmaScript()
    keyOrderMatchesUtf16()
    stringEscapingMatchesJsonStringify()
    emptyShardKeyIsOmitted()
    socketCredentialsStayOutOfTheUrl()
    connectFrameFirstAndCarriesSessionToken()
    wsUrlCarriesOnlyTheAdminTicket()
    attachSocketCarriesConnectionContext()
    closeCodesDriveTokenExpiry()
    whisperFramesJoinSendAndDeliver()
    whisperTopicsRejoinAfterReconnect()
    closedRoomRefusesSends()
    topicRefusalReachesOnlyThatTopicsOnError()
    topicRefusalReachesALaterListenerUntilTheTopicIsLeft()
    failedJoinTakesItsListenerWithIt()
    failedJoinLeavesTheTopicAReplacementRejoined()
    refusalReadBeforeAReattachReachesNobody()
    refusalDeliveredDuringTheJoinWriteIsKept()
    refusalDeliveredDuringTheJoinWriteRunsOnErrorWithTheLockReleased()
    refusalHeldAcrossAReattachReachesNobody()
    capRefusalHeldDuringAWriteSkipsListenersAddedAfterIt()
    onlyNotImplementedIsATopicVerdict()
    topicCapRefusalReachesEveryTopicUntilItIsLeft()
    throwingOnErrorDoesNotStopTheCapRefusalOrTheNextFrame()
    twoArgumentWhisperFormsTakeTheListenerPositionally()
    duplicateTokenExpiryRegistrationsUnregisterSeparately()
    failedWhisperUnsubscribeCanBeRetried()
    supersededAttachStopsWritingJoins()
    heldRefusalReachesNoMembershipJoinedAfterIt()
    refusalReachesNoRoomAnEarlierHandlerClosed()
    refusalHandlerCanCloseItsOwnRoom()
    closeOnAnotherThreadWaitsForACheckedRefusal()
    refusalsOnTwoThreadsClosingEachOthersRoomBothFinish()
    refusalCallbackCanWaitForAWorkerHandlingAnotherRefusal()
    refusalSkipsAListenerOnceANewSocketIsAttached()
    refusalQueuedDuringAFailedAttachIsNotReplayed()
    failedRejoinKeepsAReattachOfTheSameSender()
    roomClosedDuringAnEarlierRejoinIsNotRejoined()
    failedJoinRefusalReachesNoRetry()
    rpcRequestBodies()
    rpcResponses()
    non2xxWithoutEnvelopeThrows()
    clientFrameBuilders()
    serverFrameConsumer()
    rowDeltaFramesMergeIntoTheBase()
    unmergeableRowChangeFreezesTheCursor()
    failedResendKeepsTheSubscriptionFrozen()
    identityChangeEvictsTheDeltaState()
    deltaRunsCommitOnTheirLastFrame()
    attachingASocketDiscardsHeldRuns()
    subscriptionStreamYieldsFrameValuesInOrder()
    shapeSubscribeFrame()
    shapeSubscriptionsResendAfterReconnect()
    refusedPayloadStaysOnItsOwnSubscription()
    pokeSequenceMaterialisesRows()
    pokePartsDoNotApplyBeforePokeEnd()
    resetPokeReplacesShapeMembership()
    shapeDeletesKeepSurvivorOrder()
    pendingPokeBuffersAreBounded()
    concurrentSubscribeAndHandleFrame()
    shapePokeWithUndecodableRowIsRefusedWhole()
    frameReplayMatchesReference()
    malformedFramesAreIgnoredWithoutRaising()
    rpcUnreadableSuccessBodyRaisesSdkError()
    subscriptionStreamEndsOnClose()
    identityChangeEvictsPreviousSession()
    tokenRefreshUnderAnIdentityEvictsNothing()
    authTokenRedactedWhenPrinted()

    // The optimistic-layer and offline-queue cases, in their own file so this one
    // stays the wire-protocol suite it has always been.
    runOptimisticOfflineCases()

    // The subscription-retry cases (the live-query retry hint), in their own file for the same
    // reason.
    runSubscriptionRetryCases()

    // The re-subscribe pacing cases (a reconnect re-sends a window of query subscriptions at a
    // time), in their own file for the same reason.
    runResubscribePacingCases()

    // An identity switch blanks the displayed query value, in its own file for the same reason.
    runIdentityBlankCases()
    runIdentitySwitchRollbackCases()
    runIdentitySwitchDropsLayersCases()

    assertManifestCovered()

    println("OK — $checks assertions")
}
