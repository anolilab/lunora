/**
 * Boots the real schema and procedures against the in-memory harness.
 */
import { lunoraTest } from "@lunora/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { get, list } from "../lunora/posts";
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

    it("lists an excerpt of each post and leaves the body to get", async () => {
        expect.assertions(4);

        const body = "x".repeat(5000);

        const ids = await t.run(async (ctx) =>
            Promise.all(
                Array.from({ length: 200 }, async (_, index) =>
                    ctx.db.insert("posts", { authorId: "u-ada", body, publishedAt: index, title: `post ${String(index)}` }),
                ),
            ),
        );

        const rows = await t.query(list, {});

        expect(rows.some((row) => "body" in row)).toBe(false);
        expect(rows[0]?.excerpt).toBe(body.slice(0, 200));
        // 50 full bodies would be over 250 KB; 50 excerpts come to about 17 KB.
        expect(JSON.stringify(rows).length).toBeLessThan(20_000);
        await expect(t.query(get, { id: ids[0] })).resolves.toMatchObject({ body });
    });
});
