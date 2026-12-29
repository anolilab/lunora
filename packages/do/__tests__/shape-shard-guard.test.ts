import type { SchemaLike } from "@lunora/shard-engine";
import { assertShapeShardable } from "@lunora/shard-engine";
import { describe, expect, it } from "vitest";

/**
 * Registration-time guard for partial-replication shapes. A live shape pokes
 * only from its OWN shard Durable Object, so an `effectiveWhere` that joins to a
 * `.shardBy()` table (rows that live in another DO) is rejected the moment the
 * generated `resolveShape` compiles it. So is any relation predicate on a shard-local table, even to a `root` (same
 * DO) or `.global()` (D1) table: the shape's seed and probe never resolve it. A `.global()` shape itself is read
 * through the store's `findMany`, which does, and is allowed.
 */

// `messages` is sharded by room; `members` is sharded by tenant (a DIFFERENT DO);
// `flags` is a root table (same DO); `countries` is a `.global()` D1 table.
const schema = {
    tables: {
        countries: {
            indexes: [],
            relationMap: {},
            shape: { name: { kind: "string" } },
            shardMode: { kind: "global" },
        },
        flags: {
            indexes: [],
            relationMap: {},
            shape: { value: { kind: "string" } },
            shardMode: { kind: "root" },
        },
        members: {
            indexes: [],
            relationMap: {},
            shape: { tenantId: { kind: "string" } },
            shardMode: { field: "tenantId", kind: "shardBy" },
        },
        messages: {
            indexes: [],
            relationMap: {
                author: { field: "authorId", kind: "one", references: "_id", table: "members" },
                country: { field: "countryId", kind: "one", references: "_id", table: "countries" },
                flag: { field: "flagId", kind: "one", references: "_id", table: "flags" },
            },
            shape: { roomId: { kind: "string" } },
            shardMode: { field: "roomId", kind: "shardBy" },
        },
    },
} as unknown as SchemaLike;

describe("assertShapeShardable", () => {
    it("allows a flat, relation-free predicate", () => {
        expect.assertions(1);

        expect(() => {
            assertShapeShardable({ roomId: "r1" }, schema, "messages");
        }).not.toThrow();
    });

    it.each([
        ["root (same-DO)", { flag: { is: { value: "on" } } }],
        [".global() (D1)", { country: { is: { name: "DE" } } }],
    ])("rejects a relation predicate to a %s table, which the shard-local shape cannot resolve", (_label, where) => {
        expect.assertions(1);

        expect(() => {
            assertShapeShardable(where, schema, "messages");
        }).toThrow(expect.objectContaining({ code: "SHAPE_RELATION_PREDICATE", message: expect.stringContaining(".global()") as string }));
    });

    it("allows a relation predicate on a .global() table's own shape", () => {
        expect.assertions(1);

        const globalOwner = {
            tables: { ...schema.tables, messages: { ...schema.tables["messages"], shardMode: { kind: "global" } } },
        } as unknown as SchemaLike;

        expect(() => {
            assertShapeShardable({ flag: { is: { value: "on" } } }, globalOwner, "messages");
        }).not.toThrow();
    });

    it("rejects a join to another .shardBy() table with a SHAPE_CROSS_SHARD_JOIN error", () => {
        expect.assertions(2);

        const run = (): void => {
            assertShapeShardable({ author: { is: { tenantId: "t1" } } }, schema, "messages");
        };

        expect(run).toThrow(expect.objectContaining({ code: "SHAPE_CROSS_SHARD_JOIN", message: expect.stringContaining('"members"') as string }));
        // The two documented remedies are surfaced to the developer.
        expect(run).toThrow(".global()");
    });

    it("rejects a sharded join nested under a boolean branch", () => {
        expect.assertions(1);

        expect(() => {
            assertShapeShardable({ AND: [{ roomId: "r1" }, { OR: [{ author: { some: { tenantId: "t2" } } }] }] }, schema, "messages");
        }).toThrow(expect.objectContaining({ code: "SHAPE_CROSS_SHARD_JOIN" }));
    });

    it("is a no-op when there is no effectiveWhere", () => {
        expect.assertions(1);

        expect(() => {
            assertShapeShardable(undefined, schema, "messages");
        }).not.toThrow();
    });
});
