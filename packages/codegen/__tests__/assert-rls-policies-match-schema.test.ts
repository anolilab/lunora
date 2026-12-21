import { LunoraError } from "@lunora/errors";
import { describe, expect, it } from "vitest";

import assertRlsPoliciesMatchSchema from "../src/assert-rls-policies-match-schema";
import type { RlsMetadataIR, RlsPolicyIR, SchemaIR, TableIR } from "../src/ir";

const table = (name: string, renamedFrom?: string): TableIR => ({ name, renamedFrom, shape: {} }) as unknown as TableIR;

const schemaOf = (tables: TableIR[], extra: Partial<SchemaIR> = {}): SchemaIR => {
    return { tables, vectorIndexes: [], ...extra };
};

const policy = (tableName: string, overrides: Partial<RlsPolicyIR> = {}): RlsMetadataIR => {
    return {
        policies: [{ file: "posts", on: "read", procedure: "listPosts", table: tableName, ...overrides }],
        roles: [],
    };
};

describe(assertRlsPoliciesMatchSchema, () => {
    it("accepts a policy keyed on a declared table", () => {
        expect.assertions(1);

        expect(() => {
            assertRlsPoliciesMatchSchema(schemaOf([table("posts")]), policy("posts"));
        }).not.toThrow();
    });

    it("names the policy, its procedure and its file when the table is undeclared", () => {
        expect.assertions(2);

        const run = () => {
            assertRlsPoliciesMatchSchema(schemaOf([table("posts")]), policy("articles", { on: "update" }));
        };

        expect(run).toThrow(LunoraError);
        expect(run).toThrow(/rls\(\) policy in `listPosts` \(posts\) names table "articles".*`update` rule.*Fix the table name/u);
    });

    it("says the name is the previous one of a table renamed with .renamedFrom()", () => {
        expect.assertions(1);

        expect(() => {
            assertRlsPoliciesMatchSchema(schemaOf([table("articles", "posts")]), policy("posts"));
        }).toThrow(/"posts" is the previous name of table "articles" \(`\.renamedFrom\("posts"\)`\): key the policy on "articles"/u);
    });

    it("does not re-key the policy: the new name still has to be written by the author", () => {
        expect.assertions(1);

        expect(() => {
            assertRlsPoliciesMatchSchema(schemaOf([table("articles", "posts")]), policy("posts"));
        }).toThrow(LunoraError);
    });

    it("leaves a policy whose table codegen could not read to the request-time check", () => {
        expect.assertions(1);

        expect(() => {
            assertRlsPoliciesMatchSchema(schemaOf([table("posts")]), policy(""));
        }).not.toThrow();
    });

    it("cannot judge a name while an extension that was skipped may own it", () => {
        expect.assertions(1);

        expect(() => {
            assertRlsPoliciesMatchSchema(schemaOf([table("posts")], { unresolvedExtensions: true }), policy("payment_customers"));
        }).not.toThrow();
    });
});
