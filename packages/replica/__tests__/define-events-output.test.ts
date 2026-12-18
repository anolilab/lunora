import { describe, expect, expectTypeOf, it } from "vitest";

import { defineEvents } from "../src/index";

interface GreetInput {
    name: string;
    shout?: boolean;
}

interface GreetOutput {
    name: string;
    shout: boolean;
}

/** A hand-rolled Standard Schema whose output differs from its input: it defaults `shout` and upper-cases `name` when asked. */
const greet = {
    "~standard": {
        types: undefined as unknown as { input: GreetInput; output: GreetOutput },
        validate: (value: unknown) => {
            const { name, shout = false } = value as GreetInput;

            return { value: { name: shout ? name.toUpperCase() : name, shout } };
        },
        vendor: "test",
        version: 1 as const,
    },
};

describe("defineEvents schema output", () => {
    it("stores the schema output, not the payload it was given", () => {
        expect.assertions(2);

        const events = defineEvents({ chat: { greeted: greet } });

        expect(events.chat.greeted({ name: "ada" }).payload).toStrictEqual({ name: "ada", shout: false });
        expect(events.chat.greeted({ name: "ada", shout: true }).payload).toStrictEqual({ name: "ADA", shout: true });
    });

    it("passes a payload through unchanged when the schema is a plain descriptor or a bare function", () => {
        expect.assertions(2);

        const payload = { id: "1" };
        const events = defineEvents({ chat: { descriptor: { id: "" }, bare: (_payload: { id: string }) => undefined } });

        expect(events.chat.descriptor(payload).payload).toBe(payload);
        expect(events.chat.bare(payload).payload).toBe(payload);
    });

    it("accepts the schema input and types the stored payload as the schema output", () => {
        expect.assertions(0);

        const events = defineEvents({ chat: { greeted: greet } });

        expectTypeOf(events.chat.greeted).parameter(0).toEqualTypeOf<GreetInput>();
        expectTypeOf(events.chat.greeted({ name: "ada" }).payload).toEqualTypeOf<GreetOutput>();
        expectTypeOf<(typeof events)["_types"]["chat.greeted"]>().toEqualTypeOf<GreetOutput>();
    });

    it("keeps the payload type as the factory parameter for a bare function and a descriptor", () => {
        expect.assertions(0);

        const events = defineEvents({ chat: { bare: (_payload: { id: string }) => undefined, descriptor: { id: "" } } });

        expectTypeOf(events.chat.bare).parameter(0).toEqualTypeOf<{ id: string }>();
        expectTypeOf(events.chat.descriptor).parameter(0).toEqualTypeOf<{ id: string }>();
    });

    const outputting = (output: unknown) => ({
        "~standard": { validate: () => ({ value: output }), vendor: "test", version: 1 as const },
    });

    it.each([
        ["a Set", new Set([1])],
        ["a Map", new Map([["a", 1]])],
        ["a Date", new Date(0)],
        ["a bigint", 1n],
        ["a bigint nested in an array", [1n]],
        ["undefined", undefined],
        ["a non-finite number", Number.NaN],
        ["an undefined array item", [undefined]],
        // eslint-disable-next-line unicorn/no-new-array -- the hole is the case under test
        ["a sparse array", new Array<number>(1)],
        ["an array with a named property", Object.assign([1], { extra: 2 })],
        ["an array with its own toJSON", Object.assign([1], { toJSON: () => 1n })],
    ])("refuses a schema output that is %s, because the JSON log would not replay it", (_label, output) => {
        expect.assertions(1);

        const events = defineEvents({ chat: { odd: outputting(output) } });

        expect(() => events.chat.odd({})).toThrow(/not JSON-safe/u);
    });

    it("refuses a cyclic schema output", () => {
        expect.assertions(1);

        const cycle: Record<string, unknown> = {};

        cycle.self = cycle;

        expect(() => defineEvents({ chat: { odd: outputting(cycle) } }).chat.odd({})).toThrow(/not JSON-safe/u);
    });

    it("refuses an output with a getter without invoking it", () => {
        expect.assertions(2);

        let reads = 0;
        const output = {
            get value() {
                reads += 1;

                return 1;
            },
        };

        expect(() => defineEvents({ chat: { odd: outputting(output) } }).chat.odd({})).toThrow(/not JSON-safe/u);
        expect(reads).toBe(0);
    });

    it("validates with the schema's validator as it was when the events were defined", () => {
        expect.assertions(1);

        const schema = outputting({ from: "defined" });
        const events = defineEvents({ chat: { fine: schema } });

        schema["~standard"].validate = () => ({ value: { from: "swapped" } });

        expect(events.chat.fine({}).payload).toStrictEqual({ from: "defined" });
    });

    it("keeps a JSON-safe output, including a repeated reference and a dropped undefined property", () => {
        expect.assertions(1);

        const shared = { id: "1" };
        const output = { a: shared, b: shared, list: [1, "x", null, true], skipped: undefined };

        expect(defineEvents({ chat: { fine: outputting(output) } }).chat.fine({}).payload).toStrictEqual(output);
    });

    it("accepts a synchronous result whose `then` is not callable", () => {
        expect.assertions(1);

        const schema = {
            // eslint-disable-next-line unicorn/no-thenable -- the non-callable `then` is the case under test
            "~standard": { validate: () => ({ value: { ok: true }, then: "metadata" }), vendor: "test", version: 1 as const },
        };

        expect(defineEvents({ chat: { fine: schema } }).chat.fine({}).payload).toStrictEqual({ ok: true });
    });
});
