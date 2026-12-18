import { LunoraError } from "@lunora/errors";
import type { SchemaLike, ValidatorLike } from "@lunora/shard-engine";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createSqlCtxDb } from "../src/ctx-db";
import { createSqliteBatchHarness, createSqliteHarness, makeSqliteDialect } from "./_helpers/sqlite";

/**
 * The SQL store (the `.global()` / D1 backend) must store what the Durable Object
 * backend stores for a `v.from(schema)` column: the schema's OUTPUT, since reads are
 * typed as it. Every other column keeps storing exactly what the caller supplied, and
 * a stored output is never fed back through its transform.
 */
const refuse = (): never => {
    throw new LunoraError("VALIDATION_ERROR", "expected a numeric string");
};

const numericOutput = (value: unknown): number => (typeof value === "string" && /^\d+$/u.test(value) ? Number(value) : refuse());

/** A `v.from` column over a schema that turns a numeric string into a number. */
const fromColumn = (): ValidatorLike => {
    return { _meta: { column: { notNull: true } }, kind: "from", parse: numericOutput };
};

const optionalFromColumn = (): ValidatorLike => {
    return {
        _meta: { column: { notNull: true }, inner: fromColumn() },
        kind: "optional",
        parse: (value: unknown) => (value === undefined ? undefined : numericOutput(value)),
    };
};

const col = (kind: string, extra: Record<string, unknown> = {}): ValidatorLike => {
    return { _meta: { column: { notNull: true, ...extra } }, kind };
};

/**
 * `v.bytes()` normalises a view to an `ArrayBuffer` when it PARSES; the fake does the same, so
 * a test can tell whether the parsed result was adopted as the stored value.
 */
const bytesColumn = (): ValidatorLike => {
    return {
        _meta: { column: { notNull: true } },
        kind: "bytes",
        parse: (value: unknown) => (value instanceof Uint8Array ? value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength) : value),
    };
};

/** `v.array(v.from(...))`, `v.object({ n: v.from(...), tag })`: composites that parse their children and return the result. */
const arrayOfFrom = (): ValidatorLike => {
    return {
        _meta: { column: { notNull: true }, inner: fromColumn() },
        kind: "array",
        parse: (value: unknown) => (Array.isArray(value) ? value.map((item) => numericOutput(item)) : refuse()),
    };
};

const objectWithFrom = (): ValidatorLike => {
    return {
        _meta: { column: { notNull: true }, shape: { n: fromColumn(), tag: col("string") } },
        kind: "object",
        parse: (value: unknown) => {
            const object = value as { n: unknown; tag: unknown };

            return { n: numericOutput(object.n), tag: object.tag };
        },
    };
};

const doublyOptionalFrom = (): ValidatorLike => {
    return {
        _meta: { column: { notNull: true }, inner: optionalFromColumn() },
        kind: "optional",
        parse: (value: unknown) => (value === undefined ? undefined : numericOutput(value)),
    };
};

/**
 * A `v.from` column whose default and update hook return the column's OUTPUT (a number), not the
 * numeric string the schema accepts; the transform must never run over them.
 */
const hookedFromColumn = (): ValidatorLike => {
    return { _meta: { column: { defaultFn: () => 1, notNull: true, onUpdateFn: () => 5 } }, kind: "from", parse: numericOutput };
};

/** A non-idempotent `v.from` over numbers (x100): a second run would turn a stored 5 into 50_000. */
const centiColumn = (column: Record<string, unknown> = {}): ValidatorLike => {
    return {
        _meta: { column: { notNull: true, ...column } },
        kind: "from",
        parse: (value: unknown) => (typeof value === "number" ? value * 100 : refuse()),
    };
};

/** `v.record(v.from(lowercase), v.string())`: only the KEYS carry a transform. */
const lowercasedKeyRecord = (): ValidatorLike => {
    const lowercaseKey: ValidatorLike = { _meta: { column: { notNull: true } }, kind: "from", parse: (value: unknown) => String(value).toLowerCase() };

    return {
        _meta: { column: { notNull: true }, keyValidator: lowercaseKey, valueValidator: col("string") } as ValidatorLike["_meta"],
        kind: "record",
        parse: (value: unknown) => Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, item]) => [key.toLowerCase(), item])),
    };
};

/** A `v.from` column whose schema answers `undefined` with a default, as a `.default("draft")` does. */
const defaultedFromColumn = (): ValidatorLike => {
    return {
        _meta: { column: { notNull: true } },
        kind: "from",
        parse: (value: unknown) => {
            if (value === undefined) {
                return "draft";
            }

            return typeof value === "string" ? value : refuse();
        },
    };
};

/** `v.union(v.from(defaulted), v.number())`: the union answers `undefined` with its member's default. */
const unionWithDefault = (): ValidatorLike => {
    return {
        _meta: { column: { notNull: true }, members: [defaultedFromColumn(), col("number")] },
        kind: "union",
        parse: (value: unknown) => (value === undefined ? "draft" : value),
    };
};

/** `v.optional(v.from(defaulted))`: `v.optional` answers `undefined` itself, so the column stays absent. */
const optionalDefaultedFrom = (): ValidatorLike => {
    return {
        _meta: { column: { notNull: true }, inner: defaultedFromColumn() },
        kind: "optional",
        parse: (value: unknown) => value,
    };
};

/** How often {@link countedColumn} was asked for its default. */
const defaultCalls = { count: 0 };

/** A default (`1`) that is not a valid input to its own schema, so a second parse would fail the write. */
const countedColumn = (): ValidatorLike => {
    return {
        _meta: { column: { notNull: true } },
        kind: "from",
        parse: (value: unknown) => {
            if (value === undefined) {
                defaultCalls.count += 1;

                return 1;
            }

            return typeof value === "string" ? value.length : refuse();
        },
    };
};

const schema = {
    tables: {
        priced: {
            indexes: [],
            shape: {
                bumped: centiColumn({ defaultValue: 1, onUpdateFn: () => 7 }),
                label: col("string"),
                price: centiColumn({ defaultValue: 5 }),
                tagged: centiColumn({ defaultFn: () => 9 }),
            },
            shardMode: { kind: "global" },
        },
        labelled: { indexes: [], shape: { labels: lowercasedKeyRecord() }, shardMode: { kind: "global" } },
        posts: { indexes: [], shape: { label: col("string"), status: defaultedFromColumn() }, shardMode: { kind: "global" } },
        // A nullable column, so a trusted replace may leave it out.
        replays: {
            indexes: [],
            shape: { label: col("string"), status: { ...defaultedFromColumn(), _meta: { column: {} } } },
            shardMode: { kind: "global" },
        },
        drafts: {
            indexes: [],
            shape: { count: countedColumn(), kind: unionWithDefault(), label: col("string"), note: optionalDefaultedFrom() },
            shardMode: { kind: "global" },
        },
        nested: {
            indexes: [],
            shape: { box: objectWithFrom(), deep: doublyOptionalFrom(), label: col("string"), scores: arrayOfFrom(), stamp: hookedFromColumn() },
            shardMode: { kind: "global" },
        },
        items: {
            indexes: [],
            shape: {
                balance: col("bigint"),
                blob: bytesColumn(),
                label: col("string"),
                maybeScore: optionalFromColumn(),
                note: { _meta: { column: { notNull: false } }, kind: "string" },
                optionalLabel: {
                    _meta: { column: { notNull: true }, inner: { _meta: { column: { notNull: true } }, kind: "string" } },
                    kind: "optional",
                },
                score: fromColumn(),
            },
            shardMode: { kind: "global" },
        },
    },
} as never as SchemaLike;

let harness: ReturnType<typeof createSqliteHarness>;
let writer: ReturnType<typeof createSqlCtxDb>;

const bytesOf = (...values: number[]): ArrayBuffer => new Uint8Array(values).buffer;

/** A well-formed input row; `score` is the numeric STRING the schema transforms. */
const input = (overrides: Record<string, unknown> = {}): Record<string, unknown> => {
    return { balance: 9_007_199_254_740_993n, blob: bytesOf(1, 2, 3), label: "a", note: null, score: "42", ...overrides };
};

const read = async (table: string, id: string): Promise<Record<string, unknown>> => {
    const row = await writer.get(table, id);

    if (row === null) {
        throw new Error(`row ${id} missing`);
    }

    return row;
};

const stored = async (table: string, id: string, field: string): Promise<unknown> => {
    const row = await read(table, id);

    return row[field];
};

describe("createSqlCtxDb writes store the parsed output of v.from columns", () => {
    beforeEach(() => {
        harness = createSqliteHarness();
        writer = createSqlCtxDb({ clock: () => 1_700_000_000_000, dialect: makeSqliteDialect(), exec: harness.exec, schema });
    });

    afterEach(() => {
        harness.close();
    });

    it("insert stores the transformed value, for a required and an optional column", async () => {
        expect.assertions(2);

        const id = await writer.insert("items", input({ maybeScore: "7" }));
        const row = await read("items", id);

        expect(row["score"]).toBe(42);
        expect(row["maybeScore"]).toBe(7);
    });

    it("insert still rejects a value the schema refuses", async () => {
        expect.assertions(1);

        await expect(writer.insert("items", input({ score: "not a number" }))).rejects.toThrow(/numeric string/iu);
    });

    it("patch stores the transformed value of a field it sets", async () => {
        expect.assertions(1);

        const id = await writer.insert("items", input());

        await writer.patch("items", id, { score: "9" });

        await expect(stored("items", id, "score")).resolves.toBe(9);
    });

    it("patch of another field leaves a stored transform output alone instead of re-running it", async () => {
        expect.assertions(2);

        const id = await writer.insert("items", input());

        await expect(writer.patch("items", id, { label: "b" })).resolves.toBeUndefined();
        await expect(stored("items", id, "score")).resolves.toBe(42);
    });

    it("replace stores the transformed value", async () => {
        expect.assertions(1);

        const id = await writer.insert("items", input());

        await writer.replace("items", id, input({ score: "11" }));

        await expect(stored("items", id, "score")).resolves.toBe(11);
    });

    it("a trusted replay (allowExplicitId) stores already-stored output as given", async () => {
        expect.assertions(3);

        const id = await writer.insert("items", input({ _id: "i1", score: 5 }), { allowExplicitId: true });

        await expect(stored("items", id, "score")).resolves.toBe(5);

        await writer.replace("items", id, input({ score: 6 }), { allowExplicitId: true });

        await expect(stored("items", id, "score")).resolves.toBe(6);

        await expect(writer.insert("items", input({ score: 5 }))).rejects.toThrow(/numeric string/iu);
    });

    it("round-trips bigint and bytes through insert, patch and replace", async () => {
        expect.assertions(6);

        const id = await writer.insert("items", input());
        const inserted = await read("items", id);

        expect(inserted["balance"]).toBe(9_007_199_254_740_993n);
        expect(new Uint8Array(inserted["blob"] as ArrayBuffer)).toEqual(new Uint8Array([1, 2, 3]));

        await writer.patch("items", id, { balance: -5n, blob: bytesOf(9) });

        const patched = await read("items", id);

        expect(patched["balance"]).toBe(-5n);
        expect(new Uint8Array(patched["blob"] as ArrayBuffer)).toEqual(new Uint8Array([9]));

        await writer.replace("items", id, input({ balance: 12n, blob: bytesOf(7, 7) }));

        const replaced = await read("items", id);

        expect(replaced["balance"]).toBe(12n);
        expect(new Uint8Array(replaced["blob"] as ArrayBuffer)).toEqual(new Uint8Array([7, 7]));
    });

    it("keeps optional and nullable columns exactly as supplied", async () => {
        expect.assertions(4);

        const id = await writer.insert("items", input({ note: "hello", optionalLabel: "x" }));

        await expect(read("items", id)).resolves.toMatchObject({ note: "hello", optionalLabel: "x" });

        await writer.patch("items", id, { note: null });

        await expect(stored("items", id, "note")).resolves.toBeNull();

        const bare = await read("items", await writer.insert("items", input()));

        expect(bare["note"]).toBeNull();
        expect("optionalLabel" in bare).toBe(false);
    });
});

/** A `nested` row as the caller supplies it: every `v.from` inside is still the input string. */
const nestedInput = (overrides: Record<string, unknown> = {}): Record<string, unknown> => {
    return { box: { n: "3", tag: "t" }, deep: "4", label: "a", scores: ["1", "2"], ...overrides };
};

describe("createSqlCtxDb stores the parsed output of a v.from nested inside another validator", () => {
    beforeEach(() => {
        harness = createSqliteHarness();
        writer = createSqlCtxDb({ clock: () => 1_700_000_000_000, dialect: makeSqliteDialect(), exec: harness.exec, schema });
    });

    afterEach(() => {
        harness.close();
    });

    it("insert stores the transformed value inside an array, an object and a doubly-wrapped optional", async () => {
        expect.assertions(3);

        const row = await read("nested", await writer.insert("nested", nestedInput()));

        expect(row["scores"]).toEqual([1, 2]);
        expect(row["box"]).toEqual({ n: 3, tag: "t" });
        expect(row["deep"]).toBe(4);
    });

    it("patch and replace store the transformed value of a nested column they set", async () => {
        expect.assertions(3);

        const id = await writer.insert("nested", nestedInput());

        await writer.patch("nested", id, { scores: ["8", "9"] });

        await expect(stored("nested", id, "scores")).resolves.toEqual([8, 9]);

        await writer.replace("nested", id, nestedInput({ box: { n: "6", tag: "u" }, deep: "7" }));

        await expect(stored("nested", id, "box")).resolves.toEqual({ n: 6, tag: "u" });
        await expect(stored("nested", id, "deep")).resolves.toBe(7);
    });

    it("a trusted replay stores the nested output as given", async () => {
        expect.assertions(1);

        const id = await writer.insert("nested", nestedInput({ _id: "n1", box: { n: 3, tag: "t" }, deep: 4, scores: [1, 2], stamp: 1 }), {
            allowExplicitId: true,
        });

        await expect(stored("nested", id, "scores")).resolves.toEqual([1, 2]);
    });
});

describe("createSqlCtxDb read-modify-write of a row holding parsed columns", () => {
    beforeEach(() => {
        harness = createSqliteHarness();
        writer = createSqlCtxDb({ clock: () => 1_700_000_000_000, dialect: makeSqliteDialect(), exec: harness.exec, schema });
    });

    afterEach(() => {
        harness.close();
    });

    it("replace of the spread row passes unchanged output through and still parses a new input", async () => {
        expect.assertions(4);

        const id = await writer.insert("items", input({ maybeScore: "7" }));
        const current = await read("items", id);

        await writer.replace("items", id, { ...current, label: "b" });

        await expect(read("items", id)).resolves.toMatchObject({ label: "b", maybeScore: 7, score: 42 });

        await writer.replace("items", id, { ...(await read("items", id)), score: "50" });

        await expect(stored("items", id, "score")).resolves.toBe(50);
        await expect(writer.replace("items", id, { ...(await read("items", id)), score: "nope" })).rejects.toThrow(/numeric string/iu);
        await expect(stored("items", id, "score")).resolves.toBe(50);
    });

    it("patch of the spread row passes unchanged output through and still parses a new input", async () => {
        expect.assertions(3);

        const id = await writer.insert("items", input());

        await writer.patch("items", id, { ...(await read("items", id)), label: "b" });

        await expect(read("items", id)).resolves.toMatchObject({ label: "b", score: 42 });

        await writer.patch("items", id, { ...(await read("items", id)), score: "60" });

        await expect(stored("items", id, "score")).resolves.toBe(60);
        await expect(writer.patch("items", id, { ...(await read("items", id)), score: "nope" })).rejects.toThrow(/numeric string/iu);
    });

    it("replace of the spread row keeps nested output too", async () => {
        expect.assertions(2);

        const id = await writer.insert("nested", nestedInput());

        await writer.replace("nested", id, { ...(await read("nested", id)), label: "b" });

        await expect(read("nested", id)).resolves.toMatchObject({ box: { n: 3, tag: "t" }, deep: 4, label: "b", scores: [1, 2] });

        await writer.replace("nested", id, { ...(await read("nested", id)), scores: ["5"] });

        await expect(stored("nested", id, "scores")).resolves.toEqual([5]);
    });
});

describe("createSqlCtxDb stores a default and an update hook's value as declared", () => {
    beforeEach(() => {
        harness = createSqliteHarness();
        writer = createSqlCtxDb({ clock: () => 1_700_000_000_000, dialect: makeSqliteDialect(), exec: harness.exec, schema });
    });

    afterEach(() => {
        harness.close();
    });

    it("insert keeps a $defaultFn value and patch keeps a $onUpdateFn value, neither run through the transform", async () => {
        expect.assertions(2);

        const id = await writer.insert("nested", nestedInput());

        await expect(stored("nested", id, "stamp")).resolves.toBe(1);

        await writer.patch("nested", id, { label: "b" });

        await expect(stored("nested", id, "stamp")).resolves.toBe(5);
    });

    it("insert stores a default as declared when omitted, and transforms the same value when the caller supplies it", async () => {
        expect.assertions(4);

        const omitted = await writer.insert("priced", { label: "a" });

        await expect(stored("priced", omitted, "price")).resolves.toBe(5);
        await expect(stored("priced", omitted, "tagged")).resolves.toBe(9);

        const supplied = await writer.insert("priced", { label: "b", price: 5, tagged: 9 });

        await expect(stored("priced", supplied, "price")).resolves.toBe(500);
        await expect(stored("priced", supplied, "tagged")).resolves.toBe(900);
    });

    it("patch stores an $onUpdateFn value as declared and still transforms a value the caller sets", async () => {
        expect.assertions(3);

        const id = await writer.insert("priced", { label: "a" });

        await writer.patch("priced", id, { label: "b" });

        await expect(stored("priced", id, "bumped")).resolves.toBe(7);

        await writer.patch("priced", id, { bumped: 3, label: "c" });

        await expect(stored("priced", id, "bumped")).resolves.toBe(300);

        await writer.patch("priced", id, { label: "d" });

        await expect(stored("priced", id, "bumped")).resolves.toBe(7);
    });

    it("replace stores an $onUpdateFn value as declared and transforms the columns the caller wrote", async () => {
        expect.assertions(3);

        const id = await writer.insert("priced", { label: "a" });

        await writer.replace("priced", id, { label: "b", price: 2, tagged: 9 });

        await expect(stored("priced", id, "bumped")).resolves.toBe(7);
        await expect(stored("priced", id, "price")).resolves.toBe(200);
        await expect(stored("priced", id, "label")).resolves.toBe("b");
    });
});

describe("createSqlCtxDb stores the parsed output of a v.from record key", () => {
    beforeEach(() => {
        harness = createSqliteHarness();
        writer = createSqlCtxDb({ clock: () => 1_700_000_000_000, dialect: makeSqliteDialect(), exec: harness.exec, schema });
    });

    afterEach(() => {
        harness.close();
    });

    it("insert and patch store the transformed keys", async () => {
        expect.assertions(2);

        const id = await writer.insert("labelled", { labels: { Alpha: "x" } });

        await expect(stored("labelled", id, "labels")).resolves.toStrictEqual({ alpha: "x" });

        await writer.patch("labelled", id, { labels: { Beta: "y" } });

        await expect(stored("labelled", id, "labels")).resolves.toStrictEqual({ beta: "y" });
    });
});

describe("createSqlCtxDb: a patch verifier sees the row that will be stored", () => {
    beforeEach(() => {
        harness = createSqliteHarness();
        writer = createSqlCtxDb({ clock: () => 1_700_000_000_000, dialect: makeSqliteDialect(), exec: harness.exec, schema });
    });

    afterEach(() => {
        harness.close();
    });

    it("approves a patch whose transform output satisfies the verifier, though the raw input does not", async () => {
        expect.assertions(1);

        const id = await writer.insert("items", input());

        await writer.patch("items", id, { score: "9" }, { verify: (_previous, next) => typeof next["score"] === "number" });

        await expect(stored("items", id, "score")).resolves.toBe(9);
    });

    it("denies a patch whose transform output is forbidden, though the raw input looks fine", async () => {
        expect.assertions(2);

        const id = await writer.insert("items", input());

        await expect(writer.patch("items", id, { score: "500" }, { verify: (_previous, next) => next["score"] !== 500 })).rejects.toMatchObject({
            code: "FORBIDDEN",
        });
        await expect(stored("items", id, "score")).resolves.toBe(42);
    });
});

describe("createSqlCtxDb fills a v.from column the write left out from its schema's default", () => {
    beforeEach(() => {
        harness = createSqliteHarness();
        writer = createSqlCtxDb({ clock: () => 1_700_000_000_000, dialect: makeSqliteDialect(), exec: harness.exec, schema });
    });

    afterEach(() => {
        harness.close();
    });

    it("insert, insertMany and replace store the default; a patch leaves the stored value", async () => {
        expect.assertions(4);

        const id = await writer.insert("posts", { label: "a" });

        await expect(stored("posts", id, "status")).resolves.toBe("draft");

        const ids = (await writer.insertMany!("posts", [{ label: "b" }, { label: "c", status: "live" }])) as string[];

        await expect(Promise.all(ids.map(async (each) => stored("posts", each, "status")))).resolves.toStrictEqual(["draft", "live"]);

        await writer.patch("posts", id, { status: "live" });
        await writer.patch("posts", id, { label: "b" });

        await expect(stored("posts", id, "status")).resolves.toBe("live");

        await writer.replace("posts", id, { label: "c" });

        await expect(stored("posts", id, "status")).resolves.toBe("draft");
    });

    it("a replace's verify sees the default it fills, and refuses a row the verdict denies", async () => {
        expect.assertions(2);

        const id = await writer.insert("posts", { label: "a", status: "live" });

        await expect(writer.replace("posts", id, { label: "b" }, { verify: (_previous, next) => next["status"] !== "draft" })).rejects.toMatchObject({
            code: "FORBIDDEN",
        });
        await expect(stored("posts", id, "status")).resolves.toBe("live");
    });

    it("an insert's verify sees the default it fills, and refuses a row the verdict denies", async () => {
        expect.assertions(3);

        const notDraft = { verify: (row: Record<string, unknown>) => row["status"] !== "draft" };

        await expect(writer.insert("posts", { label: "a" }, notDraft)).rejects.toMatchObject({ code: "FORBIDDEN", message: "insert denied by policy" });
        await expect(writer.insertMany!("posts", [{ label: "b", status: "live" }, { label: "c" }], notDraft)).rejects.toMatchObject({ code: "FORBIDDEN" });

        // The per-row path stores the rows ahead of a refusal, as it does for any failure.
        await expect(writer.findMany("posts", {})).resolves.toMatchObject({ page: [{ label: "b", status: "live" }] });
    });

    it("a batched insertMany checks every row's verdict before it writes any", async () => {
        expect.assertions(2);

        const batch = createSqliteBatchHarness();
        const batched = createSqlCtxDb({ clock: () => 1_700_000_000_000, dialect: makeSqliteDialect(), exec: batch.exec, schema });

        try {
            await expect(
                batched.insertMany!("posts", [{ label: "b", status: "live" }, { label: "c" }], { verify: (row) => row["status"] !== "draft" }),
            ).rejects.toMatchObject({ code: "FORBIDDEN" });
            await expect(batched.findMany("posts", {})).resolves.toMatchObject({ page: [] });
        } finally {
            batch.close();
        }
    });

    it("a trusted replace restores the document as given, without filling the default", async () => {
        expect.assertions(1);

        const id = await writer.insert("replays", { label: "a", status: "live" });

        await writer.replace("replays", id, { label: "b" }, { allowExplicitId: true });

        await expect(stored("replays", id, "status")).resolves.toBeNull();
    });

    it("a trusted insert fills it as it applies a .default()", async () => {
        expect.assertions(1);

        const id = await writer.insert("posts", { _id: "p1", label: "a" }, { allowExplicitId: true });

        await expect(stored("posts", id, "status")).resolves.toBe("draft");
    });

    it("fills a union column through its v.from member and leaves a v.optional one absent", async () => {
        expect.assertions(3);

        const id = await writer.insert("drafts", { count: "abc", label: "a" });

        await expect(stored("drafts", id, "kind")).resolves.toBe("draft");
        await expect(stored("drafts", id, "note")).resolves.toBeUndefined();

        await writer.replace("drafts", id, { count: "abc", kind: 2, label: "a" });
        await writer.replace("drafts", id, { count: "abc", label: "a" });

        await expect(stored("drafts", id, "kind")).resolves.toBe("draft");
    });

    it("asks the schema once per filled row and stores its answer unparsed", async () => {
        expect.assertions(3);

        defaultCalls.count = 0;
        const id = await writer.insert("drafts", { kind: 1, label: "a" });
        const ids = (await writer.insertMany!("drafts", [
            { kind: 1, label: "b" },
            { kind: 1, label: "c" },
        ])) as string[];

        await writer.replace("drafts", id, { kind: 1, label: "d" });

        await expect(stored("drafts", id, "count")).resolves.toBe(1);
        await expect(Promise.all(ids.map(async (each) => stored("drafts", each, "count")))).resolves.toStrictEqual([1, 1]);

        expect(defaultCalls.count).toBe(4);
    });
});
