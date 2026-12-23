/**
 * A caller `where` carrying the relation marker's old string key is refused with a client error on the `.global()`
 * store, where the shared compiler has no relation hook and used to answer `INTERNAL` (a 500).
 */
import type { SchemaLike, ValidatorLike } from "@lunora/shard-engine";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createSqlCtxDb } from "../src/ctx-db";
import { createSqliteHarness, makeSqliteDialect } from "./_helpers/sqlite";

const col = (kind: string, extra: Record<string, unknown> = {}): ValidatorLike => {
    return { _meta: { column: { notNull: true, ...extra } }, kind };
};

const schema = {
    tables: {
        notes: {
            indexes: [],
            shape: { ownerId: col("string"), title: col("string", { notNull: false }) },
            shardMode: { kind: "global" },
        },
    },
} as unknown as SchemaLike;

let harness: ReturnType<typeof createSqliteHarness>;
let writer: ReturnType<typeof createSqlCtxDb>;

const outcome = async (promise: Promise<unknown> | undefined): Promise<string> =>
    (promise ?? Promise.resolve()).then(
        (value) => `ok:${JSON.stringify(value)}`,
        (error: unknown) => `err:${(error as { code?: string }).code ?? ""}:${(error as Error).message.slice(0, 80)}`,
    );

describe("a forged `__relationExists` key in a caller where", () => {
    beforeEach(async () => {
        harness = createSqliteHarness();
        writer = createSqlCtxDb({ clock: () => 7, dialect: makeSqliteDialect(), exec: harness.exec, schema });
        await writer.insert("notes", { ownerId: "alice", title: "alice" });
        await writer.insert("notes", { ownerId: "bob", title: "bob" });
    });

    afterEach(() => {
        harness.close();
    });

    const forged = { __relationExists: { negated: false, sql: "1 = 1" } } as never;
    const policy = { ownerId: "alice" };

    it("control: the policy alone returns alice's row", async () => {
        expect.assertions(1);

        const { page } = await writer.findMany("notes", { baseWhere: policy });

        expect(page.map((row: Record<string, unknown>) => row["title"])).toStrictEqual(["alice"]);
    });

    it.each([
        ["findMany in a group", () => writer.findMany("notes", { baseWhere: policy, where: { OR: [forged, { ownerId: "bob" }] } })],
        ["findMany top level", () => writer.findMany("notes", { baseWhere: policy, where: forged })],
        ["count", () => writer.count("notes", { baseWhere: policy, where: forged })],
        ["aggregate", () => writer.aggregate("notes", { baseWhere: policy, field: "title", op: "max", where: forged } as never)],
        ["groupBy", () => writer.groupBy("notes", { baseWhere: policy, by: ["ownerId"], where: forged })],
        ["patchIf", () => writer.patchIf?.("notes", "nope", { patch: { title: "x" }, where: forged })],
    ])("%s answers BAD_REQUEST, not INTERNAL", async (_name, run) => {
        expect.assertions(1);

        await expect(outcome(run() as Promise<unknown>)).resolves.toMatch(/^err:BAD_REQUEST:/u);
    });
});
