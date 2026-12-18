import { v } from "@lunora/values";
import { describe, expect, it } from "vitest";

import type { SchemaLike } from "../src/ctx-db";
import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "../src/ctx-db";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * A replace's `verify` is taken on the row it writes. A policy gate in front of the store only sees the document the
 * caller passed, so a column the document leaves out and the store fills in (an update hook, a schema's own default)
 * would otherwise land without ever being checked.
 */

/** A schema with its own default: `undefined` in, `"V"` out. */
const ownerDefaultsToV = {
    "~standard": {
        validate: (value: unknown) => {
            return { value: value === undefined ? "V" : value };
        },
        vendor: "test",
        version: 1,
    },
} as const;

const schema = {
    tables: {
        hooked: { indexes: [], shape: { name: v.string(), ownerId: v.string().$onUpdateFn(() => "V") } },
        schemaDefault: { indexes: [], shape: { name: v.string(), ownerId: v.from(ownerDefaultsToV) } },
    },
} as unknown as SchemaLike;

const keptByU = {
    verify: (previous: Record<string, unknown>, next: Record<string, unknown>): boolean => previous["ownerId"] === "U" && next["ownerId"] === "U",
};

describe("replace verify", () => {
    it.each(["hooked", "schemaDefault"])("refuses a %s column the store fills in after the caller's document", async (table) => {
        expect.assertions(3);

        const { sql } = createSqliteExec();

        runShardMigrations(sql, schema);

        const writer = createShardContextDatabase({ clock: () => 1_700_000_000_000, schema, sql });
        const id = await writer.insert(table, { name: "a", ownerId: "U" });

        await expect(writer.replace(table, id, { name: "b" }, keptByU)).rejects.toMatchObject({ code: "FORBIDDEN", message: "update denied by policy" });
        await expect(writer.get(table, id)).resolves.toMatchObject({ name: "a", ownerId: "U" });

        await writer.replace(table, id, { name: "c", ownerId: "U" }, keptByU);

        await expect(writer.get(table, id)).resolves.toMatchObject({ name: "c", ownerId: "U" });
    });
});
