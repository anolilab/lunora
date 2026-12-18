import { describe, expect, it, vi } from "vitest";

import { isAlreadyExists, isExecHandle, makeIdempotent, replayIdempotently, splitStatements, STATEMENT_SEPARATOR } from "../src/ddl-replay";

describe("isAlreadyExists", () => {
    it.each(["table user already exists", "D1_ERROR: index x already exists: SQLITE_ERROR", "duplicate column name: image"])("matches %s", (message) => {
        expect.assertions(1);
        expect(isAlreadyExists(new Error(message))).toBe(true);
    });

    it("finds the message in a cause chain", () => {
        expect.assertions(1);
        expect(isAlreadyExists(new Error("Failed query", { cause: new Error("table user already exists") }))).toBe(true);
    });

    it.each([new Error("no such table: user"), "table user already exists", undefined, null])("rejects %s", (error) => {
        expect.assertions(1);
        expect(isAlreadyExists(error)).toBe(false);
    });
});

describe("makeIdempotent", () => {
    it("adds IF NOT EXISTS to double-quoted CREATE TABLE and CREATE [UNIQUE] INDEX", () => {
        expect.assertions(1);
        expect(makeIdempotent('create table "a" ("id" text);\n\nCREATE UNIQUE INDEX "a_idx" on "a" ("id");\n\ncreate index "b_idx" on "b" ("x");')).toBe(
            'create table if not exists "a" ("id" text);\n\nCREATE UNIQUE INDEX if not exists "a_idx" on "a" ("id");\n\ncreate index if not exists "b_idx" on "b" ("x");',
        );
    });

    it("leaves text inside a default value alone", () => {
        expect.assertions(1);
        expect(makeIdempotent(`create table "t" ("note" text default 'create table "x"')`)).toBe(
            `create table if not exists "t" ("note" text default 'create table "x"')`,
        );
    });

    it("leaves backtick-quoted, already-idempotent and ALTER statements alone", () => {
        expect.assertions(1);

        const sql = 'create index `a` on `b` (`c`);\n\ncreate table if not exists "k" ("id" text);\n\nalter table "u" add column "x" text;';

        expect(makeIdempotent(sql)).toBe(sql);
    });
});

describe("splitStatements", () => {
    it("splits at the separator", () => {
        expect.assertions(1);
        expect(splitStatements(`a${STATEMENT_SEPARATOR}b${STATEMENT_SEPARATOR}c;`)).toStrictEqual(["a", "b", "c;"]);
    });

    it("keeps a separator inside a quoted default in one statement", () => {
        expect.assertions(1);

        const table = `create table "t" ("note" text default 'one;\n\ntwo', "tag" text default 'it''s')`;

        expect(splitStatements(`${table}${STATEMENT_SEPARATOR}create index "i" on "t" ("tag");`)).toStrictEqual([table, 'create index "i" on "t" ("tag");']);
    });
});

describe("replayIdempotently", () => {
    it("runs each statement in order, idempotently", async () => {
        expect.assertions(1);

        const run = vi.fn<(statement: string) => Promise<void>>(async () => {});

        await replayIdempotently(run, ['create table "a" ("id" text)', 'create index "a_idx" on "a" ("id");'].join(STATEMENT_SEPARATOR));

        expect(run.mock.calls.map(([statement]) => statement)).toStrictEqual([
            'create table if not exists "a" ("id" text)',
            'create index if not exists "a_idx" on "a" ("id");',
        ]);
    });

    it("skips a statement that is already in place and rethrows anything else", async () => {
        expect.assertions(2);

        const run = vi.fn<(statement: string) => Promise<void>>().mockRejectedValueOnce(new Error("duplicate column name: x")).mockResolvedValue(undefined);

        await expect(
            replayIdempotently(run, `alter table "u" add column "x" text${STATEMENT_SEPARATOR}create index "i" on "u" ("x");`),
        ).resolves.toBeUndefined();

        run.mockReset();
        run.mockRejectedValue(new Error("no such table: u"));

        await expect(replayIdempotently(run, 'create index "i" on "u" ("x");')).rejects.toThrow("no such table");
    });
});

describe("isExecHandle", () => {
    it("accepts anything with an `exec` function and nothing else", () => {
        expect.assertions(4);
        expect(isExecHandle({ exec: () => {} })).toBe(true);
        expect(isExecHandle({ exec: "nope" })).toBe(false);
        expect(isExecHandle(null)).toBe(false);
        expect(isExecHandle(undefined)).toBe(false);
    });
});
