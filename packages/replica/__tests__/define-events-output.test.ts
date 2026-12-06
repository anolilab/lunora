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
});
