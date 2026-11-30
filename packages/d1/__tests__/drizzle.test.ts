import { DatabaseSync } from "node:sqlite";

import { sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { D1DatabaseLike, D1PreparedStatementLike, D1SessionLike } from "../src/d1-client";
import { D1Client } from "../src/d1-client";
import { d1Batch, d1Drizzle, d1DrizzleSession } from "../src/drizzle";

/** A D1 binding over a real `node:sqlite` connection, so the drizzle handles run actual statements. */
const createSqliteDatabase = (sqlite: DatabaseSync): D1DatabaseLike & { withSession: ReturnType<typeof vi.fn<D1DatabaseLike["withSession"]>> } => {
    const prepare = (text: string): D1PreparedStatementLike => {
        let bound: unknown[] = [];
        const stmt: D1PreparedStatementLike = {
            all: async () => {
                return { results: sqlite.prepare(text).all(...(bound as never[])) as never[], success: true };
            },
            bind: (...values) => {
                bound = values;

                return stmt;
            },
            first: async () => null,
            raw: async () =>
                sqlite
                    .prepare(text)
                    .all(...(bound as never[]))
                    .map((row) => Object.values(row)) as never[],
            run: async () => {
                sqlite.prepare(text).all(...(bound as never[]));

                return { success: true };
            },
        };

        return stmt;
    };

    const session: D1SessionLike = { getBookmark: () => "bookmark-after", prepare: vi.fn<D1SessionLike["prepare"]>(prepare) };

    return {
        batch: async (stmts) => {
            const results = [];

            for (const stmt of stmts) {
                // eslint-disable-next-line no-await-in-loop -- D1's batch applies statements in order; so does this
                results.push(await stmt.run());
            }

            return results;
        },
        prepare,
        withSession: vi.fn<D1DatabaseLike["withSession"]>(() => session),
    };
};

describe("@lunora/d1/drizzle", () => {
    let sqlite: DatabaseSync;

    beforeEach(() => {
        sqlite = new DatabaseSync(":memory:");
        sqlite.prepare("CREATE TABLE posts (id TEXT PRIMARY KEY, title TEXT NOT NULL)").all();
    });

    afterEach(() => {
        sqlite.close();
    });

    it("d1Drizzle returns a working handle over the client's binding", async () => {
        expect.assertions(1);

        const client = new D1Client(createSqliteDatabase(sqlite));

        await d1Drizzle(client).run(sql`INSERT INTO posts (id, title) VALUES (${"p1"}, ${"Hello"})`);

        await expect(d1Drizzle(client).all(sql`SELECT id, title FROM posts`)).resolves.toEqual([{ id: "p1", title: "Hello" }]);
    });

    it("d1Drizzle returns the same handle for the same client and another for another client", () => {
        expect.assertions(2);

        const database = createSqliteDatabase(sqlite);
        const client = new D1Client(database);

        expect(d1Drizzle(client)).toBe(d1Drizzle(client));
        expect(d1Drizzle(new D1Client(database))).not.toBe(d1Drizzle(client));
    });

    it("d1DrizzleSession opens a session pinned to the bookmark and runs through it", async () => {
        expect.assertions(3);

        const database = createSqliteDatabase(sqlite);
        const client = new D1Client(database);
        const session = d1DrizzleSession(client, "bookmark-1");

        await session.run(sql`INSERT INTO posts (id, title) VALUES (${"p1"}, ${"Hello"})`);

        expect(database.withSession).toHaveBeenCalledWith("bookmark-1");
        expect(database.withSession.mock.results[0]?.value.prepare).toHaveBeenCalledWith(expect.stringContaining("INSERT INTO posts"));
        expect(sqlite.prepare("SELECT COUNT(*) AS n FROM posts").get()).toEqual({ n: 1 });
    });

    it("d1DrizzleSession opens a first-unconstrained session without a bookmark", () => {
        expect.assertions(1);

        const database = createSqliteDatabase(sqlite);

        d1DrizzleSession(new D1Client(database));

        expect(database.withSession).toHaveBeenCalledWith("first-unconstrained");
    });

    it("d1Batch runs every item", async () => {
        expect.assertions(1);

        const client = new D1Client(createSqliteDatabase(sqlite));
        const db = d1Drizzle(client);

        await d1Batch(client, [db.run(sql`INSERT INTO posts (id, title) VALUES ('a', 'A')`), db.run(sql`INSERT INTO posts (id, title) VALUES ('b', 'B')`)]);

        expect(sqlite.prepare("SELECT id FROM posts ORDER BY id").all()).toEqual([{ id: "a" }, { id: "b" }]);
    });
});
