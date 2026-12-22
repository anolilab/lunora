import Foundation
import XCTest

@testable import Lunora

/// A reconnect rejoins whisper topics in registration order, as the reference does; a topic left and
/// joined again is a new registration and goes to the end.
final class WhisperOrderTests: XCTestCase {
    func testTopicsRejoinInRegistrationOrder() {
        let client = LunoraClient(url: "https://app.example")
        var sent: [[String: Any]] = []
        let send: LunoraFrameSender = { sent.append($0) }

        func rejoined() -> [String] {
            sent = []
            client.detachSocket(closeCode: 1006, reason: "")
            _ = client.attachSocket(send)

            return sent.filter { $0["type"] as? String == "whisper_subscribe" }.compactMap { $0["topic"] as? String }
        }

        _ = client.attachSocket(send)
        let leaveZ = client.whisperSubscribe("z") { _ in }
        _ = client.whisperSubscribe("room:a") { _ in }
        _ = client.whisperSubscribe("m") { _ in }

        XCTAssertEqual(rejoined(), ["z", "room:a", "m"])

        leaveZ()
        _ = client.whisperSubscribe("z") { _ in }

        XCTAssertEqual(rejoined(), ["room:a", "m", "z"])
    }
}
