package dev.lunora;

import static dev.lunora.ConformanceTest.check;
import static dev.lunora.ConformanceTest.covers;
import static dev.lunora.ConformanceTest.fixture;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Socket-session cases: the {@code connect} frame and the credentials it carries, the close codes
 * that report token expiry, and whisper topics. Driven through the client's own calls and checked
 * against the shared goldens in {@code protocol/fixtures/ws-frames.json}.
 */
final class SocketSessionTest {
    private SocketSessionTest() {}

    static void run() throws IOException {
        connectFrameFirstAndCarriesSessionToken();
        wsUrlCarriesOnlyTheAdminTicket();
        attachSocketCarriesConnectionContext();
        closeCodesDriveTokenExpiry();
        whisperFramesJoinSendAndDeliver();
        whisperTopicsRejoinAfterReconnect();
        closedRoomRefusesSends();
        topicRefusalReachesOnlyThatTopicsOnError();
        topicRefusalReachesALaterListenerUntilTheTopicIsLeft();
        failedJoinTakesItsRegistrationWithIt();
        joinThrowingACheckedExceptionTakesItsRegistrationWithIt();
        failedJoinLeavesTheTopicAReplacementRejoined();
        refusalFromAReplacedSocketReachesNobody();
        refusalDeliveredDuringTheJoinWriteIsKept();
        refusalDeliveredDuringTheJoinWriteRunsOnErrorWithTheLockReleased();
        refusalHeldAcrossAReattachReachesNobody();
        capRefusalHeldDuringAWriteSkipsListenersAddedAfterIt();
        attachSocketKeepsItsVoidDescriptor();
        onlyNotImplementedIsATopicVerdict();
        topicCapRefusalReachesEveryTopicUntilItIsLeft();
        throwingOnErrorDoesNotStopTheCapRefusalOrTheNextFrame();
        failedUnsubscribeCanBeRetried();
        supersededAttachStopsWritingJoins();
        heldRefusalReachesNoMembershipJoinedAfterIt();
        refusalReachesNoRoomAnEarlierHandlerClosed();
        refusalHandlerCanCloseItsOwnRoom();
        closeOnAnotherThreadWaitsForACheckedRefusal();
        refusalsOnTwoThreadsClosingEachOthersRoomBothFinish();
        refusalCallbackCanWaitForAWorkerHandlingAnotherRefusal();
        refusalSkipsAListenerOnceANewSocketIsAttached();
        refusalQueuedDuringAFailedAttachIsNotReplayed();
        failedRejoinKeepsAReattachOfTheSameSender();
        failedJoinRefusalReachesNoRetry();
        roomClosedDuringAnEarlierRejoinIsNotRejoined();
    }

    /**
     * A connect golden plus the one capability this port announces. {@code refreshBatch} is not
     * announced: batchStart/batchEnd frames are not handled.
     */
    private static Map<String, Object> withPageDeltaCaps(Object golden) {
        @SuppressWarnings("unchecked")
        Map<String, Object> frame = new LinkedHashMap<>((Map<String, Object>) golden);

        frame.put("caps", List.of("pageDelta"));

        return frame;
    }

    /** The first frame of every open is {@code connect}, carrying the session credential. */
    @SuppressWarnings("unchecked")
    private static void connectFrameFirstAndCarriesSessionToken() throws IOException {
        covers("connect_frame_first_and_carries_session_token");

        Map<String, Object> golden =
                (Map<String, Object>) fixture("ws-frames.json").get("clientFrames");
        Client client = new Client("https://app.example", null);

        client.clientId = "client-test";
        client.identity("user-1");
        client.authToken("rpc-bearer");
        client.wsToken(() -> "session-token");
        client.subscribe("messages:list", Map.of("channel", "general"), value -> {}, null, null);

        List<Map<String, Object>> sent = new ArrayList<>();

        client.attachSocket(sent::add, null);
        client.resendSubscriptions();

        check(
                "connect".equals(sent.get(0).get("type")),
                "frame 0 of an open must be connect, before any resubscribe");
        check("subscribe".equals(sent.get(1).get("type")), "the resubscribe must follow connect");
        check(
                "session-token".equals(sent.get(0).get("token")),
                "connect must carry the session credential as token");
        check(
                Key.stableStringify(sent.get(0))
                        .equals(
                                Key.stableStringify(
                                        withPageDeltaCaps(golden.get("connect-with-token")))),
                "the connect frame must match the connect-with-token golden plus pageDelta caps");
        check(
                Key.stableStringify(
                                Client.buildConnectFrame(
                                        "client-test", null, "session-token", null))
                        .equals(Key.stableStringify(golden.get("connect-with-token"))),
                "buildConnectFrame must produce the connect-with-token golden");

        String url = client.wsUrl(null);

        Client announcing = new Client("https://app.example", null);
        List<Map<String, Object>> announced = new ArrayList<>();

        announcing.clientId = "client-test";
        announcing.attachSocket(announced::add, null);

        check(
                Key.stableStringify(announced.get(0))
                        .equals(Key.stableStringify(golden.get("connect-with-page-delta-caps"))),
                "an attach must announce pageDelta, matching connect-with-page-delta-caps");

        check(
                !url.contains("session-token") && !url.contains("rpc-bearer"),
                "neither the session credential nor the RPC bearer may appear in the socket URL");

        Client bare = new Client("https://app.example", null);
        List<Map<String, Object>> unauthenticated = new ArrayList<>();

        bare.attachSocket(unauthenticated::add, null);

        check(
                !unauthenticated.get(0).containsKey("token"),
                "connect must omit token when no session credential is set");
    }

    /**
     * The socket URL carries the admin ticket as {@code ?token=}, and nothing else credential-like.
     */
    private static void wsUrlCarriesOnlyTheAdminTicket() {
        covers("ws_url_carries_only_the_admin_ticket");

        Client client = new Client("https://app.example", null);

        client.identity("user-1");
        client.authToken("rpc-bearer");
        client.wsToken(() -> "session-token");

        check(
                client.wsUrl(null).equals("wss://app.example/_lunora/ws"),
                "with no ticket the URL must carry no token parameter");

        client.wsTicket(() -> "v1.1700000000000.signature");

        check(
                client.wsUrl(null)
                        .equals("wss://app.example/_lunora/ws?token=v1.1700000000000.signature"),
                "the ticket must be the only token parameter on the URL");
    }

    /**
     * The connection context rides {@code connect}, in the shape the golden pins, and only when
     * given.
     */
    @SuppressWarnings("unchecked")
    private static void attachSocketCarriesConnectionContext() throws IOException {
        covers("attach_socket_carries_connection_context");

        Map<String, Object> golden =
                (Map<String, Object>) fixture("ws-frames.json").get("clientFrames");
        Map<String, Object> connectWithContext =
                (Map<String, Object>) golden.get("connect-with-context");
        Map<String, Object> context = (Map<String, Object>) connectWithContext.get("context");
        Client client = new Client("https://app.example", null);

        client.clientId = "client-test";

        List<Map<String, Object>> withContext = new ArrayList<>();

        client.attachSocket(withContext::add, context);

        check(
                Key.stableStringify(withContext.get(0))
                        .equals(Key.stableStringify(withPageDeltaCaps(connectWithContext))),
                "connect with a context must match the connect-with-context golden plus caps");

        List<Map<String, Object>> withoutContext = new ArrayList<>();

        client.attachSocket(withoutContext::add, null);

        check(
                !withoutContext.get(0).containsKey("context"),
                "connect with no context must omit the context field");
    }

    /**
     * Every close and frame in {@code closeSequences} drives the same number of token-expiry
     * notifications. A listener that throws is registered first in each run, so the count also
     * shows a throwing listener neither breaks a detach nor hides the others.
     */
    @SuppressWarnings("unchecked")
    private static void closeCodesDriveTokenExpiry() throws IOException {
        covers("close_codes_drive_token_expiry");

        Map<String, Object> document =
                (Map<String, Object>) fixture("ws-frames.json").get("closeSequences");

        for (Object raw : (List<Object>) document.get("cases")) {
            Map<String, Object> testCase = (Map<String, Object>) raw;
            String name = (String) testCase.get("name");
            Client client = new Client("https://app.example", null);
            int[] notified = {0};
            int[] subscriptionErrors = {0};

            client.onTokenExpired(
                    () -> {
                        throw new IllegalStateException("an app listener that throws");
                    });
            client.onTokenExpired(() -> notified[0]++);
            client.subscribe(
                    "messages:list",
                    Map.of("channel", "general"),
                    value -> {},
                    error -> subscriptionErrors[0]++,
                    null);

            List<Map<String, Object>> sent = new ArrayList<>();

            for (Object rawStep : (List<Object>) testCase.get("steps")) {
                Map<String, Object> step = (Map<String, Object>) rawStep;

                if (step.containsKey("attach")) {
                    client.attachSocket(sent::add, null);
                } else if (step.containsKey("close")) {
                    Map<String, Object> close = (Map<String, Object>) step.get("close");

                    client.detachSocket(
                            ((Number) close.get("code")).intValue(), (String) close.get("reason"));
                    check(!client.online(), name + ": every close leaves the client offline");
                } else if (step.containsKey("frame")) {
                    client.handleFrame(Json.write(step.get("frame")));
                } else if (step.containsKey("credentialChange")) {
                    client.wsToken(() -> "rotated-session-token");
                } else {
                    throw new IllegalStateException("unknown step in " + name);
                }
            }

            check(
                    notified[0] == ((Number) testCase.get("tokenExpiredNotifications")).intValue(),
                    name + ": token-expiry notifications");

            if (testCase.containsKey("subscriptionErrors")) {
                check(
                        subscriptionErrors[0]
                                == ((Number) testCase.get("subscriptionErrors")).intValue(),
                        name + ": subscription errors");
            }
        }

        Client client = new Client("https://app.example", null);
        int[] notified = {0};
        Runnable unregister = client.onTokenExpired(() -> notified[0]++);

        unregister.run();
        client.attachSocket(frame -> {}, null);
        client.detachSocket(4001, "");

        check(notified[0] == 0, "an unregistered token-expiry listener must not be called");
    }

    /**
     * Each whisper server frame is delivered to its topic's listeners only, and the builders match
     * the goldens.
     */
    @SuppressWarnings("unchecked")
    private static void whisperFramesJoinSendAndDeliver() throws IOException {
        covers("whisper_frames_join_send_and_deliver");

        Map<String, Object> golden =
                (Map<String, Object>) fixture("ws-frames.json").get("clientFrames");
        Map<String, Object> payload = new LinkedHashMap<>();

        payload.put("text", "hi");

        check(
                Key.stableStringify(Client.buildWhisperSubscribeFrame("room:general"))
                        .equals(Key.stableStringify(golden.get("whisper-subscribe"))),
                "the whisper_subscribe builder must match its golden");
        check(
                Key.stableStringify(Client.buildWhisperUnsubscribeFrame("room:general"))
                        .equals(Key.stableStringify(golden.get("whisper-unsubscribe"))),
                "the whisper_unsubscribe builder must match its golden");
        check(
                Key.stableStringify(Client.buildWhisperFrame("room:general", payload))
                        .equals(Key.stableStringify(golden.get("whisper-send"))),
                "the whisper builder must match its golden");

        Client detached = new Client("https://app.example", null);

        check(
                !detached.whisper("room:general", payload),
                "a whisper with no socket attached must report false, not queue");

        List<Map<String, Object>> sent = new ArrayList<>();
        Client client = new Client("https://app.example", null);

        client.clientId = "client-test";
        client.attachSocket(sent::add, null);

        Runnable leave = client.whisperSubscribe("room:general", value -> {});

        check(
                Key.stableStringify(sent.get(1))
                        .equals(Key.stableStringify(golden.get("whisper-subscribe"))),
                "a join while attached must send whisper_subscribe");
        check(
                client.whisper("room:general", payload),
                "a whisper with a socket attached must send");
        check(
                Key.stableStringify(sent.get(2))
                        .equals(Key.stableStringify(golden.get("whisper-send"))),
                "the whisper frame sent must match the whisper-send golden");

        leave.run();
        leave.run();

        check(
                sent.size() == 4
                        && Key.stableStringify(sent.get(3))
                                .equals(Key.stableStringify(golden.get("whisper-unsubscribe"))),
                "leaving the last listener must send one whisper_unsubscribe");

        Map<String, Object> whisper =
                (Map<String, Object>) fixture("ws-frames.json").get("whisperFrames");

        for (Object raw : (List<Object>) whisper.get("serverFrames")) {
            Map<String, Object> serverCase = (Map<String, Object>) raw;
            String name = (String) serverCase.get("name");
            Client receiver = new Client("https://app.example", null);
            // Joined to room:general alone: a frame on any other topic must not reach the listener.
            List<Object> received = new ArrayList<>();

            receiver.whisperSubscribe("room:general", received::add);
            receiver.handleFrame(Json.write(serverCase.get("frame")));

            List<Object> expected = new ArrayList<>();

            for (Object rawDelivery : (List<Object>) serverCase.get("delivered")) {
                Map<String, Object> delivery = (Map<String, Object>) rawDelivery;

                if ("room:general".equals(delivery.get("topic"))) {
                    expected.add(delivery.get("value"));
                }
            }

            check(
                    Key.stableStringify(Wire.encode(received))
                            .equals(Key.stableStringify(expected)),
                    name + ": values delivered to the room:general listener");
        }
    }

    /**
     * A last-listener leave whose unsubscribe write fails stays registered, so the leave can be
     * retried.
     */
    private static void failedUnsubscribeCanBeRetried() {
        List<Map<String, Object>> sent = new ArrayList<>();
        boolean[] refuse = {true};
        Client client = new Client("https://app.example", null);

        client.clientId = "client-test";
        client.attachSocket(
                frame -> {
                    if ("whisper_unsubscribe".equals(frame.get("type")) && refuse[0]) {
                        refuse[0] = false;
                        throw new IllegalStateException("write refused");
                    }

                    sent.add(frame);
                },
                null);

        Runnable leave = client.whisperSubscribe("room:general", value -> {});

        try {
            leave.run();
            check(false, "the refused unsubscribe must surface to the caller");
        } catch (IllegalStateException expected) {
            // The write was refused, as the sender reported.
        }

        leave.run();

        check(
                sent.stream().anyMatch(frame -> "whisper_unsubscribe".equals(frame.get("type"))),
                "the retried leave must write whisper_unsubscribe");
    }

    /**
     * A sender that detaches during the attach's joins stops the remaining joins from being
     * written.
     */
    private static void supersededAttachStopsWritingJoins() {
        List<Map<String, Object>> sent = new ArrayList<>();
        Client client = new Client("https://app.example", null);

        client.clientId = "client-test";
        client.whisperSubscribe("room:a", value -> {});
        client.whisperSubscribe("room:b", value -> {});
        client.attachSocket(
                frame -> {
                    sent.add(frame);

                    if ("whisper_subscribe".equals(frame.get("type"))) {
                        client.detachSocket(null, null);
                    }
                },
                null);

        check(
                sent.stream().filter(frame -> "whisper_subscribe".equals(frame.get("type"))).count()
                        == 1,
                "a detach during the joins must stop the remaining joins");
    }

    /**
     * A topic refusal held during a write, after which the sender leaves the topic and joins it
     * afresh, answered the left membership: the new listener hears only its own join's answer.
     */
    private static void heldRefusalReachesNoMembershipJoinedAfterIt() {
        Client client = new Client("https://app.example", null);
        List<String> firstErrors = new ArrayList<>();
        List<String> rejoinedErrors = new ArrayList<>();
        boolean[] reopened = {false};

        client.clientId = "client-test";
        Runnable leave =
                client.whisperSubscribe(
                        "cursors", value -> {}, error -> firstErrors.add(error.code()));
        client.attachSocket(
                frame -> {
                    if ("whisper_subscribe".equals(frame.get("type")) && !reopened[0]) {
                        reopened[0] = true;
                        client.handleFrame(
                                "{\"error\":{\"code\":\"NOT_IMPLEMENTED\",\"message\":"
                                    + "\"unsupported\"},\"topic\":\"cursors\",\"type\":\"error\"}");
                        leave.run();
                        client.whisperSubscribe(
                                "cursors", value -> {}, error -> rejoinedErrors.add(error.code()));
                    }
                },
                null);

        check(
                rejoinedErrors.isEmpty(),
                "a fresh join must not hear the left membership's refusal, got " + rejoinedErrors);
        check(firstErrors.isEmpty(), "a left listener must hear nothing, got " + firstErrors);
    }

    /** A refusal handler that closes another room keeps that room's handler from hearing it. */
    private static void refusalReachesNoRoomAnEarlierHandlerClosed() {
        Client client = new Client("https://app.example", null);
        List<String> heard = new ArrayList<>();
        Client.Room[] typing = {null};

        client.clientId = "client-test";
        client.attachSocket(frame -> {}, null);
        client.connectRoom("cursors", value -> {}, error -> typing[0].close());
        typing[0] = client.connectRoom("typing", value -> {}, error -> heard.add(error.code()));
        client.handleFrame(
                "{\"error\":{\"code\":\"TOO_MANY_WHISPER_TOPICS\",\"message\":"
                        + "\"cap reached\"},\"type\":\"error\"}");

        check(
                heard.isEmpty(),
                "a room closed by an earlier handler must hear nothing, got " + heard);
    }

    /** A refusal handler that closes its own room returns, and the room hears nothing later. */
    private static void refusalHandlerCanCloseItsOwnRoom() {
        Client client = new Client("https://app.example", null);
        List<String> heard = new ArrayList<>();
        Client.Room[] cursors = {null};
        String cap =
                "{\"error\":{\"code\":\"TOO_MANY_WHISPER_TOPICS\",\"message\":"
                        + "\"cap reached\"},\"type\":\"error\"}";

        client.clientId = "client-test";
        client.attachSocket(frame -> {}, null);
        cursors[0] =
                client.connectRoom(
                        "cursors",
                        value -> {},
                        error -> {
                            heard.add(error.code());
                            cursors[0].close();
                        });
        client.handleFrame(cap);
        client.handleFrame(cap);

        check(
                heard.equals(List.of("TOO_MANY_WHISPER_TOPICS")),
                "a room its own handler closed must hear only that refusal, got " + heard);
    }

    /**
     * A room closed on another thread while its refusal is between the active check and onError.
     * The close must not return before the callback has run: once it has, the caller tears down
     * what the callback uses. The dispatcher is held at that point until the close is waiting for
     * it, or has returned.
     */
    private static void closeOnAnotherThreadWaitsForACheckedRefusal() {
        Client client = new Client("https://app.example", null);
        CountDownLatch checked = new CountDownLatch(1);
        CountDownLatch closeWaitingOrReturned = new CountDownLatch(1);
        AtomicBoolean closeReturned = new AtomicBoolean();
        List<Boolean> heardAfterClose = new ArrayList<>();
        Client.Room[] cursors = {null};

        client.clientId = "client-test";
        client.attachSocket(frame -> {}, null);
        cursors[0] =
                client.connectRoom(
                        "cursors", value -> {}, error -> heardAfterClose.add(closeReturned.get()));
        client.whisperRefusalChecked =
                () -> {
                    checked.countDown();
                    await(closeWaitingOrReturned);
                };
        client.whisperLeaveAwaitingRefusal = closeWaitingOrReturned::countDown;

        Thread closer =
                new Thread(
                        () -> {
                            await(checked);
                            cursors[0].close();
                            closeReturned.set(true);
                            closeWaitingOrReturned.countDown();
                        });

        closer.start();
        client.handleFrame(
                "{\"error\":{\"code\":\"TOO_MANY_WHISPER_TOPICS\",\"message\":"
                        + "\"cap reached\"},\"type\":\"error\"}");

        try {
            closer.join();
        } catch (InterruptedException interrupted) {
            throw new AssertionError("interrupted joining the closer", interrupted);
        }

        check(
                heardAfterClose.equals(List.of(false)),
                "a refusal checked before a close on another thread must run before that close"
                        + " returns, got (heard after close) "
                        + heardAfterClose);
    }

    /**
     * Two threads deliver refusals for two rooms of one client, and each callback, once the other
     * has started, closes the other's room. A close made inside one of the client's refusal
     * callbacks does not wait for the other room's callback, which waits on its own close: both
     * deliveries return, and both rooms are left.
     */
    private static void refusalsOnTwoThreadsClosingEachOthersRoomBothFinish() {
        Client client = new Client("https://app.example", null);
        CountDownLatch bothStarted = new CountDownLatch(2);
        Set<Object> left = ConcurrentHashMap.newKeySet();
        Client.Room[] rooms = {null, null};

        client.clientId = "client-test";
        client.attachSocket(
                frame -> {
                    if ("whisper_unsubscribe".equals(frame.get("type"))) {
                        left.add(frame.get("topic"));
                    }
                },
                null);

        for (int index = 0; index < 2; index++) {
            int other = 1 - index;

            rooms[index] =
                    client.connectRoom(
                            index == 0 ? "a" : "b",
                            value -> {},
                            error -> {
                                bothStarted.countDown();
                                await(bothStarted);
                                rooms[other].close();
                            });
        }

        List<Thread> deliveries = new ArrayList<>();

        for (String topic : List.of("room:a", "room:b")) {
            Thread delivery = new Thread(() -> client.handleFrame(notImplemented(topic)));

            deliveries.add(delivery);
            delivery.start();
        }

        for (Thread delivery : deliveries) {
            join(delivery);
        }

        check(
                left.equals(Set.of("room:a", "room:b")),
                "both rooms must be left once both callbacks have closed the other's, got " + left);
    }

    /**
     * Room a's refusal callback hands a refusal for room b to a worker thread and waits for it. The
     * worker's delivery must not wait for a's callback to return.
     */
    private static void refusalCallbackCanWaitForAWorkerHandlingAnotherRefusal() {
        Client client = new Client("https://app.example", null);
        List<String> heard = Collections.synchronizedList(new ArrayList<>());
        AtomicBoolean workerReturned = new AtomicBoolean();

        client.clientId = "client-test";
        client.attachSocket(frame -> {}, null);
        client.connectRoom(
                "a",
                value -> {},
                error -> {
                    heard.add("a");

                    Thread worker =
                            new Thread(
                                    () -> {
                                        client.handleFrame(notImplemented("room:b"));
                                        workerReturned.set(true);
                                    });

                    worker.start();
                    join(worker);
                });
        client.connectRoom("b", value -> {}, error -> heard.add("b"));
        client.handleFrame(notImplemented("room:a"));

        check(
                heard.equals(List.of("a", "b")) && workerReturned.get(),
                "both callbacks must run and the worker's delivery return, got "
                        + heard
                        + " (worker returned "
                        + workerReturned.get()
                        + ")");
    }

    /**
     * The first listener's refusal callback attaches a new socket. The second listener survives the
     * reconnect and is rejoined by the new socket, so the old socket's refusal must not reach it.
     */
    private static void refusalSkipsAListenerOnceANewSocketIsAttached() {
        Client client = new Client("https://app.example", null);
        List<String> secondErrors = new ArrayList<>();

        client.clientId = "client-test";
        client.attachSocket(frame -> {}, null);
        client.whisperSubscribe(
                "cursors", value -> {}, error -> client.attachSocket(frame -> {}, null));
        client.whisperSubscribe("cursors", value -> {}, error -> secondErrors.add(error.code()));
        client.handleFrame(notImplemented("cursors"));

        check(
                secondErrors.isEmpty(),
                "a listener rejoined by a new socket must not hear the old socket's refusal, got "
                        + secondErrors);
    }

    private static String notImplemented(String topic) {
        return "{\"error\":{\"code\":\"NOT_IMPLEMENTED\",\"message\":\"unsupported\"},"
                + "\"topic\":\""
                + topic
                + "\",\"type\":\"error\"}";
    }

    private static void join(Thread thread) {
        try {
            thread.join();
        } catch (InterruptedException interrupted) {
            throw new AssertionError("interrupted joining a thread", interrupted);
        }
    }

    private static void await(CountDownLatch latch) {
        try {
            latch.await();
        } catch (InterruptedException interrupted) {
            throw new AssertionError("interrupted waiting for a milestone", interrupted);
        }
    }

    /**
     * A refusal the sender hands over during an attach whose rejoin then throws belongs to a socket
     * that never came up: it is not replayed to a listener added while offline.
     */
    private static void refusalQueuedDuringAFailedAttachIsNotReplayed() {
        Client client = new Client("https://app.example", null);
        List<String> lateErrors = new ArrayList<>();

        client.clientId = "client-test";
        client.whisperSubscribe("cursors", value -> {}, error -> {});

        try {
            client.attachSocket(
                    frame -> {
                        if ("whisper_subscribe".equals(frame.get("type"))) {
                            client.handleFrame(
                                    "{\"error\":{\"code\":\"NOT_IMPLEMENTED\",\"message\":"
                                            + "\"unsupported\"},\"topic\":\"cursors\","
                                            + "\"type\":\"error\"}");

                            throw new IllegalStateException("socket closed");
                        }
                    },
                    null);
            check(false, "the failed rejoin must surface to the caller");
        } catch (IllegalStateException expected) {
            // The rejoin's write failed, as the sender reported.
        }

        client.whisperSubscribe("cursors", value -> {}, error -> lateErrors.add(error.code()));

        check(
                lateErrors.isEmpty(),
                "a failed attach's refusal must not be replayed, got " + lateErrors);
    }

    /**
     * A sender that reattaches itself during a rejoin, then fails that rejoin, has installed a
     * replacement: the failed attach must not take the replacement's sender with it.
     */
    private static void failedRejoinKeepsAReattachOfTheSameSender() {
        Client client = new Client("https://app.example", null);
        Client.FrameSender[] socket = {null};
        boolean[] reattached = {false};

        client.clientId = "client-test";
        client.whisperSubscribe("cursors", value -> {});
        socket[0] =
                frame -> {
                    if ("whisper_subscribe".equals(frame.get("type")) && !reattached[0]) {
                        reattached[0] = true;
                        client.attachSocket(socket[0], null);

                        throw new IllegalStateException("socket closed");
                    }
                };

        try {
            client.attachSocket(socket[0], null);
            check(false, "the failed rejoin must surface to the caller");
        } catch (IllegalStateException expected) {
            // The original rejoin's write failed, as the sender reported.
        }

        check(client.online(), "the replacement attach must stay online");
        check(client.whisper("cursors", "hi"), "the replacement must still send");
    }

    /**
     * A sender that closes a later room while an earlier one is rejoined has left that room: the
     * attach must not join it again on the socket it was just left on.
     */
    private static void roomClosedDuringAnEarlierRejoinIsNotRejoined() {
        Client client = new Client("https://app.example", null);
        List<String> frames = new ArrayList<>();
        Runnable[] closeSecond = {null};

        client.clientId = "client-test";
        client.whisperSubscribe("first", value -> {});
        closeSecond[0] = client.whisperSubscribe("second", value -> {});
        client.attachSocket(
                frame -> {
                    if (!"connect".equals(frame.get("type"))) {
                        frames.add(frame.get("type") + " " + frame.get("topic"));
                    }

                    if ("whisper_subscribe".equals(frame.get("type"))
                            && "first".equals(frame.get("topic"))) {
                        closeSecond[0].run();
                    }
                },
                null);

        check(
                frames.equals(List.of("whisper_subscribe first", "whisper_unsubscribe second")),
                "a room closed during an earlier rejoin must not be rejoined, got " + frames);
    }

    /**
     * A join that hands over a refusal and then throws, with another listener left on the topic, is
     * retried by an enclosing sender callback before the held refusal is applied. The retry gets
     * its own verdict: the failed attempt's reaches neither its listeners nor a later one.
     */
    private static void failedJoinRefusalReachesNoRetry() {
        Client client = new Client("https://app.example", null);
        List<String> heard = new ArrayList<>();
        boolean[] nested = {false};
        boolean[] failJoin = {true};

        client.clientId = "client-test";
        client.attachSocket(
                frame -> {
                    if (!"whisper_subscribe".equals(frame.get("type"))) {
                        return;
                    }

                    if ("outer".equals(frame.get("topic")) && !nested[0]) {
                        nested[0] = true;

                        try {
                            client.whisperSubscribe("cursors", value -> {}, error -> {});
                        } catch (IllegalStateException expected) {
                            // The nested join failed; retry it below.
                        }

                        client.whisperSubscribe(
                                "cursors", value -> {}, error -> heard.add("retry"));
                    } else if ("cursors".equals(frame.get("topic")) && failJoin[0]) {
                        failJoin[0] = false;
                        client.handleFrame(
                                "{\"error\":{\"code\":\"NOT_IMPLEMENTED\",\"message\":"
                                        + "\"unsupported\"},\"topic\":\"cursors\","
                                        + "\"type\":\"error\"}");
                        client.whisperSubscribe(
                                "cursors", value -> {}, error -> heard.add("other"));

                        throw new IllegalStateException("socket closed");
                    }
                },
                null);
        client.whisperSubscribe("outer", value -> {});
        client.whisperSubscribe("cursors", value -> {}, error -> heard.add("late"));

        check(
                heard.isEmpty(),
                "a failed join's refusal must reach no retry or later listener, got " + heard);
    }

    /** A closed room refuses sends, even while another listener keeps its topic joined. */
    private static void closedRoomRefusesSends() {
        List<Map<String, Object>> sent = new ArrayList<>();
        Client client = new Client("https://app.example", null);

        client.clientId = "client-test";
        client.attachSocket(sent::add, null);

        Client.Room room = client.connectRoom("general", value -> {});

        client.whisperSubscribe("room:general", value -> {});
        room.close();

        check(!room.send("after close"), "a closed room must report its send as not sent");
        check(
                sent.stream().noneMatch(frame -> "whisper".equals(frame.get("type"))),
                "and must write no whisper frame after close");
    }

    /** An id-less refusal naming a topic reaches that topic's {@code onError} and no other's. */
    private static void topicRefusalReachesOnlyThatTopicsOnError() {
        Client client = new Client("https://app.example", null);
        List<Client.SubscriptionError> cursorErrors = new ArrayList<>();
        List<Client.SubscriptionError> typingErrors = new ArrayList<>();

        client.whisperSubscribe("cursors", value -> {}, cursorErrors::add);
        client.whisperSubscribe("typing", value -> {}, typingErrors::add);
        client.handleFrame(
                "{\"code\":\"NOT_IMPLEMENTED\",\"error\":{\"code\":\"NOT_IMPLEMENTED\","
                        + "\"docsUrl\":\"https://lunora.sh/docs/errors#not_implemented\","
                        + "\"message\":\"unsupported\"},\"topic\":\"cursors\",\"type\":\"error\"}");

        check(
                cursorErrors.equals(
                        List.of(
                                new Client.SubscriptionError(
                                        "NOT_IMPLEMENTED",
                                        "unsupported",
                                        null,
                                        null,
                                        null,
                                        "https://lunora.sh/docs/errors#not_implemented"))),
                "a topic's refusal must reach that topic's onError, got " + cursorErrors);
        check(typingErrors.isEmpty(), "a topic's refusal must reach no other topic's onError");
    }

    /**
     * A listener joining a topic the shard already refused hears that refusal once, since it sends
     * no join of its own, and leaving the topic forgets it.
     */
    private static void topicRefusalReachesALaterListenerUntilTheTopicIsLeft() {
        Client client = new Client("https://app.example", null);
        List<String> firstErrors = new ArrayList<>();
        List<String> secondErrors = new ArrayList<>();
        List<String> rejoinedErrors = new ArrayList<>();

        Runnable leaveFirst =
                client.whisperSubscribe(
                        "cursors", value -> {}, error -> firstErrors.add(error.code()));
        client.handleFrame(
                "{\"code\":\"NOT_IMPLEMENTED\",\"error\":{\"code\":\"NOT_IMPLEMENTED\","
                        + "\"message\":\"unsupported\"},\"topic\":\"cursors\",\"type\":\"error\"}");
        Runnable leaveSecond =
                client.whisperSubscribe(
                        "cursors", value -> {}, error -> secondErrors.add(error.code()));

        check(
                firstErrors.equals(List.of("NOT_IMPLEMENTED"))
                        && secondErrors.equals(List.of("NOT_IMPLEMENTED")),
                "a later listener must hear the topic's refusal once, as the first did, got "
                        + firstErrors
                        + " and "
                        + secondErrors);

        leaveFirst.run();
        leaveSecond.run();

        // The topic is joined afresh, so neither its first listener nor a later one hears the old
        // verdict.
        for (int i = 0; i < 2; i++) {
            client.whisperSubscribe(
                    "cursors", value -> {}, error -> rejoinedErrors.add(error.code()));
        }

        check(
                rejoinedErrors.isEmpty(),
                "a refusal must be forgotten once its topic is left, got " + rejoinedErrors);
    }

    /**
     * A join whose write throws takes its registration with it, so its {@code onError} never hears
     * a later refusal.
     */
    private static void failedJoinTakesItsRegistrationWithIt() {
        Client client = new Client("https://app.example", null);
        List<String> failedErrors = new ArrayList<>();
        List<String> joinedErrors = new ArrayList<>();
        int[] failures = {1};

        client.clientId = "client-test";
        client.attachSocket(
                frame -> {
                    if ("whisper_subscribe".equals(frame.get("type")) && failures[0]-- > 0) {
                        throw new IllegalStateException("socket closed");
                    }
                },
                null);

        boolean threw = false;

        try {
            client.whisperSubscribe(
                    "cursors", value -> {}, error -> failedErrors.add(error.code()));
        } catch (IllegalStateException expected) {
            threw = true;
        }

        check(threw, "a failed join must reach the caller");
        client.whisperSubscribe("cursors", value -> {}, error -> joinedErrors.add(error.code()));
        client.handleFrame(
                "{\"code\":\"NOT_IMPLEMENTED\",\"error\":{\"code\":\"NOT_IMPLEMENTED\","
                        + "\"message\":\"unsupported\"},\"topic\":\"cursors\",\"type\":\"error\"}");

        check(failedErrors.isEmpty(), "a failed join's onError must be gone, got " + failedErrors);
        check(
                joinedErrors.equals(List.of("NOT_IMPLEMENTED")),
                "the joined listener's onError must hear the refusal, got " + joinedErrors);
    }

    /**
     * A sender written in Kotlin can throw a checked exception; the join rolls back all the same.
     */
    private static void joinThrowingACheckedExceptionTakesItsRegistrationWithIt() {
        Client client = new Client("https://app.example", null);
        List<String> failedErrors = new ArrayList<>();
        int[] failures = {1};

        client.clientId = "client-test";
        client.attachSocket(
                frame -> {
                    if ("whisper_subscribe".equals(frame.get("type")) && failures[0]-- > 0) {
                        sneakyThrow(new IOException("socket closed"));
                    }
                },
                null);

        Throwable thrown = null;

        try {
            client.whisperSubscribe(
                    "cursors", value -> {}, error -> failedErrors.add(error.code()));
        } catch (Throwable failure) {
            thrown = failure;
        }

        check(thrown instanceof IOException, "the checked exception must reach the caller");
        client.whisperSubscribe("cursors", value -> {});
        client.handleFrame(
                "{\"code\":\"NOT_IMPLEMENTED\",\"error\":{\"code\":\"NOT_IMPLEMENTED\","
                        + "\"message\":\"unsupported\"},\"topic\":\"cursors\",\"type\":\"error\"}");

        check(failedErrors.isEmpty(), "a failed join's onError must be gone, got " + failedErrors);
    }

    /**
     * A join that throws after its sender attached a replacement socket, which rejoined the topic,
     * leaves the topic on that socket: no listener is left on it.
     */
    private static void failedJoinLeavesTheTopicAReplacementRejoined() {
        Client client = new Client("https://app.example", null);
        List<Object> replacement = new ArrayList<>();

        client.clientId = "client-test";
        client.attachSocket(
                frame -> {
                    if ("whisper_subscribe".equals(frame.get("type"))) {
                        client.attachSocket(sent -> replacement.add(sent.get("type")), null);

                        throw new IllegalStateException("socket closed");
                    }
                },
                null);

        try {
            client.whisperSubscribe("cursors", value -> {});
        } catch (IllegalStateException expected) {
            // The failed join reaches the caller.
        }

        check(
                replacement.equals(List.of("connect", "whisper_subscribe", "whisper_unsubscribe")),
                "the replacement must leave the topic it rejoined, got " + replacement);
    }

    /**
     * A refusal read from a socket a later attach has replaced reaches no listener, for either
     * whisper code, and is not kept for one that joins afterwards: the listeners registered by then
     * belong to the replacement, which answers for itself.
     */
    private static void refusalFromAReplacedSocketReachesNobody() {
        for (String code : List.of("NOT_IMPLEMENTED", "TOO_MANY_WHISPER_TOPICS")) {
            Client client = new Client("https://app.example", null);
            List<String> heard = new ArrayList<>();

            client.clientId = "client-test";
            client.whisperSubscribe("cursors", value -> {}, error -> heard.add(error.code()));
            Client.FrameHandler oldSocket = client.attachSocketHandler(frame -> {}, null);
            client.attachSocket(frame -> {}, null);
            oldSocket.handle(
                    "{\"error\":{\"code\":\""
                            + code
                            + "\",\"message\":\"refused\"},"
                            + "\"topic\":\"cursors\",\"type\":\"error\"}");
            client.whisperSubscribe("cursors", value -> {}, error -> heard.add(error.code()));

            check(
                    heard.isEmpty(),
                    "a replaced socket's " + code + " must reach no listener, got " + heard);
        }
    }

    /**
     * {@code attachSocket} keeps the {@code void} descriptor callers compiled against: a return
     * type is part of the JVM method descriptor, so changing it fails them with NoSuchMethodError.
     * The per-socket handler has a method of its own.
     */
    private static void attachSocketKeepsItsVoidDescriptor() {
        try {
            check(
                    Client.class
                                    .getMethod("attachSocket", Client.FrameSender.class, Map.class)
                                    .getReturnType()
                            == void.class,
                    "attachSocket must keep returning void");
            check(
                    Client.class
                                    .getMethod(
                                            "attachSocketHandler",
                                            Client.FrameSender.class,
                                            Map.class)
                                    .getReturnType()
                            == Client.FrameHandler.class,
                    "attachSocketHandler must return the socket's FrameHandler");
        } catch (NoSuchMethodException missing) {
            throw new AssertionError("attach method missing: " + missing.getMessage(), missing);
        }
    }

    /**
     * A sender can hand the client the shard's answer to a join before the write returns. That
     * refusal reaches the joining listener once and is kept for the topic's later listeners.
     */
    private static void refusalDeliveredDuringTheJoinWriteIsKept() {
        Client client = new Client("https://app.example", null);
        List<String> firstErrors = new ArrayList<>();
        List<String> lateErrors = new ArrayList<>();

        client.clientId = "client-test";
        client.attachSocket(
                frame -> {
                    if ("whisper_subscribe".equals(frame.get("type"))) {
                        client.handleFrame(
                                "{\"code\":\"NOT_IMPLEMENTED\",\"error\":{\"code\":"
                                        + "\"NOT_IMPLEMENTED\",\"message\":\"unsupported\"},"
                                        + "\"topic\":\"cursors\",\"type\":\"error\"}");
                    }
                },
                null);
        client.whisperSubscribe("cursors", value -> {}, error -> firstErrors.add(error.code()));
        client.whisperSubscribe("cursors", value -> {}, error -> lateErrors.add(error.code()));

        check(
                firstErrors.equals(List.of("NOT_IMPLEMENTED")),
                "the joining listener must hear the refusal once, got " + firstErrors);
        check(
                lateErrors.equals(List.of("NOT_IMPLEMENTED")),
                "a later listener must hear the refusal, got " + lateErrors);
    }

    /**
     * A refusal the sender hands over from inside the join write reaches {@code onError} once the
     * client's lock is released, so an {@code onError} that waits on another thread using the
     * client does not deadlock. The wait is bounded, so a regression fails instead of hanging.
     */
    private static void refusalHeldAcrossAReattachReachesNobody() {
        Client client = new Client("https://app.example", null);
        List<String> heard = new ArrayList<>();

        client.clientId = "client-test";
        client.attachSocket(
                frame -> {
                    if ("whisper_subscribe".equals(frame.get("type"))) {
                        // Handed over during the old socket's join, then the socket is replaced
                        // before the held frame is applied.
                        client.handleFrame(
                                "{\"error\":{\"code\":\"NOT_IMPLEMENTED\",\"message\":"
                                    + "\"unsupported\"},\"topic\":\"cursors\",\"type\":\"error\"}");
                        client.attachSocket(next -> {}, null);
                    }
                },
                null);
        client.whisperSubscribe("cursors", value -> {}, error -> heard.add(error.code()));
        client.whisperSubscribe("cursors", value -> {}, error -> heard.add(error.code()));

        check(heard.isEmpty(), "an old socket's held refusal must reach nobody, got " + heard);
    }

    private static void capRefusalHeldDuringAWriteSkipsListenersAddedAfterIt() {
        Client client = new Client("https://app.example", null);
        List<String> cursorErrors = new ArrayList<>();
        List<String> typingErrors = new ArrayList<>();

        client.clientId = "client-test";
        client.attachSocket(
                frame -> {
                    if ("whisper_subscribe".equals(frame.get("type"))
                            && "cursors".equals(frame.get("topic"))) {
                        client.handleFrame(
                                "{\"error\":{\"code\":\"TOO_MANY_WHISPER_TOPICS\",\"message\":"
                                        + "\"cap reached\"},\"type\":\"error\"}");
                        client.whisperSubscribe(
                                "typing", value -> {}, error -> typingErrors.add(error.code()));
                    }
                },
                null);
        client.whisperSubscribe("cursors", value -> {}, error -> cursorErrors.add(error.code()));

        check(
                cursorErrors.equals(List.of("TOO_MANY_WHISPER_TOPICS")),
                "the listener registered when the cap refusal arrived hears it, got "
                        + cursorErrors);
        check(
                typingErrors.isEmpty(),
                "a listener added after the cap refusal arrived must not hear it, got "
                        + typingErrors);
    }

    private static void refusalDeliveredDuringTheJoinWriteRunsOnErrorWithTheLockReleased() {
        Client client = new Client("https://app.example", null);
        List<String> outcome = new ArrayList<>();

        client.clientId = "client-test";
        client.attachSocket(
                frame -> {
                    if ("whisper_subscribe".equals(frame.get("type"))) {
                        client.handleFrame(
                                "{\"code\":\"NOT_IMPLEMENTED\",\"error\":{\"code\":"
                                        + "\"NOT_IMPLEMENTED\",\"message\":\"unsupported\"},"
                                        + "\"topic\":\"cursors\",\"type\":\"error\"}");
                    }
                },
                null);
        client.whisperSubscribe(
                "cursors",
                value -> {},
                error -> {
                    Thread other = new Thread(client::online);

                    other.start();

                    try {
                        other.join(5_000);
                    } catch (InterruptedException interrupted) {
                        Thread.currentThread().interrupt();
                    }

                    outcome.add(other.isAlive() ? "blocked" : error.code());
                });

        check(
                outcome.equals(List.of("NOT_IMPLEMENTED")),
                "onError must run with the client's lock released, got " + outcome);
    }

    /**
     * Only {@code NOT_IMPLEMENTED} is a verdict on the topic a frame names. The cap refusal reaches
     * every topic even when the frame names one, and is not kept; any other id-less code reaches no
     * whisper onError.
     */
    private static void onlyNotImplementedIsATopicVerdict() {
        Client client = new Client("https://app.example", null);
        List<String> cursorErrors = new ArrayList<>();
        List<String> typingErrors = new ArrayList<>();
        List<String> lateErrors = new ArrayList<>();

        client.whisperSubscribe("cursors", value -> {}, error -> cursorErrors.add(error.code()));
        client.whisperSubscribe("typing", value -> {}, error -> typingErrors.add(error.code()));
        client.handleFrame(
                "{\"error\":{\"code\":\"INTERNAL\",\"message\":\"boom\"},\"topic\":\"cursors\","
                        + "\"type\":\"error\"}");
        client.whisperSubscribe("cursors", value -> {}, error -> lateErrors.add(error.code()));
        client.handleFrame(
                "{\"error\":{\"code\":\"TOO_MANY_WHISPER_TOPICS\",\"message\":\"cap reached\"},"
                        + "\"topic\":\"cursors\",\"type\":\"error\"}");
        client.whisperSubscribe("cursors", value -> {}, error -> lateErrors.add(error.code()));

        check(
                cursorErrors.equals(List.of("TOO_MANY_WHISPER_TOPICS"))
                        && typingErrors.equals(List.of("TOO_MANY_WHISPER_TOPICS"))
                        && lateErrors.equals(List.of("TOO_MANY_WHISPER_TOPICS")),
                "only the cap refusal must reach whisper onErrors, got "
                        + cursorErrors
                        + ", "
                        + typingErrors
                        + " and "
                        + lateErrors);
    }

    /**
     * The topic-less cap refusal reaches every joined topic, a left topic's {@code onError} goes
     * with it, and an id-less error that is not a whisper verdict reaches none.
     */
    private static void topicCapRefusalReachesEveryTopicUntilItIsLeft() {
        Client client = new Client("https://app.example", null);
        List<String> cursorErrors = new ArrayList<>();
        List<String> typingErrors = new ArrayList<>();
        List<String> roomErrors = new ArrayList<>();

        client.whisperSubscribe("cursors", value -> {}, error -> cursorErrors.add(error.code()));
        Runnable leaveTyping =
                client.whisperSubscribe(
                        "typing", value -> {}, error -> typingErrors.add(error.code()));
        client.connectRoom("general", value -> {}, error -> roomErrors.add(error.code()));
        leaveTyping.run();

        client.handleFrame(
                "{\"code\":\"TOO_MANY_WHISPER_TOPICS\",\"error\":{\"code\":\"TOO_MANY_WHISPER_TOPICS\",\"message\":\"cap"
                    + " reached\"},\"type\":\"error\"}");
        client.handleFrame(
                "{\"error\":{\"code\":\"INTERNAL\",\"message\":\"boom\"},\"type\":\"error\"}");

        check(
                cursorErrors.equals(List.of("TOO_MANY_WHISPER_TOPICS"))
                        && roomErrors.equals(List.of("TOO_MANY_WHISPER_TOPICS")),
                "the cap refusal must reach every joined topic once, got "
                        + cursorErrors
                        + " and "
                        + roomErrors);
        check(typingErrors.isEmpty(), "a left topic's onError must be gone");
    }

    /**
     * One topic's {@code onError} throwing neither keeps the socket-wide cap refusal from another
     * topic's nor escapes the frame handler, so the next frame is still handled.
     */
    private static void throwingOnErrorDoesNotStopTheCapRefusalOrTheNextFrame() {
        Client client = new Client("https://app.example", null);
        List<Object> heard = new ArrayList<>();

        client.whisperSubscribe(
                "cursors",
                value -> {},
                error -> {
                    throw new IllegalStateException("application onError failed");
                });
        client.whisperSubscribe(
                "presence",
                value -> {},
                error -> sneakyThrow(new IOException("application onError failed")));
        client.whisperSubscribe("typing", heard::add, error -> heard.add(error.code()));
        client.handleFrame(
                "{\"code\":\"TOO_MANY_WHISPER_TOPICS\",\"error\":{\"code\":\"TOO_MANY_WHISPER_TOPICS\",\"message\":\"cap"
                    + " reached\"},\"type\":\"error\"}");
        client.handleFrame("{\"data\":\"hi\",\"topic\":\"typing\",\"type\":\"whisper\"}");

        check(
                heard.equals(List.of("TOO_MANY_WHISPER_TOPICS", "hi")),
                "a throwing onError must not stop the cap refusal or the next frame, got " + heard);
    }

    /**
     * Throws a checked exception from a lambda that cannot declare it, as a Kotlin callback can.
     */
    @SuppressWarnings("unchecked")
    private static <T extends Throwable> void sneakyThrow(Throwable failure) throws T {
        throw (T) failure;
    }

    /** Every attach re-joins each registered topic right after {@code connect}. */
    @SuppressWarnings("unchecked")
    private static void whisperTopicsRejoinAfterReconnect() throws IOException {
        covers("whisper_topics_rejoin_after_reconnect");

        Map<String, Object> whisper =
                (Map<String, Object>) fixture("ws-frames.json").get("whisperFrames");
        List<String> topics = (List<String>) whisper.get("rejoinOnReconnect");
        Client client = new Client("https://app.example", null);

        client.clientId = "client-test";
        client.wsToken(() -> "session-token");

        Client.Room room = client.connectRoom("general", value -> {});

        for (int attach = 0; attach < 2; attach++) {
            List<Map<String, Object>> sent = new ArrayList<>();

            client.attachSocket(sent::add, null);

            check("connect".equals(sent.get(0).get("type")), "connect must lead every attach");
            check(
                    sent.size() == 1 + topics.size(),
                    "each attach must send one whisper_subscribe per registered topic");

            for (int i = 0; i < topics.size(); i++) {
                check(
                        Key.stableStringify(sent.get(i + 1))
                                .equals(
                                        Key.stableStringify(
                                                Client.buildWhisperSubscribeFrame(topics.get(i)))),
                        "attach " + attach + " must rejoin " + topics.get(i) + " after connect");
            }

            client.detachSocket(null, null);
        }

        room.close();
    }
}
