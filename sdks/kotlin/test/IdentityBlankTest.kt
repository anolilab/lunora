package dev.lunora

/** An identity switch blanks what a query's subscriber displays: the previous identity's rows must not stay on screen until the new identity's snapshot arrives. */
internal fun runIdentityBlankCases() {
    val client = Client("https://app.example")
    val seen = mutableListOf<WireValue>()

    client.attachSocket { }
    client.subscribe("f:q", WireValue.Obj(emptyList()), { seen.add(it) })
    client.handleFrame("""{"cursor":3,"data":{"n":1},"epoch":"e","id":"sub_1","type":"data"}""")

    client.identity = "u1"
    client.identity = "u1"
    check(seen.size == 1, "a first sign-in and a same identity publish nothing: $seen")

    client.identity = "u2"
    check(seen.size == 2 && seen[1] == WireValue.Null, "a switch blanks the displayed value: $seen")
}

/** A layer rolled back after an identity switch re-folds onto the evicted base, so the base must be blank too. */
internal fun runIdentitySwitchRollbackCases() {
    val client = Client("https://app.example")
    val seen = mutableListOf<WireValue>()

    client.offlineQueue = OfflineQueue(queueBeforeFirstConnect = true)
    client.identity = "u1"
    client.subscribe("f:q", WireValue.Obj(emptyList()), { seen.add(it) })
    client.handleFrame("""{"cursor":3,"data":[{"_id":"x"}],"epoch":"e","id":"sub_1","type":"data"}""")

    val write = SubmitOptions("f:q", WireValue.Obj(emptyList()))

    write.optimistic = { current -> WireValue.Arr((current as? WireValue.Arr)?.items.orEmpty() + WireValue.Obj(listOf("_id" to WireValue.Text("opt")))) }
    check(client.submit(write).status == MutationStatus.QUEUED, "the write queues under the first identity")

    client.identity = "u2"
    client.flushOfflineQueue()

    check(seen.last() == WireValue.Null, "a rollback after an identity switch must not republish the previous identity's rows: ${seen.last()}")
}

/** A switch drops the previous identity's pending optimistic layers with its rows. */
internal fun runIdentitySwitchDropsLayersCases() {
    val client = Client("https://app.example")
    val seen = mutableListOf<WireValue>()

    client.offlineQueue = OfflineQueue(queueBeforeFirstConnect = true)
    client.identity = "u1"
    client.attachSocket { }
    client.subscribe("f:q", WireValue.Obj(emptyList()), { seen.add(it) })
    client.handleFrame("""{"cursor":3,"data":[{"_id":"x"}],"epoch":"e","id":"sub_1","type":"data"}""")
    client.detachSocket(1006, "")

    // A transform that ignores the current value and carries rows read under the first identity.
    val write = SubmitOptions("f:q", WireValue.Obj(emptyList()))

    write.optimistic = { WireValue.Arr(listOf(WireValue.Obj(listOf("_id" to WireValue.Text("x"))), WireValue.Obj(listOf("_id" to WireValue.Text("opt"))))) }
    check(client.submit(write).status == MutationStatus.QUEUED, "the write queues")

    client.identity = "u2"

    check(seen.last() == WireValue.Null, "a switch drops the pending layers: ${seen.last()}")
}
