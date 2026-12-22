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
