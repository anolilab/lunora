import Foundation
import XCTest

@testable import Lunora

/// A subscription error's `retryAfterMs` schedules exactly one cold re-subscribe, which the caller
/// fires through `retryDueSubscriptions(now:)`. Checked against the `subscriptionRetry` golden in
/// `protocol/fixtures/ws-frames.json`.
final class SubscriptionRetryTests: XCTestCase {
    /// Frames and errors the client's callbacks deliver, in arrival order.
    private final class Recorder {
        var frames: [[String: Any]] = []
        var errors: [LunoraSubscriptionError] = []
    }

    // corelibs XCTest (Linux) has no argument-less XCTestCase initialiser.
    #if canImport(Darwin)
    private let helper = ConformanceTests()
    #else
    private let helper = ConformanceTests(name: "helper", testClosure: { _ in })
    #endif

    private func retryGolden() throws -> [String: Any] {
        try XCTUnwrap(helper.fixture("ws-frames.json")["subscriptionRetry"] as? [String: Any])
    }

    /// A client with `sub_1` subscribed on an open socket, holding the golden seed frame and
    /// nothing else. The socket's frames are recorded from the first open onward.
    private func openSubscribed(_ retry: [String: Any], _ recorder: Recorder) throws -> LunoraClient {
        let client = LunoraClient(url: "https://app.example")

        client.attachSocket { recorder.frames.append($0) }
        _ = client.subscribe(
            "messages:list",
            args: ["channel": "general"],
            onData: nil,
            onError: { recorder.errors.append($0) }
        )
        _ = client.handleFrame(helper.frameText(try XCTUnwrap(retry["seedFrame"])))
        recorder.frames.removeAll()

        return client
    }

    /// `openSubscribed`, then the golden hint: returns the client with one retry pending.
    private func hinted(_ retry: [String: Any], _ recorder: Recorder) throws -> LunoraClient {
        let client = try openSubscribed(retry, recorder)

        _ = client.handleFrame(helper.frameText(try XCTUnwrap(retry["hintFrame"])))

        XCTAssertNotNil(client.nextSubscriptionRetryAt, "the golden hint must schedule a retry")

        return client
    }

    func testHintSchedulesOneColdResubscribeAtTheHint() throws {
        let retry = try retryGolden()
        let recorder = Recorder()
        let client = try openSubscribed(retry, recorder)

        let t0 = ProcessInfo.processInfo.systemUptime
        _ = client.handleFrame(helper.frameText(try XCTUnwrap(retry["hintFrame"])))
        let t1 = ProcessInfo.processInfo.systemUptime

        let due = try XCTUnwrap(client.nextSubscriptionRetryAt)

        XCTAssertGreaterThanOrEqual(due, t0 + 5, "the retry must not be due before retryAfterMs")
        XCTAssertLessThanOrEqual(due, t1 + 5, "the retry must be due by retryAfterMs after the hint")

        XCTAssertEqual(client.retryDueSubscriptions(now: due - 0.001), 0)
        XCTAssertTrue(recorder.frames.isEmpty, "nothing may be sent before the retry is due")

        XCTAssertEqual(client.retryDueSubscriptions(now: due), 1)
        XCTAssertEqual(recorder.frames.count, 1)
        XCTAssertEqual(
            helper.canonical(recorder.frames.first),
            helper.canonical(retry["retryFrame"]),
            "the retry frame must be the cold subscribe golden, with no resume cursor"
        )

        XCTAssertEqual(client.retryDueSubscriptions(now: due + 60), 0, "a fired retry must not fire again")
        XCTAssertNil(client.nextSubscriptionRetryAt)
    }

    func testHintLeavesErrorCallbackAsBefore() throws {
        let retry = try retryGolden()
        let recorder = Recorder()
        let client = try openSubscribed(retry, recorder)

        _ = client.handleFrame(helper.frameText(try XCTUnwrap(retry["hintFrame"])))

        XCTAssertEqual(recorder.errors.count, 1, "the error callback must still fire once for a hinted error")
        XCTAssertEqual(recorder.errors.first?.code, "SUBSCRIPTION_REFRESH_FAILED")
    }

    func testLaterHintReplacesPendingRetry() throws {
        let retry = try retryGolden()
        let recorder = Recorder()
        let client = try hinted(retry, recorder)

        let first = try XCTUnwrap(client.nextSubscriptionRetryAt)

        _ = client.handleFrame(helper.frameText(try XCTUnwrap(retry["laterHintFrame"])))

        let second = try XCTUnwrap(client.nextSubscriptionRetryAt)

        XCTAssertGreaterThan(second, first, "a later hint must push the pending retry later")
        XCTAssertEqual(client.retryDueSubscriptions(now: first), 0, "the replaced retry must not fire at its old deadline")
        XCTAssertTrue(recorder.frames.isEmpty)
        XCTAssertEqual(client.retryDueSubscriptions(now: second), 1, "the replacing retry must fire at its new deadline")
    }

    func testAnsweringFramesCancelRetry() throws {
        let retry = try retryGolden()

        for entry in try XCTUnwrap(retry["cancelFrames"] as? [[String: Any]]) {
            let recorder = Recorder()
            let client = try hinted(retry, recorder)

            _ = client.handleFrame(helper.frameText(try XCTUnwrap(entry["frame"])))

            let name = entry["name"] as? String ?? "?"

            XCTAssertNil(client.nextSubscriptionRetryAt, "a \(name) frame must cancel the pending retry")
            XCTAssertEqual(
                client.retryDueSubscriptions(now: ProcessInfo.processInfo.systemUptime + 60), 0,
                "a cancelled retry must never send, even far past its deadline"
            )
            XCTAssertTrue(recorder.frames.isEmpty)
        }
    }

    func testFramesWithoutAValidHintScheduleNothing() throws {
        let retry = try retryGolden()

        for entry in try XCTUnwrap(retry["noRetryFrames"] as? [[String: Any]]) {
            let recorder = Recorder()
            let client = try openSubscribed(retry, recorder)

            _ = client.handleFrame(helper.frameText(try XCTUnwrap(entry["frame"])))

            let name = entry["name"] as? String ?? "?"

            XCTAssertNil(client.nextSubscriptionRetryAt, "a \(name) error must schedule no retry")
        }
    }

    func testUnsubscribeSocketChangesAndCloseCancelRetry() throws {
        let retry = try retryGolden()

        let unsubscribing = LunoraClient(url: "https://app.example")
        let unsubscribingRecorder = Recorder()

        unsubscribing.attachSocket { unsubscribingRecorder.frames.append($0) }

        let unsubscribe = unsubscribing.subscribe(
            "messages:list",
            args: ["channel": "general"],
            onData: nil,
            onError: nil
        )

        _ = unsubscribing.handleFrame(helper.frameText(try XCTUnwrap(retry["seedFrame"])))
        _ = unsubscribing.handleFrame(helper.frameText(try XCTUnwrap(retry["hintFrame"])))
        unsubscribe()

        XCTAssertNil(unsubscribing.nextSubscriptionRetryAt, "an unsubscribe must cancel the pending retry")

        let detached = try hinted(retry, Recorder())

        detached.detachSocket()

        XCTAssertNil(detached.nextSubscriptionRetryAt, "a socket detach must cancel the pending retry")

        let reattached = try hinted(retry, Recorder())

        reattached.attachSocket { _ in }

        XCTAssertNil(reattached.nextSubscriptionRetryAt, "a socket attach must cancel the pending retry")

        let closed = try hinted(retry, Recorder())

        closed.close()

        XCTAssertNil(closed.nextSubscriptionRetryAt, "closing the client must cancel the pending retry")
    }

    func testHintIsClampedToMaxRetryAfter() throws {
        let retry = try retryGolden()
        let recorder = Recorder()
        let client = try openSubscribed(retry, recorder)

        let t0 = ProcessInfo.processInfo.systemUptime

        _ = client.handleFrame(
            helper.frameText(
                [
                    "id": "sub_1",
                    "type": "error",
                    "error": [
                        "code": "SUBSCRIPTION_REFRESH_FAILED",
                        "message": "refresh failed",
                        "retryAfterMs": 3_600_000,
                    ],
                ] as [String: Any])
        )

        let t1 = ProcessInfo.processInfo.systemUptime
        let due = try XCTUnwrap(client.nextSubscriptionRetryAt)

        XCTAssertGreaterThanOrEqual(due, t0 + 60, "a hint above the 60000ms cap must wait the cap")
        XCTAssertLessThanOrEqual(due, t1 + 60, "a hint above the 60000ms cap must not wait longer than it")
    }

    func testUnsubscribeThatOvertakesRetryIsFollowedByAnother() throws {
        let retry = try retryGolden()
        let recorder = Recorder()
        let client = LunoraClient(url: "https://app.example")
        var unsubscribe: LunoraUnsubscribe?
        var armed = false

        client.attachSocket { frame in
            // Another thread unsubscribes after the retry was selected but before its frame is written.
            if armed, frame["type"] as? String == "subscribe" {
                armed = false
                unsubscribe?()
            }
            recorder.frames.append(frame)
        }
        unsubscribe = client.subscribe("messages:list", args: ["channel": "general"], onData: nil)
        _ = client.handleFrame(helper.frameText(try XCTUnwrap(retry["seedFrame"])))
        _ = client.handleFrame(helper.frameText(try XCTUnwrap(retry["hintFrame"])))
        let due = try XCTUnwrap(client.nextSubscriptionRetryAt)
        recorder.frames.removeAll()
        armed = true

        client.retryDueSubscriptions(now: due)

        XCTAssertEqual(recorder.frames.map { $0["type"] as? String }, ["unsubscribe", "subscribe", "unsubscribe"])
    }

    func testSettledThatCutsOffRunKeepsRetry() throws {
        let retry = try retryGolden()
        let client = try openSubscribed(retry, Recorder())

        _ = client.handleFrame(#"{"cursor":13,"data":[{"_id":"m1"}],"epoch":"e1","id":"sub_1","type":"data"}"#)
        _ = client.handleFrame(helper.frameText(try XCTUnwrap(retry["hintFrame"])))
        _ = client.handleFrame(
            #"{"delta":{"key":"m2","op":"insert","row":{"_id":"m2"},"table":"messages"},"id":"sub_1","more":true,"type":"delta"}"#
        )

        // The settled freezes the subscription, so the retry's snapshot is the only thing that recovers it.
        _ = client.handleFrame(#"{"cursor":14,"epoch":"e1","id":"sub_1","type":"settled"}"#)
        XCTAssertNotNil(client.nextSubscriptionRetryAt, "a settled that freezes the subscription must keep the retry")

        _ = client.handleFrame(#"{"cursor":14,"epoch":"e1","id":"sub_1","type":"resume"}"#)
        XCTAssertNotNil(client.nextSubscriptionRetryAt, "a resume a frozen subscription ignores must keep the retry")
    }

    func testLateHintAfterDetachOrCloseSchedulesNothing() throws {
        let retry = try retryGolden()
        let detached = try openSubscribed(retry, Recorder())

        detached.detachSocket()
        _ = detached.handleFrame(helper.frameText(try XCTUnwrap(retry["hintFrame"])))
        XCTAssertNil(detached.nextSubscriptionRetryAt, "a hint arriving after detach must not arm a retry")

        let closed = try openSubscribed(retry, Recorder())

        closed.close()
        _ = closed.handleFrame(helper.frameText(try XCTUnwrap(retry["hintFrame"])))
        XCTAssertNil(closed.nextSubscriptionRetryAt, "a hint arriving after close must not arm a retry")
    }
}
