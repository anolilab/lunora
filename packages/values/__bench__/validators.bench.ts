import { describe, test } from "vitest";

import { batched } from "../../../tools/bench-batch";
import { v } from "../src/v";
import { parseValidatorMap } from "../src/validator-map";

/**
 * Validators sit on the per-RPC critical path: every incoming `args` record
 * runs through `parse()` on every field before the handler executes. Even a
 * few microseconds per validator multiplies into noticeable latency at
 * realistic call volumes, so we benchmark the shapes that actually show up
 * in user code:
 *
 * - Primitives — the most common args (string, number, boolean, id).
 * - Optional + literal + union — the next tier (auth flags, role narrowing).
 * - Object — almost every RPC takes an object somewhere.
 * - Array / record / nested object — the heavier shapes (history, prefs).
 * - Failing path (string given a number) — exercises the `fail()` throw.
 *
 * `safeParse` is benched alongside `parse` because the runtime uses both:
 * `parse` on the hot dispatch path, `safeParse` in dev overlay diagnostics.
 */

const stringValidator = v.string();
const numberValidator = v.number();
const booleanValidator = v.boolean();
const idValidator = v.id("users");
const optionalNumber = v.optional(v.number());
const literalUnion = v.union(v.literal("admin"), v.literal("user"), v.literal("guest"));

const userObject = v.object({
    active: v.boolean(),
    age: v.number(),
    email: v.string(),
    id: v.id("users"),
    name: v.string(),
});

const messageObject = v.object({
    authorId: v.id("users"),
    channelId: v.id("channels"),
    createdAt: v.number(),
    edited: v.optional(v.boolean()),
    id: v.id("messages"),
    tags: v.array(v.string()),
    text: v.string(),
});

const nestedObject = v.object({
    message: messageObject,
    metadata: v.record(v.string(), v.string()),
    user: userObject,
});

const stringArray = v.array(v.string());
const stringRecord = v.record(v.string(), v.string());

const sampleString = "hello world";
const sampleNumber = 42;
const sampleBoolean = true;
const sampleId = "users:abc123";
const sampleUser = { active: true, age: 30, email: "a@b.c", id: "users:1", name: "alice" };
const sampleMessage = {
    authorId: "users:1",
    channelId: "channels:c1",
    createdAt: 1_700_000_000_000,
    edited: false,
    id: "messages:m1",
    tags: ["urgent", "starred"],
    text: "hi",
};
const sampleNested = {
    message: sampleMessage,
    metadata: { agent: "vitest", ip: "127.0.0.1" },
    user: sampleUser,
};
const sampleStringArray = Array.from({ length: 32 }, (_, index) => `item-${String(index)}`);
const sampleRecord = Object.fromEntries(Array.from({ length: 16 }, (_, index) => [`key-${String(index)}`, `value-${String(index)}`]));

describe("primitives", () => {
    test("v.string() ×100000", async ({ bench }) => {
        await bench(
            "v.string() ×100000",
            batched(100_000, () => {
                stringValidator.parse(sampleString);
            }),
        ).run();
    });

    test("v.number() ×100000", async ({ bench }) => {
        await bench(
            "v.number() ×100000",
            batched(100_000, () => {
                numberValidator.parse(sampleNumber);
            }),
        ).run();
    });

    test("v.boolean() ×100000", async ({ bench }) => {
        await bench(
            "v.boolean() ×100000",
            batched(100_000, () => {
                booleanValidator.parse(sampleBoolean);
            }),
        ).run();
    });

    test("v.id() ×100000", async ({ bench }) => {
        await bench(
            "v.id() ×100000",
            batched(100_000, () => {
                idValidator.parse(sampleId);
            }),
        ).run();
    });

    test("v.optional(v.number()) — defined ×100000", async ({ bench }) => {
        await bench(
            "v.optional(v.number()) — defined ×100000",
            batched(100_000, () => {
                optionalNumber.parse(sampleNumber);
            }),
        ).run();
    });

    test("v.optional(v.number()) — undefined ×100000", async ({ bench }) => {
        await bench(
            "v.optional(v.number()) — undefined ×100000",
            batched(100_000, () => {
                optionalNumber.parse(undefined);
            }),
        ).run();
    });
});

describe("compound validators", () => {
    test("v.union() — first branch match ×100000", async ({ bench }) => {
        await bench(
            "v.union() — first branch match ×100000",
            batched(100_000, () => {
                literalUnion.parse("admin");
            }),
        ).run();
    });

    test("v.union() — last branch match ×100000", async ({ bench }) => {
        await bench(
            "v.union() — last branch match ×100000",
            batched(100_000, () => {
                literalUnion.parse("guest");
            }),
        ).run();
    });

    test("v.object() — 5 fields ×10000", async ({ bench }) => {
        await bench(
            "v.object() — 5 fields ×10000",
            batched(10_000, () => {
                userObject.parse(sampleUser);
            }),
        ).run();
    });

    test("v.object() — 7 fields with optional + array ×10000", async ({ bench }) => {
        await bench(
            "v.object() — 7 fields with optional + array ×10000",
            batched(10_000, () => {
                messageObject.parse(sampleMessage);
            }),
        ).run();
    });

    test("v.array(v.string()) — 32 items ×10000", async ({ bench }) => {
        await bench(
            "v.array(v.string()) — 32 items ×10000",
            batched(10_000, () => {
                stringArray.parse(sampleStringArray);
            }),
        ).run();
    });

    test("v.record(v.string(), v.string()) — 16 entries ×10000", async ({ bench }) => {
        await bench(
            "v.record(v.string(), v.string()) — 16 entries ×10000",
            batched(10_000, () => {
                stringRecord.parse(sampleRecord);
            }),
        ).run();
    });

    test("nested object (user + message + record) ×10000", async ({ bench }) => {
        await bench(
            "nested object (user + message + record) ×10000",
            batched(10_000, () => {
                nestedObject.parse(sampleNested);
            }),
        ).run();
    });
});

describe("safeParse path", () => {
    test("safeParse — success ×10000", async ({ bench }) => {
        await bench(
            "safeParse — success ×10000",
            batched(10_000, () => {
                userObject.safeParse(sampleUser);
            }),
        ).run();
    });

    test("safeParse — failure (wrong type at root) ×1000", async ({ bench }) => {
        await bench(
            "safeParse — failure (wrong type at root) ×1000",
            batched(1000, () => {
                userObject.safeParse(42);
            }),
        ).run();
    });

    test("safeParse — failure (wrong type at nested field) ×1000", async ({ bench }) => {
        await bench(
            "safeParse — failure (wrong type at nested field) ×1000",
            batched(1000, () => {
                userObject.safeParse({ ...sampleUser, age: "thirty" });
            }),
        ).run();
    });
});

/*
 * The server's two per-call entry points: `parseValidatorMap` for every RPC's
 * args, and `.output()` parsing under `rejectUnknownKeys` for every result.
 */
const argsMap = {
    active: v.boolean(),
    age: v.number(),
    email: v.string(),
    id: v.id("users"),
    name: v.optional(v.string()),
};

describe("server entry points", () => {
    test("parseValidatorMap — 5 args ×10000", async ({ bench }) => {
        await bench(
            "parseValidatorMap — 5 args ×10000",
            batched(10_000, () => {
                parseValidatorMap(argsMap, sampleUser, "args");
            }),
        ).run();
    });

    test("output parse (rejectUnknownKeys) — 5 fields ×10000", async ({ bench }) => {
        await bench(
            "output parse (rejectUnknownKeys) — 5 fields ×10000",
            batched(10_000, () => {
                userObject.parse(sampleUser, { rejectUnknownKeys: true });
            }),
        ).run();
    });

    test("output parse (rejectUnknownKeys) — nested ×10000", async ({ bench }) => {
        await bench(
            "output parse (rejectUnknownKeys) — nested ×10000",
            batched(10_000, () => {
                nestedObject.parse(sampleNested, { rejectUnknownKeys: true });
            }),
        ).run();
    });
});
