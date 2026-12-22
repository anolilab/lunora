package dev.lunora;

import static dev.lunora.ConformanceTest.check;
import static dev.lunora.ConformanceTest.covers;
import static dev.lunora.ConformanceTest.fixture;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Subscription-retry cases: a subscription error's {@code retryAfterMs} schedules exactly one cold
 * re-subscribe, which the caller fires through {@code retryDueSubscriptions}. Checked against the
 * {@code subscriptionRetry} golden in {@code protocol/fixtures/ws-frames.json}.
 */
final class SubscriptionRetryTest {
    private static final long SECOND_NANOS = 1_000_000_000L;

    private SubscriptionRetryTest() {}

    static void run() throws IOException {
        Map<String, Object> retry = retryFixture();

        hintSchedulesOneColdResubscribeAtTheHint(retry);
        hintLeavesErrorCallbackAsBefore(retry);
        laterHintReplacesPendingRetry(retry);
        answeringFramesCancelRetry(retry);
        framesWithoutAValidHintScheduleNothing(retry);
        unsubscribeSocketChangesAndCloseCancelRetry(retry);
        refusedSubscribeIsRetriedAtTheHint();
        hintIsClampedToMaxRetryAfter(retry);
        unsubscribeThatOvertakesRetryIsFollowedByAnother(retry);
        failedSendKeepsUnsentRetriesDue(retry);
        settledThatCutsOffRunKeepsRetry(retry);
        lateHintAfterDetachOrCloseSchedulesNothing(retry);
    }

    private static void lateHintAfterDetachOrCloseSchedulesNothing(Map<String, Object> retry)
            throws IOException {
        Client detached = openSubscribed(retry, new ArrayList<>(), new ArrayList<>());

        detached.detachSocket(null, null);
        detached.handleFrame(Json.write(retry.get("hintFrame")));
        check(
                detached.nextSubscriptionRetryAtNanos() == null,
                "a hint arriving after detach must not arm a retry");

        Client closed = openSubscribed(retry, new ArrayList<>(), new ArrayList<>());

        closed.close();
        closed.handleFrame(Json.write(retry.get("hintFrame")));
        check(
                closed.nextSubscriptionRetryAtNanos() == null,
                "a hint arriving after close must not arm a retry");
    }

    private static void settledThatCutsOffRunKeepsRetry(Map<String, Object> retry)
            throws IOException {
        List<Map<String, Object>> sent = new ArrayList<>();
        Client client = openSubscribed(retry, sent, new ArrayList<>());

        client.handleFrame(
                "{\"cursor\":13,\"data\":[{\"_id\":\"m1\"}],\"epoch\":\"e1\",\"id\":\"sub_1\",\"type\":\"data\"}");
        client.handleFrame(Json.write(retry.get("hintFrame")));
        client.handleFrame(
                "{\"delta\":{\"key\":\"m2\",\"op\":\"insert\",\"row\":{\"_id\":\"m2\"},\"table\":\"messages\"},\"id\":\"sub_1\",\"more\":true,\"type\":\"delta\"}");

        // The settled freezes the subscription, so the retry's snapshot is the only thing that
        // recovers it.
        client.handleFrame(
                "{\"cursor\":14,\"epoch\":\"e1\",\"id\":\"sub_1\",\"type\":\"settled\"}");
        check(
                client.nextSubscriptionRetryAtNanos() != null,
                "a settled that freezes the subscription must keep the retry");

        client.handleFrame("{\"cursor\":14,\"epoch\":\"e1\",\"id\":\"sub_1\",\"type\":\"resume\"}");
        check(
                client.nextSubscriptionRetryAtNanos() != null,
                "a resume a frozen subscription ignores must keep the retry");
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> retryFixture() throws IOException {
        return (Map<String, Object>) fixture("ws-frames.json").get("subscriptionRetry");
    }

    /**
     * A client with {@code sub_1} subscribed on an open socket, holding the golden seed frame and
     * nothing else. The errors list records every error the subscription's callback sees.
     */
    private static Client openSubscribed(
            Map<String, Object> retry,
            List<Map<String, Object>> sent,
            List<Client.SubscriptionError> errors)
            throws IOException {
        Client client = new Client("https://app.example", null);

        client.attachSocket(sent::add, null);
        client.subscribe(
                "messages:list", Map.of("channel", "general"), value -> {}, errors::add, null);
        client.handleFrame(Json.write(retry.get("seedFrame")));
        sent.clear();

        return client;
    }

    /** Opens a fresh client, delivers the golden hint, and returns it with the retry pending. */
    private static Client hinted(Map<String, Object> retry, List<Map<String, Object>> sent)
            throws IOException {
        Client client = openSubscribed(retry, sent, new ArrayList<>());

        client.handleFrame(Json.write(retry.get("hintFrame")));

        check(
                client.nextSubscriptionRetryAtNanos() != null,
                "the golden hint must schedule a retry");

        return client;
    }

    @SuppressWarnings("unchecked")
    private static void hintSchedulesOneColdResubscribeAtTheHint(Map<String, Object> retry)
            throws IOException {
        covers("subscription_retry_hint_resubscribes_once");

        List<Map<String, Object>> sent = new ArrayList<>();
        Client client = openSubscribed(retry, sent, new ArrayList<>());

        long t0 = System.nanoTime();

        client.handleFrame(Json.write(retry.get("hintFrame")));

        long t1 = System.nanoTime();
        Long due = client.nextSubscriptionRetryAtNanos();

        check(due != null, "the hint must schedule a retry");
        check(
                due - (t0 + 5 * SECOND_NANOS) >= 0 && (t1 + 5 * SECOND_NANOS) - due >= 0,
                "the retry must be due retryAfterMs after the hint, not before or after");
        check(
                client.retryDueSubscriptions(due - 1_000_000L) == 0 && sent.isEmpty(),
                "nothing may be sent before the retry is due");
        check(
                client.retryDueSubscriptions(due) == 1,
                "the retry must send exactly one frame when due");
        check(
                sent.size() == 1
                        && Key.stableStringify(sent.get(0))
                                .equals(Key.stableStringify(retry.get("retryFrame"))),
                "the retry frame must be the cold subscribe golden, with no resume cursor");
        check(
                client.retryDueSubscriptions(due + 60 * SECOND_NANOS) == 0,
                "a fired retry must not fire again");
        check(
                client.nextSubscriptionRetryAtNanos() == null,
                "no retry may remain pending once it has fired");
    }

    private static void hintLeavesErrorCallbackAsBefore(Map<String, Object> retry)
            throws IOException {
        List<Map<String, Object>> sent = new ArrayList<>();
        List<Client.SubscriptionError> errors = new ArrayList<>();
        Client client = openSubscribed(retry, sent, errors);

        client.handleFrame(Json.write(retry.get("hintFrame")));

        check(errors.size() == 1, "the error callback must still fire once for a hinted error");
        check(
                "SUBSCRIPTION_REFRESH_FAILED".equals(errors.get(0).code()),
                "the error callback must still receive the server's code");
    }

    @SuppressWarnings("unchecked")
    private static void laterHintReplacesPendingRetry(Map<String, Object> retry)
            throws IOException {
        List<Map<String, Object>> sent = new ArrayList<>();
        Client client = hinted(retry, sent);

        long first = client.nextSubscriptionRetryAtNanos();

        client.handleFrame(Json.write(retry.get("laterHintFrame")));

        long second = client.nextSubscriptionRetryAtNanos();

        check(second - first > 0, "a later hint must push the pending retry later");
        check(
                client.retryDueSubscriptions(first) == 0 && sent.isEmpty(),
                "the replaced retry must not fire at its old deadline");
        check(
                client.retryDueSubscriptions(second) == 1,
                "the replacing retry must fire at its new deadline");
    }

    @SuppressWarnings("unchecked")
    private static void answeringFramesCancelRetry(Map<String, Object> retry) throws IOException {
        for (Object entry : (List<Object>) retry.get("cancelFrames")) {
            Map<String, Object> cancel = (Map<String, Object>) entry;
            List<Map<String, Object>> sent = new ArrayList<>();
            Client client = hinted(retry, sent);

            client.handleFrame(Json.write(cancel.get("frame")));

            check(
                    client.nextSubscriptionRetryAtNanos() == null,
                    "a " + cancel.get("name") + " frame must cancel the pending retry");
            check(
                    client.retryDueSubscriptions(System.nanoTime() + 60 * SECOND_NANOS) == 0
                            && sent.isEmpty(),
                    "a cancelled retry must never send, even far past its deadline");
        }
    }

    @SuppressWarnings("unchecked")
    private static void framesWithoutAValidHintScheduleNothing(Map<String, Object> retry)
            throws IOException {
        for (Object entry : (List<Object>) retry.get("noRetryFrames")) {
            Map<String, Object> rejected = (Map<String, Object>) entry;
            List<Map<String, Object>> sent = new ArrayList<>();
            Client client = openSubscribed(retry, sent, new ArrayList<>());

            client.handleFrame(Json.write(rejected.get("frame")));

            check(
                    client.nextSubscriptionRetryAtNanos() == null,
                    "a " + rejected.get("name") + " error must schedule no retry");
        }
    }

    private static void unsubscribeSocketChangesAndCloseCancelRetry(Map<String, Object> retry)
            throws IOException {
        List<Map<String, Object>> sent = new ArrayList<>();
        Client unsubscribing = new Client("https://app.example", null);

        unsubscribing.attachSocket(sent::add, null);

        Runnable unsubscribe =
                unsubscribing.subscribe(
                        "messages:list",
                        Map.of("channel", "general"),
                        value -> {},
                        error -> {},
                        null);

        unsubscribing.handleFrame(Json.write(retry.get("seedFrame")));
        unsubscribing.handleFrame(Json.write(retry.get("hintFrame")));
        unsubscribe.run();

        check(
                unsubscribing.nextSubscriptionRetryAtNanos() == null,
                "an unsubscribe must cancel the pending retry");

        Client detached = hinted(retry, new ArrayList<>());

        detached.detachSocket(null, null);

        check(
                detached.nextSubscriptionRetryAtNanos() == null,
                "a socket detach must cancel the pending retry");

        Client reattached = hinted(retry, new ArrayList<>());

        reattached.attachSocket(new ArrayList<Map<String, Object>>()::add, null);

        check(
                reattached.nextSubscriptionRetryAtNanos() == null,
                "a socket attach must cancel the pending retry");

        Client closed = hinted(retry, new ArrayList<>());

        closed.close();

        check(
                closed.nextSubscriptionRetryAtNanos() == null,
                "closing the client must cancel the pending retry");
    }

    private static void hintIsClampedToMaxRetryAfter(Map<String, Object> retry) throws IOException {
        List<Map<String, Object>> sent = new ArrayList<>();
        Client client = openSubscribed(retry, sent, new ArrayList<>());

        long t0 = System.nanoTime();

        client.handleFrame(
                Json.write(
                        Map.of(
                                "id",
                                "sub_1",
                                "type",
                                "error",
                                "error",
                                Map.of(
                                        "code",
                                        "SUBSCRIPTION_REFRESH_FAILED",
                                        "message",
                                        "refresh failed",
                                        "retryAfterMs",
                                        3600000))));

        long t1 = System.nanoTime();
        Long due = client.nextSubscriptionRetryAtNanos();

        check(due != null, "a clamped hint must still schedule a retry");
        check(
                due - (t0 + 60 * SECOND_NANOS) >= 0 && (t1 + 60 * SECOND_NANOS) - due >= 0,
                "a retry hint above the 60000ms cap must be clamped to exactly that cap");
    }

    /**
     * An unsubscribe on another thread can reach the socket between the retry's selection and its
     * write; the retry must then be followed by another unsubscribe.
     */
    private static void unsubscribeThatOvertakesRetryIsFollowedByAnother(Map<String, Object> retry)
            throws IOException {
        List<Map<String, Object>> sent = new ArrayList<>();
        Runnable[] unsubscribe = new Runnable[1];
        boolean[] armed = {false};
        Client client = new Client("https://app.example", null);

        client.attachSocket(
                frame -> {
                    if (armed[0] && "subscribe".equals(frame.get("type"))) {
                        armed[0] = false;
                        unsubscribe[0].run();
                    }
                    sent.add(frame);
                },
                null);
        Map<String, Object> args = Map.of("channel", "general");

        unsubscribe[0] = client.subscribe("messages:list", args, value -> {}, error -> {}, null);
        client.handleFrame(Json.write(retry.get("seedFrame")));
        client.handleFrame(Json.write(retry.get("hintFrame")));
        Long due = client.nextSubscriptionRetryAtNanos();
        sent.clear();
        armed[0] = true;

        client.retryDueSubscriptions(due);

        List<Object> types = new ArrayList<>();

        for (Map<String, Object> frame : sent) {
            types.add(frame.get("type"));
        }

        check(
                types.equals(List.of("unsubscribe", "subscribe", "unsubscribe")),
                "a retry overtaken by an unsubscribe must be followed by another, got " + types);
    }

    /** A sender that throws must not discard the retries whose frames it never wrote. */
    private static void failedSendKeepsUnsentRetriesDue(Map<String, Object> retry)
            throws IOException {
        boolean[] failing = {false};
        List<Map<String, Object>> sent = new ArrayList<>();
        Client client = new Client("https://app.example", null);

        client.attachSocket(
                frame -> {
                    if (failing[0] && "subscribe".equals(frame.get("type"))) {
                        failing[0] = false;
                        throw new IllegalStateException("socket write failed");
                    }
                    sent.add(frame);
                },
                null);
        client.subscribe("messages:list", Map.of("channel", "a"), value -> {}, error -> {}, null);
        client.subscribe("messages:list", Map.of("channel", "b"), value -> {}, error -> {}, null);

        for (String id : List.of("sub_1", "sub_2")) {
            client.handleFrame(
                    Json.write(
                            Map.of(
                                    "id",
                                    id,
                                    "type",
                                    "error",
                                    "error",
                                    Map.of(
                                            "code",
                                            "SUBSCRIPTION_REFRESH_FAILED",
                                            "message",
                                            "refresh failed",
                                            "retryAfterMs",
                                            5000))));
        }

        long later = System.nanoTime() + 10 * SECOND_NANOS;
        boolean threw = false;

        failing[0] = true;

        try {
            client.retryDueSubscriptions(later);
        } catch (IllegalStateException expected) {
            threw = true;
        }

        check(threw, "the sender's failure must reach the caller");
        sent.clear();
        check(
                client.retryDueSubscriptions(later) == 2,
                "both retries must stay due after a failed write");
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> limitedFixture() throws IOException {
        return (Map<String, Object>) fixture("ws-frames.json").get("rateLimitRetry");
    }

    /** An attached client holding {@code sub_1} or {@code shape_1}, nothing yet sent. */
    @SuppressWarnings("unchecked")
    private static Client openRefusable(
            boolean shape,
            boolean resume,
            List<Map<String, Object>> sent,
            List<Client.SubscriptionError> errors)
            throws IOException {
        Client client = new Client("https://app.example", null);

        client.attachSocket(sent::add, null);

        if (!shape) {
            client.subscribe(
                    "messages:list", Map.of("channel", "general"), value -> {}, errors::add, null);
        } else {
            client.subscribeShape(
                    "roomMessages", Map.of("room", "general"), rows -> {}, errors::add);

            if (resume) {
                Map<String, Object> pokes =
                        (Map<String, Object>) fixture("ws-frames.json").get("shape");

                for (Object frame : (List<Object>) pokes.get("pokeSequence")) {
                    client.handleFrame(Json.write(frame));
                }
            }
        }

        sent.clear();

        return client;
    }

    private static void refusedSubscribeIsRetriedAtTheHint() throws IOException {
        covers("subscribe_refused_for_rate_is_retried_at_the_hint");

        Map<String, Object> golden = limitedFixture();
        long delay = ((Number) golden.get("retryAfterMs")).longValue() * 1_000_000L;
        int attempts = ((Number) golden.get("maxAttempts")).intValue();
        List<?> resets = (List<?>) golden.get("resetFrames");

        // One retry at the hint: cold for a query and a fresh shape, from the checkpoint for a
        // resumed one.
        boolean[][] probes = {{false, false}, {true, false}, {true, true}};

        for (boolean[] probe : probes) {
            List<Map<String, Object>> sent = new ArrayList<>();
            List<Client.SubscriptionError> errors = new ArrayList<>();
            Client client = openRefusable(probe[0], probe[1], sent, errors);
            Object refusal = golden.get(probe[0] ? "shapeRefusalFrame" : "queryRefusalFrame");
            Object retryFrame =
                    golden.get(
                            !probe[0]
                                    ? "queryRetryFrame"
                                    : probe[1] ? "shapeResumeRetryFrame" : "shapeColdRetryFrame");
            long t0 = System.nanoTime();

            client.handleFrame(Json.write(refusal));

            long t1 = System.nanoTime();
            Long due = client.nextSubscriptionRetryAtNanos();

            check(due != null, "the refusal must schedule a retry");
            check(
                    errors.size() == 1 && "TOO_MANY_FRAMES".equals(errors.get(0).code()),
                    "the refusal still reaches the subscriber once");
            check(
                    due - (t0 + delay) >= 0 && due - (t1 + delay) <= 0,
                    "the deadline is the hint from now");
            check(client.retryDueSubscriptions(due - 1_000_000L) == 0, "not before the hint");
            check(sent.isEmpty(), "nothing is sent before the hint has elapsed");
            check(client.retryDueSubscriptions(due) == 1, "one frame at the hint");
            check(
                    sent.size() == 1
                            && Key.stableStringify(sent.get(0))
                                    .equals(Key.stableStringify(retryFrame)),
                    "the retry is the golden frame");
            check(
                    client.retryDueSubscriptions(due + 60 * SECOND_NANOS) == 0,
                    "the retry fires once");
            check(client.nextSubscriptionRetryAtNanos() == null, "nothing remains pending");
        }

        // Bounded: after maxAttempts re-sends the next refusal is reported and schedules nothing.
        for (boolean shape : new boolean[] {false, true}) {
            List<Map<String, Object>> sent = new ArrayList<>();
            List<Client.SubscriptionError> errors = new ArrayList<>();
            Client client = openRefusable(shape, false, sent, errors);
            String refusal =
                    Json.write(golden.get(shape ? "shapeRefusalFrame" : "queryRefusalFrame"));

            for (int attempt = 0; attempt < attempts; attempt++) {
                client.handleFrame(refusal);

                Long due = client.nextSubscriptionRetryAtNanos();

                check(due != null, "a refusal within the bound schedules a retry");
                check(client.retryDueSubscriptions(due) == 1, "and it is sent");
            }

            check(sent.size() == attempts, "maxAttempts re-sends");

            client.handleFrame(refusal);

            check(
                    client.nextSubscriptionRetryAtNanos() == null,
                    "past the bound nothing is scheduled");
            check(
                    client.retryDueSubscriptions(System.nanoTime() + 3600 * SECOND_NANOS) == 0
                            && sent.size() == attempts,
                    "past the bound nothing is sent");
            check(errors.size() == attempts + 1, "every refusal was reported");
        }

        // Only a rate-limit refusal is counted: a refresh-failure hint always schedules a retry.
        Client hinted = openRefusable(false, false, new ArrayList<>(), new ArrayList<>());

        for (int attempt = 0; attempt < attempts + 2; attempt++) {
            hinted.handleFrame(Json.write(retryFixture().get("hintFrame")));

            check(
                    hinted.nextSubscriptionRetryAtNanos() != null,
                    "only a rate-limit refusal is counted");
        }

        // The app's own limiter's code on a refresh failure is a refresh-failure hint too: every
        // one is reported and its retry is never ended by the bound.
        for (boolean shape : new boolean[] {false, true}) {
            List<Map<String, Object>> sent = new ArrayList<>();
            List<Client.SubscriptionError> errors = new ArrayList<>();
            Client client = openRefusable(shape, false, sent, errors);
            String appRefusal =
                    Json.write(golden.get(shape ? "shapeAppRefusalFrame" : "queryAppRefusalFrame"));

            for (int attempt = 0; attempt < attempts + 2; attempt++) {
                client.handleFrame(appRefusal);

                Long due = client.nextSubscriptionRetryAtNanos();

                check(due != null, "the app's own limiter's hint is never ended by the bound");
                check(client.retryDueSubscriptions(due) == 1, "and it is sent");
            }

            check(sent.size() == attempts + 2, "every app-level refusal is re-sent");
            check(errors.size() == attempts + 2, "and reported");

            for (Client.SubscriptionError error : errors) {
                check("TOO_MANY_REQUESTS".equals(error.code()), "with the app's own code");
            }
        }

        // Its seed refused by the same limiter arrives with no hint: reported once, nothing
        // scheduled.
        for (boolean shape : new boolean[] {false, true}) {
            List<Map<String, Object>> sent = new ArrayList<>();
            List<Client.SubscriptionError> errors = new ArrayList<>();
            Client client = openRefusable(shape, false, sent, errors);

            client.handleFrame(
                    Json.write(
                            golden.get(
                                    shape
                                            ? "shapeAppSeedRefusalFrame"
                                            : "queryAppSeedRefusalFrame")));

            check(
                    client.nextSubscriptionRetryAtNanos() == null,
                    "a hint-less refusal schedules nothing");
            check(
                    client.retryDueSubscriptions(System.nanoTime() + 3600 * SECOND_NANOS) == 0
                            && sent.isEmpty(),
                    "nothing is re-sent");
            check(
                    errors.size() == 1 && "TOO_MANY_REQUESTS".equals(errors.get(0).code()),
                    "reported once");
        }

        // An answer to the id restarts the count.
        for (Object entry : resets) {
            @SuppressWarnings("unchecked")
            Map<String, Object> reset = (Map<String, Object>) entry;
            boolean shape = "shape".equals(reset.get("kind"));
            List<Map<String, Object>> sent = new ArrayList<>();
            Client client = openRefusable(shape, false, sent, new ArrayList<>());
            String refusal =
                    Json.write(golden.get(shape ? "shapeRefusalFrame" : "queryRefusalFrame"));

            if (!shape) {
                // delta, resume and settled only apply to a subscription that holds a base.
                client.handleFrame(Json.write(golden.get("querySeedFrame")));
            }

            for (int attempt = 0; attempt < attempts; attempt++) {
                client.handleFrame(refusal);
                client.retryDueSubscriptions(client.nextSubscriptionRetryAtNanos());
            }

            client.handleFrame(Json.write(reset.get("frame")));
            sent.clear();

            for (int attempt = 0; attempt < attempts; attempt++) {
                client.handleFrame(refusal);

                Long due = client.nextSubscriptionRetryAtNanos();

                check(due != null, "the count starts over after " + reset.get("name"));
                client.retryDueSubscriptions(due);
            }

            check(sent.size() == attempts, "a full bound of retries after the answer");
        }

        // A new socket owes its retries afresh, whether or not the old one was detached first.
        for (boolean shape : new boolean[] {false, true}) {
            for (boolean detachFirst : new boolean[] {true, false}) {
                Client client = openRefusable(shape, false, new ArrayList<>(), new ArrayList<>());
                String refusal =
                        Json.write(golden.get(shape ? "shapeRefusalFrame" : "queryRefusalFrame"));

                for (int attempt = 0; attempt < attempts; attempt++) {
                    client.handleFrame(refusal);
                    client.retryDueSubscriptions(client.nextSubscriptionRetryAtNanos());
                }

                client.handleFrame(refusal);
                check(client.nextSubscriptionRetryAtNanos() == null, "the bound is spent");

                if (detachFirst) {
                    client.detachSocket(null, null);
                }

                client.attachSocket(frame -> {}, null);
                client.handleFrame(refusal);
                check(
                        client.nextSubscriptionRetryAtNanos() != null,
                        "a new socket owes its retries afresh");
            }
        }

        // Unsubscribing and detaching both cancel a pending shape retry.
        List<Map<String, Object>> sent = new ArrayList<>();
        Client client = new Client("https://app.example", null);

        client.attachSocket(sent::add, null);

        Runnable unsubscribe =
                client.subscribeShape(
                        "roomMessages", Map.of("room", "general"), rows -> {}, error -> {});

        client.handleFrame(Json.write(golden.get("shapeRefusalFrame")));
        sent.clear();
        unsubscribe.run();

        check(client.nextSubscriptionRetryAtNanos() == null, "an unsubscribe cancels the retry");
        check(
                client.retryDueSubscriptions(System.nanoTime() + 3600 * SECOND_NANOS) == 0,
                "nothing is re-sent for an unsubscribed shape");
        check(
                sent.size() == 1 && "shape_unsubscribe".equals(sent.get(0).get("type")),
                "only the shape_unsubscribe was sent");

        client.subscribeShape("roomMessages", Map.of("room", "general"), rows -> {}, error -> {});
        client.handleFrame(
                Json.write(
                        Map.of(
                                "id",
                                "shape_2",
                                "type",
                                "error",
                                "error",
                                ((Map<?, ?>) golden.get("shapeRefusalFrame")).get("error"))));
        client.detachSocket(null, null);

        check(client.nextSubscriptionRetryAtNanos() == null, "a detach cancels the pending retry");
    }
}
