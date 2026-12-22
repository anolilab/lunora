import Foundation
import XCTest

@testable import Lunora

/// A shape view keeps insertion order across deletes: survivors stay put, and a key deleted then
/// set again in one poke moves to the end.
final class ShapeOrderTests: XCTestCase {
    func testViewOrderAcrossDeletesInOnePoke() throws {
        let client = LunoraClient(url: "https://app.example")
        var last: [String] = []

        client.attachSocket { _ in }
        client.subscribeShape("s", onRows: { rows in last = rows.compactMap { ($0 as? [String: Any])?["_id"] as? String } })

        func poke(_ id: String, _ checkpoint: Int, _ operations: [[String: Any]]) throws {
            let frames: [[String: Any]] = [
                ["type": "pokeStart", "pokeId": id],
                ["type": "pokePart", "pokeId": id, "shapeId": "shape_1", "rowsPatch": operations],
                ["type": "pokeEnd", "pokeId": id, "checkpoint": checkpoint],
            ]

            for frame in frames {
                client.handleFrame(String(decoding: try JSONSerialization.data(withJSONObject: frame), as: UTF8.self))
            }
        }
        func upsert(_ key: String) -> [String: Any] { ["op": "upsert", "key": key, "value": ["_id": key]] }
        func remove(_ key: String) -> [String: Any] { ["op": "delete", "key": key] }

        try poke("p1", 1, [upsert("a"), upsert("b"), upsert("c"), upsert("d")])
        XCTAssertEqual(last, ["a", "b", "c", "d"])

        try poke("p2", 2, [remove("b"), remove("zzz"), remove("d")])
        XCTAssertEqual(last, ["a", "c"])

        try poke("p3", 3, [remove("a"), upsert("c"), upsert("a"), upsert("e")])
        XCTAssertEqual(last, ["c", "a", "e"])

        // The same key deleted and set more than once in one poke ends where its last op leaves it.
        try poke("p4", 4, [remove("c"), upsert("c"), remove("c"), upsert("c"), remove("e"), upsert("e"), remove("e")])
        XCTAssertEqual(last, ["a", "c"])
    }
}
