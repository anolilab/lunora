import { describe, expect, it } from "vitest";

import type { RemoteWrite, RemoteWriteOwnerView } from "../src/remote-writes";
import {
    parseRemoteWriteSet,
    recordRemoteWrites,
    refuseRemoteWrites,
    remoteWriteConflictError,
    replayRemoteWrites,
    validateRemoteWriteSet,
} from "../src/remote-writes";
import { RLS_UNWRAP_SYMBOL } from "../src/rls-guard";
import type { DatabaseWriterLike } from "../src/schema-types";

/**
 * Plan 798 phase 2: a `lunora dev --allow-remote-writes` mutation's logical writes are recorded on the mirror,
 * validated against the deployed changelog and replayed through the deployed writer.
 */

const owner = (overrides: Partial<{ cursor: number; epoch: string; floor: number | undefined; touched: string[] }> = {}): RemoteWriteOwnerView => {
    const { cursor = 10, epoch = "e1", floor = 1, touched = [] } = overrides;

    return {
        cursor: () => cursor,
        epoch: () => epoch,
        keyFloor: () => floor,
        touches: (_sinceSeq, tables) => touched.some((table) => tables.has(table)),
    };
};

/** A writer double that records every call it gets, as the deployed writer would receive them. */
const fakeWriter = (overrides: Partial<Record<string, unknown>> = {}): { calls: unknown[][]; writer: DatabaseWriterLike } => {
    const calls: unknown[][] = [];
    const method =
        (name: string, answer: (...args: unknown[]) => unknown = () => undefined) =>
        async (...args: unknown[]): Promise<unknown> => {
            calls.push([name, ...args]);

            return answer(...args);
        };
    const writer = {
        delete: method("delete"),
        deleteAll: method("deleteAll"),
        deleteMany: method("deleteMany"),
        deleteWhere: method("deleteWhere"),
        get: method("get", () => null),
        insert: method("insert", () => "minted-1"),
        insertMany: method("insertMany", () => ["m1", null, "m3"]),
        insertManyUnsafe: method("insertManyUnsafe", (_table, docs) => (docs as unknown[]).map((_, index) => `u${String(index)}`)),
        patch: method("patch"),
        patchIf: method("patchIf", (_table, id) => {
            return { applied: id === "hit" };
        }),
        patchMany: method("patchMany"),
        patchWhere: method("patchWhere"),
        replace: method("replace"),
        restore: method("restore"),
        wipeShard: method("wipeShard"),
        ...overrides,
    } as unknown as DatabaseWriterLike;

    return { calls, writer };
};

describe("validateRemoteWriteSet", () => {
    const set = { baseSeq: 5, epoch: "e1", tables: ["posts"] };

    it("accepts a set nothing it read or wrote has changed since", () => {
        expect.assertions(2);
        expect(validateRemoteWriteSet(owner({ touched: ["comments"] }), set)).toBeUndefined();
        // The floor sits right after the position: every entry since is still retained.
        expect(validateRemoteWriteSet(owner({ floor: 6 }), set)).toBeUndefined();
    });

    it("refuses a set whose tables changed since its position", () => {
        expect.assertions(1);
        expect(validateRemoteWriteSet(owner({ touched: ["posts"] }), set)).toBe("changed");
    });

    it("refuses a position the changelog was compacted past", () => {
        expect.assertions(1);
        expect(validateRemoteWriteSet(owner({ floor: 7 }), set)).toBe("below-floor");
    });

    it("refuses another epoch, and a position the deployed shard never reached", () => {
        expect.assertions(2);
        expect(validateRemoteWriteSet(owner({ epoch: "e2" }), set)).toBe("forked");
        expect(validateRemoteWriteSet(owner({ cursor: 4 }), set)).toBe("forked");
    });

    it("answers a conflict as a retryable 409 carrying the deployed cursor", () => {
        expect.assertions(3);

        const error = remoteWriteConflictError("changed", 12);

        expect(error.code).toBe("REMOTE_WRITE_CONFLICT");
        expect(error.status).toBe(409);
        expect(error.data).toStrictEqual({ conflict: "changed", cursor: 12 });
    });
});

describe("parseRemoteWriteSet", () => {
    const valid = { baseSeq: 2, epoch: "e1", tables: ["posts"], writes: [{ doc: { title: "a" }, id: "p1", op: "insert", table: "posts" }] };

    it("keeps a well-formed set and only the identity fields it knows", () => {
        expect.assertions(1);
        expect(parseRemoteWriteSet({ ...valid, identity: { extra: 1, userId: "u1" } })).toStrictEqual({ ...valid, identity: { userId: "u1" } });
    });

    it.each([
        [{ ...valid, baseSeq: -1 }, /baseSeq/u],
        [{ ...valid, writes: [] }, /non-empty/u],
        [{ ...valid, tables: [1] }, /tables/u],
        [{ ...valid, epoch: "" }, /epoch/u],
        [{ ...valid, writes: [{ op: "wipeShard", table: "posts" }] }, /unknown op/u],
        [{ ...valid, writes: [{ id: "p1", op: "patch", patch: "x", table: "posts" }] }, /patch/u],
        [{ ...valid, writes: [{ limit: 0, op: "deleteWhere", table: "posts", where: {} }] }, /limit/u],
    ])("refuses a malformed set: %o", (args, message) => {
        expect.assertions(2);

        let caught: unknown;

        try {
            parseRemoteWriteSet(args);
        } catch (error) {
            caught = error;
        }

        expect((caught as { code?: string }).code).toBe("BAD_REQUEST");
        expect((caught as Error).message).toMatch(message);
    });
});

describe("replayRemoteWrites", () => {
    it("replays in order, keeping each insert's id: a UUID as clientId, any other as a trusted explicit id", async () => {
        expect.assertions(1);

        const uuid = "0f8fad5b-d9cb-469f-a165-70867728950e";
        const { calls, writer } = fakeWriter();

        await replayRemoteWrites(writer, [
            { doc: { title: "a" }, id: uuid, op: "insert", table: "posts" },
            { doc: { title: "b" }, id: "k57abc", op: "insert", table: "posts" },
            { id: uuid, op: "patch", patch: { title: "c" }, table: "posts" },
            { hard: true, id: "k57abc", op: "delete", table: "posts" },
            { limit: 2, op: "patchWhere", patch: { done: true }, table: "todos", where: { done: false } },
        ]);

        expect(calls).toStrictEqual([
            ["insert", "posts", { title: "a" }, { clientId: uuid }],
            ["insert", "posts", { _id: "k57abc", title: "b" }, { allowExplicitId: true }],
            ["patch", "posts", uuid, { title: "c" }],
            ["delete", "posts", "k57abc", { hard: true }],
            ["patchWhere", "todos", { patch: { done: true }, where: { done: false } }, { limit: 2 }],
        ]);
    });

    it("refuses an op the deployed writer does not have", async () => {
        expect.assertions(1);

        const { writer } = fakeWriter({ restore: undefined });

        await expect(replayRemoteWrites(writer, [{ id: "p1", op: "restore", table: "posts" }])).rejects.toMatchObject({ code: "NOT_IMPLEMENTED" });
    });
});

describe("recordRemoteWrites", () => {
    const hooks = (writes: RemoteWrite[] | undefined, globalTables: string[] = []) => {
        return { capture: () => writes, globalTables: new Set(globalTables), refuse: (reason: string) => new Error(`refused: ${reason}`) };
    };

    it("records each logical write with the id the mirror minted, and expands the bulk calls", async () => {
        expect.assertions(2);

        const writes: RemoteWrite[] = [];
        const { writer } = fakeWriter();
        const database = recordRemoteWrites(writer, hooks(writes));

        await expect(database.insert("posts", { title: "a" })).resolves.toBe("minted-1");

        await database.insertMany?.("posts", [{ n: 1 }, { n: 2 }, { n: 3 }]);
        await database.insertManyUnsafe?.("posts", [{ n: 4 }]);
        await database.patchIf?.("posts", "hit", { patch: { n: 5 }, when: {} } as never);
        await database.patchIf?.("posts", "miss", { patch: { n: 6 }, when: {} } as never);
        await database.patchMany?.("posts", [{ id: "a", patch: { n: 7 } }]);
        await database.deleteMany?.("posts", ["b", "c"]);
        await database.get("posts", "a");

        expect(writes).toStrictEqual([
            { doc: { title: "a" }, id: "minted-1", op: "insert", table: "posts" },
            // The duplicate `insertMany` skipped (its null id) is not replayed.
            { doc: { n: 1 }, id: "m1", op: "insert", table: "posts" },
            { doc: { n: 3 }, id: "m3", op: "insert", table: "posts" },
            { docs: [{ _id: "u0", n: 4 }], op: "insertManyUnsafe", table: "posts" },
            { id: "hit", op: "patch", patch: { n: 5 }, table: "posts" },
            { id: "a", op: "patch", patch: { n: 7 }, table: "posts" },
            { id: "b", op: "delete", table: "posts" },
            { id: "c", op: "delete", table: "posts" },
        ]);
    });

    it("records each document as it was when written, not as the handler later left the object", async () => {
        expect.assertions(1);

        const writes: RemoteWrite[] = [];
        const database = recordRemoteWrites(fakeWriter().writer, hooks(writes));
        const row = { n: 0 };

        for (const n of [1, 2]) {
            row.n = n;
            // eslint-disable-next-line no-await-in-loop -- the handler shape under test reuses one object across writes
            await database.insert("posts", row);
        }

        expect(writes.map((write) => (write as { doc: unknown }).doc)).toStrictEqual([{ n: 1 }, { n: 2 }]);
    });

    it("refuses a write with no capture open before it reaches the mirror", async () => {
        expect.assertions(2);

        const { calls, writer } = fakeWriter();

        await expect(recordRemoteWrites(writer, hooks(undefined)).insert("posts", {})).rejects.toThrow("refused: a ctx.db insert outside a mutation");
        expect(calls).toHaveLength(0);
    });

    it("refuses wipeShard and a .global() table even inside a capture", async () => {
        expect.assertions(3);

        const writes: RemoteWrite[] = [];
        const { calls, writer } = fakeWriter();
        const database = recordRemoteWrites(writer, hooks(writes, ["settings"])) as DatabaseWriterLike & { wipeShard: () => Promise<void> };

        await expect(database.wipeShard()).rejects.toThrow(/wipeShard/u);
        await expect(database.patch("settings", "s1", { on: true })).rejects.toThrow(/\.global\(\) table/u);
        expect([calls, writes]).toStrictEqual([[], []]);
    });

    it("records through the RLS middleware's unwrapped writer too, wrapping it once", async () => {
        expect.assertions(2);

        const writes: RemoteWrite[] = [];
        const inner = fakeWriter().writer;
        const outer: Record<symbol, unknown> = { ...fakeWriter().writer, [RLS_UNWRAP_SYMBOL]: inner };
        const database = recordRemoteWrites(outer, hooks(writes));
        const unwrapped = database[RLS_UNWRAP_SYMBOL] as DatabaseWriterLike;

        await unwrapped.delete("posts", "p1");

        expect(writes).toStrictEqual([{ id: "p1", op: "delete", table: "posts" }]);
        expect(database[RLS_UNWRAP_SYMBOL]).toBe(unwrapped);
    });
});

describe("refuseRemoteWrites", () => {
    it("refuses every write on the wrapped writer and passes reads through", async () => {
        expect.assertions(2);

        const { calls, writer } = fakeWriter();
        const database = refuseRemoteWrites(writer, (reason) => new Error(`refused: ${reason}`));

        await expect(database.patch("orgs", "o1", { name: "x" })).rejects.toThrow('refused: a .global() patch on "orgs"');

        await database.get("orgs", "o1");

        expect(calls.map((call) => call[0])).toStrictEqual(["get"]);
    });
});

describe("parseRemoteWriteSet replay key", () => {
    const base = { baseSeq: 1, epoch: "e1", tables: ["posts"], writes: [{ id: "p1", op: "delete", table: "posts" }] };

    it("keeps a replay key with the result the local run answered", () => {
        expect.assertions(2);

        expect(parseRemoteWriteSet({ ...base, replay: { mutationId: "m-1", namespace: "user-1", result: { id: "p1" } } }).replay).toStrictEqual({
            mutationId: "m-1",
            namespace: "user-1",
            result: { id: "p1" },
        });
        expect(() => parseRemoteWriteSet({ ...base, replay: { mutationId: "", namespace: "user-1" } })).toThrow("replay.mutationId");
    });
});
