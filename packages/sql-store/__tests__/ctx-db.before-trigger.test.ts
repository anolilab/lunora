import type { SchemaLike, ValidatorLike } from "@lunora/shard-engine";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createSqlCtxDb } from "../src/ctx-db";
import { createSqliteHarness, makeSqliteDialect } from "./_helpers/sqlite";

const text = { _meta: { column: { notNull: true } }, kind: "string" } as ValidatorLike;

/** A column that holds anything, or nothing. */
const anything = { _meta: { column: { notNull: true }, inner: { _meta: { column: { notNull: true } }, kind: "any" } }, kind: "optional" } as ValidatorLike;

const nested = (depth: number): unknown => (depth === 0 ? 0 : { child: nested(depth - 1) });

/** A trigger that changes the previous row it is handed. */
const spoil = (op: string) => {
    return {
        handler: (_context: unknown, event: { previous?: Record<string, unknown> }) => {
            Object.assign(event.previous ?? {}, { project: "spoiled" });
        },
        op,
        timing: "before",
    };
};

const schema = {
    tables: {
        todos: {
            aggregateIndexes: [{ by: ["project"], name: "byProject", on: "todos", op: "count" }],
            indexes: [],
            shape: { deep: anything, link: anything, project: text },
            shardMode: { kind: "global" },
            triggerMap: { spoilDelete: spoil("delete"), spoilUpdate: spoil("update") },
        },
    },
} as never as SchemaLike;

type Writer = ReturnType<typeof createSqlCtxDb>;

let harness: ReturnType<typeof createSqliteHarness>;

describe("createSqlCtxDb before triggers", () => {
    beforeEach(() => {
        harness = createSqliteHarness();
    });

    afterEach(() => {
        harness.close();
    });

    it.each<[string, (writer: Writer, id: string) => Promise<unknown>]>([
        ["patch", async (writer, id) => writer.patch("todos", id, { project: "b" })],
        ["replace", async (writer, id) => writer.replace("todos", id, { project: "b" })],
        ["delete", async (writer, id) => writer.delete("todos", id)],
    ])("one that changes the previous row of a %s leaves the counters right", async (_name, write) => {
        expect.assertions(2);

        const writer = createSqlCtxDb({ dialect: makeSqliteDialect(), exec: harness.exec, schema });
        // A `URL` is a value the store holds and `structuredClone` refuses, and a value may nest as deep as its codec goes.
        const id = await writer.insert("todos", { deep: nested(64), link: new URL("https://example.com"), project: "a" });

        await expect(writer.count("todos", { project: "a" })).resolves.toBe(1);

        await write(writer, id);

        await expect(writer.count("todos", { project: "a" })).resolves.toBe(0);
    });
});
