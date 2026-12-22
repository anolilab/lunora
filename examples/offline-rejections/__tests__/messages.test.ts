/**
 * Boots the real schema and procedures against the in-memory harness.
 */
import { lunoraTest } from "@lunora/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { list } from "../lunora/messages";
import schema from "../lunora/schema";

let t: ReturnType<typeof lunoraTest>;

describe("messages", () => {
    beforeEach(() => {
        t = lunoraTest(schema);
    });

    afterEach(() => {
        t.close();
    });

    it("lists the newest 200 messages, newest first", async () => {
        expect.assertions(1);

        await t.run(async (ctx) => {
            await Promise.all(
                Array.from({ length: 205 }, async (_, index) =>
                    ctx.db.insert("messages", { author: "ada", createdAt: index, text: `message ${String(index)}` }),
                ),
            );
        });

        const rows = await t.query(list, {});

        expect(rows.map((row) => row.createdAt)).toStrictEqual(Array.from({ length: 200 }, (_, index) => 204 - index));
    });
});
