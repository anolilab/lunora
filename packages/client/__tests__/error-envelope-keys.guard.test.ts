import type { ErrorBody } from "@lunora/errors";
import { LunoraError, toErrorBody } from "@lunora/errors";
import { describe, expect, it } from "vitest";

import { pumpSseBody } from "../src/http-stream";
import { buildStreamError, buildSubscriptionError, parseErrorFrame, reconstructError } from "../src/wire-errors";

/**
 * Every key of the error body, with the value a rebuilt error must hand back. `Record<keyof ErrorBody, …>` makes a key added to
 * `ErrorBody` a type error here, so its author has to say what each transport does with it before the change compiles.
 */
const VALUES: Record<keyof ErrorBody, unknown> = {
    code: "CONFLICT",
    committed: true,
    data: { retry: "later" },
    docsUrl: "https://lunora.dev/errors/conflict",
    hint: "Re-read the document and try again",
    message: "write conflict",
    why: "another writer committed first",
};

/** What a transport carries is the keys of the body minus the ones it never has a value for. */
const NOT_CARRIED = {
    // A stream or subscription failure is not a mutation, and its `data` slot is used for the retry hint only.
    frame: ["committed", "data"],
    rpc: [],
} as const satisfies Record<string, ReadonlyArray<keyof ErrorBody>>;

const bodyOf = (): ErrorBody => {
    const error = new LunoraError(VALUES.code as string, VALUES.message as string, {
        data: VALUES.data,
        docsUrl: VALUES.docsUrl as string,
        hint: VALUES.hint as string,
        status: 409,
        why: VALUES.why as string,
    });

    Object.assign(error, { committed: true });

    return toErrorBody(error, { encodeData: (data) => data }).body;
};

/** A copy of the body typed as the clients read it: a parsed reply holds a plain array where `ErrorBody` allows a `ReadonlyArray`. */
const onTheWire = (): Parameters<typeof reconstructError>[0] => structuredClone(bodyOf()) as Parameters<typeof reconstructError>[0];

/** The carried keys a rebuilt error does not hand back as the body had them. */
const dropped = (transport: keyof typeof NOT_CARRIED, rebuilt: unknown): string[] =>
    (Object.keys(VALUES) as (keyof ErrorBody)[])
        .filter((key) => !(NOT_CARRIED[transport] as ReadonlyArray<string>).includes(key))
        .filter((key) => JSON.stringify((rebuilt as Record<string, unknown>)[key]) !== JSON.stringify(VALUES[key]));

describe("error body keys across transports", () => {
    it("builds every key of the body from one error", () => {
        expect.assertions(1);

        expect(Object.keys(bodyOf()).toSorted((a, b) => a.localeCompare(b))).toStrictEqual(Object.keys(VALUES).toSorted((a, b) => a.localeCompare(b)));
    });

    it("keeps every key when an rpc response rebuilds the error", () => {
        expect.assertions(1);

        expect(dropped("rpc", reconstructError(onTheWire()))).toStrictEqual([]);
    });

    it("keeps every carried key when a websocket error frame rebuilds a subscription error", () => {
        expect.assertions(1);

        expect(dropped("frame", buildSubscriptionError(parseErrorFrame({ error: onTheWire(), type: "error" } as never)))).toStrictEqual([]);
    });

    it("keeps every carried key when a websocket error frame rebuilds a stream error", () => {
        expect.assertions(1);

        expect(dropped("frame", buildStreamError(parseErrorFrame({ error: onTheWire(), type: "error" } as never)))).toStrictEqual([]);
    });

    it("keeps every carried key when an SSE error frame rebuilds the stream's error", async () => {
        expect.assertions(1);

        let failure: unknown;
        const frame = `event: error\ndata: ${JSON.stringify(bodyOf())}\n\n`;
        const body = new ReadableStream<Uint8Array>({
            start: (controller) => {
                controller.enqueue(new TextEncoder().encode(frame));
                controller.close();
            },
        });

        await pumpSseBody(
            body,
            {
                complete: () => undefined,
                fail: (error) => {
                    failure = error;
                },
                push: () => undefined,
            },
            {},
            new AbortController(),
        );

        expect(dropped("frame", failure)).toStrictEqual([]);
    });
});
