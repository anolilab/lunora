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
