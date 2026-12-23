import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import type { WhereSqlStrategy } from "../src/where-sql";
import { compileWhereSql } from "../src/where-sql";

const strategy: WhereSqlStrategy = {
    // eslint-disable-next-line no-restricted-syntax -- `sql` is a drizzle tagged-template SQL builder, not a string conversion
    fieldRef: (field) => sql`${sql.identifier(field)}`,
    rangeTypeGuard: () => sql`1 = 1`,
    serialize: (value) => value,
};

const compile = (where: unknown): unknown => compileWhereSql(where as never, strategy);

describe("compileWhereSql refuses a malformed operand", () => {
    it("control: well-formed groups and boolean isNull compile", () => {
        expect.assertions(4);
        expect(compile({ AND: [{ a: 1 }] })).toBeDefined();
        expect(compile({ OR: [] })).toBeDefined();
        expect(compile({ NOT: { a: 1 } })).toBeDefined();
        expect(compile({ a: { isNull: false } })).toBeDefined();
    });

    it.each([{ AND: undefined }, { OR: undefined }, { NOT: undefined }])("reads %j as an absent key, like {}", (where) => {
        expect.assertions(1);
        expect(compile(where)).toBe(compile({}));
    });

    it("reads an undefined group nested under NOT as an absent key", () => {
        expect.assertions(1);
        expect(compile({ NOT: { OR: undefined } })).toStrictEqual(compile({ NOT: {} }));
    });

    it.each([
        ["AND", { AND: { a: 1 } }],
        ["AND", { AND: "junk" }],
        ["AND", { AND: null }],
        ["OR", { OR: { a: 1 } }],
        ["OR", { NOT: { OR: null } }],
    ])("refuses a %s that is not a list instead of dropping it", (_key, where) => {
        expect.assertions(1);
        expect(() => compile(where)).toThrow(expect.objectContaining({ code: "BAD_REQUEST" }));
    });

    it.each([[[{ a: 1 }]], ["a"], [1], [null]])("refuses NOT: %j", (operand) => {
        expect.assertions(1);
        expect(() => compile({ NOT: operand })).toThrow(expect.objectContaining({ code: "BAD_REQUEST" }));
    });

    it.each([1, 0, "true", "false", null, {}, undefined])("refuses isNull: %j", (operand) => {
        expect.assertions(1);
        expect(() => compile({ a: { isNull: operand } })).toThrow(expect.objectContaining({ code: "BAD_REQUEST" }));
    });
});
