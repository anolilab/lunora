import { LunoraError } from "@lunora/errors";
import { describe, expect, it } from "vitest";

import subscriptionFailure from "../src/subscription-failure";

describe("subscriptionFailure", () => {
    it("rebuilds a coded frame as a LunoraError carrying its code, data, hint, docsUrl and why", () => {
        expect.assertions(4);

        const failure = subscriptionFailure({
            code: "CONFLICT",
            data: { retryAfterMs: 1500 },
            docsUrl: "https://docs.example.test/errors#conflict",
            hint: ["Re-read the row.", "Retry."],
            message: "stale",
            why: "row moved",
        });

        expect(failure).toBeInstanceOf(LunoraError);
        expect(failure).toMatchObject({
            code: "CONFLICT",
            docsUrl: "https://docs.example.test/errors#conflict",
            hint: ["Re-read the row.", "Retry."],
            why: "row moved",
        });
        expect(failure.message).toBe("stale");
        expect((failure as LunoraError).status).toBe(409);
    });

    it("leaves out a hint or link the frame did not carry, and a malformed hint", () => {
        expect.assertions(2);

        const bare = subscriptionFailure({ code: "CONFLICT", message: "stale" });
        const malformed = subscriptionFailure({ code: "CONFLICT", hint: [1] as unknown as string[], message: "stale" });

        expect(bare).toMatchObject({ docsUrl: undefined, hint: undefined, why: undefined });
        expect(malformed).toMatchObject({ hint: undefined });
    });

    it("keeps a frame without a code a bare Error", () => {
        expect.assertions(2);

        const failure = subscriptionFailure({ message: "boom", why: "cause" });

        expect(failure).not.toBeInstanceOf(LunoraError);
        expect(failure).toMatchObject({ message: "boom", why: "cause" });
    });
});
