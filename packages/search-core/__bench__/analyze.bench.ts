import { describe, test } from "vitest";

import { batched } from "../../../tools/bench-batch";
import { createSearchAnalyzer } from "../src/analyzer";
import { scoreTokens } from "../src/query";
import { analyzedSearchText, analyzedSearchTokens, countSearchTokens } from "../src/text";

/**
 * Analysis is the one part of search that runs on the *write* path: every
 * mutation to a table carrying a `.searchIndex()` re-tokenizes the covered field
 * (unless `searchTextUnchanged` short-circuits it), and every search query is
 * tokenized through the same code before it touches an index. So its cost is
 * paid per write and per query on every backend, not once per backfill.
 *
 * What the axes isolate:
 *
 * - **text size** — a chat message, a comment body, and a long-form document,
 * all ASCII. This is the shape virtually all real indexed text has, and it is
 * the case `foldText`'s ASCII fast path exists for: NFD, the diacritic strip and
 * NFC are each provably the identity on ASCII, so the pre-fast-path analyzer
 * paid three full scans and three intermediate strings to change nothing.
 * - **script** — the same byte count of accented Latin, which must take the real
 * normalization path. Benched so the fast path's guard scan is visible as a cost
 * on the input it cannot help, rather than only its win on the input it can.
 * - **stopwords** — `language: "en"` against `language: undefined`, isolating
 * the per-token set lookup from the folding.
 * - **query vs document** — `query()` additionally de-duplicates, which is
 * linear in the token count, since nothing bounds a query before the term cap.
 */

const asciiShort = "Hello World, this is a chat message";
const asciiBody = "The quick brown fox jumps over the lazy dog. ".repeat(12);
const asciiLong = "Lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt. ".repeat(46);
const asciiHuge = `${asciiLong} ${asciiBody}`.repeat(14);
const distinctTerms = Array.from({ length: 8000 }, (_v, index) => `term${String(index)}`).join(" ");
const accented = "Café über größe naïve résumé Straße piñata jamón ".repeat(11);

const plain = createSearchAnalyzer(undefined);
const english = createSearchAnalyzer("en");

describe("analyzer.document — folding + tokenizing", () => {
    test("ascii, 35 B ×10000", async ({ bench }) => {
        await bench(
            "ascii, 35 B ×10000",
            batched(10_000, () => {
                plain.document(asciiShort);
            }),
        ).run();
    });

    test("ascii, ~540 B (comment body) ×1000", async ({ bench }) => {
        await bench(
            "ascii, ~540 B (comment body) ×1000",
            batched(1000, () => {
                plain.document(asciiBody);
            }),
        ).run();
    });

    test("ascii, ~4 KiB (long-form) ×100", async ({ bench }) => {
        await bench(
            "ascii, ~4 KiB (long-form) ×100",
            batched(100, () => {
                plain.document(asciiLong);
            }),
        ).run();
    });

    test("accented latin, ~530 B ×1000", async ({ bench }) => {
        await bench(
            "accented latin, ~530 B ×1000",
            batched(1000, () => {
                plain.document(accented);
            }),
        ).run();
    });

    test("ascii ~540 B + en stopwords ×1000", async ({ bench }) => {
        await bench(
            "ascii ~540 B + en stopwords ×1000",
            batched(1000, () => {
                english.document(asciiBody);
            }),
        ).run();
    });
});

describe("analyzer.query — folding + tokenizing + de-dup", () => {
    test("short query ×10000", async ({ bench }) => {
        await bench(
            "short query ×10000",
            batched(10_000, () => {
                english.query("the quick brown fox");
            }),
        ).run();
    });

    test("long query (~540 B) ×1000", async ({ bench }) => {
        await bench(
            "long query (~540 B) ×1000",
            batched(1000, () => {
                english.query(asciiBody);
            }),
        ).run();
    });

    // Nothing caps a query's length before it is analyzed (the term cap counts
    // the de-duplicated output), so a pasted document reaches `query()` whole.
    test("pasted document as query (~60 KiB)", async ({ bench }) => {
        await bench("pasted document as query (~60 KiB)", () => {
            english.query(asciiHuge);
        }).run();
    });

    // The de-dup's worst case: every term distinct, so no repeat sits near the
    // end of the stream for a backwards scan to find early.
    test("8,000 distinct terms as query (~50 KiB)", async ({ bench }) => {
        await bench("8,000 distinct terms as query (~50 KiB)", () => {
            english.query(distinctTerms);
        }).run();
    });
});

describe("write-path entry points", () => {
    const document = { body: asciiBody };
    const index = { field: "body", language: "en" };

    test("analyzedSearchText (FTS5 shadow row) ×1000", async ({ bench }) => {
        await bench(
            "analyzedSearchText (FTS5 shadow row) ×1000",
            batched(1000, () => {
                analyzedSearchText(document, index);
            }),
        ).run();
    });

    test("countSearchTokens (inverted rows) ×1000", async ({ bench }) => {
        await bench(
            "countSearchTokens (inverted rows) ×1000",
            batched(1000, () => {
                countSearchTokens(document, index);
            }),
        ).run();
    });

    // An indexed write keeps the first 1000 tokens, so a long body must stop being analyzed there. Analyzing the
    // whole text and slicing the result makes these several times slower, more so the longer the body.
    const longBody = { body: "Lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt. ".repeat(1150) };
    const hugeBody = { body: longBody.body.repeat(10) };

    test("analyzedSearchTokens, ~100 KiB body (keeps 1000 tokens)", async ({ bench }) => {
        await bench("analyzedSearchTokens, ~100 KiB body (keeps 1000 tokens)", () => {
            analyzedSearchTokens(longBody, index);
        }).run();
    });

    test("analyzedSearchTokens, ~1 MiB body (keeps 1000 tokens)", async ({ bench }) => {
        await bench("analyzedSearchTokens, ~1 MiB body (keeps 1000 tokens)", () => {
            analyzedSearchTokens(hugeBody, index);
        }).run();
    });
});

/**
 * The Durable Object's fallback search scan — the path taken where FTS5 is
 * absent. It analyzes and scores EVERY candidate row (up to `MAX_SEARCH_SCAN`),
 * so its per-row cost is multiplied by the scan window, not paid once.
 *
 * Benched at three query widths because scoring is O(query terms x document
 * tokens): a one-term query is the common case, five terms is the cap most real
 * queries stay under.
 */
describe("fallback search scan (no FTS5) — 200 candidate rows", () => {
    const scanIndex = { field: "body", language: "en" };
    const corpus = Array.from({ length: 200 }, (_v, index) => {
        return {
            body: `Message ${String(index)} about deployment pipelines and durable objects. The quick brown fox jumps over the lazy dog near the river bank. `.repeat(
                4,
            ),
        };
    });

    const queries = {
        "1 term": english.query("deployment"),
        "3 terms": english.query("durable objects deploy"),
        "5 terms": english.query("quick brown fox river deploy"),
    };

    for (const [label, queryTokens] of Object.entries(queries)) {
        test(`${label} over 200 rows`, async ({ bench }) => {
            await bench(`${label} over 200 rows`, () => {
                let total = 0;

                for (const record of corpus) {
                    total += scoreTokens(analyzedSearchTokens(record, scanIndex), queryTokens);
                }

                if (total < 0) {
                    throw new Error("unreachable");
                }
            }).run();
        });
    }
});
