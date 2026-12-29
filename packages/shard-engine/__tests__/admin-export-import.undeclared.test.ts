import { describe, expect, it } from "vitest";

import { parseImportShardArgs, validateImportRow } from "../src/admin-export-import";
import type { SchemaLike } from "../src/ctx-db";

/**
 * A snapshot line naming a field the table does not declare is refused, so it
 * cannot reach the writer unvalidated.
 *
 * The membership test is `Object.hasOwn`, not `key in shape`: `in` walks the
 * prototype chain, so `constructor`, `toString` and `__proto__` reported
 * themselves declared on any table and were imported without validation.
 */
const schema: SchemaLike = {
    tables: {
        events: {
            indexes: [],
            shape: { kind: { kind: "string" } },
        },
    },
};

describe("shard admin import — undeclared fields", () => {
    it("refuses a field the table does not declare", () => {
        expect.assertions(1);

        expect(validateImportRow(schema, "events", { _id: "e1", kind: "a", title: "gone" })).toBe('unexpected field "title": not declared in table "events"');
    });

    it.each(["constructor", "toString", "__proto__"])("refuses the inherited Object key %s", (key) => {
        expect.assertions(1);

        expect(validateImportRow(schema, "events", { _id: "e1", kind: "a", [key]: "surprise" })).toBe(
            `unexpected field "${key}": not declared in table "events"`,
        );
    });
});

describe("shard admin import — system fields", () => {
    it.each([
        [{ _id: 123, kind: "a" }, 'field "_id": must be a non-empty string'],
        [{ _id: "", kind: "a" }, 'field "_id": must be a non-empty string'],
        [{ _creationTime: "yesterday", kind: "a" }, 'field "_creationTime": must be a finite number'],
        [{ _creationTime: Number.NaN, kind: "a" }, 'field "_creationTime": must be a finite number'],
    ])("refuses a malformed system field %#", (row, message) => {
        expect.assertions(1);

        expect(validateImportRow(schema, "events", row)).toBe(message);
    });

    it("accepts well-formed system fields", () => {
        expect.assertions(1);

        expect(validateImportRow(schema, "events", { _creationTime: 1, _id: "e1", kind: "a" })).toBeUndefined();
    });
});

describe("shard admin import — non-object rows", () => {
    it("keeps an envelope for a non-object entry so later rows keep their line", () => {
        expect.assertions(2);

        const { rows } = parseImportShardArgs({ rows: [{ doc: { kind: "a" }, table: "events" }, null, "bad"] });

        expect(rows).toHaveLength(3);
        expect(rows[1]).toStrictEqual({ doc: {}, table: "" });
    });
});
