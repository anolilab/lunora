import Foundation
import XCTest

@testable import Lunora

/// A `subscribe` or `shape_subscribe` the shard refused for the socket's frame budget is re-sent at the
/// hint, a bounded number of times in a row. Checked against `rateLimitRetry` in
/// `protocol/fixtures/ws-frames.json`.
extension ConformanceTests {
    private enum RefusedKind {
        case query
        case shape(resume: Bool)
    }

    /// An attached client holding `sub_1` or `shape_1` with what it sent cleared; the errors its
    /// callback heard are appended to `errors`. A resumed shape has applied the shape poke sequence.
    private func openRefusable(
        _ kind: RefusedKind,
        sent: Box<[[String: Any]]>,
        errors: Box<[LunoraSubscriptionError]>
    ) throws -> LunoraClient {
        let client = LunoraClient(url: "https://app.example")

        client.attachSocket { sent.value.append($0) }

        switch kind {
        case .query:
            _ = client.subscribe(
                "messages:list",
                args: ["channel": "general"],
                onData: nil,
                onError: { errors.value.append($0) }
            )
        case .shape(let resume):
            _ = client.subscribeShape(
                "roomMessages",
                args: ["room": "general"],
                onRows: nil,
                onError: { errors.value.append($0) }
            )

            if resume {
                let shape = try XCTUnwrap(fixture("ws-frames.json")["shape"] as? [String: Any])

                for frame in try XCTUnwrap(shape["pokeSequence"] as? [[String: Any]]) {
                    _ = client.handleFrame(frameText(frame))
                }
            }
        }

        sent.value.removeAll()

        return client
    }

    private func refusalFrame(_ kind: RefusedKind, _ golden: [String: Any]) -> Any? {
        switch kind {
        case .query: return golden["queryRefusalFrame"]
        case .shape: return golden["shapeRefusalFrame"]
        }
    }

    private func retryFrame(_ kind: RefusedKind, _ golden: [String: Any]) -> Any? {
        switch kind {
        case .query: return golden["queryRetryFrame"]
        case .shape(let resume): return golden[resume ? "shapeResumeRetryFrame" : "shapeColdRetryFrame"]
        }
    }

    func caseSubscribeRefusedForRateIsRetriedAtTheHint() throws {
        let golden = try XCTUnwrap(fixture("ws-frames.json")["rateLimitRetry"] as? [String: Any])
        let delay = try XCTUnwrap(golden["retryAfterMs"] as? Double) / 1000
        let attempts = try XCTUnwrap(golden["maxAttempts"] as? Int)
        let resets = try XCTUnwrap(golden["resetFrames"] as? [[String: Any]])

        // One retry, at the hint, cold for a query and a fresh shape, from the checkpoint for a resumed one.
        for kind in [RefusedKind.query, .shape(resume: false), .shape(resume: true)] {
            let sent = Box<[[String: Any]]>([])
            let errors = Box<[LunoraSubscriptionError]>([])
            let client = try openRefusable(kind, sent: sent, errors: errors)
            let before = ProcessInfo.processInfo.systemUptime

            _ = client.handleFrame(frameText(try XCTUnwrap(refusalFrame(kind, golden))))

            let after = ProcessInfo.processInfo.systemUptime
            let due = try XCTUnwrap(client.nextSubscriptionRetryAt, "the refusal must schedule a retry")

            XCTAssertEqual(errors.value.map { $0.code }, ["TOO_MANY_FRAMES"], "the refusal still reaches the subscriber")
            XCTAssertTrue(before + delay <= due && due <= after + delay, "the deadline is the hint from now")
            XCTAssertEqual(client.retryDueSubscriptions(now: due - 0.001), 0)
            XCTAssertTrue(sent.value.isEmpty, "nothing is sent before the hint has elapsed")
            XCTAssertEqual(client.retryDueSubscriptions(now: due), 1)
            XCTAssertEqual(sent.value.count, 1)
            XCTAssertEqual(canonical(sent.value.first), canonical(retryFrame(kind, golden)))
            XCTAssertEqual(client.retryDueSubscriptions(now: due + 60), 0, "the retry fires once")
            XCTAssertNil(client.nextSubscriptionRetryAt)
        }

        // Bounded: after `maxAttempts` re-sends the next refusal is reported and schedules nothing.
        for kind in [RefusedKind.query, .shape(resume: false)] {
            let sent = Box<[[String: Any]]>([])
            let errors = Box<[LunoraSubscriptionError]>([])
            let client = try openRefusable(kind, sent: sent, errors: errors)
            let refusal = frameText(try XCTUnwrap(refusalFrame(kind, golden)))

            for _ in 0..<attempts {
                _ = client.handleFrame(refusal)

                let due = try XCTUnwrap(client.nextSubscriptionRetryAt, "a refusal within the bound schedules a retry")

                XCTAssertEqual(client.retryDueSubscriptions(now: due), 1)
            }

            XCTAssertEqual(sent.value.count, attempts)

            _ = client.handleFrame(refusal)

            XCTAssertNil(client.nextSubscriptionRetryAt, "past the bound nothing is scheduled")
            XCTAssertEqual(client.retryDueSubscriptions(now: ProcessInfo.processInfo.systemUptime + 3600), 0)
            XCTAssertEqual(sent.value.count, attempts)
            XCTAssertEqual(errors.value.count, attempts + 1, "every refusal was reported")
        }

        // Only a rate-limit refusal is counted: a refresh-failure hint always schedules a retry.
        let hintSent = Box<[[String: Any]]>([])
        let hinted = try openRefusable(.query, sent: hintSent, errors: Box<[LunoraSubscriptionError]>([]))
        let hint = try XCTUnwrap(fixture("ws-frames.json")["subscriptionRetry"] as? [String: Any])

        for _ in 0..<(attempts + 2) {
            _ = hinted.handleFrame(frameText(try XCTUnwrap(hint["hintFrame"])))

            XCTAssertNotNil(hinted.nextSubscriptionRetryAt, "only a rate-limit refusal is counted")
        }

        // The app's own limiter's code on a refresh failure is a refresh-failure hint too: every one is
        // reported and its retry is never ended by the bound.
        for kind in [RefusedKind.query, .shape(resume: false)] {
            let sent = Box<[[String: Any]]>([])
            let errors = Box<[LunoraSubscriptionError]>([])
            let client = try openRefusable(kind, sent: sent, errors: errors)
            let appKey: String
            switch kind {
            case .query: appKey = "queryAppRefusalFrame"
            case .shape: appKey = "shapeAppRefusalFrame"
            }
            let appRefusal = frameText(try XCTUnwrap(golden[appKey]))

            for _ in 0..<(attempts + 2) {
                _ = client.handleFrame(appRefusal)

                let due = try XCTUnwrap(client.nextSubscriptionRetryAt, "the app's own limiter's hint is never ended by the bound")

                XCTAssertEqual(client.retryDueSubscriptions(now: due), 1)
            }

            XCTAssertEqual(sent.value.count, attempts + 2, "every app-level refusal is re-sent")
            XCTAssertEqual(errors.value.map { $0.code }, Array(repeating: "TOO_MANY_REQUESTS", count: attempts + 2))
        }

        // Its seed refused by the same limiter arrives with no hint: reported once, nothing scheduled.
        for kind in [RefusedKind.query, .shape(resume: false)] {
            let sent = Box<[[String: Any]]>([])
            let errors = Box<[LunoraSubscriptionError]>([])
            let client = try openRefusable(kind, sent: sent, errors: errors)
            let seedKey: String
            switch kind {
            case .query: seedKey = "queryAppSeedRefusalFrame"
            case .shape: seedKey = "shapeAppSeedRefusalFrame"
            }

            _ = client.handleFrame(frameText(try XCTUnwrap(golden[seedKey])))

            XCTAssertNil(client.nextSubscriptionRetryAt, "a hint-less refusal schedules nothing")
            XCTAssertEqual(client.retryDueSubscriptions(now: ProcessInfo.processInfo.systemUptime + 3600), 0)
            XCTAssertTrue(sent.value.isEmpty)
            XCTAssertEqual(errors.value.map { $0.code }, ["TOO_MANY_REQUESTS"])
        }

        // An answer to the id restarts the count.
        for reset in resets {
            let kind: RefusedKind = reset["kind"] as? String == "shape" ? .shape(resume: false) : .query
            let sent = Box<[[String: Any]]>([])
            let errors = Box<[LunoraSubscriptionError]>([])
            let client = try openRefusable(kind, sent: sent, errors: errors)
            let refusal = frameText(try XCTUnwrap(refusalFrame(kind, golden)))

            // `delta`, `resume` and `settled` only apply to a subscription that holds a base.
            if case .query = kind { _ = client.handleFrame(frameText(try XCTUnwrap(golden["querySeedFrame"]))) }

            for _ in 0..<attempts {
                _ = client.handleFrame(refusal)
                _ = client.retryDueSubscriptions(now: try XCTUnwrap(client.nextSubscriptionRetryAt))
            }

            _ = client.handleFrame(frameText(try XCTUnwrap(reset["frame"])))
            sent.value.removeAll()

            for _ in 0..<attempts {
                _ = client.handleFrame(refusal)

                let due = try XCTUnwrap(client.nextSubscriptionRetryAt, "the count starts over after \(reset["name"] as? String ?? "an answer")")

                _ = client.retryDueSubscriptions(now: due)
            }

            XCTAssertEqual(sent.value.count, attempts)
        }

        // A new socket owes its retries afresh, whether or not the old one was detached first.
        for kind in [RefusedKind.query, .shape(resume: false)] {
            for detachFirst in [true, false] {
                let client = try openRefusable(kind, sent: Box<[[String: Any]]>([]), errors: Box<[LunoraSubscriptionError]>([]))
                let refusal = frameText(try XCTUnwrap(refusalFrame(kind, golden)))

                for _ in 0..<attempts {
                    _ = client.handleFrame(refusal)
                    _ = client.retryDueSubscriptions(now: try XCTUnwrap(client.nextSubscriptionRetryAt))
                }

                _ = client.handleFrame(refusal)
                XCTAssertNil(client.nextSubscriptionRetryAt, "the bound is spent")

                if detachFirst { client.detachSocket() }

                client.attachSocket { _ in }
                _ = client.handleFrame(refusal)

                XCTAssertNotNil(client.nextSubscriptionRetryAt, "a new socket owes its retries afresh")
            }
        }

        // Unsubscribing and detaching both cancel a pending shape retry.
        let sent = Box<[[String: Any]]>([])
        let client = LunoraClient(url: "https://app.example")

        client.attachSocket { sent.value.append($0) }

        let unsubscribe = client.subscribeShape("roomMessages", args: ["room": "general"], onRows: nil, onError: nil)

        _ = client.handleFrame(frameText(try XCTUnwrap(golden["shapeRefusalFrame"])))
        sent.value.removeAll()
        unsubscribe()

        XCTAssertNil(client.nextSubscriptionRetryAt)
        XCTAssertEqual(client.retryDueSubscriptions(now: ProcessInfo.processInfo.systemUptime + 3600), 0)
        XCTAssertEqual(sent.value.count, 1)
        XCTAssertEqual(sent.value.first?["type"] as? String, "shape_unsubscribe")

        _ = client.subscribeShape("roomMessages", args: ["room": "general"], onRows: nil, onError: nil)

        var second = try XCTUnwrap(golden["shapeRefusalFrame"] as? [String: Any])

        second["id"] = "shape_2"
        _ = client.handleFrame(frameText(second))
        client.detachSocket()

        XCTAssertNil(client.nextSubscriptionRetryAt, "a detach cancels the pending retry")
    }
}

/// A reference cell, so an escaping socket callback and the test body see one array.
final class Box<Value> {
    var value: Value

    init(_ value: Value) { self.value = value }
}
