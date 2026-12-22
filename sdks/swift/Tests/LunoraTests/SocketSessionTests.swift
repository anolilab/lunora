import Foundation
import XCTest

@testable import Lunora

/// Credentials planted in the client, in the raw and the percent-encoded spelling
/// `wsURL` writes a hyphen as. A leak can show up in either.
private let secretForms = ["session-token", "session%2Dtoken", "bearer-rpc-secret", "bearer%2Drpc%2Dsecret"]

/// The socket session behaviour: `connect` goes first on every open, the close
/// codes drive token expiry, and whisper topics join and rejoin.
///
/// Each method is an ordinary XCTest and is also the body the manifest dispatch in
/// `testConformanceManifestIsCovered` runs for its name, so the same assertions run
/// whichever way a name is reached.
extension ConformanceTests {
    /// The `type` of each frame, in the order they were sent.
    private func frameTypes(_ frames: [[String: Any]]) -> [String] {
        frames.compactMap { $0["type"] as? String }
    }

    func testConnectFrameFirstAndCarriesSessionToken() throws {
        let frames = try XCTUnwrap(fixture("ws-frames.json")["clientFrames"] as? [String: Any])
        let client = LunoraClient(url: "https://app.example", identity: "user-a", authToken: "bearer-rpc-secret")
        client.clientID = "client-test"
        client.sessionToken = "session-token"

        // Subscribed before the socket opens: its subscribe frame must follow connect.
        client.subscribe("messages:list", args: [String: Any](), onData: nil)

        var sent: [[String: Any]] = []

        client.attachSocket { sent.append($0) }
        client.resendSubscriptions()

        XCTAssertEqual(frameTypes(sent), ["connect", "subscribe"])
        XCTAssertEqual(canonical(sent.first), canonical(withPageDeltaCaps(frames["connect-with-token"])))
        XCTAssertEqual(canonical(LunoraClient.buildConnectFrame(clientID: "client-test", token: "session-token")), canonical(frames["connect-with-token"]))

        XCTAssertFalse(canonical(sent).contains("bearer-rpc-secret"), "the RPC bearer must never ride a socket frame")

        // wsURL percent-encodes hyphens, so a leak can appear in either form.
        for url in [client.wsURL(shardKey: "tenant_a", wsTicket: "ticket-abc"), client.wsURL()] {
            for secret in secretForms {
                XCTAssertFalse(url.contains(secret), "\(url) carries \(secret)")
            }
        }

        let bare = LunoraClient(url: "https://app.example")
        bare.clientID = "client-test"

        var bareSent: [[String: Any]] = []

        bare.attachSocket { bareSent.append($0) }

        XCTAssertEqual(canonical(bareSent.first), canonical(frames["connect-with-page-delta-caps"]))
        XCTAssertNil(bareSent.first?["token"], "no session credential means no token key")
    }

    func testWSURLCarriesOnlyTheAdminTicket() throws {
        let client = LunoraClient(url: "https://app.example", identity: "user-a", authToken: "bearer-rpc-secret")
        client.sessionToken = "session-token"

        let ticketed = client.wsURL(shardKey: "tenant_a", wsTicket: "ticket-abc")
        let query = try XCTUnwrap(URLComponents(string: ticketed)?.queryItems)

        XCTAssertEqual(query.filter { $0.name == "token" }.map(\.value), ["ticket-abc"])

        let untickets = client.wsURL(shardKey: "tenant_a")

        XCTAssertFalse(untickets.contains("token="), "no ticket means no token parameter, even with a session credential set")

        for url in [ticketed, untickets] {
            for secret in secretForms {
                XCTAssertFalse(url.contains(secret), "\(url) carries \(secret)")
            }
        }
    }

    func testAttachSocketCarriesConnectionContext() throws {
        let frames = try XCTUnwrap(fixture("ws-frames.json")["clientFrames"] as? [String: Any])

        let client = LunoraClient(url: "https://app.example")
        client.clientID = "client-test"
        client.sessionToken = "session-token"

        var sent: [[String: Any]] = []

        client.attachSocket({ sent.append($0) }, context: ["roomId": "general"])

        XCTAssertEqual(canonical(sent.first), canonical(withPageDeltaCaps(frames["connect-with-token-and-context"])))

        let bare = LunoraClient(url: "https://app.example")
        bare.clientID = "client-test"

        var bareSent: [[String: Any]] = []

        bare.attachSocket { bareSent.append($0) }

        XCTAssertNil(bareSent.first?["context"], "no context given means no context key")
        XCTAssertEqual(canonical(bareSent.first), canonical(frames["connect-with-page-delta-caps"]))
    }

    func testCloseCodesDriveTokenExpiry() throws {
        let block = try XCTUnwrap(fixture("ws-frames.json")["closeSequences"] as? [String: Any])
        let cases = try XCTUnwrap(block["cases"] as? [[String: Any]])

        var driven: [String] = []
        var errorsChecked = 0

        for testCase in cases {
            let name = testCase["name"] as? String ?? "?"
            let client = LunoraClient(url: "https://app.example")
            var notifications = 0
            var subscriptionErrors = 0
            var credentialRevision = 0

            _ = client.onTokenExpired { notifications += 1 }
            client.subscribe("messages:list", args: [String: Any](), onData: nil, onError: { _ in subscriptionErrors += 1 })

            for step in try XCTUnwrap(testCase["steps"] as? [[String: Any]]) {
                if step["attach"] as? Bool == true {
                    client.attachSocket { _ in }
                } else if let close = step["close"] as? [String: Any] {
                    client.detachSocket(closeCode: LunoraClient.intValue(close["code"]), reason: close["reason"] as? String)
                } else if let frame = step["frame"] {
                    client.handleFrame(frameText(frame))
                } else if step["credentialChange"] as? Bool == true {
                    credentialRevision += 1
                    client.sessionToken = "credential-\(credentialRevision)"
                } else {
                    XCTFail("\(name): unknown step \(step)")
                }
            }

            if let expected = LunoraClient.intValue(testCase["tokenExpiredNotifications"]) {
                XCTAssertEqual(notifications, expected, "\(name): token-expired notifications")
            }

            if let expected = LunoraClient.intValue(testCase["subscriptionErrors"]) {
                XCTAssertEqual(subscriptionErrors, expected, "\(name): subscription errors")
                errorsChecked += 1
            }

            driven.append(name)
        }

        XCTAssertEqual(driven.count, cases.count, "every closeSequences case must be driven")
        // A renamed key must not pass as a smaller, green run. The superseded-socket
        // case is the one a port most often gets wrong, so its absence fails loudly.
        XCTAssertTrue(driven.contains("superseded_socket_refusal_is_not_notified"), "closeSequences must drive the superseded-socket case")
        // The subscription-error branch must run for the cases that carry one.
        XCTAssertEqual(errorsChecked, 2, "closeSequences must carry two cases with subscriptionErrors")
    }

    func testWhisperFramesJoinSendAndDeliver() throws {
        let frames = try XCTUnwrap(fixture("ws-frames.json")["clientFrames"] as? [String: Any])
        let block = try XCTUnwrap(fixture("ws-frames.json")["whisperFrames"] as? [String: Any])
        let serverFrames = try XCTUnwrap(block["serverFrames"] as? [[String: Any]])

        XCTAssertEqual(canonical(LunoraClient.buildWhisperSubscribeFrame(topic: "room:general")), canonical(frames["whisper-subscribe"]))
        XCTAssertEqual(canonical(LunoraClient.buildWhisperUnsubscribeFrame(topic: "room:general")), canonical(frames["whisper-unsubscribe"]))
        XCTAssertEqual(
            canonical(try LunoraClient.buildWhisperFrame(topic: "room:general", data: ["text": "hi"])),
            canonical(frames["whisper-send"])
        )

        let client = LunoraClient(url: "https://app.example")
        client.clientID = "client-test"

        var sent: [[String: Any]] = []

        let sentWhileDetached = try client.whisper("room:general", data: ["text": "hi"])

        XCTAssertFalse(sentWhileDetached, "with no socket attached nothing is sent, and nothing is queued")

        let leave = client.whisperSubscribe("room:general") { _ in }

        client.attachSocket { sent.append($0) }

        XCTAssertTrue(try client.whisper("room:general", data: ["text": "hi"]))

        leave()

        // Whole-array comparison: an index into a short array would trap instead of failing.
        let expected: [Any] = [
            frames["connect-with-page-delta-caps"] as Any,
            frames["whisper-subscribe"] as Any,
            frames["whisper-send"] as Any,
            frames["whisper-unsubscribe"] as Any,
        ]

        XCTAssertEqual(frameTypes(sent), ["connect", "whisper_subscribe", "whisper", "whisper_unsubscribe"])
        XCTAssertEqual(canonical(sent), canonical(expected))

        // Leaving the last listener forgets the topic: a reattach joins nothing.
        client.detachSocket()

        var reattached: [[String: Any]] = []

        client.attachSocket { reattached.append($0) }

        XCTAssertEqual(frameTypes(reattached), ["connect"])

        for testCase in serverFrames {
            let name = testCase["name"] as? String ?? "?"
            let receiver = LunoraClient(url: "https://app.example")
            var received: [Any] = []

            _ = receiver.whisperSubscribe("room:general") { received.append($0) }
            receiver.handleFrame(frameText(testCase["frame"]))

            let delivered = (testCase["delivered"] as? [[String: Any]] ?? [])
                .filter { $0["topic"] as? String == "room:general" }
                .map { $0["value"] }

            XCTAssertEqual(canonical(received), canonical(delivered), name)
        }
    }

    func testClosedRoomRefusesSends() throws {
        let client = LunoraClient(url: "https://app.example")
        client.clientID = "client-test"

        var sent: [[String: Any]] = []

        client.attachSocket { sent.append($0) }

        let room = client.connectRoom("general") { _ in }
        _ = client.whisperSubscribe("room:general") { _ in }
        room.close()

        XCTAssertFalse(try room.send("after close"), "a closed room must report its send as not sent")
        XCTAssertFalse(sent.contains { $0["type"] as? String == "whisper" }, "and must write no whisper frame")
    }

    func testAnEmptySessionTokenIsNoToken() throws {
        let client = LunoraClient(url: "https://app.example")
        var notified = 0

        _ = client.onTokenExpired { notified += 1 }
        client.sessionToken = nil
        client.attachSocket { _ in }
        client.detachSocket(closeCode: 4003, reason: "refused")

        client.sessionToken = ""
        client.attachSocket { _ in }
        client.detachSocket(closeCode: 4003, reason: "refused")

        XCTAssertEqual(notified, 1, "nil and an empty token are one credential, so the refusal is reported once")
    }

    func testAWhisperWithoutDataIsDeliveredAsNull() throws {
        let client = LunoraClient(url: "https://app.example")
        var delivered: [Any] = []

        _ = client.whisperSubscribe("room:general") { delivered.append($0) }
        client.handleFrame(#"{"type":"whisper","topic":"room:general"}"#)

        XCTAssertEqual(delivered.count, 1, "a whisper with no data key is `undefined` on the wire, and listeners hear it")
        XCTAssertTrue(delivered[0] is NSNull)
    }

    func testATopicRefusalReachesOnlyThatTopicsOnError() throws {
        let client = LunoraClient(url: "https://app.example")
        var cursorErrors: [LunoraSubscriptionError] = []
        var typingErrors: [LunoraSubscriptionError] = []
        let ignore: (Any) -> Void = { _ in }

        _ = client.whisperSubscribe("cursors", ignore) { cursorErrors.append($0) }
        _ = client.whisperSubscribe("typing", ignore) { typingErrors.append($0) }
        client.handleFrame(
            #"{"code":"NOT_IMPLEMENTED","error":{"code":"NOT_IMPLEMENTED","docsUrl":"https://lunora.sh/docs/errors#not_implemented","message":"unsupported"},"topic":"cursors","type":"error"}"#
        )

        XCTAssertEqual(cursorErrors.map(\.code), ["NOT_IMPLEMENTED"])
        XCTAssertEqual(cursorErrors.map(\.message), ["unsupported"])
        XCTAssertTrue(typingErrors.isEmpty, "a topic's refusal reaches no other topic")
    }

    func testATopicRefusalReachesALaterListenerUntilTheTopicIsLeft() throws {
        let client = LunoraClient(url: "https://app.example")
        var firstErrors: [String?] = []
        var secondErrors: [String?] = []
        var rejoinedErrors: [String?] = []
        let ignore: (Any) -> Void = { _ in }

        let leaveFirst = client.whisperSubscribe("cursors", ignore) { firstErrors.append($0.code) }
        client.handleFrame(
            #"{"code":"NOT_IMPLEMENTED","error":{"code":"NOT_IMPLEMENTED","message":"unsupported"},"topic":"cursors","type":"error"}"#
        )
        // A second listener sends no join of its own, so it hears the verdict the topic already got.
        let leaveSecond = client.whisperSubscribe("cursors", ignore) { secondErrors.append($0.code) }

        XCTAssertEqual(firstErrors, ["NOT_IMPLEMENTED"])
        XCTAssertEqual(secondErrors, ["NOT_IMPLEMENTED"], "a later listener hears the topic's refusal once")

        leaveFirst()
        leaveSecond()
        // The topic is joined afresh, so neither its first listener nor a later one hears the old verdict.
        for _ in 0..<2 {
            _ = client.whisperSubscribe("cursors", ignore) { rejoinedErrors.append($0.code) }
        }

        XCTAssertTrue(rejoinedErrors.isEmpty, "a refusal is forgotten once its topic is left")
    }

    func testARefusalReadFromAReplacedSocketReachesNobody() throws {
        for code in ["NOT_IMPLEMENTED", "TOO_MANY_WHISPER_TOPICS"] {
            let client = LunoraClient(url: "https://app.example")
            var heard: [String?] = []
            let ignore: (Any) -> Void = { _ in }

            _ = client.whisperSubscribe("cursors", ignore) { heard.append($0.code) }
            let oldSocket = client.attachSocket { _ in }
            client.attachSocket { _ in }
            _ = oldSocket(#"{"error":{"code":"\#(code)","message":"refused"},"topic":"cursors","type":"error"}"#)
            _ = client.whisperSubscribe("cursors", ignore) { heard.append($0.code) }

            XCTAssertTrue(heard.isEmpty, "a replaced socket's \(code) reaches no listener, got \(heard)")
        }
    }

    func testAClosedClientHearsNoRefusalFromItsLastSocket() throws {
        for code in ["NOT_IMPLEMENTED", "TOO_MANY_WHISPER_TOPICS"] {
            let client = LunoraClient(url: "https://app.example")
            var heard: [String?] = []
            let ignore: (Any) -> Void = { _ in }

            _ = client.whisperSubscribe("cursors", ignore) { heard.append($0.code) }
            let socket = client.attachSocket { _ in }
            client.close()
            _ = socket(#"{"error":{"code":"\#(code)","message":"refused"},"topic":"cursors","type":"error"}"#)
            _ = client.whisperSubscribe("cursors", ignore) { heard.append($0.code) }

            XCTAssertTrue(heard.isEmpty, "a refusal read after close reaches no listener, got \(heard)")
        }

        let client = LunoraClient(url: "https://app.example")
        var lateErrors: [String?] = []
        let ignore: (Any) -> Void = { _ in }

        _ = client.whisperSubscribe("cursors", ignore)
        let socket = client.attachSocket { _ in }
        _ = socket(#"{"error":{"code":"NOT_IMPLEMENTED","message":"unsupported"},"topic":"cursors","type":"error"}"#)
        client.close()
        _ = client.whisperSubscribe("cursors", ignore) { lateErrors.append($0.code) }

        XCTAssertTrue(lateErrors.isEmpty, "a closed client replays no verdict its last socket gave, got \(lateErrors)")
    }

    func testOnlyNotImplementedIsATopicVerdict() throws {
        let client = LunoraClient(url: "https://app.example")
        var cursorErrors: [String?] = []
        var typingErrors: [String?] = []
        var lateErrors: [String?] = []
        let ignore: (Any) -> Void = { _ in }

        _ = client.whisperSubscribe("cursors", ignore) { cursorErrors.append($0.code) }
        _ = client.whisperSubscribe("typing", ignore) { typingErrors.append($0.code) }
        client.handleFrame(#"{"error":{"code":"INTERNAL","message":"boom"},"topic":"cursors","type":"error"}"#)
        _ = client.whisperSubscribe("cursors", ignore) { lateErrors.append($0.code) }
        client.handleFrame(#"{"error":{"code":"TOO_MANY_WHISPER_TOPICS","message":"cap reached"},"topic":"cursors","type":"error"}"#)
        _ = client.whisperSubscribe("cursors", ignore) { lateErrors.append($0.code) }

        XCTAssertEqual(cursorErrors, ["TOO_MANY_WHISPER_TOPICS"])
        XCTAssertEqual(typingErrors, ["TOO_MANY_WHISPER_TOPICS"])
        XCTAssertEqual(lateErrors, ["TOO_MANY_WHISPER_TOPICS"], "neither code is kept for a later listener")
    }

    func testARefusalSkipsAListenerAnEarlierOnErrorRemoved() throws {
        for code in ["NOT_IMPLEMENTED", "TOO_MANY_WHISPER_TOPICS"] {
            let client = LunoraClient(url: "https://app.example")
            var secondErrors: [String?] = []
            var leaveSecond: LunoraUnsubscribe?
            let ignore: (Any) -> Void = { _ in }

            _ = client.whisperSubscribe("cursors", ignore) { _ in leaveSecond?() }
            leaveSecond = client.whisperSubscribe("cursors", ignore) { secondErrors.append($0.code) }
            client.handleFrame(#"{"error":{"code":"\#(code)","message":"refused"},"topic":"cursors","type":"error"}"#)

            XCTAssertTrue(secondErrors.isEmpty, "\(code): a listener removed before its turn got \(secondErrors)")
        }
    }

    func testARefusalHandlerCanCloseItsOwnRoom() throws {
        let client = LunoraClient(url: "https://app.example")
        let cap = #"{"error":{"code":"TOO_MANY_WHISPER_TOPICS","message":"cap reached"},"type":"error"}"#
        var heard: [String?] = []
        var cursors: LunoraRoom?

        cursors = client.connectRoom(
            "cursors",
            { _ in },
            onError: { error in
                heard.append(error.code)
                cursors?.close()
            }
        )
        client.handleFrame(cap)
        client.handleFrame(cap)

        XCTAssertEqual(heard, ["TOO_MANY_WHISPER_TOPICS"], "a room its own handler closed hears only that refusal")
    }

    /// A room closed on another thread while its refusal is between the registration check and
    /// `onError`. The close must not return before the callback has run: once it has, the caller
    /// tears down what the callback uses. The dispatcher is held at that point until the close is
    /// waiting for it, or has returned.
    func testACloseOnAnotherThreadWaitsForACheckedRefusal() throws {
        let client = LunoraClient(url: "https://app.example")
        let checked = DispatchSemaphore(value: 0)
        let closeWaitingOrReturned = DispatchSemaphore(value: 0)
        let closerDone = DispatchSemaphore(value: 0)
        let closeReturned = LockedFlag()
        var heardAfterClose: [Bool] = []

        let cursors = client.connectRoom("cursors", { _ in }, onError: { _ in heardAfterClose.append(closeReturned.value) })
        client.whisperRefusalChecked = {
            checked.signal()
            closeWaitingOrReturned.wait()
        }
        client.whisperLeaveAwaitingRefusal = { closeWaitingOrReturned.signal() }

        Thread {
            checked.wait()
            cursors.close()
            closeReturned.set()
            closeWaitingOrReturned.signal()
            closerDone.signal()
        }.start()
        client.handleFrame(#"{"error":{"code":"TOO_MANY_WHISPER_TOPICS","message":"cap reached"},"type":"error"}"#)
        closerDone.wait()

        XCTAssertEqual(
            heardAfterClose,
            [false],
            "a refusal checked before a close on another thread must run before that close returns"
        )
    }

    /// Two threads deliver refusals for two rooms of one client, and each callback, once the other
    /// has started, closes the other's room. A close made inside one of the client's refusal
    /// callbacks does not wait for the other room's callback, which waits on its own close: both
    /// deliveries return, and both rooms are left.
    func testRefusalsOnTwoThreadsClosingEachOthersRoomBothFinish() throws {
        let client = LunoraClient(url: "https://app.example")
        let bothStarted = Latch(count: 2)
        let left = LockedList()
        var rooms: [LunoraRoom?] = [nil, nil]

        _ = client.attachSocket({ frame in
            if frame["type"] as? String == "whisper_unsubscribe", let topic = frame["topic"] as? String { left.append(topic) }
        })

        for index in 0..<2 {
            rooms[index] = client.connectRoom(
                index == 0 ? "a" : "b",
                { _ in },
                onError: { _ in
                    bothStarted.countDown()
                    bothStarted.wait()
                    rooms[1 - index]?.close()
                }
            )
        }

        let finished = ["room:a", "room:b"].map { topic in
            let done = DispatchSemaphore(value: 0)

            Thread {
                client.handleFrame(notImplemented(topic))
                done.signal()
            }.start()

            return done
        }

        for done in finished {
            done.wait()
        }

        XCTAssertEqual(left.values.sorted(), ["room:a", "room:b"], "both rooms are left once both callbacks closed the other's")
    }

    /// Room a's refusal callback hands a refusal for room b to a worker thread and waits for it.
    /// The worker's delivery must not wait for a's callback to return.
    func testARefusalCallbackCanWaitForAWorkerHandlingAnotherRefusal() throws {
        let client = LunoraClient(url: "https://app.example")
        let heard = LockedList()
        let workerReturned = LockedFlag()

        _ = client.connectRoom(
            "a",
            { _ in },
            onError: { _ in
                heard.append("a")

                let done = DispatchSemaphore(value: 0)

                Thread {
                    client.handleFrame(notImplemented("room:b"))
                    workerReturned.set()
                    done.signal()
                }.start()
                done.wait()
            }
        )
        _ = client.connectRoom("b", { _ in }, onError: { _ in heard.append("b") })
        client.handleFrame(notImplemented("room:a"))

        XCTAssertEqual(heard.values, ["a", "b"])
        XCTAssertTrue(workerReturned.value, "the worker's delivery returns")
    }

    /// The first listener's refusal callback attaches a new socket. The second listener survives
    /// the reconnect and is rejoined by the new socket, so the old socket's refusal must not
    /// reach it.
    func testARefusalSkipsAListenerOnceANewSocketIsAttached() throws {
        let client = LunoraClient(url: "https://app.example")
        var secondErrors: [String?] = []
        let ignore: (Any) -> Void = { _ in }

        _ = client.attachSocket({ _ in })
        _ = client.whisperSubscribe("cursors", ignore) { _ in _ = client.attachSocket({ _ in }) }
        _ = client.whisperSubscribe("cursors", ignore) { secondErrors.append($0.code) }
        client.handleFrame(notImplemented("cursors"))

        XCTAssertTrue(secondErrors.isEmpty, "a listener rejoined by a new socket heard the old socket's refusal: \(secondErrors)")
    }

    func testTheTopicCapRefusalReachesEveryTopicUntilItIsLeft() throws {
        let client = LunoraClient(url: "https://app.example")
        var cursorErrors: [String?] = []
        var typingErrors: [String?] = []
        var roomErrors: [String?] = []
        let ignore: (Any) -> Void = { _ in }

        _ = client.whisperSubscribe("cursors", ignore) { cursorErrors.append($0.code) }
        let leaveTyping = client.whisperSubscribe("typing", ignore) { typingErrors.append($0.code) }
        _ = client.connectRoom("general", ignore) { roomErrors.append($0.code) }
        leaveTyping()

        client.handleFrame(
            #"{"code":"TOO_MANY_WHISPER_TOPICS","error":{"code":"TOO_MANY_WHISPER_TOPICS","message":"cap reached"},"type":"error"}"#
        )
        // An id-less error that is not a whisper verdict reaches no whisper callback.
        client.handleFrame(#"{"error":{"code":"INTERNAL","message":"boom"},"type":"error"}"#)

        XCTAssertEqual(cursorErrors, ["TOO_MANY_WHISPER_TOPICS"])
        XCTAssertEqual(roomErrors, ["TOO_MANY_WHISPER_TOPICS"])
        XCTAssertTrue(typingErrors.isEmpty, "a left topic's onError is gone")
    }

    // Compile coverage: the two-argument forms as method references, as before onError existed.
    func testTwoArgumentWhisperFormsResolveAsMethodReferences() throws {
        let client = LunoraClient(url: "https://app.example")
        let subscribe: (String, @escaping (Any) -> Void) -> LunoraUnsubscribe = client.whisperSubscribe
        let connect: (String, @escaping (Any) -> Void) -> LunoraRoom = client.connectRoom
        var heard: [String] = []

        let leave = subscribe("room:general") { heard.append($0 as? String ?? "") }
        let room = connect("other") { heard.append($0 as? String ?? "") }
        _ = client.whisperSubscribe("room:third") { heard.append($0 as? String ?? "") }

        client.handleFrame(#"{"data":"hi","topic":"room:general","type":"whisper"}"#)
        client.handleFrame(#"{"data":"there","topic":"room:other","type":"whisper"}"#)
        client.handleFrame(#"{"data":"again","topic":"room:third","type":"whisper"}"#)
        leave()
        room.close()

        XCTAssertEqual(heard, ["hi", "there", "again"])
    }

    func testWhisperTopicsRejoinAfterReconnect() throws {
        let block = try XCTUnwrap(fixture("ws-frames.json")["whisperFrames"] as? [String: Any])
        let rejoin = try XCTUnwrap(block["rejoinOnReconnect"] as? [String])

        let client = LunoraClient(url: "https://app.example")
        client.clientID = "client-test"

        // Joined while no socket is attached: the join goes out on the next attach, not before.
        _ = client.connectRoom("general") { _ in }

        var first: [[String: Any]] = []

        client.attachSocket { first.append($0) }
        client.detachSocket()

        var second: [[String: Any]] = []

        client.attachSocket { second.append($0) }

        let expectedTypes = ["connect"] + rejoin.map { _ in "whisper_subscribe" }

        for sent in [first, second] {
            XCTAssertEqual(frameTypes(sent), expectedTypes)
            XCTAssertEqual(sent.dropFirst().compactMap { $0["topic"] as? String }, rejoin)
        }
    }
}

/// A count threads lower, and wait on until it reaches zero.
private final class Latch: @unchecked Sendable {
    private let condition = NSCondition()
    private var count: Int

    init(count: Int) {
        self.count = count
    }

    func countDown() {
        condition.lock()
        defer { condition.unlock() }
        count = max(0, count - 1)
        condition.broadcast()
    }

    func wait() {
        condition.lock()
        defer { condition.unlock() }
        while count > 0 { condition.wait() }
    }
}

private func notImplemented(_ topic: String) -> String {
    #"{"error":{"code":"NOT_IMPLEMENTED","message":"unsupported"},"topic":"\#(topic)","type":"error"}"#
}

/// Strings several threads append.
private final class LockedList: @unchecked Sendable {
    private let lock = NSLock()
    private var items: [String] = []

    var values: [String] {
        lock.lock()
        defer { lock.unlock() }
        return items
    }

    func append(_ item: String) {
        lock.lock()
        defer { lock.unlock() }
        items.append(item)
    }
}

/// A flag one thread sets and another reads.
private final class LockedFlag: @unchecked Sendable {
    private let lock = NSLock()
    private var raised = false

    var value: Bool {
        lock.lock()
        defer { lock.unlock() }
        return raised
    }

    func set() {
        lock.lock()
        defer { lock.unlock() }
        raised = true
    }
}
