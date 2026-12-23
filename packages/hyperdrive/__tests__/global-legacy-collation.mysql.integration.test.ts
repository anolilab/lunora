import type { ColumnMetaLike, DatabaseWriterLike, SchemaLike, ValidatorLike } from "@lunora/shard-engine";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createHyperdriveGlobalCtxDb } from "../src/global";
import type { MysqlHarness } from "./_helpers/mysql-mem";
import { tryCreateMysqlHarness } from "./_helpers/mysql-mem";

// A MySQL `.global()` table created before the columns were pinned to `utf8mb4_0900_bin` keeps the server's default
// collation, because provisioning never reshapes an existing table. The `where` an `rls()` policy compiles to is
// `{ ownerId: <caller> }`, so it must still mean "this exact owner" there.
const STARTUP_TIMEOUT = 180_000;

const col = (kind: string, column: Partial<ColumnMetaLike> = {}): ValidatorLike => {
    return { _meta: { column: { notNull: true, ...column } }, kind };
};

const tableOf = (): SchemaLike["tables"][string] => {
    return { indexes: [], shape: { amount: col("number"), ownerId: col("string"), title: col("string") }, shardMode: { kind: "global" } };
};

const schema: SchemaLike = { tables: { notes: tableOf(), notesDiag: tableOf() } };

const POLICY = { ownerId: "alice" };
const LEGACY = ["utf8mb4_0900_ai_ci", "utf8mb4_general_ci"];

let harness: MysqlHarness;
let unavailable: string | undefined;

const writer = (): DatabaseWriterLike => createHyperdriveGlobalCtxDb({ clock: () => 1_700_000_000_000, engine: "mysql", exec: harness.exec, schema });

const createLegacy = async (table: string, collation: string): Promise<void> => {
    await harness.query(
        `CREATE TABLE \`${table}\` (\`id\` VARCHAR(768) PRIMARY KEY, \`_creationTime\` DOUBLE NOT NULL, \`amount\` DOUBLE NOT NULL, \`ownerId\` LONGTEXT NOT NULL, \`title\` LONGTEXT NOT NULL) DEFAULT CHARSET=utf8mb4 COLLATE=${collation}`,
    );
};

/** Alice's own row, and three owners whose ids differ from "alice" only by case, accent or trailing space. */
const seed = async (w: DatabaseWriterLike, table: string): Promise<void> => {
    await w.insert(table, { _id: "a1", amount: 5, ownerId: "alice", title: "alice-own" }, { allowExplicitId: true });
    await w.insert(table, { _id: "m1", amount: 100, ownerId: "ALICE", title: "upper" }, { allowExplicitId: true });
    await w.insert(table, { _id: "m2", amount: 10, ownerId: "alicé", title: "accent" }, { allowExplicitId: true });
    await w.insert(table, { _id: "m3", amount: 1, ownerId: "alice ", title: "pad" }, { allowExplicitId: true });
};

/** What the policy lets each read path see; `patchIf` targets a row that belongs to somebody else. */
const underPolicy = async (w: DatabaseWriterLike, table: string): Promise<Record<string, unknown>> => {
    const page = await w.findMany(table, { where: POLICY });
    const groups = await w.groupBy(table, { agg: { op: "count" }, by: ["ownerId"], where: POLICY });
    const stolen = await w.patchIf?.(table, "m1", { patch: { title: "pwned" }, where: POLICY });
    const own = await w.patchIf?.(table, "a1", { patch: { title: "mine" }, where: POLICY });

    return {
        count: await w.count(table, { where: POLICY }),
        findMany: page.page.map((row) => row["_id"]),
        groupBy: groups.map((group) => group.key["ownerId"]),
        ownPatchApplied: own?.applied,
        patchIfApplied: stolen?.applied,
        sum: await w.aggregate(table, { field: "amount", op: "sum", where: POLICY }),
    };
};

const ONLY_ALICE = { count: 1, findMany: ["a1"], groupBy: ["alice"], ownPatchApplied: true, patchIfApplied: false, sum: 5 };

describe("a MySQL .global() table created before the utf8mb4_0900_bin pin", () => {
    beforeAll(async () => {
        const result = await tryCreateMysqlHarness();

        if (result.harness) {
            harness = result.harness;
        } else {
            unavailable = result.unavailable;
        }
    }, STARTUP_TIMEOUT);

    beforeEach(async (context) => {
        if (unavailable !== undefined) {
            context.skip(unavailable);
        }

        await harness.query("DROP TABLE IF EXISTS `notes`");
        await harness.query("DROP TABLE IF EXISTS `notesDiag`");
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    afterAll(async () => {
        await harness?.close();
    });

    it("control: a freshly provisioned table returns only the policy owner's rows", async () => {
        expect.hasAssertions();

        const w = writer();

        // Provisions through the first write; the table is new, so every column is pinned.
        await seed(w, "notes");

        await expect(underPolicy(w, "notes")).resolves.toStrictEqual(ONLY_ALICE);
    });

    it.each(LEGACY)("returns only the policy owner's rows on a %s table", async (collation) => {
        expect.hasAssertions();

        await createLegacy("notes", collation);

        const w = writer();

        await seed(w, "notes");

        await expect(underPolicy(w, "notes")).resolves.toStrictEqual(ONLY_ALICE);
    });

    it("keeps a legacy table's own spelling equal to itself and its other rows reachable", async () => {
        expect.hasAssertions();

        await createLegacy("notes", "utf8mb4_0900_ai_ci");

        const w = writer();

        await seed(w, "notes");

        const upper = await w.findMany("notes", { where: { ownerId: { in: ["ALICE", "alicé"] } } });
        const others = await w.findMany("notes", { where: { ownerId: { ne: "alice" } } });

        expect(upper.page.map((row) => String(row["_id"])).toSorted((left, right) => left.localeCompare(right))).toStrictEqual(["m1", "m2"]);
        expect(others.page.map((row) => String(row["_id"])).toSorted((left, right) => left.localeCompare(right))).toStrictEqual(["m1", "m2", "m3"]);
    });

    it("names the legacy column and the statement that converts the table", async () => {
        expect.hasAssertions();

        await createLegacy("notesDiag", "utf8mb4_0900_ai_ci");

        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

        await seed(writer(), "notesDiag");

        const message = warn.mock.calls.map((call) => String(call[0])).find((line) => line.includes("notesDiag") && line.includes("compare byte for byte"));

        expect(message).toContain("ownerId (utf8mb4_0900_ai_ci)");
        expect(message).toContain("ALTER TABLE `notesDiag` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin");
    });

    it("a failed collation lookup answers no request with folded matches, and the next request reads it again", async () => {
        expect.hasAssertions();

        await createLegacy("notes", "utf8mb4_general_ci");
        await seed(writer(), "notes");

        let failures = 0;
        const flaky: MysqlHarness["exec"] = {
            ...harness.exec,
            all: async (query, parameters) => {
                if (failures === 0 && query.includes("collation_name <>")) {
                    failures += 1;

                    throw new Error("Lost connection to MySQL server during query");
                }

                return harness.exec.all(query, parameters);
            },
        };
        // One writer per request over one scope, as a host builds them.
        const provisionScope = {};
        const request = (): DatabaseWriterLike => createHyperdriveGlobalCtxDb({ engine: "mysql", exec: flaky, provisionScope, schema });

        await expect(request().findMany("notes", { where: POLICY })).rejects.toThrow("Lost connection");
        await expect(underPolicy(request(), "notes")).resolves.toStrictEqual(ONLY_ALICE);
        expect(failures).toBe(1);
    });

    it("control: a table that is already pinned raises no collation warning", async () => {
        expect.hasAssertions();

        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

        await seed(writer(), "notes");

        expect(warn.mock.calls.map((call) => String(call[0])).filter((line) => line.includes("compare byte for byte"))).toStrictEqual([]);
    });
});
