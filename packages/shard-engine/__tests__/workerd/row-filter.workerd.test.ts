import { aroundEach, describe, expect, it } from "vitest";

import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "../../src/ctx-db";
import { createReadFootprint } from "../../src/read-footprint";
import type { SchemaLike } from "../../src/schema-types";
import type { ChangedKeys } from "../../src/subscription-range-gate";
import { recordChangedKeys, writeTouchesMemo } from "../../src/subscription-range-gate";
import { createWorkerdExec, FRESH_DO_TIMEOUT, inFreshDurableObject } from "./_helpers/do-sqlite";

aroundEach(inFreshDurableObject, FRESH_DO_TIMEOUT);

const schema = { tables: { tasks: { indexes: [], shape: { status: { kind: "string" } } } } } as unknown as SchemaLike;

/** Whether a live query filtered by `keeps` runs again for a new task with `status`. */
const rerunsFor = async (keeps: (row: Record<string, unknown>) => boolean, status: string): Promise<boolean> => {
    const { sql } = createWorkerdExec();

    runShardMigrations(sql, schema);

    const { onRead, onReadRange, ranges, tables } = createReadFootprint();

    const reader = createShardContextDatabase({ onRead, onReadRange, schema, sql }).query("tasks");

    // eslint-disable-next-line unicorn/no-array-callback-reference -- a reader, which looks at the function itself
    await reader.filter(keeps).collect();

    let keys: ChangedKeys | undefined;

    await createShardContextDatabase({
        broadcast: ({ indexKeys, table }) => {
            keys = recordChangedKeys(keys, table, indexKeys);
        },
        schema,
        sql,
    }).insert("tasks", { status });

    return writeTouchesMemo({ ranges: ranges(), tables }, new Set(["tasks"]), keys);
};

describe("a live query's filter in the Workers runtime", () => {
    it("shows its source there too, so that a write it drops is passed over", async () => {
        expect.assertions(2);

        await expect(rerunsFor((row) => row.status !== "archived", "archived")).resolves.toBe(false);
        await expect(rerunsFor((row) => row.status !== "archived", "open")).resolves.toBe(true);
    });

    it("runs again for every write when its filter reads something from outside", async () => {
        expect.assertions(1);

        const hidden = "archived";

        await expect(rerunsFor((row) => row.status !== hidden, "archived")).resolves.toBe(true);
    });
});
