import { describe, expect, it } from "vitest";

import formatSql from "../../../src/features/sql/format-sql";

describe("formatSql", () => {
    it("upper-cases known keywords as whole words", () => {
        expect.assertions(1);

        expect(formatSql("select id from messages")).toBe("SELECT id\nFROM messages");
    });

    it("does not upper-case a keyword that is part of an identifier", () => {
        expect.assertions(1);

        // `format` contains `or`/`as`; `selection` starts with `select` — neither is a whole-word keyword.
        expect(formatSql("select format from selection")).toBe("SELECT format\nFROM selection");
    });

    it("breaks a new line before each major clause", () => {
        expect.assertions(1);

        const out = formatSql("SELECT a, b FROM t WHERE a > 1 ORDER BY b LIMIT 10");

        expect(out).toBe("SELECT a, b\nFROM t\nWHERE a > 1\nORDER BY b\nLIMIT 10");
    });

    it("collapses runs of whitespace", () => {
        expect.assertions(1);

        expect(formatSql("SELECT    a,\n\n   b   FROM   t")).toBe("SELECT a, b\nFROM t");
    });

    it("preserves string literals verbatim and never rewrites their contents", () => {
        expect.assertions(1);

        // `from`/`where` inside the literal must stay lower-case and on one line.
        expect(formatSql("select * from t where name = 'from where order by'")).toBe("SELECT *\nFROM t\nWHERE name = 'from where order by'");
    });

    it("does not mistake a bare numeric literal for a stashed-literal placeholder", () => {
        expect.assertions(1);

        // A standalone `5` surrounded by spaces must survive — the sentinel is NUL, not a space.
        expect(formatSql("select 5 as n from t limit 50")).toBe("SELECT 5 AS n\nFROM t\nLIMIT 50");
    });

    it("is idempotent — formatting an already-formatted query is a no-op", () => {
        expect.assertions(1);

        const once = formatSql("select id, body from messages where author = 'ada' order by id desc limit 50");

        expect(formatSql(once)).toBe(once);
    });

    it("upper-cases multi-word and join clauses", () => {
        expect.assertions(1);

        expect(formatSql("select * from a left join b on a.id = b.id group by a.id")).toBe("SELECT *\nFROM a\nLEFT JOIN b ON a.id = b.id\nGROUP BY a.id");
    });

    it("keeps the code after a line comment out of the comment", () => {
        expect.assertions(1);

        expect(formatSql("select * from users where active = 1 -- active only\nand age > 18")).toBe(
            "SELECT *\nFROM users\nWHERE active = 1 -- active only\nAND age > 18",
        );
    });

    it("keeps a leading line comment on its own line, and a trailing one last", () => {
        expect.assertions(2);

        expect(formatSql("-- who is here from\n-- the start\nselect 1")).toBe("-- who is here from\n-- the start\nSELECT 1");
        expect(formatSql("select 1 -- from here\n")).toBe("SELECT 1 -- from here");
    });

    it("leaves block comments and quoted identifiers as written", () => {
        expect.assertions(2);

        expect(formatSql("select /* from  where */ id from t")).toBe("SELECT /* from  where */ id\nFROM t");
        expect(formatSql('select "from", `order  by`, [limit] from "group"')).toBe('SELECT "from", `order  by`, [limit]\nFROM "group"');
    });

    it("does not read a comment marker inside a string literal as a comment", () => {
        expect.assertions(1);

        expect(formatSql("select '-- x' from t")).toBe("SELECT '-- x'\nFROM t");
    });

    it("is idempotent for a query with comments", () => {
        expect.assertions(1);

        const once = formatSql("-- a\nselect id -- b\nfrom t /* c */ where x = 1 -- d");

        expect(formatSql(once)).toBe(once);
    });
});
