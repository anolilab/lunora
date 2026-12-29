import Foundation
import XCTest

@testable import Lunora

/// A cursor is an integer: a fractional one must not become a resume position.
final class FractionalCursorTests: XCTestCase {
    func testFractionalCursorIsKeptOffTheResumePoint() throws {
        var sent: [[String: Any]] = []
        let client = LunoraClient(url: "https://app.example")
        let handle = client.attachSocket { sent.append($0) }

        _ = client.subscribe("f:q", args: [String: Any](), onData: { _ in })
        _ = handle(#"{"cursor":7,"data":{"n":1},"id":"sub_1","type":"data"}"#)
        _ = handle(#"{"cursor":9.5,"data":{"n":2},"id":"sub_1","type":"data"}"#)

        sent = []
        client.detachSocket()
        _ = client.attachSocket { sent.append($0) }
        client.resendSubscriptions()

        let query = try XCTUnwrap(sent.first { $0["type"] as? String == "subscribe" }?["query"] as? [String: Any])

        XCTAssertEqual(query["sinceSeq"] as? Int, 7)
    }

    func testIntValueRejectsFractionalAndBoolean() {
        XCTAssertEqual(LunoraClient.intValue(NSNumber(value: 9)), 9)
        XCTAssertNil(LunoraClient.intValue(NSNumber(value: 9.5)))
        XCTAssertNil(LunoraClient.intValue(NSNumber(value: true)))
    }
}
