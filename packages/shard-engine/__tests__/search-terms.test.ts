import { describe, expect, it } from "vitest";

import type { SchemaLike } from "../src/ctx-db";
import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "../src/ctx-db";
import { MAX_SEARCH_TERMS, searchTerms } from "../src/index";
import createSqliteExec from "./_helpers/node-sqlite";

/** `searchTerms` counts a query as `.withSearchIndex` does, so an app that trims to `MAX_SEARCH_TERMS` is never refused. */
const schema: SchemaLike = {
    tables: {
        notes: {
            indexes: [],
            searchIndexes: [
                { field: "body", name: "plain" },
                { field: "body", language: "en", name: "english" },
            ],
            shape: { body: { kind: "string" } },
        },
    },
};

const words = (count: number): string => Array.from({ length: count }, (_, index) => `w${String(index)}`).join(" ");

// Accents, a repeat, an English stopword and a CJK run, none of which counts as typed.
const MIXED = "Café cafe the 東京都庁";

describe("searchTerms", () => {
    it("gives back the same terms for its own terms joined, so an app can cut them at the limit", () => {
        expect.assertions(1);

        const terms = searchTerms(`${MIXED} Straße ｆｕｌｌ ȘI İstanbul abc東京def ${words(3)}`, "en");

        expect(searchTerms(terms.join(" "), "en")).toStrictEqual(terms);
    });

    it("analyzes as the index's language does", () => {
        expect.assertions(2);

        expect(searchTerms(MIXED)).toStrictEqual(["cafe", "the", "東京", "京都", "都庁"]);
        expect(searchTerms(MIXED, "en")).toStrictEqual(["cafe", "東京", "京都", "都庁"]);
    });

    it.each([
        ["plain", undefined],
        ["english", "en" as const],
    ])("agrees with the %s index on where the limit falls", async (index, language) => {
        expect.assertions(3);

        const harness = createSqliteExec();

        runShardMigrations(harness.sql, schema);

        const writer = createShardContextDatabase({ schema, sql: harness.sql });
        const atLimit = `${MIXED} ${words(MAX_SEARCH_TERMS - searchTerms(MIXED, language).length)}`;
        const search = async (query: string) =>
            writer
                .query("notes")
                .withSearchIndex(index, (q) => q.search("body", query))
                .collect();

        expect(searchTerms(atLimit, language)).toHaveLength(MAX_SEARCH_TERMS);
        await expect(search(atLimit)).resolves.toStrictEqual([]);
        await expect(search(`${atLimit} extra`)).rejects.toMatchObject({ code: "BAD_REQUEST" });

        harness.close();
    });
});
