import { encodeWire } from "@lunora/wire";
import { describe, test } from "vitest";

import { batched } from "../../../tools/bench-batch";
import { subscriptionFrames } from "../src/subscription-delivery";

/**
 * The cost of `subscriptionFrames` scales with the LIST length, not with how much changed: a one-row edit to a
 * 200-row list still pays a 200-row diff, once per subscribed socket.
 *
 * Pure functions over plain data — no DO, no socket, no SQLite.
 *
 * The diff is memoised per `diffKey` (one run's outcome). The change-ratio and fallback cases pass none, so every
 * call pays the full diff a run's first socket pays. The "same result" cases prime one key outside the timed body
 * and pass it, so they measure what every further socket on that run pays.
 */

const row = (index: number, revision: number): Record<string, unknown> => {
    return {
        _creationTime: 1_700_000_000_000 + index,
        _id: `msg_${String(index).padStart(6, "0")}`,
        authorId: `user_${String(index % 50)}`,
        body: `message body number ${String(index)} — ${"lorem ipsum dolor sit amet ".repeat(4)}`,
        channelId: "channels:general",
        editedAt: revision,
    };
};

/** The frame envelope a real CDC-backed shard stamps, so the measurement is not free of it. */
const envelope = { cursorSuffix: `,"cursor":998877,"epoch":"epoch-0000-0000-0001"`, lastMutationId: 42, subId: "sub_12", table: "messages" };

/** A baseline list and a next list in which the first `changed` rows carry a new revision. */
const buildCase = (total: number, changed: number): { nextResult: Record<string, unknown>[]; previousJson: string } => {
    const previous = Array.from({ length: total }, (_, index) => row(index, 1));

    return {
        nextResult: previous.map((existing, index) => (index < changed ? row(index, 2) : existing)),
        previousJson: JSON.stringify(encodeWire(previous)),
    };
};

const LIST_LENGTH = 200;

describe("subscriptionFrames — change ratio", () => {
    for (const changed of [1, LIST_LENGTH / 2, LIST_LENGTH]) {
        const { nextResult, previousJson } = buildCase(LIST_LENGTH, changed);
        const snapshotJson = JSON.stringify(encodeWire(nextResult));

        test(`${String(changed)} of ${String(LIST_LENGTH)} rows changed`, async ({ bench }) => {
            await bench(`${String(changed)} of ${String(LIST_LENGTH)} rows changed`, () => {
                subscriptionFrames({ ...envelope, nextResult, previousJson, snapshotJson });
            }).run();
        });
    }
});

describe("subscriptionFrames — further sockets on the same result and baseline", () => {
    for (const changed of [1, LIST_LENGTH]) {
        const { nextResult, previousJson } = buildCase(LIST_LENGTH, changed);
        const snapshotJson = JSON.stringify(encodeWire(nextResult));
        const diffKey = {};

        // The run's first socket, outside the timed body: it leaves the diff in the memo.
        subscriptionFrames({ ...envelope, diffKey, nextResult, previousJson, snapshotJson });

        test(`${String(changed)} of ${String(LIST_LENGTH)} rows changed, same result ×10000`, async ({ bench }) => {
            await bench(
                `${String(changed)} of ${String(LIST_LENGTH)} rows changed, same result ×10000`,
                batched(10_000, () => {
                    subscriptionFrames({ ...envelope, diffKey, nextResult, previousJson, snapshotJson });
                }),
            ).run();
        });
    }
});

describe("subscriptionFrames — snapshot fallbacks", () => {
    const { nextResult, previousJson } = buildCase(LIST_LENGTH, 0);
    const reordered = nextResult.toReversed();
    // Precomputed, like every other case: the production caller builds the
    // snapshot payload once before calling in (see `pushSubscriptionData`), so
    // encoding it inside the bench body would fold a full 200-row encode plus
    // stringify into the number and overstate what the early-out costs.
    const reorderedSnapshotJson = JSON.stringify(encodeWire(reordered));

    test(`${String(LIST_LENGTH)} rows, survivors reordered → rejected ×100`, async ({ bench }) => {
        await bench(
            `${String(LIST_LENGTH)} rows, survivors reordered → rejected ×100`,
            batched(100, () => {
                subscriptionFrames({ ...envelope, nextResult: reordered, previousJson, snapshotJson: reorderedSnapshotJson });
            }),
        ).run();
    });

    // The shape `.paginate()` returns, and therefore what every `usePaginatedQuery`
    // page subscribes to: an object wrapping the array, not the array itself.
    const paginatedNext = { continueCursor: "c_200", isDone: false, page: nextResult };
    const paginatedPreviousJson = JSON.stringify(encodeWire({ continueCursor: "c_200", isDone: false, page: JSON.parse(previousJson) }));
    const paginatedSnapshotJson = JSON.stringify(encodeWire(paginatedNext));

    test(`paginated { page, isDone, continueCursor } → rejected (not an array) ×10000`, async ({ bench }) => {
        await bench(
            `paginated { page, isDone, continueCursor } → rejected (not an array) ×10000`,
            batched(10_000, () => {
                subscriptionFrames({ ...envelope, nextResult: paginatedNext, previousJson: paginatedPreviousJson, snapshotJson: paginatedSnapshotJson });
            }),
        ).run();
    });
});
