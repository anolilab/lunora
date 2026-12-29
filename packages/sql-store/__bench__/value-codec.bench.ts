import type { ValidatorLike } from "@lunora/do";
import { describe, test } from "vitest";

import { batched } from "../../../tools/bench-batch";
import { decodeGlobalRow } from "../src/ctx-db";
import { sqliteDecode, sqliteEncode } from "../src/value-codec";

/*
 * The encode/decode codec is the per-value floor of every `.global()` table
 * read and write: a page read decodes R rows x M columns, and every insert /
 * patch / replace encodes M columns. Nothing here does I/O, so it is pure CPU
 * on the request path.
 *
 * `decodeGlobalRow` in particular depends on a memoization that is invisible
 * from its call site: the `field -> effective column kind` mapping is derived
 * once per table definition and cached in a WeakMap, because `effectiveColumnKind`
 * has to walk `v.optional(...)` wrappers to find the storage kind. Without the
 * cache every decoded row re-runs `Object.entries(shape)` plus that walk. The
 * `decodeGlobalRow — 100-row page` bench is what makes a regression there
 * visible — losing the memo shows up as R x M walks instead of M.
 *
 * `effectiveColumnKind` is NOT benched on its own: it is a property read plus an
 * optional unwrap, small enough that CodSpeed's instrumentation dwarfs it, so a
 * standalone bench would emit noise-driven alerts while guarding nothing the
 * page bench above does not already cover. Same rule as
 * `packages/errors/__bench__/to-error-body.bench.ts`.
 */

const col = (kind: string): ValidatorLike => {
    return { _meta: { column: { notNull: true } }, kind };
};

/**
 * `v.optional(inner)` — `effectiveColumnKind` must unwrap to `inner` to decode
 * correctly. `notNull: true` on both levels is what `v.optional()` actually
 * builds (only `.nullable()` clears it), so the decode measured here is the one
 * production runs — including `nullMeansAbsent`'s absent-on-null branch.
 */
const optionalCol = (innerKind: string): ValidatorLike => {
    return { _meta: { column: { notNull: true }, inner: { _meta: { column: { notNull: true } }, kind: innerKind } }, kind: "optional" };
};

/** A wide-ish table mixing every decode branch: verbatim, boolean, bigint, JSON, and an unwrapped optional. */
const shape: Record<string, ValidatorLike> = {
    archived: col("boolean"),
    attempts: col("bigint"),
    body: col("string"),
    metadata: col("object"),
    note: optionalCol("string"),
    priority: col("number"),
    settings: optionalCol("object"),
    slug: col("string"),
    tags: col("array"),
    updatedAt: col("timestamp"),
};

// `decodeGlobalRow` takes the DO's `TableDefinitionLike`; only `shape` is read
// on the decode path, so the fixture declares what it actually needs and the
// cast lands once, here, rather than being cast out again at each use.
const definition = { indexes: [], shape, shardMode: { kind: "global" } } as never;

const storedRow = (index: number): Record<string, unknown> => {
    return {
        _creationTime: 1_700_000_000_000 + index,
        archived: index % 2,
        attempts: String(index * 1_000_000_007),
        body: `row body number ${String(index)} with some prose in it`,
        id: `notes-${String(index)}`,
        metadata: JSON.stringify({ nested: { a: index, b: [1, 2, 3] }, source: "bench" }),
        note: index % 3 === 0 ? null : `note ${String(index)}`,
        priority: index,
        settings: JSON.stringify({ theme: "dark" }),
        slug: `slug-${String(index)}`,
        tags: JSON.stringify(["alpha", "beta", "gamma"]),
        updatedAt: 1_700_000_000_000 + index,
    };
};

const page = Array.from({ length: 100 }, (_, index) => storedRow(index));
const singleRow = storedRow(0);

// Encode inputs are built once: allocating the object literal / Uint8Array inside
// a bench body would fold fixture construction into the `sqliteEncode` timing.
const encodeObject = { nested: { a: 1, b: [1, 2, 3] }, source: "bench" };
const encodeBytes = new Uint8Array([1, 2, 3, 4]);

describe("decodeGlobalRow", () => {
    test("single row — 10 columns ×10000", async ({ bench }) => {
        await bench(
            "single row — 10 columns ×10000",
            batched(10_000, () => {
                decodeGlobalRow(definition, singleRow);
            }),
        ).run();
    });

    test("100-row page — 10 columns each ×100", async ({ bench }) => {
        await bench(
            "100-row page — 10 columns each ×100",
            batched(100, () => {
                for (const row of page) {
                    decodeGlobalRow(definition, row);
                }
            }),
        ).run();
    });
});

describe("sqliteDecode — per-column branches", () => {
    test("bigint (decimal string) ×10000", async ({ bench }) => {
        await bench(
            "bigint (decimal string) ×10000",
            batched(10_000, () => {
                sqliteDecode("9007199254740993", "bigint");
            }),
        ).run();
    });

    test("object (JSON text) ×10000", async ({ bench }) => {
        await bench(
            "object (JSON text) ×10000",
            batched(10_000, () => {
                sqliteDecode('{"nested":{"a":1,"b":[1,2,3]},"source":"bench"}', "object");
            }),
        ).run();
    });

    test("union (JSON sniff, non-scalar) ×10000", async ({ bench }) => {
        await bench(
            "union (JSON sniff, non-scalar) ×10000",
            batched(10_000, () => {
                sqliteDecode('{"a":1}', "union");
            }),
        ).run();
    });

    test("union (JSON sniff, plain scalar) ×10000", async ({ bench }) => {
        await bench(
            "union (JSON sniff, plain scalar) ×10000",
            batched(10_000, () => {
                sqliteDecode("just a string", "union");
            }),
        ).run();
    });
});

describe("sqliteEncode — per-value branches", () => {
    test("bigint ×10000", async ({ bench }) => {
        await bench(
            "bigint ×10000",
            batched(10_000, () => {
                sqliteEncode(9_007_199_254_740_993n);
            }),
        ).run();
    });

    test("object (JSON.stringify) ×10000", async ({ bench }) => {
        await bench(
            "object (JSON.stringify) ×10000",
            batched(10_000, () => {
                sqliteEncode(encodeObject);
            }),
        ).run();
    });

    test("bytes (Uint8Array passthrough) ×100000", async ({ bench }) => {
        await bench(
            "bytes (Uint8Array passthrough) ×100000",
            batched(100_000, () => {
                sqliteEncode(encodeBytes);
            }),
        ).run();
    });
});
