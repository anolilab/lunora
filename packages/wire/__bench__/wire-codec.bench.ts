import { describe, test } from "vitest";

import { batched } from "../../../tools/bench-batch";
import { decodeDocument, decodeWire, encodeWire, parseWire, stableWireKey } from "../src";

// A query result shaped like a typical subscription payload: pure JSON, which is
// what nearly every frame carries, so the plain-object/array path dominates.
const rows = Array.from({ length: 200 }, (_, index) => {
    return {
        _creationTime: 1_700_000_000_000 + index,
        _id: `doc_${String(index).padStart(8, "0")}`,
        author: { id: `user_${String(index % 17)}`, name: "Ada Lovelace" },
        body: "The quick brown fox jumps over the lazy dog",
        done: index % 2 === 0,
        score: index * 1.5,
        tags: ["alpha", "beta", "gamma"],
    };
});

const args = { channel: "general", cursor: null, filter: { done: false, tags: ["alpha"] }, limit: 50 };

const idListArgs = { filter: { done: false }, ids: Array.from({ length: 100 }, (_, index) => `doc_${String(index)}`) };

const encodedRows = structuredClone(encodeWire(rows));

describe("encodeWire", () => {
    test("200-row query result ×100", async ({ bench }) => {
        await bench(
            "200-row query result ×100",
            batched(100, () => {
                encodeWire(rows);
            }),
        ).run();
    });

    test("small args object ×10000", async ({ bench }) => {
        await bench(
            "small args object ×10000",
            batched(10_000, () => {
                encodeWire(args);
            }),
        ).run();
    });
});

describe("decodeWire", () => {
    test("200-row query result ×100", async ({ bench }) => {
        await bench(
            "200-row query result ×100",
            batched(100, () => {
                decodeWire(encodedRows);
            }),
        ).run();
    });
});

const rowsText = JSON.stringify(encodedRows);
const taggedRowsText = JSON.stringify(
    encodeWire(
        rows.map((row, index) => {
            return { ...row, version: BigInt(index) };
        }),
    ),
);
const documentText = JSON.stringify(rows[0]);

describe("parseWire", () => {
    test("200-row query result ×100", async ({ bench }) => {
        await bench(
            "200-row query result ×100",
            batched(100, () => {
                parseWire(rowsText);
            }),
        ).run();
    });

    test("200-row query result with a bigint per row", async ({ bench }) => {
        await bench("200-row query result with a bigint per row", () => {
            parseWire(taggedRowsText);
        }).run();
    });
});

describe("decodeDocument", () => {
    test("one stored row ×10000", async ({ bench }) => {
        await bench(
            "one stored row ×10000",
            batched(10_000, () => {
                decodeDocument(documentText);
            }),
        ).run();
    });
});

describe("stableWireKey", () => {
    test("small args object ×10000", async ({ bench }) => {
        await bench(
            "small args object ×10000",
            batched(10_000, () => {
                stableWireKey(args);
            }),
        ).run();
    });

    test("args with a 100-id array ×1000", async ({ bench }) => {
        await bench(
            "args with a 100-id array ×1000",
            batched(1000, () => {
                stableWireKey(idListArgs);
            }),
        ).run();
    });
});
