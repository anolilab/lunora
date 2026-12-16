import { describe, expect, it } from "vitest";

import type { ShardOrderRequest } from "../src/shard-order-streams";
import { ShardOrderStreams } from "../src/shard-order-streams";

const request = (overrides: Partial<ShardOrderRequest> = {}): ShardOrderRequest => {
    return { clientId: "", defaultShard: "__root__", epoch: 0, incarnation: "instance-1", shardKey: undefined, ...overrides };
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

    it("keeps a named non-default shard on its own counter", () => {
        expect.hasAssertions();

        const streams = new ShardOrderStreams();
        const defaults = streams.take(request());
        const other = streams.take(request({ shardKey: "league-7" }));

        expect([defaults.seq, other.seq]).toEqual([1, 1]);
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

        const afterSwitch = streams.take(request({ epoch: 1 }));

        expect(afterSwitch).toMatchObject({ base: 3, seq: 3 });
    });

    it("settling a position from before an identity change leaves the new identity's positions alone", () => {
        expect.hasAssertions();

        const streams = new ShardOrderStreams();
        const before = streams.take(request());
        const after = streams.take(request({ epoch: 1 }));

        before.settle();

        expect(streams.take(request({ epoch: 1 }))).toMatchObject({ base: after.base, seq: 3 });
    });

    it("folds a counter taken under the shard's name before it was learned into the default's, and continues from it", () => {
        expect.hasAssertions();

        const streams = new ShardOrderStreams();

        // Before the name is known, a call that names the default shard is on its own counter.
        const before = [1, 2, 3].map(() => streams.take(request({ defaultShard: undefined, shardKey: "__root__" })));

        expect(before.map((position) => position.seq)).toEqual([1, 2, 3]);

        // The first call after the name is learned continues the same counter rather than restarting at 1.
        expect(streams.take(request())).toMatchObject({ base: 1, seq: 4 });
    });

    it("keeps a folded counter's open positions in the base until they settle", () => {
        expect.hasAssertions();

        const streams = new ShardOrderStreams();
        const first = streams.take(request({ defaultShard: undefined, shardKey: "__root__" }));

        streams.take(request({ defaultShard: undefined, shardKey: "__root__" }));

        const afterFold = streams.take(request());

        expect(afterFold).toMatchObject({ base: 1, seq: 3 });

        first.settle();

        expect(streams.take(request())).toMatchObject({ base: 2, seq: 4 });
    });

    it("keeps a current-identity position taken under the name in the base when the default's counter is from an earlier identity", () => {
        expect.hasAssertions();

        const streams = new ShardOrderStreams();

        // The previous identity's omitted call, whose response then teaches the default's name.
        streams.take(request({ defaultShard: "__root__", epoch: 0 }));

        // The current identity names the default before the name is known, on its own counter.
        const named = streams.take(request({ defaultShard: undefined, epoch: 1, shardKey: "__root__" }));

        expect(named).toMatchObject({ base: 1, seq: 1 });

        // Once the name is known, the next call folds that counter in: the named position is still open, so it holds the base.
        expect(streams.take(request({ epoch: 1 }))).toMatchObject({ base: 1, seq: 2 });
    });

    it("keeps separate counters for separate instances of one client id, so a reload is not held behind the last one", () => {
        expect.hasAssertions();

        const streams = new ShardOrderStreams();

        streams.take(request({ incarnation: "old" }));
        streams.take(request({ incarnation: "old" }));

        expect(streams.take(request({ incarnation: "reloaded" }))).toMatchObject({ base: 1, seq: 1 });
    });
});
