import Foundation
import XCTest

@testable import Lunora

/// An identity switch blanks what a query's subscriber displays: the previous identity's rows must not
/// stay on screen until the new identity's snapshot arrives.
final class IdentityBlankTests: XCTestCase {
    func testSwitchPublishesABlankValueButFirstSignInAndSameIdentityDoNot() {
        let client = LunoraClient(url: "https://app.example")
        var seen: [Any] = []

        let handle = client.attachSocket { _ in }
        _ = client.subscribe("f:q", args: [String: Any](), onData: { seen.append($0) })
        _ = handle(#"{"cursor":3,"data":{"n":1},"epoch":"e","id":"sub_1","type":"data"}"#)

        client.identity = "u1"
        client.identity = "u1"
        XCTAssertEqual(seen.count, 1)

        client.identity = "u2"
        XCTAssertEqual(seen.count, 2)
        XCTAssertTrue(seen[1] is NSNull)
    }
}

/// A switch drops the previous identity's pending optimistic layers with its rows.
final class IdentitySwitchLayersTests: XCTestCase {
    func testAConstantLayerBuiltFromTheOldRowsIsNotDisplayedAfterASwitch() throws {
        let client = LunoraClient(url: "https://app.example")
        var seen: [Any] = []

        client.offlineQueue = LunoraOfflineQueue(queueBeforeFirstConnect: true)
        client.identity = "u1"

        let handle = client.attachSocket { _ in }
        _ = client.subscribe("f:q", args: [String: Any](), onData: { seen.append($0) })
        _ = handle(#"{"cursor":3,"data":[{"_id":"x"}],"epoch":"e","id":"sub_1","type":"data"}"#)
        client.detachSocket(closeCode: 1006, reason: "")

        // A transform that ignores the current value and carries rows read under the first identity.
        var write = LunoraSubmitOptions(functionPath: "f:q", args: [String: Any]())

        write.optimistic = { _ in [["_id": "x"], ["_id": "opt"]] as [[String: Any]] }

        XCTAssertEqual(try client.submit(write).status, .queued)

        client.identity = "u2"

        XCTAssertTrue(seen.last is NSNull)
    }
}
