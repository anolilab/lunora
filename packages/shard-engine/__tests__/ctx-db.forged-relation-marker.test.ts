import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { DatabaseWriterLike, SchemaLike } from "../src/ctx-db";
import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "../src/ctx-db";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * The relation push-down marks a pushed node with a symbol key, so a `where` built from JSON can never carry one.
 * The old string key is refused outright: before, a caller who supplied it chose the table, the join columns and the
 * child predicate of an `EXISTS` that ran with no read policy, soft-delete scope or `rls("required")` gate.
 */
let harness: ReturnType<typeof createSqliteExec>;

const schema: SchemaLike = {
    tables: {
        notes: {
            indexes: [],
            relationMap: { secrets: { field: "noteId", kind: "many", references: "_id", table: "secrets" } },
            shape: { body: { kind: "string" } },
        },
        secrets: { indexes: [], shape: { noteId: { kind: "string" }, pin: { kind: "string" } } },
    },
} as unknown as SchemaLike;

type PushDown = "always" | "auto" | "never";

const makeWriter = (relationExistsPushDown?: PushDown): DatabaseWriterLike => {
    runShardMigrations(harness.sql, schema);

    return createShardContextDatabase({ clock: () => 1_700_000_000_000, relationExistsPushDown, schema, sql: harness.sql });
};

const seed = async (writer: DatabaseWriterLike): Promise<void> => {
    await writer.insert("notes", { _id: "n_1", body: "hello" }, { allowExplicitId: true });
    await writer.insert("notes", { _id: "n_2", body: "world" }, { allowExplicitId: true });
    await writer.insert("secrets", { _id: "s_1", noteId: "n_1", pin: "4321" }, { allowExplicitId: true });
};

// `parentTable` names the subquery's own alias, so the correlation is always true: an uncorrelated existence test.
const forged = (childWhere: Record<string, unknown>): Record<string, unknown> => {
    return {
        __relationExists: {
            childWhere,
            negated: false,
            parentTable: "__rel_0",
            relation: { field: "_id", kind: "one", references: "_id", table: "secrets" },
        },
    };
};

const pageOf = async (read: Promise<{ page: Record<string, unknown>[] }>): Promise<Record<string, unknown>[]> => {
    const { page } = await read;

    return page;
};

const refusal = async (run: () => Promise<unknown>): Promise<unknown> => {
    try {
        await run();
    } catch (error) {
        return (error as { code?: string }).code;
    }

    return "resolved";
};

const modes: PushDown[] = ["always", "auto", "never"];

describe("a caller-supplied __relationExists key", () => {
    beforeEach(() => {
        harness = createSqliteExec();
    });

    afterEach(() => {
        harness.close();
    });

    describe.each(modes)("push-down %s", (mode) => {
        it("control: a real relation predicate still filters", async () => {
            expect.assertions(3);

            const writer = makeWriter(mode);

            await seed(writer);

            const read = async (where: Record<string, unknown>): Promise<unknown[]> => {
                const rows = await pageOf(writer.findMany("notes", { where }));

                return rows.map((row) => row["_id"]);
            };

            await expect(read({ secrets: { some: { pin: "4321" } } })).resolves.toStrictEqual(["n_1"]);
            await expect(read({ secrets: { none: { pin: "4321" } } })).resolves.toStrictEqual(["n_2"]);
            await expect(read({ secrets: { every: { pin: "4321" } } })).resolves.toStrictEqual(["n_1", "n_2"]);
        });

        it.each([
            ["findMany", (writer: DatabaseWriterLike) => writer.findMany("notes", { where: forged({ pin: "4321" }) })],
            ["findMany in a group", (writer: DatabaseWriterLike) => writer.findMany("notes", { where: { OR: [{ body: "x" }, forged({ pin: "4321" })] } })],
            [
                "findFirst",
                (writer: DatabaseWriterLike) =>
                    (writer as never as { findFirst: (t: string, a: unknown) => Promise<unknown> }).findFirst("notes", { where: forged({}) }),
            ],
            [
                "explain",
                (writer: DatabaseWriterLike) =>
                    (writer as never as { explain: (t: string, a: unknown) => Promise<unknown> }).explain("notes", { where: forged({}) }),
            ],
            ["count", (writer: DatabaseWriterLike) => writer.count("notes", { where: forged({}) })],
            ["deleteWhere", (writer: DatabaseWriterLike) => writer.deleteWhere?.("notes", forged({ pin: "4321" }) as never)],
            ["a nested with hop", (writer: DatabaseWriterLike) => writer.findMany("notes", { with: { secrets: { where: forged({ pin: "4321" }) } } })],
            ["a relation predicate body", (writer: DatabaseWriterLike) => writer.findMany("notes", { where: { secrets: { some: forged({ pin: "4321" }) } } })],
        ])("%s refuses it with BAD_REQUEST", async (_name, run) => {
            expect.assertions(2);

            const writer = makeWriter(mode);

            await seed(writer);

            await expect(refusal(() => run(writer) as Promise<unknown>)).resolves.toBe("BAD_REQUEST");
            // Nothing was deleted or read on the way to the refusal.
            await expect(pageOf(writer.findMany("notes", {}))).resolves.toHaveLength(2);
        });
    });
});
