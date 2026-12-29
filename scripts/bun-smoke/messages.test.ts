/** Copied into the scaffold: `@lunora/testing` under Bun's own test runner, on the scaffold's schema and functions. */
import { expect, test } from "bun:test";

import { lunoraTest } from "@lunora/testing";

import { list, send } from "./lunora/messages";
import schema from "./lunora/schema";

test("a mutation, read back by a query", async () => {
    const t = lunoraTest(schema);

    await t.mutation(send, { channelId: "general", text: "hi" });

    const { messages } = await t.query(list, { channelId: "general" });

    expect(messages.map((message) => message.text)).toEqual(["hi"]);
});
