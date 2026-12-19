import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { parseNumber } from "./common.mjs";
import { creditFrame, versionOfBoard } from "./verify.mjs";
import { expectedBoards, versionsBySignature } from "./workload.mjs";

const MUST_BE_POSITIVE_INTEGER = /--total must be an integer at least 1/;
const MUST_BE_GREATER_THAN_ZERO = /greater than 0/;
const MUST_BE_INTEGER = /must be an integer/;
const MUST_BE_AT_MOST_64 = /at most 64/;

describe("versionOfBoard", () => {
    const boards = expectedBoards(20);
    const versionsOf = versionsBySignature(boards);

    it("names the version whose expected board it is", () => {
        for (let version = 0; version <= 20; version++) {
            assert.equal(versionOfBoard(versionsOf, boards[version], 20), version);
        }
    });

    it("rejects a board for a write that has not been sent yet", () => {
        assert.equal(versionOfBoard(versionsOf, boards[7], 6), null);
    });

    it("rejects a board with a missing row", () => {
        assert.equal(versionOfBoard(versionsOf, boards[5].slice(0, 9), 20), null);
    });

    it("rejects a board with a repeated player", () => {
        const rows = boards[5].map((row, i) => (i === 9 ? boards[5][0] : row));

        assert.equal(versionOfBoard(versionsOf, rows, 20), null);
    });

    it("rejects a board that is out of order", () => {
        const rows = [...boards[5]];

        [rows[0], rows[1]] = [rows[1], rows[0]];
        assert.equal(versionOfBoard(versionsOf, rows, 20), null);
    });

    it("rejects an empty board", () => {
        assert.equal(versionOfBoard(versionsOf, [], 20), null);
    });
});

describe("creditFrame", () => {
    const queueOf = (...seqs) => seqs.map((seq) => ({ seq }));

    it("delivers the sample a frame names and coalesces the older ones it skipped", () => {
        const queue = queueOf(1, 2, 3, 4);

        creditFrame(queue, 3, 10);

        assert.deepEqual(
            queue.map((record) => record.seq),
            [4],
        );
    });

    it("never credits a sample the frame does not name", () => {
        const queue = queueOf(1, 2);
        const [first, second] = queue;

        creditFrame(queue, 2, 10);

        assert.equal(first.deliveredAt, undefined);
        assert.equal(first.coalesced, true);
        assert.equal(second.deliveredAt, 10);
        assert.equal(second.coalesced, undefined);
    });

    it("leaves samples newer than the frame waiting", () => {
        const queue = queueOf(5, 6);

        creditFrame(queue, 4, 10);

        assert.deepEqual(
            queue.map((record) => record.seq),
            [5, 6],
        );
        assert.equal(queue[0].deliveredAt, undefined);
        assert.equal(queue[0].coalesced, undefined);
    });

    it("coalesces every waiting sample when a frame jumps past them", () => {
        const queue = queueOf(1, 2, 3);
        const records = [...queue];

        creditFrame(queue, 9, 10);

        assert.equal(queue.length, 0);
        assert.ok(records.every((record) => record.coalesced === true && record.deliveredAt === undefined));
    });
});

describe("parseNumber", () => {
    it("accepts a value inside the bounds", () => {
        assert.equal(parseNumber("visitors", "8", { integer: true, min: 1, max: 64 }), 8);
        assert.equal(parseNumber("seconds", "0.5", { exclusive: true }), 0.5);
        assert.equal(parseNumber("pause", "0", { min: 0 }), 0);
    });

    it("rejects zero where a positive value is needed", () => {
        assert.throws(() => parseNumber("total", "0", { integer: true, min: 1 }), MUST_BE_POSITIVE_INTEGER);
        assert.throws(() => parseNumber("seconds", "0", { exclusive: true }), MUST_BE_GREATER_THAN_ZERO);
    });

    it("rejects NaN and infinities", () => {
        assert.throws(() => parseNumber("warmup", "Infinity", { integer: true }));
        assert.throws(() => parseNumber("concurrency", "abc", { integer: true, min: 1 }));
        assert.throws(() => parseNumber("seconds", "-Infinity", { exclusive: true }));
    });

    it("rejects fractions where an integer is needed", () => {
        assert.throws(() => parseNumber("rounds", "1.5", { integer: true, min: 1 }), MUST_BE_INTEGER);
    });

    it("rejects values above the maximum", () => {
        assert.throws(() => parseNumber("visitors", "100", { integer: true, min: 1, max: 64 }), MUST_BE_AT_MOST_64);
    });
});
