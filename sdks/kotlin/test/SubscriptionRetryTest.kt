package dev.lunora

private const val SECOND_NANOS = 1_000_000_000L

private val retryQueryArgs = WireValue.Obj(listOf("channel" to WireValue.Text("general")))

/** A client with `sub_1` subscribed on an open socket, holding the golden seed frame and nothing else. */
private fun openRetrySubscribed(retry: Map<*, *>, sent: MutableList<Map<String, Any?>>, errors: MutableList<SubscriptionError>): Client {
    val client = Client("https://app.example", null)

    client.attachSocket { sent.add(it) }
    client.subscribe("messages:list", retryQueryArgs, null, { errors.add(it) })
    client.handleFrame(Json.write(retry["seedFrame"]))
    sent.clear()

    return client
}

/** Opens a fresh client, delivers the golden hint, and returns it with the retry pending. */
private fun hintedRetryClient(retry: Map<*, *>, sent: MutableList<Map<String, Any?>>): Client {
    val client = openRetrySubscribed(retry, sent, mutableListOf())

    client.handleFrame(Json.write(retry["hintFrame"]))

    check(client.nextSubscriptionRetryAtNanos() != null, "the golden hint must schedule a retry")

    return client
}

private fun hintSchedulesOneColdResubscribeAtTheHint(retry: Map<*, *>) {
    covers("subscription_retry_hint_resubscribes_once")

    val sent = mutableListOf<Map<String, Any?>>()
    val client = openRetrySubscribed(retry, sent, mutableListOf())

    val t0 = System.nanoTime()

    client.handleFrame(Json.write(retry["hintFrame"]))

    val t1 = System.nanoTime()
    val due = checkNotNull(client.nextSubscriptionRetryAtNanos()) { "the hint must schedule a retry" }

    check(
        due - (t0 + 5 * SECOND_NANOS) >= 0 && t1 + 5 * SECOND_NANOS - due >= 0,
        "the retry must be due retryAfterMs after the hint, not before or after",
    )
    check(
        client.retryDueSubscriptions(due - 1_000_000L) == 0 && sent.isEmpty(),
        "nothing may be sent before the retry is due",
    )
    check(client.retryDueSubscriptions(due) == 1, "the retry must send exactly one frame when due")
    check(
        sent.size == 1 && Key.stableStringify(sent[0]) == Key.stableStringify(retry["retryFrame"]),
        "the retry frame must be the cold subscribe golden, with no resume cursor",
    )
    check(client.retryDueSubscriptions(due + 60 * SECOND_NANOS) == 0, "a fired retry must not fire again")
    check(client.nextSubscriptionRetryAtNanos() == null, "no retry may remain pending once it has fired")
}

private fun hintLeavesErrorCallbackAsBefore(retry: Map<*, *>) {
    val errors = mutableListOf<SubscriptionError>()
    val client = openRetrySubscribed(retry, mutableListOf(), errors)

    client.handleFrame(Json.write(retry["hintFrame"]))

    check(errors.size == 1, "the error callback must still fire once for a hinted error")
    check(errors[0].code == "SUBSCRIPTION_REFRESH_FAILED", "the error callback must still receive the server's code")
}

private fun laterHintReplacesPendingRetry(retry: Map<*, *>) {
    val sent = mutableListOf<Map<String, Any?>>()
    val client = hintedRetryClient(retry, sent)

    val first = checkNotNull(client.nextSubscriptionRetryAtNanos())

    client.handleFrame(Json.write(retry["laterHintFrame"]))

    val second = checkNotNull(client.nextSubscriptionRetryAtNanos())

    check(second - first > 0, "a later hint must push the pending retry later")
    check(client.retryDueSubscriptions(first) == 0 && sent.isEmpty(), "the replaced retry must not fire at its old deadline")
    check(client.retryDueSubscriptions(second) == 1, "the replacing retry must fire at its new deadline")
}

private fun answeringFramesCancelRetry(retry: Map<*, *>) {
    for (entry in retry["cancelFrames"] as List<*>) {
        val cancel = entry as Map<*, *>
        val sent = mutableListOf<Map<String, Any?>>()
        val client = hintedRetryClient(retry, sent)

        client.handleFrame(Json.write(cancel["frame"]))

        check(client.nextSubscriptionRetryAtNanos() == null, "a ${cancel["name"]} frame must cancel the pending retry")
        check(
            client.retryDueSubscriptions(System.nanoTime() + 60 * SECOND_NANOS) == 0 && sent.isEmpty(),
            "a cancelled retry must never send, even far past its deadline",
        )
    }
}

private fun framesWithoutAValidHintScheduleNothing(retry: Map<*, *>) {
    for (entry in retry["noRetryFrames"] as List<*>) {
        val rejected = entry as Map<*, *>
        val client = openRetrySubscribed(retry, mutableListOf(), mutableListOf())

        client.handleFrame(Json.write(rejected["frame"]))

        check(client.nextSubscriptionRetryAtNanos() == null, "a ${rejected["name"]} error must schedule no retry")
    }
}

private fun unsubscribeSocketChangesAndCloseCancelRetry(retry: Map<*, *>) {
    val unsubscribing = Client("https://app.example", null)

    unsubscribing.attachSocket { }

    val unsubscribe = unsubscribing.subscribe("messages:list", retryQueryArgs, null, null)

    unsubscribing.handleFrame(Json.write(retry["seedFrame"]))
    unsubscribing.handleFrame(Json.write(retry["hintFrame"]))
    unsubscribe()

    check(unsubscribing.nextSubscriptionRetryAtNanos() == null, "an unsubscribe must cancel the pending retry")

    val detached = hintedRetryClient(retry, mutableListOf())

    detached.detachSocket()

    check(detached.nextSubscriptionRetryAtNanos() == null, "a socket detach must cancel the pending retry")

    val reattached = hintedRetryClient(retry, mutableListOf())

    reattached.attachSocket { }

    check(reattached.nextSubscriptionRetryAtNanos() == null, "a socket attach must cancel the pending retry")

    val closed = hintedRetryClient(retry, mutableListOf())

    closed.close()

    check(closed.nextSubscriptionRetryAtNanos() == null, "closing the client must cancel the pending retry")
}

private val limitedShapeArgs = WireValue.Obj(listOf("room" to WireValue.Text("general")))

/** An attached client holding `sub_1` or `shape_1`, nothing yet sent; a resumed shape has applied the shape poke sequence. */
private fun openRefusable(shape: Boolean, resume: Boolean, sent: MutableList<Map<String, Any?>>, errors: MutableList<SubscriptionError>): Client {
    val client = Client("https://app.example", null)

    client.attachSocket { sent.add(it) }

    if (!shape) {
        client.subscribe("messages:list", retryQueryArgs, null, { errors.add(it) })
    } else {
        client.subscribeShape("roomMessages", limitedShapeArgs, null, { errors.add(it) })

        if (resume) {
            val pokes = (fixture("ws-frames.json")["shape"] as Map<*, *>)["pokeSequence"] as List<*>

            for (frame in pokes) client.handleFrame(Json.write(frame))
        }
    }

    sent.clear()

    return client
}

private fun refusedSubscribeIsRetriedAtTheHint() {
    covers("subscribe_refused_for_rate_is_retried_at_the_hint")

    val golden = fixture("ws-frames.json")["rateLimitRetry"] as Map<*, *>
    val delay = (golden["retryAfterMs"] as Number).toLong() * 1_000_000L
    val attempts = (golden["maxAttempts"] as Number).toInt()
    val resets = golden["resetFrames"] as List<*>

    // One retry at the hint: cold for a query and a fresh shape, from the checkpoint for a resumed one.
    for ((shape, resume) in listOf(false to false, true to false, true to true)) {
        val sent = mutableListOf<Map<String, Any?>>()
        val errors = mutableListOf<SubscriptionError>()
        val client = openRefusable(shape, resume, sent, errors)
        val refusal = golden[if (shape) "shapeRefusalFrame" else "queryRefusalFrame"]
        val retryFrame = golden[
            if (!shape) {
                "queryRetryFrame"
            } else if (resume) {
                "shapeResumeRetryFrame"
            } else {
                "shapeColdRetryFrame"
            },
        ]
        val t0 = System.nanoTime()

        client.handleFrame(Json.write(refusal))

        val t1 = System.nanoTime()
        val due = checkNotNull(client.nextSubscriptionRetryAtNanos()) { "the refusal must schedule a retry" }

        check(errors.map { it.code } == listOf("TOO_MANY_FRAMES"), "the refusal still reaches the subscriber once")
        check(due - (t0 + delay) >= 0 && t1 + delay - due >= 0, "the deadline is the hint from now")
        check(client.retryDueSubscriptions(due - 1_000_000L) == 0 && sent.isEmpty(), "nothing is sent before the hint has elapsed")
        check(client.retryDueSubscriptions(due) == 1, "one frame at the hint")
        check(sent.size == 1 && Key.stableStringify(sent[0]) == Key.stableStringify(retryFrame), "the retry is the golden frame")
        check(client.retryDueSubscriptions(due + 60 * SECOND_NANOS) == 0, "the retry fires once")
        check(client.nextSubscriptionRetryAtNanos() == null, "nothing remains pending")
    }

    // Bounded: after maxAttempts re-sends the next refusal is reported and schedules nothing.
    for (shape in listOf(false, true)) {
        val sent = mutableListOf<Map<String, Any?>>()
        val errors = mutableListOf<SubscriptionError>()
        val client = openRefusable(shape, false, sent, errors)
        val refusal = Json.write(golden[if (shape) "shapeRefusalFrame" else "queryRefusalFrame"])

        repeat(attempts) {
            client.handleFrame(refusal)

            val due = checkNotNull(client.nextSubscriptionRetryAtNanos()) { "a refusal within the bound schedules a retry" }

            check(client.retryDueSubscriptions(due) == 1, "and it is sent")
        }

        check(sent.size == attempts, "maxAttempts re-sends")

        client.handleFrame(refusal)

        check(client.nextSubscriptionRetryAtNanos() == null, "past the bound nothing is scheduled")
        check(client.retryDueSubscriptions(System.nanoTime() + 3600 * SECOND_NANOS) == 0 && sent.size == attempts, "past the bound nothing is sent")
        check(errors.size == attempts + 1, "every refusal was reported")
    }

    // Only a rate-limit refusal is counted: a refresh-failure hint always schedules a retry.
    val hinted = openRefusable(false, false, mutableListOf(), mutableListOf())
    val hint = (fixture("ws-frames.json")["subscriptionRetry"] as Map<*, *>)["hintFrame"]

    repeat(attempts + 2) {
        hinted.handleFrame(Json.write(hint))

        check(hinted.nextSubscriptionRetryAtNanos() != null, "only a rate-limit refusal is counted")
    }

    // The app's own limiter's code on a refresh failure is a refresh-failure hint too: every one is reported
    // and its retry is never ended by the bound.
    for (shape in listOf(false, true)) {
        val sent = mutableListOf<Map<String, Any?>>()
        val errors = mutableListOf<SubscriptionError>()
        val client = openRefusable(shape, false, sent, errors)
        val appRefusal = Json.write(golden[if (shape) "shapeAppRefusalFrame" else "queryAppRefusalFrame"])

        repeat(attempts + 2) {
            client.handleFrame(appRefusal)

            val due = checkNotNull(client.nextSubscriptionRetryAtNanos()) { "the app's own limiter's hint is never ended by the bound" }

            check(client.retryDueSubscriptions(due) == 1, "and it is sent")
        }

        check(sent.size == attempts + 2, "every app-level refusal is re-sent")
        check(errors.all { it.code == "TOO_MANY_REQUESTS" } && errors.size == attempts + 2, "and reported")
    }

    // Its seed refused by the same limiter arrives with no hint: reported once, nothing scheduled.
    for (shape in listOf(false, true)) {
        val sent = mutableListOf<Map<String, Any?>>()
        val errors = mutableListOf<SubscriptionError>()
        val client = openRefusable(shape, false, sent, errors)

        client.handleFrame(Json.write(golden[if (shape) "shapeAppSeedRefusalFrame" else "queryAppSeedRefusalFrame"]))

        check(client.nextSubscriptionRetryAtNanos() == null, "a hint-less refusal schedules nothing")
        check(client.retryDueSubscriptions(System.nanoTime() + 3600 * SECOND_NANOS) == 0 && sent.isEmpty(), "nothing is re-sent")
        check(errors.map { it.code } == listOf("TOO_MANY_REQUESTS"), "reported once")
    }

    // An answer to the id restarts the count.
    for (entry in resets) {
        val reset = entry as Map<*, *>
        val shape = reset["kind"] == "shape"
        val sent = mutableListOf<Map<String, Any?>>()
        val client = openRefusable(shape, false, sent, mutableListOf())
        val refusal = Json.write(golden[if (shape) "shapeRefusalFrame" else "queryRefusalFrame"])

        // `delta`, `resume` and `settled` only apply to a subscription that holds a base.
        if (!shape) client.handleFrame(Json.write(golden["querySeedFrame"]))

        repeat(attempts) {
            client.handleFrame(refusal)
            client.retryDueSubscriptions(checkNotNull(client.nextSubscriptionRetryAtNanos()))
        }

        client.handleFrame(Json.write(reset["frame"]))
        sent.clear()

        repeat(attempts) {
            client.handleFrame(refusal)

            val due = checkNotNull(client.nextSubscriptionRetryAtNanos()) { "the count starts over after ${reset["name"]}" }

            client.retryDueSubscriptions(due)
        }

        check(sent.size == attempts, "a full bound of retries after the answer")
    }

    // A new socket owes its retries afresh, whether or not the old one was detached first.
    for (shape in listOf(false, true)) {
        for (detachFirst in listOf(true, false)) {
            val client = openRefusable(shape, false, mutableListOf(), mutableListOf())
            val refusal = Json.write(golden[if (shape) "shapeRefusalFrame" else "queryRefusalFrame"])

            repeat(attempts) {
                client.handleFrame(refusal)
                client.retryDueSubscriptions(checkNotNull(client.nextSubscriptionRetryAtNanos()))
            }

            client.handleFrame(refusal)
            check(client.nextSubscriptionRetryAtNanos() == null, "the bound is spent")

            if (detachFirst) client.detachSocket()

            client.attachSocket { }
            client.handleFrame(refusal)
            check(client.nextSubscriptionRetryAtNanos() != null, "a new socket owes its retries afresh")
        }
    }

    // Unsubscribing and detaching both cancel a pending shape retry.
    val sent = mutableListOf<Map<String, Any?>>()
    val client = Client("https://app.example", null)

    client.attachSocket { sent.add(it) }

    val unsubscribe = client.subscribeShape("roomMessages", limitedShapeArgs, null, null)

    client.handleFrame(Json.write(golden["shapeRefusalFrame"]))
    sent.clear()
    unsubscribe()

    check(client.nextSubscriptionRetryAtNanos() == null, "an unsubscribe cancels the retry")
    check(client.retryDueSubscriptions(System.nanoTime() + 3600 * SECOND_NANOS) == 0, "nothing is re-sent for an unsubscribed shape")
    check(sent.size == 1 && sent[0]["type"] == "shape_unsubscribe", "only the shape_unsubscribe was sent")

    client.subscribeShape("roomMessages", limitedShapeArgs, null, null)
    client.handleFrame(Json.write(mapOf("id" to "shape_2", "type" to "error", "error" to (golden["shapeRefusalFrame"] as Map<*, *>)["error"])))
    client.detachSocket()

    check(client.nextSubscriptionRetryAtNanos() == null, "a detach cancels the pending retry")
}

private fun hintIsClampedToMaxRetryAfter(retry: Map<*, *>) {
    val client = openRetrySubscribed(retry, mutableListOf(), mutableListOf())

    val t0 = System.nanoTime()

    client.handleFrame(
        Json.write(
            mapOf(
                "id" to "sub_1",
                "type" to "error",
                "error" to mapOf("code" to "SUBSCRIPTION_REFRESH_FAILED", "message" to "refresh failed", "retryAfterMs" to 3600000),
            ),
        ),
    )

    val t1 = System.nanoTime()
    val due = checkNotNull(client.nextSubscriptionRetryAtNanos()) { "a clamped hint must still schedule a retry" }

    check(
        due - (t0 + 60 * SECOND_NANOS) >= 0 && t1 + 60 * SECOND_NANOS - due >= 0,
        "a retry hint above the 60000ms cap must be clamped to exactly that cap",
    )
}

/** An attached client whose `sub_1` and `sub_2` each hold a pending retry, writing through [sender]. */
private fun twoHintedClient(sender: (Map<String, Any?>) -> Unit): Client {
    val client = Client("https://app.example", null)

    client.attachSocket(sender = sender)

    for (channel in listOf("a", "b")) {
        client.subscribe("messages:list", WireValue.Obj(listOf("channel" to WireValue.Text(channel))), null, null)
    }

    for (id in listOf("sub_1", "sub_2")) {
        val error = mapOf("code" to "SUBSCRIPTION_REFRESH_FAILED", "message" to "refresh failed", "retryAfterMs" to 5000)

        client.handleFrame(Json.write(mapOf("id" to id, "type" to "error", "error" to error)))
    }

    return client
}

private fun failedWriteKeepsUnsentRetriesDue() {
    // An IOException is checked in Java, but a Kotlin sender can still throw it.
    for (failure in listOf<() -> Exception>({ IllegalStateException("socket write failed") }, { java.io.IOException("socket write failed") })) {
        failedWriteKeepsUnsentRetriesDue(failure)
    }
}

private fun failedWriteKeepsUnsentRetriesDue(failure: () -> Exception) {
    var failing = false
    var subscribes = 0
    val client = twoHintedClient { frame ->
        if (frame["type"] == "subscribe") {
            if (failing) {
                failing = false
                throw failure()
            }
            subscribes++
        }
    }
    val later = System.nanoTime() + 10 * SECOND_NANOS

    subscribes = 0
    failing = true

    val threw = runCatching { client.retryDueSubscriptions(later) }.isFailure

    check(threw, "the sender's failure must reach the caller")
    check(client.retryDueSubscriptions(later) == 2, "both retries must stay due after a failed write")
    check(subscribes == 2, "both retries must be written once the socket accepts them")
}

private fun detachMidBatchStopsRetries() {
    var armed = false
    var subscribes = 0
    lateinit var client: Client

    client = twoHintedClient { frame ->
        if (armed && frame["type"] == "subscribe") {
            subscribes++
            client.detachSocket()
        }
    }
    armed = true

    val sent = client.retryDueSubscriptions(System.nanoTime() + 10 * SECOND_NANOS)

    check(sent == 1 && subscribes == 1, "a detached socket must take no more retries, sent=$sent subscribes=$subscribes")
}

private fun undecodableDeltaKeepsRetry(retry: Map<*, *>) {
    val client = hintedRetryClient(retry, mutableListOf())

    client.handleFrame(
        Json.write(mapOf("cursor" to 13, "delta" to listOf(Wire.TAG, "bigint", "not-a-number"), "id" to "sub_1", "type" to "delta")),
    )

    check(client.nextSubscriptionRetryAtNanos() != null, "a delta that was not applied answers nothing")
}

private fun settledThatCutsOffRunKeepsRetry(retry: Map<*, *>) {
    val client = openRetrySubscribed(retry, mutableListOf(), mutableListOf())

    client.handleFrame("""{"cursor":13,"data":[{"_id":"m1"}],"epoch":"e1","id":"sub_1","type":"data"}""")
    client.handleFrame(Json.write(retry["hintFrame"]))
    client.handleFrame(
        """{"delta":{"key":"m2","op":"insert","row":{"_id":"m2"},"table":"messages"},"id":"sub_1","more":true,"type":"delta"}""",
    )

    // The settled freezes the subscription, so the retry's snapshot is the only thing that recovers it.
    client.handleFrame("""{"cursor":14,"epoch":"e1","id":"sub_1","type":"settled"}""")
    check(client.nextSubscriptionRetryAtNanos() != null, "a settled that freezes the subscription must keep the retry")

    client.handleFrame("""{"cursor":14,"epoch":"e1","id":"sub_1","type":"resume"}""")
    check(client.nextSubscriptionRetryAtNanos() != null, "a resume a frozen subscription ignores must keep the retry")
}

/**
 * Subscription-retry cases: a subscription error's `retryAfterMs` schedules exactly one cold
 * re-subscribe, which the caller fires through [Client.retryDueSubscriptions]. Checked against the
 * `subscriptionRetry` golden in `protocol/fixtures/ws-frames.json`.
 */
private fun lateHintAfterDetachOrCloseSchedulesNothing(retry: Map<*, *>) {
    val detached = openRetrySubscribed(retry, mutableListOf(), mutableListOf())

    detached.detachSocket()
    detached.handleFrame(Json.write(retry["hintFrame"]))

    check(detached.nextSubscriptionRetryAtNanos() == null, "a hint arriving after detach must not arm a retry")

    val closed = openRetrySubscribed(retry, mutableListOf(), mutableListOf())

    closed.close()
    closed.handleFrame(Json.write(retry["hintFrame"]))

    check(closed.nextSubscriptionRetryAtNanos() == null, "a hint arriving after close must not arm a retry")
}

internal fun runSubscriptionRetryCases() {
    val retry = fixture("ws-frames.json")["subscriptionRetry"] as Map<*, *>

    hintSchedulesOneColdResubscribeAtTheHint(retry)
    hintLeavesErrorCallbackAsBefore(retry)
    laterHintReplacesPendingRetry(retry)
    answeringFramesCancelRetry(retry)
    framesWithoutAValidHintScheduleNothing(retry)
    unsubscribeSocketChangesAndCloseCancelRetry(retry)
    refusedSubscribeIsRetriedAtTheHint()
    hintIsClampedToMaxRetryAfter(retry)
    failedWriteKeepsUnsentRetriesDue()
    detachMidBatchStopsRetries()
    undecodableDeltaKeepsRetry(retry)
    settledThatCutsOffRunKeepsRetry(retry)
    lateHintAfterDetachOrCloseSchedulesNothing(retry)
}
