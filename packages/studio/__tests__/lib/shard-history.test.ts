import { afterEach, describe, expect, it } from "vitest";

import { forgetRecentShards, loadRecentShards, recordShard } from "../../src/lib/shard-history";

const SCOPE = "alpha";

describe("shardHistory", () => {
    afterEach(() => {
        sessionStorage.clear();
    });

    it("returns an empty list when nothing has been recorded", () => {
        expect.assertions(1);

        expect(loadRecentShards(SCOPE)).toEqual([]);
    });

    it("records a shard and returns it most-recent-first", () => {
        expect.assertions(1);

        recordShard(SCOPE, "room-1");
        recordShard(SCOPE, "room-2");

        expect(loadRecentShards(SCOPE)).toEqual(["room-2", "room-1"]);
    });

    it("de-duplicates and moves a re-used shard to the front", () => {
        expect.assertions(1);

        recordShard(SCOPE, "a");
        recordShard(SCOPE, "b");
        recordShard(SCOPE, "a");

        expect(loadRecentShards(SCOPE)).toEqual(["a", "b"]);
    });

    it("keeps each connection's shards apart, and forgets only the one it is told to", () => {
        expect.assertions(3);

        recordShard("alpha", "room-1");
        recordShard("beta", "room-2");

        expect(loadRecentShards("alpha")).toStrictEqual(["room-1"]);

        forgetRecentShards("alpha");

        expect(loadRecentShards("alpha")).toStrictEqual([]);
        expect(loadRecentShards("beta")).toStrictEqual(["room-2"]);
    });

    it("ignores the empty (root) shard key", () => {
        expect.assertions(1);

        recordShard(SCOPE, "");
        recordShard(SCOPE, "   ");

        expect(loadRecentShards(SCOPE)).toEqual([]);
    });

    it("caps the list at ten entries", () => {
        expect.assertions(2);

        for (let index = 0; index < 15; index += 1) {
            recordShard(SCOPE, `shard-${String(index)}`);
        }

        const recents = loadRecentShards(SCOPE);

        expect(recents).toHaveLength(10);
        // The most recent (shard-14) is first; everything older than shard-5 is dropped.
        expect(recents[0]).toBe("shard-14");
    });
});
