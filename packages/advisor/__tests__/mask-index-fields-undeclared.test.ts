import { defineSchema, defineTable } from "@lunora/server";
import { v } from "@lunora/values";
import { describe, expect, it } from "vitest";

import type { AdvisorMaskIndexFields } from "../src";
import { ALL_LINTS, fromServerSchema, STATIC_LINTS } from "../src";
import maskIndexFieldsUndeclared from "../src/lints/static/mask-index-fields-undeclared";

const schema = fromServerSchema(
    defineSchema({
        // No indexes at all.
        logs: defineTable({ message: v.string() }),
        places: defineTable({ location: v.geoPoint(), name: v.string() }).geoIndex("by_location", { field: "location" }),
        // A search index is not reachable through the masked reader, so it never needs a declaration.
        posts: defineTable({ body: v.string() }).searchIndex("by_body", { field: "body" }),
        users: defineTable({ dept: v.string(), ssn: v.string() })
            .index("by_dept", ["dept"])
            .index("by_ssn", ["ssn"])
            .rankIndex("by_ssn_rank", { sortBy: [{ direction: "asc", field: "ssn" }] }),
    }),
);

const run = (maskIndexFields?: AdvisorMaskIndexFields[]) => maskIndexFieldsUndeclared.run({ maskIndexFields, schema });

const call = (overrides: Partial<AdvisorMaskIndexFields> = {}): AdvisorMaskIndexFields => {
    return { declared: [], exportName: "listUsers", file: "users", line: 7, source: "absent", tables: ["users"], ...overrides };
};

describe("mask_index_fields_undeclared", () => {
    it("is a registered static lint", () => {
        expect.assertions(2);

        expect(STATIC_LINTS).toContain(maskIndexFieldsUndeclared);
        expect(ALL_LINTS).toContain(maskIndexFieldsUndeclared);
    });

    it("finds nothing without evidence (runtime caller)", () => {
        expect.assertions(2);

        expect(run()).toHaveLength(0);
        expect(run([])).toHaveLength(0);
    });

    it("fires when a masked table with indexes has no indexFields map", () => {
        expect.assertions(3);

        const findings = run([call()]);

        expect(findings).toHaveLength(1);
        expect(findings[0]).toMatchObject({
            cacheKey: "mask_index_fields_undeclared:users:listUsers:users",
            level: "WARN",
            metadata: { exportName: "listUsers", file: "users", line: 7, table: "users", undeclaredIndexes: ["by_dept", "by_ssn", "by_ssn_rank"] },
            name: "mask_index_fields_undeclared",
        });
        expect(findings[0]?.detail).toContain("indexFieldsFromSchema(schema)");
    });

    it("fires on a partial map and names only the omitted indexes", () => {
        expect.assertions(2);

        const findings = run([
            call({
                declared: [
                    { kind: "index", name: "by_dept", table: "users" },
                    { kind: "index", name: "by_ssn", table: "users" },
                ],
                source: "literal",
            }),
        ]);

        expect(findings).toHaveLength(1);
        expect(findings[0]?.metadata).toMatchObject({ undeclaredIndexes: ["by_ssn_rank"] });
    });

    it("fires when a name is declared under the wrong kind", () => {
        expect.assertions(2);

        const findings = run([
            call({
                declared: [
                    { kind: "index", name: "by_dept", table: "users" },
                    { kind: "index", name: "by_ssn", table: "users" },
                    { kind: "index", name: "by_ssn_rank", table: "users" },
                ],
                source: "literal",
            }),
        ]);

        expect(findings).toHaveLength(1);
        expect(findings[0]?.metadata).toMatchObject({ undeclaredIndexes: ["by_ssn_rank"] });
    });

    it("fires for a geo index missing from the map", () => {
        expect.assertions(1);

        expect(run([call({ tables: ["places"] })])[0]?.metadata).toMatchObject({ table: "places", undeclaredIndexes: ["by_location"] });
    });

    it("is silent on a map that declares every index under its kind", () => {
        expect.assertions(1);

        expect(
            run([
                call({
                    declared: [
                        { kind: "index", name: "by_dept", table: "users" },
                        { kind: "index", name: "by_ssn", table: "users" },
                        { kind: "rank", name: "by_ssn_rank", table: "users" },
                    ],
                    source: "literal",
                }),
            ]),
        ).toHaveLength(0);
    });

    it("is silent on indexFieldsFromSchema(...) and on a map it cannot read", () => {
        expect.assertions(2);

        expect(run([call({ source: "schema" })])).toHaveLength(0);
        expect(run([call({ source: "unknown" })])).toHaveLength(0);
    });

    it("is silent for tables that are not masked, have no indexes, or only a search index", () => {
        expect.assertions(4);

        // The policy masks `logs` and `posts`, not `users`: users' indexes are irrelevant.
        expect(run([call({ tables: ["logs"] })])).toHaveLength(0);
        expect(run([call({ tables: ["posts"] })])).toHaveLength(0);
        expect(run([call({ tables: ["unknown_table"] })])).toHaveLength(0);
        expect(run([call({ tables: [] })])).toHaveLength(0);
    });

    it("keys procedures that share one mask() call apart", () => {
        expect.assertions(1);

        const keys = run([call({ exportName: "listUsers" }), call({ exportName: "countUsers" })]).map((finding) => finding.cacheKey);

        expect(new Set(keys).size).toBe(2);
    });

    it("tells the developer a declared index over a masked column is still refused", () => {
        expect.assertions(1);

        expect(run([call()])[0]?.detail).toContain("stays refused even when declared");
    });

    it("reports one finding per masked table", () => {
        expect.assertions(1);

        expect(run([call({ tables: ["users", "places", "logs"] })])).toHaveLength(2);
    });
});
