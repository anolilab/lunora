import { describe, expect, it } from "vitest";

import { defineTable, v } from "../src/index";

describe(".global({ database })", () => {
    it("records the database a table lives in", () => {
        expect.assertions(1);

        expect(defineTable({ note: v.string() }).global({ database: "audit" }).shardMode).toStrictEqual({ backend: "d1", database: "audit", kind: "global" });
    });

    it("leaves a table that names no database in the default one", () => {
        expect.assertions(1);

        expect(defineTable({ note: v.string() }).global().shardMode).toStrictEqual({ backend: "d1", kind: "global" });
    });

    it.each(["Audit", "1audit", "audit-log", "", "a".repeat(33), "default"])("refuses the database name %j", (name) => {
        expect.assertions(1);

        expect(() => defineTable({ note: v.string() }).global({ database: name })).toThrow(/database/u);
    });

    it("accepts a 32 character name", () => {
        expect.assertions(1);

        expect(() => defineTable({ note: v.string() }).global({ database: `a${"b".repeat(31)}` })).not.toThrow();
    });

    it("refuses a named database on the Hyperdrive backend", () => {
        expect.assertions(1);

        expect(() => defineTable({ note: v.string() }).global({ backend: "hyperdrive", database: "audit" })).toThrow(
            /only the D1 backend has named databases/u,
        );
    });
});
