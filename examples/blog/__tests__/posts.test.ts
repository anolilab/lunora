/**
 * Boots the real schema and procedures against the in-memory harness.
 */
import { lunoraTest } from "@lunora/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { list } from "../lunora/posts";
import schema from "../lunora/schema";

let t: ReturnType<typeof lunoraTest>;

describe("posts", () => {
    beforeEach(() => {
        t = lunoraTest(schema);
    });

    afterEach(() => {
        t.close();
    });

    it("serves the newest 50 posts, newest first", async () => {
        expect.assertions(1);

        await t.run(async (ctx) => {
            await Promise.all(
                Array.from({ length: 55 }, async (_, index) =>
                    ctx.db.insert("posts", { authorId: "u-ada", body: "body", publishedAt: index, title: `post ${String(index)}` }),
                ),
            );
        });

        const rows = await t.query(list, {});

        expect(rows.map((row) => row.publishedAt)).toStrictEqual(Array.from({ length: 50 }, (_, index) => 54 - index));
    });
});
