/**
 * A widening nested inside an object, array, record or union is judged by what the column still accepts, not by whether the
 * column's own top-level union grew. Each row of the first table is a change no stored value can fail; each row of the second
 * is one that can, so the gate has to keep refusing it. The second table is the larger one on purpose: a wrong "safe" lets a
 * row the new schema rejects through, a wrong "breaking" only asks for a migration.
 */
import { describe, expect, it } from "vitest";

import { diffSchemaSnapshots } from "../../../shared/schema-snapshot";
import type { SchemaIR, TableIR, ValidatorIR } from "../src/ir";
import { buildSchemaSnapshot } from "../src/schema-drift";

const table = (shape: TableIR["shape"]): TableIR => {
    return { indexes: [], name: "items", rankIndexes: [], relations: [], searchIndexes: [], shape, shardMode: "root", vectorIndexes: [] };
};

const schema = (shape: TableIR["shape"]): SchemaIR => {
    return { tables: [table(shape)], vectorIndexes: [] };
};

const string: ValidatorIR = { kind: "string" };
const number: ValidatorIR = { kind: "number" };
const boolean: ValidatorIR = { kind: "boolean" };
const optional = (inner: ValidatorIR): ValidatorIR => {
    return { inner, kind: "optional" };
};
const object = (shape: Record<string, ValidatorIR>): ValidatorIR => {
    return { kind: "object", shape };
};
const array = (inner: ValidatorIR): ValidatorIR => {
    return { inner, kind: "array" };
};
const record = (valueType: ValidatorIR, keyType: ValidatorIR = string): ValidatorIR => {
    return { keyType, kind: "record", valueType };
};
const union = (...members: ValidatorIR[]): ValidatorIR => {
    return { kind: "union", members };
};
const literal = (literalValue: string): ValidatorIR => {
    return { kind: "literal", literalValue };
};
const refined = (validator: ValidatorIR): ValidatorIR => {
    return { ...validator, hasRefinement: true };
};
const nullable = (validator: ValidatorIR): ValidatorIR => {
    return { ...validator, column: { notNull: false } };
};

/** The drift of the single column `cfg` between two declarations of it. */
const drift = (before: ValidatorIR, after: ValidatorIR) =>
    diffSchemaSnapshots(buildSchemaSnapshot(schema({ cfg: before }), []), buildSchemaSnapshot(schema({ cfg: after }), [])).changes;

const verdict = (before: ValidatorIR, after: ValidatorIR): string => {
    const changes = drift(before, after);

    if (changes.length === 0) {
        return "none";
    }

    return changes.every((change) => change.severity === "safe") ? "safe" : "breaking";
};

describe("schema drift: a widening nested inside a column", () => {
    it.each([
        ["an object gains an optional key", object({ a: string }), object({ a: string, b: optional(string) })],
        ["an object key becomes optional", object({ a: string }), object({ a: optional(string) })],
        ["an object key's union gains a member", object({ a: union(string, number) }), object({ a: union(string, number, boolean) })],
        ["an object key becomes a union that contains it", object({ a: string }), object({ a: union(string, number) })],
        [
            "an object nested two levels down gains an optional key",
            object({ a: object({ b: string }) }),
            object({ a: object({ b: string, c: optional(number) }) }),
        ],
        ["an array's element union gains a member", array(union(string, number)), array(union(string, number, boolean))],
        ["an array's element becomes a union", array(string), array(union(string, number))],
        ["an array of objects gains an optional key", array(object({ a: string })), array(object({ a: string, b: optional(string) }))],
        ["a record's value union gains a member", record(union(string, number)), record(union(string, number, boolean))],
        ["one object in a union gains an optional key", union(object({ a: string }), number), union(object({ a: string, b: optional(string) }), number)],
        [
            "a union inside an object inside a union gains a member",
            union(object({ a: union(string, number) }), boolean),
            union(object({ a: union(string, number, boolean) }), boolean),
        ],
        ["a nested union is flattened into its parent", union(string, union(number, boolean)), union(string, number, boolean)],
        ["a union of literals becomes their base type", union(literal('"a"'), literal('"b"')), string],
        ["an object key's literal becomes its base type", object({ kind: literal('"a"') }), object({ kind: string })],
        ["a numeric literal becomes number", object({ n: literal("1") }), object({ n: number })],
        ["a boolean literal becomes boolean", object({ flag: literal("true") }), object({ flag: boolean })],
        ["a nullable key stays nullable while the object grows", object({ a: nullable(string) }), object({ a: nullable(string), b: optional(string) })],
        ["a refined key stays refined while the object grows", object({ a: refined(string) }), object({ a: refined(string), b: optional(string) })],
        ["a key drops its refinement", object({ a: refined(string) }), object({ a: string })],
        ["a record's key drops its refinement", record(string, refined(string)), record(string, string)],
        ["an object gains an optional key named like an Object.prototype member", object({ a: string }), object({ a: string, constructor: optional(string) })],
        ["a key becomes nullable", object({ a: string }), object({ a: nullable(string) })],
        ["an empty object, recorded before its spread shape was read, gains only optional keys", object({}), object({ a: optional(string) })],
    ])("is safe when %s", (_name, before, after) => {
        expect.assertions(1);

        expect(verdict(before, after)).toBe("safe");
    });

    it.each([
        ["an object gains a required key", object({ a: string }), object({ a: string, b: string })],
        ["an object loses a key", object({ a: string, b: string }), object({ a: string })],
        ["an optional key becomes required", object({ a: optional(string) }), object({ a: string })],
        ["an optional key is replaced by another one", object({ a: optional(string) }), object({ b: optional(string) })],
        ["an object key changes type", object({ a: string }), object({ a: number })],
        ["an object key's union loses a member", object({ a: union(string, number) }), object({ a: string })],
        ["an object key's union swaps a member", object({ a: union(string, number) }), object({ a: union(string, boolean) })],
        ["an object key narrows from a union to one member", object({ a: union(string, number) }), object({ a: number })],
        ["a nested required key is added two levels down", object({ a: object({ b: string }) }), object({ a: object({ b: string, c: number }) })],
        ["a nested optional key becomes required", object({ a: object({ b: optional(string) }) }), object({ a: object({ b: string }) })],
        ["an array's element changes type", array(string), array(number)],
        ["an array's element union loses a member", array(union(string, number)), array(string)],
        ["an array's element object gains a required key", array(object({ a: string })), array(object({ a: string, b: string }))],
        ["a record's value changes type", record(string), record(number)],
        ["a record's key changes type", record(string, string), record(string, number)],
        ["a record's key gains a refinement", record(string, string), record(string, refined(string))],
        ["an object gains a required key named like an Object.prototype member", object({ a: string }), object({ a: string, constructor: string })],
        ["an object gains a required `toString` key", object({}), object({ toString: string })],
        ["an object loses a key it shares a name with Object.prototype", object({ valueOf: string }), object({ a: optional(string) })],
        ["a record becomes an object", record(string), object({})],
        ["an object becomes a record", object({ a: string }), record(string)],
        ["a union loses a member", union(string, number, boolean), union(string, number)],
        ["a union member object gains a required key", union(object({ a: string }), number), union(object({ a: string, b: string }), number)],
        ["a key gains a refinement", object({ a: string }), object({ a: refined(string) })],
        ["a key becomes non-nullable", object({ a: nullable(string) }), object({ a: string })],
        ["a key loses its optional wrapper from inside a union member", union(object({ a: optional(string) }), number), union(object({ a: string }), number)],
        ["a key's union member gains a refinement", object({ a: union(string, number) }), object({ a: union(refined(string), number) })],
        ["a base type becomes a literal", object({ kind: string }), object({ kind: literal('"a"') })],
        ["a literal changes value", object({ kind: literal('"a"') }), object({ kind: literal('"b"') })],
        ["a string literal becomes number", object({ kind: literal('"a"') }), object({ kind: number })],
        ["a literal becomes a refined base type", object({ kind: literal('"a"') }), object({ kind: refined(string) })],
        ["a bigint literal is not guessed at", object({ n: literal("1n") }), object({ n: number })],
        ["a key points at another table", object({ owner: { kind: "id", tableName: "users" } }), object({ owner: { kind: "id", tableName: "orgs" } })],
        ["an id becomes a string", object({ owner: { kind: "id", tableName: "users" } }), object({ owner: string })],
        ["a key becomes `v.any()`", object({ a: string }), object({ a: { kind: "any" } })],
        ["a key that was `v.any()` becomes a string", object({ a: { kind: "any" } }), object({ a: string })],
        ["a column becomes `v.any()`", string, { kind: "any" }],
        ["an object whose shape could not be read gains one", object({ a: string }), { kind: "object" }],
    ])("stays breaking when %s", (_name, before, after) => {
        expect.assertions(1);

        expect(verdict(before, after)).toBe("breaking");
    });

    it("reports a nested widening as a widening that needs no migration", () => {
        expect.assertions(1);

        expect(drift(object({ a: string }), object({ a: string, b: optional(string) }))).toMatchObject([
            { remediation: "none", severity: "safe", type: "widenedFieldShape" },
        ]);
    });

    it("keeps `v.any()` equal to itself", () => {
        expect.assertions(1);

        expect(drift(object({ a: { kind: "any" } }), object({ a: { kind: "any" } }))).toStrictEqual([]);
    });
});
