import { describe, expect, it } from "vitest";

import type { ShardOrderRequest } from "../src/shard-order-streams";
import { isOrdered, ShardOrderStreams } from "../src/shard-order-streams";

const request = (overrides: Partial<ShardOrderRequest> = {}): ShardOrderRequest => {
    return {
        clientId: "",
        identity: '"subj:a"',
        incarnation: "instance-1",
        omittedShard: "__root__",
        shardKey: undefined,
        ...overrides,
    };
};

describe("shard order streams", () => {
    it("numbers positions from one and reports the lowest one still open as the base", () => {
        expect.hasAssertions();

        const streams = new ShardOrderStreams();
        const first = streams.take(request());
        const second = streams.take(request());

        expect([first.seq, first.base]).toEqual([1, 1]);
        expect([second.seq, second.base]).toEqual([2, 1]);

        first.settle();

        expect(streams.take(request()).base).toBe(2);
    });

    it("settles a position once, whatever the outcome", () => {
        expect.hasAssertions();

        const streams = new ShardOrderStreams();
        const first = streams.take(request());

        first.settle();
        first.settle();

        expect(streams.take(request())).toMatchObject({ base: 2, seq: 2 });
    });

    it("counts the default shard once, however the call named it", () => {
        expect.hasAssertions();

        const streams = new ShardOrderStreams();
        const omitted = streams.take(request());
        const named = streams.take(request({ shardKey: "__root__" }));

        expect([omitted.seq, named.seq]).toEqual([1, 2]);
    });

    it("counts the shard omitted calls are rerouted to once, and the default on its own", () => {
        expect.hasAssertions();

        const streams = new ShardOrderStreams();
        const omitted = streams.take(request({ omittedShard: "user-1" }));
        const named = streams.take(request({ omittedShard: "user-1", shardKey: "user-1" }));
        const byDefaultName = streams.take(request({ omittedShard: "user-1", shardKey: "__root__" }));

        expect([omitted.seq, named.seq, byDefaultName.seq]).toEqual([1, 2, 1]);
    });

    it("sends a named stream under its own instance name, since omitted calls may turn out to reach that shard", () => {
        expect.hasAssertions();

        const streams = new ShardOrderStreams();
        const named = streams.take(request({ shardKey: "user-1" }));
        const omitted = streams.take(request());

        expect([named.seq, omitted.seq]).toEqual([1, 1]);
        expect(named.incarnation).not.toBe(omitted.incarnation);
        expect(streams.take(request({ omittedShard: "user-1", shardKey: "user-1" }))).toMatchObject({ incarnation: omitted.incarnation, seq: 2 });
    });

    it("keeps a named non-default shard on its own counter", () => {
        expect.hasAssertions();

        const streams = new ShardOrderStreams();
        const defaults = streams.take(request());
        const other = streams.take(request({ shardKey: "league-7" }));

        expect([defaults.seq, other.seq]).toEqual([1, 1]);
    });

    it("counts an empty default name once, without linking a counter to itself", () => {
        expect.hasAssertions();

        const streams = new ShardOrderStreams();
        const omitted = streams.take(request({ omittedShard: "" }));
        const named = streams.take(request({ omittedShard: "", shardKey: "" }));

        expect([omitted.seq, named.seq]).toEqual([1, 2]);
    });

    it("keeps an empty shard name on its own counter when the default is named", () => {
        expect.hasAssertions();

        const streams = new ShardOrderStreams();
        const named = streams.take(request({ omittedShard: "__root__", shardKey: "" }));
        const omitted = streams.take(request({ omittedShard: "__root__", shardKey: undefined }));

        expect([named.seq, omitted.seq]).toEqual([1, 1]);
    });

    it("sends a call that names the default before its name is known without a position", () => {
        expect.hasAssertions();

        // The name is unknown, so the call might be the default. Sent on a counter of its own, it could take a position an
        // omitted call also holds.
        expect(isOrdered(request({ omittedShard: undefined, shardKey: "__root__" }))).toBe(false);
        expect(isOrdered(request({ omittedShard: undefined }))).toBe(true);
        expect(isOrdered(request({ shardKey: "league-7" }))).toBe(true);
    });

    it("keeps separate counters for separate replay client ids", () => {
        expect.hasAssertions();

        const streams = new ShardOrderStreams();
        const live = streams.take(request());
        const replay = streams.take(request({ clientId: "replay-1" }));

        expect([live.seq, replay.seq]).toEqual([1, 1]);
    });

    it("does not hold a new identity's first mutation for positions the previous identity left open", () => {
        expect.hasAssertions();

        const streams = new ShardOrderStreams();

        streams.take(request());
        streams.take(request());

        const afterSwitch = streams.take(request({ identity: '"subj:b"' }));

        expect(afterSwitch).toMatchObject({ base: 1, seq: 1 });
    });

    it("settling a position from before an identity change leaves the new identity's positions alone", () => {
        expect.hasAssertions();

        const streams = new ShardOrderStreams();
        const before = streams.take(request());
        const after = streams.take(request({ identity: '"subj:b"' }));

        before.settle();

        expect(streams.take(request({ identity: '"subj:b"' }))).toMatchObject({ base: after.base, seq: 2 });
    });

    it("a returning identity keeps the positions it left in flight, so its next write waits for them", () => {
        expect.hasAssertions();

        const streams = new ShardOrderStreams();

        // Still in flight when the identity changes and then comes back.
        streams.take(request());
        streams.take(request({ identity: '"subj:b"' }));

        // Its own numbers run on with no gap: the other identity's position is not in this stream.
        expect(streams.take(request())).toMatchObject({ base: 1, seq: 2 });
    });

    it("a relabel of the same account moves the positions in flight to the new label, and settling clears them", () => {
        expect.hasAssertions();

        const streams = new ShardOrderStreams();
        const first = streams.take(request({ identity: "null" }));

        streams.relabel("null", '"subj:a"');

        expect(streams.take(request())).toMatchObject({ base: first.seq, seq: 2 });

        // Position 2 is still open under the new label; settled position 1 no longer holds the base down.
        first.settle();

        expect(streams.take(request())).toMatchObject({ base: 2, seq: 3 });
    });

    it("keeps separate counters for separate instances of one client id, so a reload is not held behind the last one", () => {
        expect.hasAssertions();

        const streams = new ShardOrderStreams();

        streams.take(request({ incarnation: "old" }));
        streams.take(request({ incarnation: "old" }));

        expect(streams.take(request({ incarnation: "reloaded" }))).toMatchObject({ base: 1, seq: 1 });
    });
});
