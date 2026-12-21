/**
 * The write gate reads a row by id only to learn which policy applies. A table with no policy takes the same
 * branch whether or not the row exists, so a write by id to it must not pay that read (a SQLite point read on a
 * shard-local table, a D1 round trip on a `.global()` one).
 */
import { describe, expect, it } from "vitest";

import type { Middleware, Policy } from "../src/index";
import { definePolicy, initLunora, rls } from "../src/index";

const rlsForTest = <Context>(policies: ReadonlyArray<Policy<Context>>): Middleware<any, any> =>
    (rls as unknown as (p: ReadonlyArray<Policy<Context>>) => Middleware<any, any>)(policies);

/** The cross-realm key `@lunora/do`'s `guardWriter` hangs the unwrapped writer off of. */
const RLS_UNWRAP_SYMBOL = Symbol.for("lunora.ctxdb.rls-unwrap");

class FakeRlsRequiredError extends Error {
    public readonly code = "RLS_REQUIRED";

    public constructor(table: string) {
        super(`ctx.db access to "${table}" is denied (.rls("required"))`);
        this.name = "RlsRequiredError";
    }
}

interface SeedRow extends Record<string, unknown> {
    _id: string;
    table: string;
}

interface TestContext {
    auth: { userId: null | string };
    db: unknown;
}

/** Counts `get` (the gate's only read) and records every write the writer was asked to make. */
const createCountingWriter = (seed: ReadonlyArray<SeedRow>) => {
    const rows = new Map(seed.map((row) => [row._id, { ...row }] as const));
    const gets: string[] = [];
    const writes: string[] = [];

    const writer = {
        async delete(_table: string, id: string) {
            writes.push(`delete:${id}`);
            rows.delete(id);
        },
        async get(_table: string, id: string) {
            gets.push(id);

            return rows.get(id) ?? null;
        },
        async patch(_table: string, id: string, patch: Record<string, unknown>) {
            writes.push(`patch:${id}`);

            const row = rows.get(id);

            if (row) {
                rows.set(id, { ...row, ...patch });
            }
        },
        async replace(_table: string, id: string) {
            writes.push(`replace:${id}`);
        },
    };

    return { gets, rows, writer, writes };
};

const lunora = initLunora.dataModel<Record<string, never>>().create();

/** `posts` carries owner-scoped write policies; `notes` carries none. */
const policies: ReadonlyArray<Policy<TestContext>> = [
    definePolicy<TestContext>({
        on: "update",
        table: "posts",
        when: ({ auth }) => {
            return { ownerId: auth.userId };
        },
    }),
    definePolicy<TestContext>({
        on: "delete",
        table: "posts",
        when: ({ auth }) => {
            return { ownerId: auth.userId };
        },
    }),
];

const seed: ReadonlyArray<SeedRow> = [
    { _creationTime: 1, _id: "n1", body: "a", table: "notes" },
    { _creationTime: 1, _id: "n2", body: "b", table: "notes" },
    { _creationTime: 1, _id: "post_mine", ownerId: "u1", table: "posts" },
    { _creationTime: 1, _id: "post_theirs", ownerId: "u2", table: "posts" },
];

const run = async (writer: unknown, body: (db: any) => Promise<unknown>): Promise<unknown> => {
    const handler = lunora.mutation.use(rlsForTest<TestContext>(policies)).mutation(async ({ ctx }) => body((ctx as TestContext & { db: any }).db));

    return handler.handler({ auth: { userId: "u1" }, db: writer }, {});
};

describe("rls — write by id to a table without a policy", () => {
    it("delete() reads nothing before the write", async () => {
        expect.assertions(2);

        const database = createCountingWriter(seed);

        await run(database.writer, (db) => db.delete("notes", "n1"));

        expect(database.gets).toStrictEqual([]);
        expect(database.writes).toStrictEqual(["delete:n1"]);
    });

    it("patch() reads nothing before the write", async () => {
        expect.assertions(2);

        const database = createCountingWriter(seed);

        await run(database.writer, (db) => db.patch("notes", "n1", { body: "z" }));

        expect(database.gets).toStrictEqual([]);
        expect(database.writes).toStrictEqual(["patch:n1"]);
    });

    it("replace() reads nothing before the write", async () => {
        expect.assertions(2);

        const database = createCountingWriter(seed);

        await run(database.writer, (db) => db.replace("notes", "n1", { body: "z" }));

        expect(database.gets).toStrictEqual([]);
        expect(database.writes).toStrictEqual(["replace:n1"]);
    });

    it("deleteMany() reads nothing before the writes", async () => {
        expect.assertions(2);

        const database = createCountingWriter(seed);

        await run(database.writer, (db) => db.deleteMany("notes", ["n1", "n2"]));

        expect(database.gets).toStrictEqual([]);
        expect(database.writes).toStrictEqual(["delete:n1", "delete:n2"]);
    });

    it("patchMany() reads nothing before the writes", async () => {
        expect.assertions(2);

        const database = createCountingWriter(seed);

        await run(database.writer, (db) =>
            db.patchMany("notes", [
                { id: "n1", patch: { body: "y" } },
                { id: "n2", patch: { body: "z" } },
            ]),
        );

        expect(database.gets).toStrictEqual([]);
        expect(database.writes).toStrictEqual(["patch:n1", "patch:n2"]);
    });

    it("an id that does not exist still reaches the writer", async () => {
        expect.assertions(3);

        const database = createCountingWriter(seed);

        await expect(run(database.writer, (db) => db.delete("notes", "missing"))).resolves.toBeUndefined();
        await expect(run(database.writer, (db) => db.patch("notes", "missing", { body: "z" }))).resolves.toBeUndefined();

        expect(database.writes).toStrictEqual(["delete:missing", "patch:missing"]);
    });
});

describe("rls — write by id to a table with a policy", () => {
    it("delete() reads the row once and lands when the policy allows it", async () => {
        expect.assertions(2);

        const database = createCountingWriter(seed);

        await run(database.writer, (db) => db.delete("posts", "post_mine"));

        expect(database.gets).toStrictEqual(["post_mine"]);
        expect(database.writes).toStrictEqual(["delete:post_mine"]);
    });

    it("delete() is FORBIDDEN and never reaches the writer when the policy denies it", async () => {
        expect.assertions(3);

        const database = createCountingWriter(seed);

        await expect(run(database.writer, (db) => db.delete("posts", "post_theirs"))).rejects.toMatchObject({ code: "FORBIDDEN" });

        expect(database.gets).toStrictEqual(["post_theirs"]);
        expect(database.writes).toStrictEqual([]);
    });

    it("patch() reads the row once and lands when the policy allows it", async () => {
        expect.assertions(2);

        const database = createCountingWriter(seed);

        await run(database.writer, (db) => db.patch("posts", "post_mine", { title: "t" }));

        expect(database.gets).toStrictEqual(["post_mine"]);
        expect(database.writes).toStrictEqual(["patch:post_mine"]);
    });

    it("patch() is FORBIDDEN and never reaches the writer when the policy denies it", async () => {
        expect.assertions(3);

        const database = createCountingWriter(seed);

        await expect(run(database.writer, (db) => db.patch("posts", "post_theirs", { title: "t" }))).rejects.toMatchObject({ code: "FORBIDDEN" });

        expect(database.gets).toStrictEqual(["post_theirs"]);
        expect(database.writes).toStrictEqual([]);
    });
});

describe("rls — a batch write to a table with a policy reads its rows together", () => {
    /**
     * A remote writer coalesces the `get`s issued in one tick into one read, so the gate has to start them
     * together. `maxInFlight` is the most `get`s open at once: 1 means each read waited for the one before.
     */
    const createOverlappingWriter = (seedRows: ReadonlyArray<SeedRow>) => {
        const counting = createCountingWriter(seedRows);
        let inFlight = 0;
        let maxInFlight = 0;

        const writer = {
            ...counting.writer,
            async get(table: string, id: string) {
                inFlight += 1;
                maxInFlight = Math.max(maxInFlight, inFlight);

                try {
                    await Promise.resolve();

                    return await counting.writer.get(table, id);
                } finally {
                    inFlight -= 1;
                }
            },
        };

        return { counting, maxInFlight: () => maxInFlight, writer };
    };

    const batchSeed: ReadonlyArray<SeedRow> = [...seed, { _creationTime: 1, _id: "post_mine2", ownerId: "u1", table: "posts" }];

    it("deleteMany() starts every row read before the first one settles", async () => {
        expect.assertions(3);

        const database = createOverlappingWriter(batchSeed);

        await run(database.writer, (db) => db.deleteMany("posts", ["post_mine", "post_mine2"]));

        expect(database.maxInFlight()).toBe(2);
        expect(database.counting.gets).toStrictEqual(["post_mine", "post_mine2"]);
        expect(database.counting.writes).toStrictEqual(["delete:post_mine", "delete:post_mine2"]);
    });

    it("patchMany() starts every row read before the first one settles", async () => {
        expect.assertions(2);

        const database = createOverlappingWriter(batchSeed);

        await run(database.writer, (db) =>
            db.patchMany("posts", [
                { id: "post_mine", patch: { title: "a" } },
                { id: "post_mine2", patch: { title: "b" } },
            ]),
        );

        expect(database.maxInFlight()).toBe(2);
        expect(database.counting.writes).toStrictEqual(["patch:post_mine", "patch:post_mine2"]);
    });

    it("deleteMany() with one denied id throws FORBIDDEN and writes nothing", async () => {
        expect.assertions(2);

        const database = createOverlappingWriter(batchSeed);

        await expect(run(database.writer, (db) => db.deleteMany("posts", ["post_mine", "post_theirs"]))).rejects.toMatchObject({ code: "FORBIDDEN" });

        expect(database.counting.writes).toStrictEqual([]);
    });
});

describe("rls — a batch with a repeated id is refused before any write", () => {
    const batchSeed: ReadonlyArray<SeedRow> = [...seed, { _creationTime: 1, _id: "post_mine2", ownerId: "u1", table: "posts" }];

    it("a repeat the policy denies writes nothing, not even the singleton before it", async () => {
        expect.assertions(2);

        const database = createCountingWriter(batchSeed);

        await expect(
            run(database.writer, (db) =>
                db.patchMany("posts", [
                    { id: "post_mine2", patch: { title: "a" } },
                    { id: "post_mine", patch: { ownerId: "u2" } },
                    { id: "post_mine", patch: { title: "b" } },
                ]),
            ),
        ).rejects.toMatchObject({ code: "FORBIDDEN" });

        expect(database.writes).toStrictEqual([]);
    });

    it("a repeat the policy allows writes every patch, in input order after the singletons", async () => {
        expect.assertions(1);

        const database = createCountingWriter(batchSeed);

        await run(database.writer, (db) =>
            db.patchMany("posts", [
                { id: "post_mine", patch: { title: "a" } },
                { id: "post_mine2", patch: { title: "b" } },
                { id: "post_mine", patch: { title: "c" } },
            ]),
        );

        expect(database.writes).toStrictEqual(["patch:post_mine2", "patch:post_mine", "patch:post_mine"]);
    });
});

describe("rls — secure-by-default schema", () => {
    /** Mirrors `@lunora/do`'s `guardWriter`: writes to a protected table throw; the raw writer hangs off the symbol. */
    const guard = (raw: ReturnType<typeof createCountingWriter>["writer"], protectedTables: ReadonlySet<string>) => {
        const deny = (table: string): void => {
            if (protectedTables.has(table)) {
                throw new FakeRlsRequiredError(table);
            }
        };
        const guarded = {
            ...raw,
            delete: async (table: string, id: string) => {
                deny(table);

                return raw.delete(table, id);
            },
            patch: async (table: string, id: string, patch: Record<string, unknown>) => {
                deny(table);

                return raw.patch(table, id, patch);
            },
        };

        Object.defineProperty(guarded, RLS_UNWRAP_SYMBOL, { configurable: true, enumerable: false, value: raw });

        return guarded;
    };

    it("still denies a write by id to a protected table without a policy, without reading it", async () => {
        expect.assertions(5);

        const database = createCountingWriter(seed);
        const guarded = guard(database.writer, new Set(["notes", "posts"]));

        await expect(run(guarded, (db) => db.delete("notes", "n1"))).rejects.toThrow(FakeRlsRequiredError);
        await expect(run(guarded, (db) => db.patch("notes", "n1", { body: "z" }))).rejects.toThrow(FakeRlsRequiredError);

        expect(database.gets).toStrictEqual([]);
        expect(database.writes).toStrictEqual([]);
        expect(database.rows.has("n1")).toBe(true);
    });
});
