import { subscriptionFrames } from "@lunora/shard-engine";
import { encodeWire } from "@lunora/wire";
import { describe, expect, it } from "vitest";

import type { MutationDelta } from "../src/delta-merge";
import { applyDelta, resolveDataPayload, UNMERGEABLE_DELTA } from "../src/delta-merge";
import type { ServerDataMessage } from "../src/types";

/** The fixed frame-envelope inputs every case shares. */
const base = { cursorSuffix: "", subId: "sub-1", table: "messages" };

const typesOf = (frames: string[]): string[] => frames.map((frame) => (JSON.parse(frame) as { type: string }).type);

/**
 * The property the whole delta path rests on: whichever frames the server picks,
 * a client that applies them ends up holding EXACTLY the value the server would
 * otherwise have sent as a snapshot.
 *
 * Tested against the two halves together, not each alone, because they can each
 * be self-consistent and still disagree — and when they do the server advances
 * its diff baseline to the value it BELIEVES the client now holds, so the
 * divergence persists silently until a reconnect. This uses the real `applyDelta`
 * rather than a re-implementation that could drift with it.
 */
describe("subscriptionFrames — server/client round-trip", () => {
    /** Apply the chosen frames the way a real client does, and return the value it lands on. */
    const clientValueAfter = (previous: unknown, next: unknown, pageDeltas?: boolean): unknown => {
        const frames = subscriptionFrames({
            ...base,
            nextResult: next,
            pageDeltas,
            previousJson: JSON.stringify(previous),
            snapshotJson: JSON.stringify(next),
        });

        let value = previous;

        for (const frame of frames) {
            const parsed = JSON.parse(frame) as { data?: unknown; delta?: MutationDelta; type: string };

            // A `data` frame replaces wholesale; a `delta` merges in place.
            value = parsed.type === "data" ? parsed.data : (applyDelta(value, parsed.delta as MutationDelta) ?? value);
        }

        return value;
    };

    const roundTrips = (previous: unknown, next: unknown, pageDeltas?: boolean): void => {
        expect(clientValueAfter(previous, next, pageDeltas)).toStrictEqual(next);
    };

    const list = (count: number): Record<string, unknown>[] =>
        Array.from({ length: count }, (_, index) => {
            return { _creationTime: 1000 + index, _id: `r${String(index)}` };
        });

    const asPage = (rows: Record<string, unknown>[]): Record<string, unknown> => {
        return { continueCursor: "c", isDone: false, page: rows };
    };

    it("round-trips an update, an insert, and a delete on a bare list", () => {
        expect.assertions(3);

        const previous = list(20);

        roundTrips(previous, [...previous.slice(0, 19), { ...previous[19], edited: true }]);
        roundTrips(previous, [...previous, { _creationTime: 9999, _id: "new" }]);
        roundTrips(previous, previous.slice(1));
    });

    it("round-trips the same three changes on a paginated result", () => {
        expect.assertions(3);

        const previous = asPage(list(20));

        roundTrips(previous, asPage([...list(20).slice(0, 19), { ...list(20)[19], edited: true }]), true);
        roundTrips(previous, asPage([...list(20), { _creationTime: 9999, _id: "new" }]), true);
        roundTrips(previous, asPage(list(20).slice(1)), true);
    });

    it("round-trips an insert into a list ordered by something other than _creationTime", () => {
        expect.assertions(1);

        // The case that made this check necessary. `.withIndex(...).paginate()`
        // orders by the index fields, so the server's position for a new row need
        // not be where the client's `_creationTime` heuristic would splice it.
        // Here the newcomer sorts mid-list by `priority` but is the NEWEST row, so
        // the heuristic alone would put it at the front of this newest-first list
        // and the two sides would silently disagree from then on.
        const previous = [
            { _creationTime: 5000, _id: "a", priority: 10 },
            { _creationTime: 1000, _id: "b", priority: 20 },
            { _creationTime: 2000, _id: "c", priority: 30 },
        ];

        roundTrips(previous, [previous[0]!, { _creationTime: 9000, _id: "n", priority: 15 }, previous[1]!, previous[2]!]);
    });

    it("still sends a newest-first feed's insert as a delta", () => {
        expect.assertions(2);

        // The case the heuristic exists FOR: a newest-first feed where the new row
        // genuinely belongs at the front. This must stay on the delta path — the
        // order check must not have turned every insert into a snapshot.
        const previous = Array.from({ length: 20 }, (_, index) => {
            return { _creationTime: 9000 - index, _id: `r${String(index)}` };
        });
        const next = [{ _creationTime: 9999, _id: "new" }, ...previous];

        expect(
            typesOf(subscriptionFrames({ ...base, nextResult: next, previousJson: JSON.stringify(previous), snapshotJson: JSON.stringify(next) })),
        ).toStrictEqual(["delta"]);

        roundTrips(previous, next);
    });
});

describe("subscriptionFrames — a page whose other fields change too", () => {
    const both = { ...base, pageDeltas: true, pageEnvelopes: true };

    /** The frames for a change, and the value the client's own merge lands on. */
    const deliver = (previous: unknown, next: unknown, input: { pageDeltas?: boolean; pageEnvelopes?: boolean } = both) => {
        const frames = subscriptionFrames({
            ...base,
            ...input,
            nextResult: next,
            previousJson: JSON.stringify(encodeWire(previous)),
            snapshotJson: JSON.stringify(encodeWire(next)),
        });
        let value = previous;

        for (const frame of frames) {
            value = resolveDataPayload(JSON.parse(frame) as ServerDataMessage, value);
        }

        return { frames, value };
    };

    const message = (index: number): Record<string, unknown> => {
        return { _creationTime: index, _id: `m${String(index)}`, text: `message ${String(index)}, long enough that one row costs less than the page` };
    };

    /** The newest 50 of `count` messages, as a chat reads them. */
    const newest = (count: number): Record<string, unknown> => {
        const page = Array.from({ length: 50 }, (_, index) => message(count - index));

        return { continueCursor: `after-${String(count - 49)}`, isDone: false, page };
    };

    it("sends a new message as two row deltas, with the moved cursor on the last", () => {
        expect.assertions(3);

        const { frames, value } = deliver(newest(100), newest(101));

        expect(frames.map((frame) => JSON.parse(frame) as unknown)).toStrictEqual([
            { delta: { key: "m51", op: "delete", table: "messages" }, id: "sub-1", more: true, type: "delta" },
            {
                delta: { key: "m101", op: "insert", row: message(101), table: "messages" },
                envelope: { continueCursor: "after-52", isDone: false },
                id: "sub-1",
                type: "delta",
            },
        ]);
        expect(value).toStrictEqual(newest(101));
        expect(frames.join("").length).toBeLessThan(JSON.stringify(newest(101)).length / 10);
    });

    it("sends the whole page to a client that did not announce it, also when both kinds share one run", () => {
        expect.assertions(3);

        const next = newest(101);
        const input = {
            ...base,
            diffKey: {},
            nextResult: next,
            pageDeltas: true,
            previousJson: JSON.stringify(newest(100)),
            snapshotJson: JSON.stringify(next),
        };

        expect(typesOf(subscriptionFrames({ ...input, pageEnvelopes: true }))).toStrictEqual(["delta", "delta"]);
        expect(typesOf(subscriptionFrames(input))).toStrictEqual(["data"]);
        expect(typesOf(subscriptionFrames({ ...input, pageEnvelopes: true }))).toStrictEqual(["delta", "delta"]);
    });

    it("carries a removed field and one JSON cannot hold", () => {
        expect.assertions(2);

        const { frames, value } = deliver({ ...newest(100), hint: "gone next time", total: 100n }, { ...newest(101), total: 101n });

        expect(typesOf(frames)).toStrictEqual(["delta", "delta"]);
        expect(value).toStrictEqual({ ...newest(101), total: 101n });
    });

    it("sends the snapshot when an update in the same run would make the client misplace the new row", () => {
        expect.assertions(2);

        const text = "long enough that the two rows cost less than the page";
        const rest = Array.from({ length: 10 }, (_, index) => {
            return { _creationTime: 2, _id: `r${String(index)}`, text };
        });
        // `_creationTime` as a query computed it: moving `a` past the others turns the list the client holds from ascending
        // to descending before the insert reaches it.
        const previous = { continueCursor: "1", isDone: false, page: [{ _creationTime: 1, _id: "a", text }, ...rest] };
        const next = { continueCursor: "2", isDone: false, page: [{ _creationTime: 3, _id: "a", text }, { _creationTime: 1.5, _id: "n", text }, ...rest] };
        const { frames, value } = deliver(previous, next);

        expect(typesOf(frames)).toStrictEqual(["data"]);
        expect(value).toStrictEqual(next);
    });

    it("sends the snapshot when only the other fields changed", () => {
        expect.assertions(2);

        const { frames, value } = deliver(newest(100), { ...newest(100), isDone: true });

        expect(typesOf(frames)).toStrictEqual(["data"]);
        expect(value).toStrictEqual({ ...newest(100), isDone: true });
    });

    it("asks for a snapshot when the held value has no fields beside its rows", () => {
        expect.assertions(1);

        const frame = { delta: { key: "m1", op: "delete", table: "messages" }, envelope: { isDone: true }, id: "sub-1", type: "delta" } as const;

        expect(resolveDataPayload(frame, [message(1), message(2)])).toBe(UNMERGEABLE_DELTA);
    });

    it("lands on the server's value after any sequence of changes", () => {
        expect.assertions(401);

        // A fixed linear congruential sequence, so a failure reproduces.
        let seed = 7;
        const random = (below: number): number => {
            seed = (seed * 48_271) % 2_147_483_647;

            return seed % below;
        };

        let created = 30;
        let rows = Array.from({ length: created }, (_, index) => message(index));

        const changeOne = (step: number): void => {
            const at = random(Math.max(rows.length, 1));
            const kind = random(4);

            if (kind === 0) {
                rows = rows.filter((_, index) => index !== at);
            } else if (kind === 1) {
                rows = rows.map((row, index) => (index === at ? { ...row, edited: step } : row));
            } else {
                rows = [...rows, message(created)];
                created += 1;
            }
        };
        const read = (): Record<string, unknown> => {
            const page = rows.toReversed().slice(0, 20);

            return {
                continueCursor: page.length < 20 ? null : page.at(-1)?.["_id"],
                isDone: rows.length <= 20,
                page,
                ...(random(5) === 0 ? { total: BigInt(rows.length) } : {}),
            };
        };
        const sent = new Set<string>();
        let held: unknown = read();

        for (let step = 0; step < 400; step += 1) {
            for (let change = random(3); change >= 0; change -= 1) {
                changeOne(step);
            }

            const next = read();
            const { frames, value } = deliver(held, next);

            for (const type of typesOf(frames)) {
                sent.add(type);
            }

            expect(value).toStrictEqual(next);

            held = value;
        }

        expect(sent).toStrictEqual(new Set(["data", "delta"]));
    });
});
