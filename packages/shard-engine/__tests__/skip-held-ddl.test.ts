import { describe, expect, it } from "vitest";

import type { SqlExec } from "../src/ctx-db";
import skipHeldDdl from "../src/skip-held-ddl";

/** A guarded handle over a database holding table `a`, its index `a_x` and table `say "hi"`, with what reaches the real one. */
const guarded = (): { exec: (statement: string) => void; ran: string[] } => {
    const ran: string[] = [];
    const inner = {
        exec: (statement: string) => {
            ran.push(statement);

            return { toArray: () => [] };
        },
    } as unknown as SqlExec;
    const sql = skipHeldDdl(inner, { indexes: new Map([["a_x", "a"]]), tables: new Set(["a", 'say "hi"']) });

    return {
        exec: (statement) => {
            sql.exec(statement);
        },
        ran,
    };
};

describe("skipHeldDdl", () => {
    it.each([
        'CREATE TABLE IF NOT EXISTS "a" (x)',
        'CREATE TABLE IF NOT EXISTS "A" (x)',
        'CREATE TABLE IF NOT EXISTS "say ""hi""" (x)',
        '\n  CREATE UNIQUE INDEX IF NOT EXISTS "a_x" ON "a" (x)',
    ])("skips %s, which is there", (statement) => {
        expect.assertions(1);

        const { exec, ran } = guarded();

        exec(statement);

        expect(ran).toStrictEqual([]);
    });

    it.each([
        'CREATE TABLE IF NOT EXISTS "b" (x)',
        // A table and an index share no name in SQLite: this one fails there, and has to.
        'CREATE INDEX IF NOT EXISTS "a" ON "b" (x)',
        'CREATE TABLE "a" (x)',
        'SELECT 1 FROM "a"',
    ])("runs %s", (statement) => {
        expect.assertions(1);

        const { exec, ran } = guarded();

        exec(statement);

        expect(ran).toStrictEqual([statement]);
    });

    it.each([
        ['DROP TABLE "a"', 'CREATE TABLE IF NOT EXISTS "a" (x)'],
        ['DROP TABLE "a"', 'CREATE INDEX IF NOT EXISTS "a_x" ON "a" (x)'],
        ['DROP INDEX IF EXISTS "a_x"', 'CREATE INDEX IF NOT EXISTS "a_x" ON "a" (x)'],
        ["DROP TABLE a", 'CREATE TABLE IF NOT EXISTS "a" (x)'],
        ['ALTER TABLE "a" RENAME TO "b"', 'CREATE TABLE IF NOT EXISTS "a" (x)'],
    ])("after %s runs %s", (change, create) => {
        expect.assertions(1);

        const { exec, ran } = guarded();

        exec(change);
        exec(create);

        expect(ran).toStrictEqual([change, create]);
    });
});
