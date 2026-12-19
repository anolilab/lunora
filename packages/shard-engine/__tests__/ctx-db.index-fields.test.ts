import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { SchemaLike } from "../src/ctx-db";
import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "../src/ctx-db";
import { describeIndexFields } from "../src/index-fields";
import createSqliteExec from "./_helpers/node-sqlite";

const string = { kind: "string" } as const;

const schema: SchemaLike = {
    tables: {
        events: {
            geoIndexes: [{ field: "place", name: "by_place" }],
            indexes: [],
            shape: { place: { kind: "geoPoint" } },
        },
        plain: { indexes: [], shape: { name: string } },
        profiles: {
            indexes: [{ fields: ["owner", "ssn"], name: "by_owner_ssn" }],
            shape: { owner: string, ssn: string },
            shardMode: { kind: "global" },
        },
        users: {
            indexes: [
                { fields: ["name"], name: "by_name" },
                { fields: ["ssn"], name: "by_ssn" },
            ],
            rankIndexes: [
                {
                    name: "by_ssn",
                    on: "ssn",
                    partitionBy: ["dept", "ssn"],
                    sortBy: [
                        { direction: "asc", field: "ssn" },
                        { direction: "desc", field: "name" },
                    ],
                },
                { name: "vip_by_name", on: "name", sortBy: [{ direction: "asc", field: "name" }], where: { dept: "eng" } },
            ],
            searchIndexes: [{ field: "name", name: "by_name_search" }],
            shape: { dept: string, name: string, ssn: string },
        },
    },
};

let harness: ReturnType<typeof createSqliteExec>;

describe("describeIndexFields", () => {
    it("keeps the three index kinds apart, so a name reused across kinds cannot shadow another", () => {
        expect.assertions(2);

        const fields = describeIndexFields(schema);

        expect(fields["users"]?.index?.["by_ssn"]).toStrictEqual(["ssn"]);
        expect(fields["users"]?.rank?.["by_ssn"]).toStrictEqual(["ssn", "name", "dept"]);
    });

    it("counts the columns of a rank index's static where, which decide which rows it holds", () => {
        expect.assertions(1);

        expect(describeIndexFields(schema)["users"]?.rank?.["vip_by_name"]).toStrictEqual(["name", "dept"]);
    });

    it("covers a geo index and a `.global()` table, and omits a table with nothing to declare and search indexes", () => {
        expect.assertions(4);

        const fields = describeIndexFields(schema);

        expect(fields["events"]).toStrictEqual({ geo: { by_place: ["place"] } });
        expect(fields["profiles"]?.index?.["by_owner_ssn"]).toStrictEqual(["owner", "ssn"]);
        expect(fields["plain"]).toBeUndefined();
        expect(fields["users"]?.index).not.toHaveProperty("by_name_search");
    });

    it("is deeply frozen, so one handler cannot change what the guard sees for every later request", () => {
        expect.assertions(4);

        const fields = describeIndexFields(schema);

        expect(Object.isFrozen(fields)).toBe(true);
        expect(Object.isFrozen(fields["users"])).toBe(true);
        expect(Object.isFrozen(fields["users"]?.index)).toBe(true);
        expect(Object.isFrozen(fields["users"]?.index?.["by_ssn"])).toBe(true);
    });
});

describe("ctx-db indexFields", () => {
    beforeEach(() => {
        harness = createSqliteExec();
        runShardMigrations(harness.sql, schema);
    });

    afterEach(() => {
        harness.close();
    });

    it("publishes the schema's map on the writer", () => {
        expect.assertions(1);

        const writer = createShardContextDatabase({ clock: () => 1_700_000_000_000, schema, sql: harness.sql });

        expect(writer.indexFields).toStrictEqual(describeIndexFields(schema));
    });

    it("shares one frozen derivation across writers, and refuses a write to it", () => {
        expect.assertions(2);

        const first = createShardContextDatabase({ clock: () => 1_700_000_000_000, schema, sql: harness.sql });
        const second = createShardContextDatabase({ clock: () => 1_700_000_000_000, schema, sql: harness.sql });

        expect(second.indexFields).toBe(first.indexFields);
        expect(() => {
            (first.indexFields?.["users"]?.index?.["by_ssn"] as string[]).push("name");
        }).toThrow(TypeError);
    });
});
