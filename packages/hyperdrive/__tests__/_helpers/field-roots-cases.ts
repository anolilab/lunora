import type { SchemaLike } from "@lunora/shard-engine";
import { expect } from "vitest";

import { v } from "../../../values/src/v";
import type { createHyperdriveGlobalCtxDb } from "../../src/global";

/**
 * A field name is quoted as an SQL identifier, and MySQL resolves identifiers case-insensitively: a case variant of a
 * declared column, or a column the schema no longer declares, must be refused rather than read. Shared by the MySQL and
 * Postgres suites, which run in different CI jobs.
 */
const refused = (field: string) => expect.objectContaining({ code: "BAD_REQUEST", message: expect.stringContaining(`"${field}"`) });

export const schema = {
    tables: { emps: { indexes: [], shape: { name: v.string(), salary: v.number(), ssn: v.string() }, shardMode: { kind: "global" } } },
} as unknown as SchemaLike;

export const exercise = async (writer: ReturnType<typeof createHyperdriveGlobalCtxDb>): Promise<void> => {
    await writer.insert("emps", { name: "Ada", salary: 123_456, ssn: "123-45-6789" });

    await expect(writer.aggregate("emps", { field: "salary", op: "max" })).resolves.toBe(123_456);
    await expect(writer.groupBy("emps", { by: ["name"] })).resolves.toHaveLength(1);

    await expect(writer.groupBy("emps", { by: ["SSN"] })).rejects.toStrictEqual(refused("SSN"));
    await expect(writer.aggregate("emps", { field: "SALARY", op: "max" })).rejects.toStrictEqual(refused("SALARY"));
    await expect(writer.groupBy("emps", { agg: { field: "Salary", op: "max" }, by: ["name"] })).rejects.toStrictEqual(refused("Salary"));
    await expect(writer.findMany("emps", { where: { SSN: "123-45-6789" } })).rejects.toStrictEqual(refused("SSN"));
    await expect(writer.findMany("emps", { orderBy: [{ SSN: "asc" }] })).rejects.toStrictEqual(refused("SSN"));
    await expect(writer.findMany("emps", { where: { legacySecret: "hunter2" } })).rejects.toStrictEqual(refused("legacySecret"));
    await expect(writer.findMany("emps", { where: { legacySecret: { gt: "a" } } })).rejects.toStrictEqual(refused("legacySecret"));
    await expect(writer.findMany("emps", { orderBy: [{ legacySecret: "asc" }] })).rejects.toStrictEqual(refused("legacySecret"));
};
