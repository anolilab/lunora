/**
 * Boots the real schema and procedures against the in-memory harness. `list`
 * feeds the live list and the local replica, so its window is what both hold.
 */
import { lunoraTest } from "@lunora/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import schema from "../lunora/schema";
import { list } from "../lunora/todos";

let t: ReturnType<typeof lunoraTest>;

describe("todos", () => {
    beforeEach(() => {
        t = lunoraTest(schema);
    });

    afterEach(() => {
        t.close();
    });

    it("lists the newest 200 todos, newest first", async () => {
        expect.assertions(1);

        await t.run(async (ctx) => {
            await Promise.all(
                Array.from({ length: 205 }, async (_, index) => ctx.db.insert("todos", { createdAt: index, done: false, text: `todo ${String(index)}` })),
            );
        });

        const rows = await t.query(list, {});

        expect(rows.map((row) => row.createdAt)).toStrictEqual(Array.from({ length: 200 }, (_, index) => 204 - index));
    });
});
