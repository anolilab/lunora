package dev.lunora;

import static dev.lunora.ConformanceTest.check;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * An identity switch blanks what a query's subscriber displays: the previous identity's rows must
 * not stay on screen until the new identity's snapshot arrives.
 */
final class IdentityBlankTest {
    private IdentityBlankTest() {}

    static void run() {
        Client client = new Client("https://app.example", null);
        List<Object> seen = new ArrayList<>();

        client.attachSocket(frame -> {}, null);
        client.subscribe("f:q", new LinkedHashMap<String, Object>(), seen::add, null, null);
        client.handleFrame(
                Json.write(
                        Map.of(
                                "id",
                                "sub_1",
                                "type",
                                "data",
                                "data",
                                Map.of("n", 1.0),
                                "cursor",
                                3,
                                "epoch",
                                "e")));

        client.identity("u1");
        client.identity("u1");
        check(seen.size() == 1, "a first sign-in and a same identity publish nothing: " + seen);

        client.identity("u2");
        check(
                seen.size() == 2 && seen.get(1) == null,
                "a switch blanks the displayed value: " + seen);
    }
}
