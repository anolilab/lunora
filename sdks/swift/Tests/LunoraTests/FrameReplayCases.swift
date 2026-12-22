import Foundation
import XCTest

@testable import Lunora

/// Replays `protocol/fixtures/frame-replay.json` through this port and compares with the reference.
///
/// Each case drives one fresh client through its steps and checks what the reference client
/// observably did: every callback in order, and every subscription frame sent. The file's
/// `$comment` defines the step vocabulary.
extension ConformanceTests {
    /// The three frames a `generatedPoke` step stands for.
    private func expandGeneratedPoke(_ poke: [String: Any]) throws -> [[String: Any]] {
        var rowsPatch: [[String: Any]] = []

        for ops in try XCTUnwrap(poke["ops"] as? [[String: Any]]) {
            let from = try XCTUnwrap(ops["from"] as? Int)
            let to = try XCTUnwrap(ops["to"] as? Int)
            let step = ops["step"] as? Int ?? 1
            let op = try XCTUnwrap(ops["op"] as? String)

            for index in stride(from: from, through: to, by: step) {
                let key = "m\(index)"

                if op == "delete" {
                    rowsPatch.append(["key": key, "op": "delete", "table": "messages"])
                } else {
                    var value: [String: Any] = ["_id": key, "n": index]
                    if let text = ops["text"] { value["text"] = text }
                    rowsPatch.append(["key": key, "op": op, "table": "messages", "value": value])
                }
            }
        }

        var start: [String: Any] = ["type": "pokeStart", "pokeId": poke["pokeId"] as Any]
        var part: [String: Any] = [
            "type": "pokePart", "pokeId": poke["pokeId"] as Any, "shapeId": poke["shapeId"] as Any, "rowsPatch": rowsPatch,
        ]
        var end: [String: Any] = ["type": "pokeEnd", "pokeId": poke["pokeId"] as Any]

        if let epoch = poke["epoch"] {
            start["epoch"] = epoch
            end["epoch"] = epoch
        }
        if poke["reset"] as? Bool == true { part["reset"] = true }
        if let checkpoint = poke["checkpoint"] { end["checkpoint"] = checkpoint }

        return [start, part, end]
    }

    /// The minted id of a subscription, known only once its `subscribe` frame has gone out.
    private final class ReplayID {
        var value = ""
    }

    /// Drives `testCase` through one client and returns what it observably did.
    private func replay(_ testCase: [String: Any], frameTypes: [String]) throws -> [String: Any] {
        var wire: [[String: Any]] = []
        var events: [[String: Any]] = []
        var handles: [String: LunoraUnsubscribe] = [:]
        let client = LunoraClient(url: "https://app.example")
        client.clientID = "client-test"

        let sender: LunoraFrameSender = { wire.append($0) }
        client.attachSocket(sender)

        func subscriptionFrames() -> [[String: Any]] {
            wire.filter { frameTypes.contains($0["type"] as? String ?? "") }
        }
        func lastSentID(_ kind: String) throws -> String {
            try XCTUnwrap(subscriptionFrames().last { $0["type"] as? String == kind }?["id"] as? String)
        }
        let rowsByID = testCase["compareRowsBy"] as? String == "_id"
        func rowsOf(_ rows: [Any]) throws -> Any {
            rowsByID ? rows.map { ($0 as? [String: Any])?["_id"] as Any } : try Wire.encode(rows)
        }

        for step in try XCTUnwrap(testCase["steps"] as? [[String: Any]]) {
            if let spec = step["subscribe"] as? [String: Any] {
                let holder = ReplayID()
                let handle = client.subscribe(
                    try XCTUnwrap(spec["functionPath"] as? String),
                    args: spec["args"],
                    onData: { value in
                        events.append(["id": holder.value, "value": (try? Wire.encode(value)) as Any])
                    },
                    onError: { error in events.append(["error": error.code as Any, "id": holder.value]) }
                )
                holder.value = try lastSentID("subscribe")
                handles[holder.value] = handle
            } else if let spec = step["subscribeShape"] as? [String: Any] {
                let holder = ReplayID()
                let handle = client.subscribeShape(
                    try XCTUnwrap(spec["name"] as? String),
                    args: spec["args"],
                    onRows: { rows in
                        events.append(["id": holder.value, "rows": (try? rowsOf(rows)) as Any])
                    },
                    onError: { error in events.append(["error": error.code as Any, "id": holder.value]) }
                )
                holder.value = try lastSentID("shape_subscribe")
                handles[holder.value] = handle
            } else if let id = step["unsubscribe"] as? String {
                try XCTUnwrap(handles[id])()
            } else if let id = step["unsubscribeShape"] as? String {
                try XCTUnwrap(handles[id])()
            } else if let frame = step["frame"] {
                client.handleFrame(String(decoding: try JSONSerialization.data(withJSONObject: frame), as: UTF8.self))
            } else if let poke = step["generatedPoke"] as? [String: Any] {
                for frame in try expandGeneratedPoke(poke) {
                    client.handleFrame(String(decoding: try JSONSerialization.data(withJSONObject: frame), as: UTF8.self))
                }
            } else if let elapse = step["elapse"] as? Int {
                client.retryDueSubscriptions(now: ProcessInfo.processInfo.systemUptime + Double(elapse) / 1000)
            } else if step["reconnect"] as? Bool == true {
                client.detachSocket()
                client.attachSocket(sender)
                client.resendSubscriptions()
            } else {
                XCTFail("unknown step \(step)")
            }
        }

        client.close()

        return ["events": events, "sent": subscriptionFrames()]
    }

    func caseFrameReplayMatchesReference() throws {
        let replayFile = try fixture("frame-replay.json")
        let frameTypes = try XCTUnwrap(replayFile["subscriptionFrameTypes"] as? [String])
        let cases = try XCTUnwrap(replayFile["cases"] as? [[String: Any]])

        XCTAssertFalse(cases.isEmpty, "frame-replay.json must carry cases")

        for testCase in cases {
            let name = testCase["name"] as? String ?? "?"
            let got = try replay(testCase, frameTypes: frameTypes)

            XCTAssertEqual(canonical(got), canonical(testCase["expect"]), "frame replay case \(name)")
        }
    }

    /// Not in `protocol/conformance-cases.json` yet, so the manifest does not reach it.
    func testFrameReplayMatchesReference() throws {
        try caseFrameReplayMatchesReference()
    }
}

extension ConformanceTests {
    /// Runs the `subscriptionRetry` golden tests of ``SubscriptionRetryTests``, which also run standalone.
    func caseSubscriptionRetryGoldens() throws {
        let suite = SubscriptionRetryTests.defaultTestSuite

        suite.run()

        XCTAssertGreaterThan(suite.testCaseCount, 0, "the subscriptionRetry golden tests must exist")
        XCTAssertTrue(suite.testRun?.hasSucceeded ?? false, "the subscriptionRetry golden tests must pass")
    }
}
