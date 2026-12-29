/**
 * `d1SubscriptionStore` against a real D1 binding. The Node suites run it over a
 * fake that branches on statement text, which cannot say whether D1 accepts the
 * SQL: the schema DDL as one `batch`, the owner-guarded upsert, the
 * `DELETE … RETURNING` and the bulk outcome writes.
 */
import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import type { D1Like } from "../../src/subscriptions/d1-store";
import { d1SubscriptionStore } from "../../src/subscriptions/d1-store";
import { normalizeRegisterInput } from "../../src/subscriptions/normalize";

const database = env.DB as unknown as D1Like;

const webPush = (path: string, userId: string | null) =>
    normalizeRegisterInput({ subscription: { endpoint: `https://push.example/${path}`, keys: { auth: "AUTHKEY", p256dh: "P256KEY" } }, userId });

const schemaObjects = async (table: string): Promise<string[]> => {
    const { results } = await env.DB.prepare("SELECT type, name FROM sqlite_master WHERE tbl_name = ? AND name NOT LIKE 'sqlite_%' ORDER BY type, name")
        .bind(table)
        .all<{ name: string; type: string }>();

    return results.map((row) => `${row.type}:${row.name}`);
};

describe("d1SubscriptionStore (workerd)", () => {
    it("creates the table and both indexes on the first call of a cold store", async () => {
        expect.hasAssertions();

        const store = d1SubscriptionStore(database, { tableName: "cold_schema" });

        await expect(store.list()).resolves.toStrictEqual([]);
        await expect(schemaObjects("cold_schema")).resolves.toStrictEqual(["index:cold_schema_kind_idx", "index:cold_schema_user_id_idx", "table:cold_schema"]);
    });

    it("lets a second cold store run its schema batch over an existing table", async () => {
        expect.hasAssertions();

        const first = d1SubscriptionStore(database, { tableName: "two_isolates" });
        const stored = await first.put(webPush("a", "u1"));
        // A new isolate builds a new store, so its schema batch runs again over the table the first one made.
        const second = d1SubscriptionStore(database, { tableName: "two_isolates" });

        await expect(second.get(stored.id)).resolves.toMatchObject({ endpoint: "https://push.example/a", userId: "u1" });
    });

    it("round-trips registration, filters, owner checks and bulk outcomes", async () => {
        expect.hasAssertions();

        const store = d1SubscriptionStore(database, { tableName: "round_trip" });
        const mine = await store.put(webPush("mine", "u1"));
        const other = await store.put(webPush("other", "u2"));
        const device = await store.put(normalizeRegisterInput({ kind: "fcm", token: "device-token", userId: null }));

        await expect(store.list({ userId: "u1" })).resolves.toHaveLength(1);
        await expect(store.list({ kind: "fcm" })).resolves.toHaveLength(1);
        await expect(store.put(webPush("mine", "u2"))).rejects.toThrow(/registered to a different user/u);
        await expect(store.deleteOwned(mine.id, "u2")).resolves.toBe(false);

        const { applyOutcomes } = store;

        expect(applyOutcomes).toBeDefined();

        await applyOutcomes?.({ failed: [{ error: "503", id: other.id }], gone: [{ id: device.id, lastSeenAt: device.lastSeenAt }], ok: [mine.id] });

        await expect(store.get(mine.id)).resolves.toMatchObject({ lastStatus: "ok" });
        await expect(store.get(other.id)).resolves.toMatchObject({ lastError: "503", lastStatus: "failed" });
        await expect(store.get(device.id)).resolves.toBeUndefined();
        await expect(store.deleteOwned(mine.id, "u1")).resolves.toBe(true);
        await expect(store.get(mine.id)).resolves.toBeUndefined();
    });
});
