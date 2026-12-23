import type { SchemaLike, WhereInput } from "@lunora/shard-engine";
import { describe, expect, it } from "vitest";

import { UNFILTERED_RELATION_SCOPE } from "../../../shared/relation-operators";
import projectRelationPolicies from "../src/relation-reach";

const schema = {
    tables: {
        comments: { indexes: [], relationMap: {}, shape: {} },
        docs: { indexes: [], relationMap: { comments: { field: "docId", kind: "many", references: "_id", table: "comments" } }, shape: {} },
    },
} as unknown as SchemaLike;

describe("projectRelationPolicies", () => {
    const projectedTables = (where: WhereInput): string[] => {
        const asked: string[] = [];

        projectRelationPolicies("docs", undefined, where, schema, (table) => {
            asked.push(table);

            return table === "comments" ? { authorId: "u1" } : undefined;
        });

        return asked.toSorted((left, right) => left.localeCompare(right));
    };

    it("asks for the child read policy of a table a plain relation predicate reaches", () => {
        expect.assertions(1);

        expect(projectedTables({ comments: { some: { flagged: true } } })).toStrictEqual(["comments", "docs"]);
    });

    it("projects none for a table only an unfiltered node (a read forbid's) reaches", () => {
        expect.assertions(1);

        const where = { comments: { [UNFILTERED_RELATION_SCOPE]: true, some: { flagged: true } } } as unknown as WhereInput;

        expect(projectedTables(where)).toStrictEqual(["docs"]);
    });
});
