import { describe, test } from "vitest";

import { applyDiff, applyDiffs, applyDiffToSnapshot } from "../src/apply-diff";
import type { RowChange } from "../src/table-diff";
import { backlog, baseRows, makeDiff, nestedInsertDiff, ROW_COUNT, seedRows } from "./apply-diff.shared";

/*
 * `applyDiff` is the client-side replication hot path. Three costs dominate and each gets its own bench: map copying
 * (`applyDiffs` copies once per backlog), derived-id hashing for id-less inserts, and the canonical encoding of their
 * `data` (hence the flat/nested split).
 */

// ---- Fixtures ------------------------------------------------------------

/** A realistic poke: a few inserts, a few updates, a delete — all id-carrying. */
const mixedDiff = makeDiff(
    [
        { data: { id: "row-1000", name: "new-a", score: 1 }, type: "insert" },
        { data: { id: "row-1001", name: "new-b", score: 2 }, type: "insert" },
        { data: { score: 99 }, id: "row-10", type: "update" },
        { data: { score: 98 }, id: "row-20", type: "update" },
        { data: { name: "renamed" }, id: "row-30", type: "update" },
        { id: "row-40", type: "delete" },
    ],
    "diff-mixed",
);

/** Inserts that carry their own `id` — no hashing, just a map set. */
const keyedInsertDiff = makeDiff(
    Array.from({ length: 50 }, (_, index) => {
        return { data: { id: `keyed-${String(index)}`, name: `n-${String(index)}`, score: index }, type: "insert" } satisfies RowChange;
    }),
    "diff-keyed",
);

/** Id-less inserts with a flat payload — every one derives its id by hashing. */
const derivedInsertDiff = makeDiff(
    Array.from({ length: 50 }, (_, index) => {
        return { data: { name: `n-${String(index)}`, score: index, tag: "flat" }, type: "insert" } satisfies RowChange;
    }),
    "diff-derived",
);

const snapshot = new Map<string, ReadonlyMap<string, Record<string, unknown>>>([
    ["comments", seedRows(100)],
    ["posts", seedRows(100)],
    ["users", baseRows],
]);

// ---- Benches -------------------------------------------------------------

describe(`applyDiff — single diff over a ${String(ROW_COUNT)}-row map`, () => {
    test("mixed insert/update/delete (id-carrying)", async ({ bench }) => {
        await bench("mixed insert/update/delete (id-carrying)", () => {
            applyDiff(baseRows, mixedDiff);
        }).run();
    });

    test("50 id-carrying inserts", async ({ bench }) => {
        await bench("50 id-carrying inserts", () => {
            applyDiff(baseRows, keyedInsertDiff);
        }).run();
    });

    test("50 id-less inserts — flat payload (derives ids)", async ({ bench }) => {
        await bench("50 id-less inserts — flat payload (derives ids)", () => {
            applyDiff(baseRows, derivedInsertDiff);
        }).run();
    });

    test("50 id-less inserts — nested payload (derives ids)", async ({ bench }) => {
        await bench("50 id-less inserts — nested payload (derives ids)", () => {
            applyDiff(baseRows, nestedInsertDiff);
        }).run();
    });
});

describe(`applyDiffs — 64-diff catch-up backlog over a ${String(ROW_COUNT)}-row map`, () => {
    test("applyDiffs(backlog)", async ({ bench }) => {
        await bench("applyDiffs(backlog)", () => {
            applyDiffs(baseRows, backlog);
        }).run();
    });
});

describe("applyDiffToSnapshot — 3-table snapshot", () => {
    test("applyDiffToSnapshot(mixed)", async ({ bench }) => {
        await bench("applyDiffToSnapshot(mixed)", () => {
            applyDiffToSnapshot(snapshot, mixedDiff);
        }).run();
    });
});
