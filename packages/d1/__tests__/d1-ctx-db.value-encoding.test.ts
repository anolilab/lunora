import type { DatabaseWriterLike, SchemaLike, ValidatorLike } from "@lunora/shard-engine";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createD1CtxDb } from "../src/d1-ctx-db";
import { createD1Exec } from "./_helpers/node-sqlite-d1";

/**
 * End-to-end value encoding on the `.global()` plane: what `get`/`findMany` return equals what was written. Runs
 * against real SQLite through the auto-provisioned table, because the defects live in the seam between the column
 * type the schema picks and the codec pair the read runs.
 */

const literalCol = (value: bigint | boolean | null | number | string): ValidatorLike => {
    return { _meta: { column: { notNull: true }, value }, kind: "literal" };
};

const col = (kind: string): ValidatorLike => {
    return { _meta: { column: { notNull: true } }, kind };
};

/** `v.optional(inner)` as `@lunora/values` builds it: the wrapper is itself NOT NULL, the inner carries the real kind. */
const optionalCol = (inner: ValidatorLike): ValidatorLike => {
    return { _meta: { column: { notNull: true }, inner }, kind: "optional" };
};

/** `v.string().nullable()` — `.nullable()` is the one modifier that clears `notNull`. */
const nullableCol = (kind: string): ValidatorLike => {
    return { _meta: { column: { notNull: false } }, kind };
};

/** `v.union(...members)` as `@lunora/values` builds it: the members live on `_meta.members`. */
const unionCol = (...members: ValidatorLike[]): ValidatorLike => {
    return { _meta: { column: { notNull: true }, members }, kind: "union" };
};

const schema: SchemaLike = {
    tables: {
        docs: {
            indexes: [],
            shape: {
                litBigint: literalCol(7n),
                litBoolean: literalCol(true),
                litNumber: literalCol(1),
                litString: literalCol("x"),
                optAny: optionalCol(col("any")),
                optNullLiteral: optionalCol(literalCol(null)),
                optNullableString: optionalCol(nullableCol("string")),
                optString: optionalCol(col("string")),
                optStringOrNull: optionalCol(unionCol(col("string"), col("null"))),
                untyped: col("any"),
            },
            shardMode: { kind: "global" },
        },
    },
};

let harness: ReturnType<typeof createD1Exec>;

/** A ctx-db over the current harness, with ids counted from this call so a test can insert more than once. */
const openDb = (): DatabaseWriterLike => {
    let nextId = 0;

    return createD1CtxDb({
        clock: () => 1_700_000_000_000,
        exec: harness.exec,
        idGenerator: () => {
            nextId += 1;

            return `d${String(nextId)}`;
        },
        schema,
    });
};

/** Insert a document, filling the required literal columns with their one legal value. */
const roundTrip = async (db: DatabaseWriterLike, document: Record<string, unknown>): Promise<Record<string, unknown>> => {
    const id = await db.insert("docs", { litBigint: 7n, litBoolean: true, litNumber: 1, litString: "x", untyped: "ok", ...document });
    const read = await db.get("docs", id);

    if (read === null) {
        throw new Error("row not found");
    }

    return read;
};

describe("d1 ctx-db value encoding", () => {
    beforeEach(() => {
        harness = createD1Exec();
    });

    afterEach(() => {
        harness.close();
    });

    describe("a v.literal() column round-trips its payload's JS type", () => {
        it("returns every literal as written and provisions its column with the payload's affinity", async () => {
            expect.assertions(8);

            const read = await roundTrip(openDb(), {});

            // TEXT affinity would rewrite a bound `1` (and a boolean's 1/0) as "1.0".
            expect(read["litNumber"]).toBe(1);
            expect(read["litBoolean"]).toBe(true);
            // A bigint literal is stored as its sort key, which the read must decode.
            expect(read["litBigint"]).toBe(7n);
            expect(read["litString"]).toBe("x");

            const columns = await harness.exec.all(`PRAGMA table_info("docs")`, []);
            const typeOf = (name: string): unknown => columns.find((column) => column["name"] === name)?.["type"];

            expect(typeOf("litNumber")).toBe("REAL");
            expect(typeOf("litBoolean")).toBe("INTEGER");
            expect(typeOf("litBigint")).toBe("TEXT");
            expect(typeOf("litString")).toBe("TEXT");
        });
    });

    describe("an explicit null survives on a column whose type admits null", () => {
        it("keeps a null written to v.optional(v.any())", async () => {
            expect.assertions(2);

            // A stored NULL under `any` or a nullable type is a written value, not an absent field.
            const read = await roundTrip(openDb(), { optAny: null });

            expect("optAny" in read).toBe(true);
            expect(read["optAny"]).toBeNull();
        });

        it("keeps a null written to v.optional(v.union(v.string(), v.null()))", async () => {
            expect.assertions(2);

            const read = await roundTrip(openDb(), { optStringOrNull: null });

            expect("optStringOrNull" in read).toBe(true);
            expect(read["optStringOrNull"]).toBeNull();
        });

        it("keeps a null written to v.optional(v.literal(null))", async () => {
            expect.assertions(1);

            const read = await roundTrip(openDb(), { optNullLiteral: null });

            expect("optNullLiteral" in read).toBe(true);
        });

        it("keeps a null written to v.optional(v.string().nullable())", async () => {
            expect.assertions(1);

            // `.nullable()` is the one modifier that clears `notNull`.
            const read = await roundTrip(openDb(), { optNullableString: null });

            expect(read["optNullableString"]).toBeNull();
        });

        it("still reads an unset v.optional(v.string()) as ABSENT, not null", async () => {
            expect.assertions(1);

            // `string | undefined`, never `null`: the importer's `optional(string).parse(null)` throws.
            const read = await roundTrip(openDb(), {});

            expect("optString" in read).toBe(false);
        });
    });

    describe("a user string that merely looks like a wire payload", () => {
        it("returns the string it was given, not the payload it resembles", async () => {
            expect.assertions(2);

            const db = openDb();
            const withText = await roundTrip(db, { untyped: "$lunora.wire$hello" });
            const withNumber = await roundTrip(db, { untyped: "$lunora.wire$42" });

            expect(withText["untyped"]).toBe("$lunora.wire$hello");
            // The sharper half: a string column handing back a NUMBER.
            expect(withNumber["untyped"]).toBe("$lunora.wire$42");
        });

        it("still matches that string in a where filter", async () => {
            expect.assertions(1);

            // The escape is written by the column-aware encode, and every WHERE
            // binding goes through the same one — so an escaped row is still
            // found by the value the caller wrote. A kind-blind escape would
            // have made the row unfindable.
            const db = openDb();

            await roundTrip(db, { untyped: "$lunora.wire$hello" });

            const page = await db.findMany("docs", { where: { untyped: "$lunora.wire$hello" } });

            expect(page.page).toHaveLength(1);
        });
    });
});
