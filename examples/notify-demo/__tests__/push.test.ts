/**
 * Boots the real schema and procedures against the in-memory harness.
 */
import { lunoraTest } from "@lunora/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { listAnnouncements } from "../lunora/push";
import schema from "../lunora/schema";

let t: ReturnType<typeof lunoraTest>;

describe("announcements", () => {
    beforeEach(() => {
        t = lunoraTest(schema);
    });

    afterEach(() => {
        t.close();
    });

    it("lists the newest 200 announcements, newest first", async () => {
        expect.assertions(1);

        await t.run(async (ctx) => {
            await Promise.all(
                Array.from({ length: 205 }, async (_, index) =>
                    ctx.db.insert("announcements", { body: "body", sentAt: index, title: `announcement ${String(index)}` }),
                ),
            );
        });

        const rows = await t.query(listAnnouncements, {});

        expect(rows.map((row) => row.sentAt)).toStrictEqual(Array.from({ length: 200 }, (_, index) => 204 - index));
    });
});
