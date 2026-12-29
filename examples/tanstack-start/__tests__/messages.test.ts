/**
 * Boots the real schema and procedures against the in-memory harness — the same
 * code the deployed worker runs, with no Durable Object and no wrangler.
 */
import { lunoraTest } from "@lunora/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { board, send } from "../lunora/messages";
import schema from "../lunora/schema";

let t: ReturnType<typeof lunoraTest>;

beforeEach(() => {
    t = lunoraTest(schema);
});

afterEach(() => {
    t.close();
    vi.useRealTimers();
});

it("returns the newest message first, which is what the SSR loader renders", async () => {
    expect.assertions(1);
    // `send` stamps `postedAt: Date.now()` and `by_posted` indexes that alone, so
    // two sends inside one millisecond have no defined order.
    vi.useFakeTimers({ toFake: ["Date"] });

    await t.mutation(send, { author: "ada", body: "first" });
    vi.advanceTimersByTime(1);
    await t.mutation(send, { author: "grace", body: "second" });

    const { messages } = await t.query(board, {});

    expect(messages.map((message) => message.body)).toStrictEqual(["second", "first"]);
});

it("honours the loader's limit", async () => {
    expect.assertions(1);
    // In parallel: this case only asserts the loader's page SIZE, so the sends
    // need no ordering between them (the ordering assertion lives in the case
    // above, which sends sequentially on purpose).
    await Promise.all(["a", "b", "c"].map(async (body) => t.mutation(send, { author: "ada", body })));

    const awaited1 = await t.query(board, { limit: 2 });
    expect(awaited1.messages).toHaveLength(2);
});
