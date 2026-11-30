import { sql } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";

import shardDrizzle from "../src/drizzle";
import type { ShardDOState } from "../src/shard-do";
import createSqliteExec from "./_helpers/node-sqlite";

const databases: ReturnType<typeof createSqliteExec>[] = [];

const storageOver = (database: ReturnType<typeof createSqliteExec>): ShardDOState["storage"] => ({ sql: database.sql }) as unknown as ShardDOState["storage"];

describe(shardDrizzle, () => {
    afterEach(() => {
        for (const database of databases.splice(0)) {
            database.close();
        }
    });

    it("writes through the Durable Object's storage", () => {
        expect.assertions(1);

        const database = createSqliteExec();

        databases.push(database);
        database.raw("CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT)");

        shardDrizzle(storageOver(database)).run(sql`INSERT INTO notes (id, body) VALUES (${1}, ${"hello"})`);

        // node:sqlite rows have a null prototype.
        expect(
            database.raw("SELECT id, body FROM notes").map((row) => {
                return { ...row };
            }),
        ).toStrictEqual([{ body: "hello", id: 1 }]);
    });

    it("returns one handle per storage object", () => {
        expect.assertions(2);

        const first = createSqliteExec();
        const second = createSqliteExec();

        databases.push(first, second);

        const storage = storageOver(first);

        expect(shardDrizzle(storage)).toBe(shardDrizzle(storage));
        expect(shardDrizzle(storage)).not.toBe(shardDrizzle(storageOver(second)));
    });
});
