import Foundation
import XCTest

@testable import Lunora

/// `offline_token_without_identity_is_refused`: dispatched from the manifest
/// driver in `ConformanceTests.swift`, its only entry point.
extension ConformanceTests {
    func caseOfflineTokenWithoutIdentityIsRefused() throws {
        let queue = try XCTUnwrap(fixture("offline-optimistic.json")["offlineQueue"] as? [String: Any])
        let block = try XCTUnwrap(queue["tokenWithoutSubject"] as? [String: Any])
        let code = try XCTUnwrap((queue["identityGate"] as? [String: Any])?["code"] as? String)
        let refused = try XCTUnwrap(block["refusedToken"] as? String)
        let accountSwitch = try XCTUnwrap(block["accountSwitch"] as? [String: Any])
        let queuedUnder = try XCTUnwrap(accountSwitch["queuedUnder"] as? String)
        let queuedToken = try XCTUnwrap(accountSwitch["queuedToken"] as? String)
        let flushedUnder = try XCTUnwrap(accountSwitch["flushedUnder"] as? String)
        let flushedToken = try XCTUnwrap(accountSwitch["flushedToken"] as? String)

        XCTAssertTrue(LunoraClient.refusesCredentials(identity: nil, token: refused), "a token with no identity is refused")

        for (flushAs, flushWith, sends) in [(flushedUnder, flushedToken, false), (queuedUnder, queuedToken, true)] {
            var headers: [String?] = []
            var codes: [String] = []
            let client = LunoraClient(
                url: "https://app.example",
                post: { _, sent, _ in
                    headers.append(sent["authorization"])

                    return (200, Data(#"{"result":null}"#.utf8))
                },
                identity: queuedUnder,
                authToken: queuedToken
            )

            client.offlineQueue = LunoraOfflineQueue(queueBeforeFirstConnect: true)
            client.onMutationSettled { event in
                if let error = event.error as? LunoraAPIError { codes.append(error.code) }
            }
            _ = try client.submit(LunoraSubmitOptions(functionPath: "messages:send"))
            client.identity = flushAs
            client.authToken = flushWith

            let report = client.flushOfflineQueue()

            if sends {
                XCTAssertEqual(headers, ["Bearer \(queuedToken)"], "the same identity and token replay the write")
                XCTAssertEqual(report.committed.count, 1)
            } else {
                XCTAssertEqual(headers, [], "user A's write is never sent with user B's bearer")
                XCTAssertEqual(report.rejected.count, 1)
                XCTAssertEqual(codes, [code])
            }
        }
    }
}

/// A queued write belongs to the identity it was made under, and a token belongs
/// to an identity too, so the identity is set first. Every write goes through
/// `submit` — the path that stamps it — and every flush is the caller's own.
final class TokenIdentityTests: XCTestCase {
    // corelibs XCTest (Linux) has no argument-less XCTestCase initialiser.
    #if canImport(Darwin)
    private let helper = ConformanceTests()
    #else
    private let helper = ConformanceTests(name: "helper", testClosure: { _ in })
    #endif

    private func tokenWithoutSubject() throws -> [String: Any] {
        let queue = try XCTUnwrap(helper.fixture("offline-optimistic.json")["offlineQueue"] as? [String: Any])

        return try XCTUnwrap(queue["tokenWithoutSubject"] as? [String: Any])
    }

    /// A client whose poster records every request's authorization header.
    private final class Recorder {
        var headers: [String?] = []
        var settled: [LunoraMutationSettled] = []
    }

    private func client(
        identity: String? = nil,
        token: String?,
        store: MemoryPersistence? = nil,
        reply: ((LunoraClient, [String: String], Data) -> (Int, Data))? = nil
    ) -> (LunoraClient, Recorder) {
        let recorder = Recorder()
        var owner: LunoraClient?
        let client = LunoraClient(
            url: "https://app.example",
            post: { _, headers, body in
                recorder.headers.append(headers["authorization"])

                if let reply, let owner { return reply(owner, headers, body) }

                return (200, Data(#"{"result":null}"#.utf8))
            },
            identity: identity,
            authToken: token
        )

        owner = client
        client.offlineQueue = LunoraOfflineQueue(queueBeforeFirstConnect: true, persistence: store)
        client.onMutationSettled { recorder.settled.append($0) }

        return (client, recorder)
    }

    /// Sets the pair in the order the rule allows: a token is cleared before the
    /// identity it needs is cleared, and set after the identity it belongs to.
    private func setCredentials(_ client: LunoraClient, identity: String?, token: String?) {
        if token == nil {
            client.authToken = nil
            client.identity = identity
        } else {
            client.identity = identity
            client.authToken = token
        }
    }

    private func queueOne(_ client: LunoraClient) throws {
        XCTAssertEqual(try client.submit(LunoraSubmitOptions(functionPath: "messages:send")).status, .queued)
    }

    func testATokenNeedsItsIdentityAndTheIdentityIsNotClearedUnderAToken() throws {
        let refused = try XCTUnwrap(tokenWithoutSubject()["refusedToken"] as? String)

        XCTAssertTrue(LunoraClient.refusesCredentials(identity: nil, token: refused), "a token with no identity")
        XCTAssertTrue(LunoraClient.refusesCredentials(identity: nil, token: "token-a"), "clearing the identity under a token")
        XCTAssertFalse(LunoraClient.refusesCredentials(identity: "user-a", token: refused), "a token with its identity")
        XCTAssertFalse(LunoraClient.refusesCredentials(identity: "user-a", token: nil), "an identity with no token")
        XCTAssertFalse(LunoraClient.refusesCredentials(identity: nil, token: nil), "signed out")
    }

    func testAWriteQueuedUnderOneIdentityNeverTravelsWithAnother() throws {
        let (client, recorder) = client(identity: "user-a", token: "token-a")

        try queueOne(client)
        client.identity = "user-b"
        client.authToken = "token-b"

        let report = client.flushOfflineQueue()

        XCTAssertEqual(recorder.headers, [], "user A's write must not be sent with user B's bearer")
        XCTAssertEqual(report.rejected.count, 1)
        XCTAssertEqual((recorder.settled.first?.error as? LunoraAPIError)?.code, LunoraOfflineCode.identityChanged)
        XCTAssertEqual(client.pendingMutationCount, 0)
    }

    func testAWriteReplaysUnderTheIdentityAndTokenItWasQueuedWith() throws {
        let (client, recorder) = client(identity: "user-a", token: "token-a")

        try queueOne(client)

        let report = client.flushOfflineQueue()

        XCTAssertEqual(recorder.headers, ["Bearer token-a"])
        XCTAssertEqual(report.committed.count, 1)
    }

    func testAWriteQueuedSignedOutReplaysSignedOut() throws {
        let (client, recorder) = client(token: nil)

        try queueOne(client)

        XCTAssertEqual(client.flushOfflineQueue().committed.count, 1)
        XCTAssertEqual(recorder.headers, [nil])
    }

    /// Nobody is signed in, so whose write it is cannot be told: held, neither
    /// sent nor dropped, until someone signs in again.
    func testAWriteIsHeldWhileNobodyIsSignedIn() throws {
        let store = MemoryPersistence()
        let (client, recorder) = client(identity: "user-a", token: "token-a", store: store)

        try queueOne(client)
        setCredentials(client, identity: nil, token: nil)

        let report = client.flushOfflineQueue()

        XCTAssertEqual(recorder.headers, [], "nothing is sent")
        XCTAssertTrue(recorder.settled.isEmpty && report.rejected.isEmpty, "nothing settles")
        XCTAssertEqual(client.pendingMutationCount, 1, "the write is still queued")
        XCTAssertEqual(store.records.count, 1, "and still persisted")

        setCredentials(client, identity: "user-a", token: "token-a")
        XCTAssertEqual(client.flushOfflineQueue().committed.count, 1)
        XCTAssertEqual(recorder.headers, ["Bearer token-a"])
    }

    /// The identity is the stamp, so it survives the JSON round trip every
    /// persistence adapter makes, and a restored write is judged against the
    /// identity in effect as before.
    func testAnIdentityStampSurvivesPersistence() throws {
        let store = MemoryPersistence()
        let (client, _) = client(identity: "user-a", token: "token-a", store: store)

        try queueOne(client)

        XCTAssertEqual(store.records.first?["identity"] as? String, "user-a")

        for (identity, token, sends) in [("user-a", "token-a", true), ("user-b", "token-b", false)] {
            let (restored, recorder) = self.client(identity: identity, token: token, store: MemoryPersistence(records: store.records))

            _ = try restored.hydrateOfflineQueue()
            _ = restored.flushOfflineQueue()
            XCTAssertEqual(recorder.headers, sends ? ["Bearer token-a"] : [], "restored under \(identity)")
        }
    }

    /// A stored stamp this build does not recognise matches no identity: it is
    /// held while nobody is signed in and rejected once someone is, and it is
    /// written back exactly as it was read.
    func testAStampThisBuildDoesNotKnowMatchesNoIdentity() throws {
        let stored: [String: Any] = ["tokenDigest": "7:lbbjyc:1ujs3qs"]
        let restored = try LunoraQueuedMutation.fromRecord([
            "id": "m1",
            "functionPath": "messages:send",
            "args": [String: Any](),
            "identity": stored,
        ])

        XCTAssertFalse(restored.identity == restored.identity, "it equals no identity, not even itself")
        XCTAssertEqual(restored.identity.replayVerdict(current: .subject("user-a")), .mismatch)
        XCTAssertEqual(restored.identity.replayVerdict(current: .signedOut), .unknown)
        XCTAssertEqual(try restored.record(version: nil)["identity"] as? [String: String], ["tokenDigest": "7:lbbjyc:1ujs3qs"])

        let (client, recorder) = client(identity: "user-a", token: "token-a")

        client.offlineQueue.enqueue(restored)

        XCTAssertEqual(client.flushOfflineQueue().rejected, ["m1"])
        XCTAssertEqual(recorder.headers, [], "it is never sent")
    }

    /// The gate judged the pass against one identity and token, so every request
    /// in that pass carries the token it was judged with: a later chunk must not
    /// go out with token-b.
    func testATokenSwappedMidFlushDoesNotCarryTheRestOfIt() throws {
        let (client, recorder) = client(identity: "user-a", token: "token-a") { owner, _, body in
            owner.authToken = "token-b"

            let calls = ((try? JSONSerialization.jsonObject(with: body)) as? [String: Any])?["calls"] as? [[String: Any]] ?? []
            let results = calls.map { ["id": $0["id"] ?? 0, "body": ["commitCursor": 1, "result": NSNull()]] }

            return (200, try! JSONSerialization.data(withJSONObject: ["results": results]))
        }

        client.offlineQueue = LunoraOfflineQueue(maxItems: lunoraMaxBatchEntries + 1, queueBeforeFirstConnect: true)

        for _ in 0...lunoraMaxBatchEntries { try queueOne(client) }

        XCTAssertEqual(client.flushOfflineQueue().committed.count, lunoraMaxBatchEntries + 1)
        XCTAssertEqual(recorder.headers, ["Bearer token-a", "Bearer token-a"])
    }

    /// The halves of a 413 split belong to the same pass as the batch they split.
    func testASplitAfterATokenSwapKeepsThePassToken() throws {
        var first = true
        let (client, recorder) = client(identity: "user-a", token: "token-a") { owner, _, body in
            owner.authToken = "token-b"

            if first {
                first = false

                return (413, Data("too large".utf8))
            }

            let calls = ((try? JSONSerialization.jsonObject(with: body)) as? [String: Any])?["calls"] as? [[String: Any]]

            if calls == nil { return (200, Data(#"{"result":null}"#.utf8)) }

            let results = calls!.map { ["id": $0["id"] ?? 0, "body": ["result": NSNull()]] }

            return (200, try! JSONSerialization.data(withJSONObject: ["results": results]))
        }

        for _ in 0..<4 { try queueOne(client) }

        XCTAssertEqual(client.flushOfflineQueue().committed.count, 4)
        XCTAssertEqual(recorder.headers, ["Bearer token-a", "Bearer token-a", "Bearer token-a"])
    }

    /// A write stamped signed out belongs to nobody, so it does not replay under
    /// whoever is signed in later. A record with no stamp at all still replays.
    func testASignedOutStampDoesNotReplayUnderAnIdentity() throws {
        let (client, recorder) = client(identity: "user-b", token: "token-b")
        let signedOut = LunoraQueuedMutation(id: "m1", functionPath: "messages:send", args: [String: Any]())

        signedOut.identity = .signedOut
        client.offlineQueue.enqueue(signedOut)

        XCTAssertEqual(client.flushOfflineQueue().rejected, ["m1"])
        XCTAssertEqual(recorder.headers, [])

        client.offlineQueue.enqueue(LunoraQueuedMutation(id: "m2", functionPath: "messages:send", args: [String: Any]()))

        XCTAssertEqual(client.flushOfflineQueue().committed, ["m2"])
        XCTAssertEqual(recorder.headers, ["Bearer token-b"])
    }

    /// Changing the identity FROM a set one to another, or to none, evicts the
    /// previous session; a refresh under the same identity, a token change alone,
    /// and a first sign-in do not.
    func testAnIdentityChangeEvictsThePreviousSession() throws {
        let frames = try helper.fixture("ws-frames.json")
        let block = try XCTUnwrap(frames["identityChange"] as? [String: Any])
        let shape = try XCTUnwrap(frames["shape"] as? [String: Any])
        let transitions: [((String?, String?), (String?, String?), Bool)] = [
            (("user-a", "token-a"), ("user-b", "token-b"), true),
            (("user-a", "token-a"), ("user-a", "token-b"), false),
            (("user-a", "token-a"), ("user-a", nil), false),
            (("user-a", "token-a"), (nil, nil), true),
            ((nil, nil), ("user-a", "token-a"), false),
        ]

        for ((beforeIdentity, beforeToken), (afterIdentity, afterToken), evicts) in transitions {
            let name = "\(beforeIdentity ?? "nil")/\(beforeToken ?? "nil") -> \(afterIdentity ?? "nil")/\(afterToken ?? "nil")"
            let client = LunoraClient(url: "https://app.example", identity: beforeIdentity, authToken: beforeToken)
            var told: [[Any]] = []

            client.attachSocket { _ in }
            client.subscribe("messages:list", args: [String: Any](), onData: { _ in })
            client.handleFrame(helper.frameText(block["queryFrame"]))
            client.subscribeShape("roomMessages", args: ["room": "general"], onRows: { told.append($0) })

            for frame in try XCTUnwrap(shape["pokeSequence"] as? [Any]) {
                client.handleFrame(helper.frameText(frame))
            }

            told.removeAll()
            setCredentials(client, identity: afterIdentity, token: afterToken)

            var resent: [[String: Any]] = []

            client.attachSocket { resent.append($0) }
            client.resendSubscriptions()

            let query = try XCTUnwrap(resent.first { $0["type"] as? String == "subscribe" }?["query"] as? [String: Any])
            let shapeFrame = try XCTUnwrap(resent.first { $0["type"] as? String == "shape_subscribe" })

            XCTAssertEqual(query["sinceSeq"] == nil, evicts, name)
            XCTAssertEqual(shapeFrame["sinceCheckpoint"] == nil, evicts, name)
            XCTAssertEqual(told.count == 1 && told[0].isEmpty, evicts, "\(name): shape callbacks told []")
        }
    }

    func testTheReplayVerdicts() {
        let cases: [(LunoraIdentity, LunoraIdentity, LunoraReplayVerdict)] = [
            (.subject("user-a"), .subject("user-a"), .match),
            (.subject("user-a"), .subject("user-b"), .mismatch),
            (.subject("user-a"), .signedOut, .unknown),
            (.signedOut, .signedOut, .match),
            (.signedOut, .subject("user-a"), .mismatch),
            (.absent, .subject("user-a"), .match),
            (.absent, .signedOut, .match),
        ]

        for (stamped, current, verdict) in cases {
            XCTAssertEqual(stamped.replayVerdict(current: current), verdict, "\(stamped) under \(current)")
        }

        XCTAssertEqual(LunoraIdentity.stamp(identity: nil), .signedOut)
        XCTAssertEqual(LunoraIdentity.stamp(identity: "user-a"), .subject("user-a"))
    }
}
