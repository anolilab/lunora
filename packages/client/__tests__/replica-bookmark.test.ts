import { describe, expect, it, vi } from "vitest";

import { LunoraClient } from "../src/lunora-client";
import type { FunctionReference } from "../src/types";

/**
 * Read-your-writes across region-local read replicas.
 *
 * The server echoes the CDC cursor a write committed at (`commitCursor`); this
 * client remembers it per shard and sends it back as `x-lunora-min-seq`, which
 * is what stops a replica from answering a later read from a copy that predates
 * that write. Everything here is inert on a deployment with `replicaReads` off —
 * the header is simply ignored.
 */

const fnRef = (ref: string): FunctionReference => {
    return { __lunoraRef: ref };
};

class NoopSocket {
    public readonly readyState = 0;
}

const client = (fetchImpl: typeof fetch): LunoraClient =>
    new LunoraClient({ fetch: fetchImpl, url: "https://app.example", WebSocket: NoopSocket as unknown as typeof WebSocket });

/** The `x-lunora-min-seq` header on the nth captured request, or `undefined` when absent. */
const minSeqOf = (fetchMock: ReturnType<typeof vi.fn<typeof fetch>>, index: number): string | undefined => {
    const [, init] = fetchMock.mock.calls[index] as unknown as [string, RequestInit];

    return (init.headers as Record<string, string>)["x-lunora-min-seq"];
};

describe("replica read-your-writes bookmark", () => {
    it("sends no bookmark before the client has written anything", async () => {
        expect.assertions(1);

        const fetchMock = vi.fn<typeof fetch>(async () => Response.json({ result: [] }));

        await client(fetchMock).query(fnRef("posts:list"), {});

        // Nothing to require yet — the read may be served from any replica
        // inside the staleness window.
        expect(minSeqOf(fetchMock, 0)).toBeUndefined();
    });

    it("requires at least the cursor its own write committed at", async () => {
        expect.assertions(2);

        const fetchMock = vi.fn<typeof fetch>(async () => Response.json({ commitCursor: 17, result: null }));
        const instance = client(fetchMock);

        await instance.mutation(fnRef("posts:add"), { title: "hi" });

        expect(minSeqOf(fetchMock, 0)).toBeUndefined();

        await instance.query(fnRef("posts:list"), {});

        expect(minSeqOf(fetchMock, 1)).toBe("17");
    });

    it("never moves the requirement backwards", async () => {
        expect.assertions(1);

        // Responses can land out of order; taking the lower cursor would let a
        // read be answered from a copy predating a write this client has seen.
        const cursors = [30, 12];
        const fetchMock = vi.fn<typeof fetch>(async () => Response.json({ commitCursor: cursors.shift(), result: null }));
        const instance = client(fetchMock);

        await instance.mutation(fnRef("posts:add"), {});
        await instance.mutation(fnRef("posts:add"), {});
        await instance.query(fnRef("posts:list"), {});

        expect(minSeqOf(fetchMock, 2)).toBe("30");
    });

    it("treats an implicit shard and the server's default-shard name as one shard", async () => {
        expect.assertions(2);

        // Only the server knows that omitting `shardKey` and naming its
        // configured default are the same shard, so it names the default in
        // every answer. Without that, one shard's cursor splits across two client
        // entries and a write under one spelling stops constraining a read under
        // the other.
        const fetchMock = vi.fn<typeof fetch>(async () =>
            Response.json({ commitCursor: 21, result: null }, { headers: { "x-lunora-default-shard": "__root__", "x-lunora-shard-key": "__root__" } }),
        );
        const instance = client(fetchMock);

        // Write with no shard key at all; the response names the shard.
        await instance.mutation(fnRef("posts:add"), {});

        // Read naming that same shard explicitly — the requirement must carry.
        await instance.query(fnRef("posts:list"), {}, { shardKey: "__root__" });

        expect(minSeqOf(fetchMock, 1)).toBe("21");

        // …and the other way around, from the explicit name back to the implicit call.
        await instance.query(fnRef("posts:list"), {});

        expect(minSeqOf(fetchMock, 2)).toBe("21");
    });

    it("files omitted calls under the shard the app reroutes them to, not the default", async () => {
        expect.assertions(4);

        // The app sends an omitted call to the caller's own shard before the worker sees it, so the worker's default is not
        // where that call went.
        let commitCursor = 20;
        const fetchMock = vi.fn<typeof fetch>(async (_url, init) => {
            const { shardKey = "user-1" } = JSON.parse(init?.body as string) as { shardKey?: string };

            commitCursor += 1;

            return Response.json({ commitCursor, result: null }, { headers: { "x-lunora-default-shard": "__root__", "x-lunora-shard-key": shardKey } });
        });
        const instance = client(fetchMock);

        await instance.mutation(fnRef("posts:add"), {});
        await instance.query(fnRef("posts:list"), {}, { shardKey: "__root__" });

        expect(minSeqOf(fetchMock, 1)).toBeUndefined();

        await instance.query(fnRef("posts:list"), {}, { shardKey: "user-1" });

        expect(minSeqOf(fetchMock, 2)).toBe("21");

        await instance.mutation(fnRef("posts:add"), {}, { shardKey: "user-1" });
        await instance.query(fnRef("posts:list"), {});

        expect(minSeqOf(fetchMock, 4)).toBe("24");

        const orderOf = (call: number): (string | undefined)[] => {
            const headers = fetchMock.mock.calls[call]?.[1]?.headers as Record<string, string>;

            return [headers["x-lunora-client-order"], headers["x-lunora-client-order-incarnation"]];
        };

        expect(orderOf(3)).toStrictEqual(["2", orderOf(0)[1]]);
    });

    it("does not read another user's shard cursor, or miss this user's, after an account switch", async () => {
        expect.assertions(4);

        // Each user has a shard, and the two have different cursors.
        const cursors: Record<string, number> = { "user-a": 90, "user-b": 10 };
        const fetchMock = vi.fn<typeof fetch>(async (_url, init) => {
            const user = (init?.headers as Record<string, string>)["authorization"] === "Bearer token-a" ? "user-a" : "user-b";
            const { shardKey = user } = JSON.parse(init?.body as string) as { shardKey?: string };

            return Response.json(
                { commitCursor: cursors[shardKey], result: null },
                { headers: { "x-lunora-default-shard": "__root__", "x-lunora-shard-key": shardKey } },
            );
        });
        const instance = client(fetchMock);

        instance.setAuthToken("token-a", "user-a");
        await instance.mutation(fnRef("posts:add"), {});

        instance.setAuthToken("token-b", "user-b");
        cursors["user-b"] = 95;
        await instance.mutation(fnRef("posts:add"), {}, { shardKey: "user-b" });
        await instance.query(fnRef("posts:list"), {});

        // Where this user's call goes is not known yet, so it asks for the highest cursor and cannot miss the write.
        expect(minSeqOf(fetchMock, 2)).toBe("95");

        instance.setAuthToken("token-a", "user-a");
        await instance.query(fnRef("posts:list"), {});

        expect(minSeqOf(fetchMock, 3)).toBe("95");

        await instance.query(fnRef("posts:list"), {});

        // The answer named the shard, so only that shard's own cursor is asked for.
        expect(minSeqOf(fetchMock, 4)).toBe("90");
        expect(minSeqOf(fetchMock, 0)).toBeUndefined();
    });

    it("asks for the highest cursor when the app sends omitted calls to more than one shard", async () => {
        expect.assertions(1);

        const answers = [
            { commitCursor: 30, shard: "room-1" },
            { commitCursor: 5, shard: "room-2" },
            { commitCursor: undefined, shard: "room-1" },
        ];
        const fetchMock = vi.fn<typeof fetch>(async () => {
            const answer = answers.shift();

            return Response.json(
                { commitCursor: answer?.commitCursor, result: null },
                { headers: { "x-lunora-default-shard": "__root__", "x-lunora-shard-key": answer?.shard ?? "" } },
            );
        });
        const instance = client(fetchMock);

        await instance.mutation(fnRef("posts:add"), {});
        await instance.mutation(fnRef("posts:add"), {});
        await instance.query(fnRef("posts:list"), {});

        expect(minSeqOf(fetchMock, 2)).toBe("30");
    });

    it("keeps the cursor per shard", async () => {
        expect.assertions(2);

        const fetchMock = vi.fn<typeof fetch>(async () => Response.json({ commitCursor: 9, result: null }));
        const instance = client(fetchMock);

        await instance.mutation(fnRef("posts:add"), {}, { shardKey: "tenant-a" });
        await instance.query(fnRef("posts:list"), {}, { shardKey: "tenant-a" });

        expect(minSeqOf(fetchMock, 1)).toBe("9");

        // A different shard has its own timeline; requiring tenant-a's cursor
        // there would demand a position that shard's log may never reach.
        await instance.query(fnRef("posts:list"), {}, { shardKey: "tenant-b" });

        expect(minSeqOf(fetchMock, 2)).toBeUndefined();
    });
});
