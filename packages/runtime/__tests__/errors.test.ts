import { describe, expect, it } from "vitest";

import { errorFromShardAnswer, LunoraError, toErrorResponse } from "../src/errors";

describe("lunoraError", () => {
    it("defaults to 500 INTERNAL when no status is provided", () => {
        expect.assertions(2);

        const error = new LunoraError("boom", { code: "INTERNAL" });

        expect(error.status).toBe(500);
        expect(error.code).toBe("INTERNAL");
    });

    it("toResponse roundtrips through JSON", async () => {
        expect.assertions(2);

        const error = new LunoraError("nope", { code: "FORBIDDEN", status: 403 });
        const response = error.toResponse();

        expect(response.status).toBe(403);
        await expect(response.json()).resolves.toEqual({ error: { code: "FORBIDDEN", docsUrl: "https://lunora.sh/docs/errors#forbidden", message: "nope" } });
    });

    it("keeps why on the response and the operator internal context off it", async () => {
        expect.assertions(3);

        const error = new LunoraError("nope", { code: "CONFLICT", internal: { shardId: "s-1" }, status: 409, why: "row moved" });
        const response = error.toResponse();
        const text = await response.text();

        expect(error.why).toBe("row moved");
        expect(JSON.parse(text)).toMatchObject({ error: { code: "CONFLICT", message: "nope", why: "row moved" } });
        expect(text).not.toContain("s-1");
    });

    it("toErrorResponse passes LunoraError through unchanged", async () => {
        expect.assertions(2);

        const error = new LunoraError("missing", { code: "NOT_FOUND", status: 404 });
        const response = toErrorResponse(error);

        expect(response.status).toBe(404);
        await expect(response.json()).resolves.toEqual({
            error: { code: "NOT_FOUND", docsUrl: "https://lunora.sh/docs/errors#not_found", message: "missing" },
        });
    });

    it("toErrorResponse wraps generic errors as INTERNAL 500 with a sanitized message", async () => {
        expect.assertions(2);

        // Per audit H10: never echo error.message to clients — it may leak
        // stack traces, file paths, or internal identifiers. The raw error
        // is logged server-side; the client only sees a generic message.
        const response = toErrorResponse(new Error("kaboom"));

        expect(response.status).toBe(500);
        await expect(response.json()).resolves.toEqual({ error: { code: "INTERNAL", message: "Internal error" } });
    });

    it("toErrorResponse handles non-Error throws", async () => {
        expect.assertions(2);

        const response = toErrorResponse("just a string");

        expect(response.status).toBe(500);
        await expect(response.json()).resolves.toEqual({ error: { code: "INTERNAL", message: "Internal error" } });
    });

    it("attaches the catalog hint for a non-internal code", async () => {
        expect.assertions(1);

        const response = toErrorResponse(new LunoraError("boom", { code: "CONFLICT", status: 409 }));

        // `expect.anything()` matches the (defined) `hint` array without pinning
        // its exact contents to the catalog.
        await expect(response.json()).resolves.toMatchObject({ error: { hint: expect.anything() } });
    });
});

describe("toErrorResponse — statuses a Response cannot carry", () => {
    it("keeps a custom error status inside 400-599", () => {
        expect.assertions(1);
        expect(toErrorResponse(new LunoraError("teapot", { code: "TEAPOT", status: 418 })).status).toBe(418);
    });

    it.each([700, 204, 304, 200])("answers a coded 500 for status %s instead of throwing", async (status) => {
        expect.assertions(3);

        const response = toErrorResponse(new LunoraError("nope", { code: "CUSTOM", status }));

        expect(response.status).toBe(500);
        await expect(response.json()).resolves.toMatchObject({ error: { code: "CUSTOM" } });
        expect(response.headers.get("content-type")).toContain("application/json");
    });
});

describe("errorFromShardAnswer", () => {
    it("rebuilds the error with its own message, or the caller's `refused` wording when the envelope has none", async () => {
        expect.assertions(4);

        const messages = { failed: "shard failed", refused: "shard refused" };
        const answer = (error: Record<string, unknown>) => Response.json({ error }, { status: 409 });

        const worded = await errorFromShardAnswer(answer({ code: "CONFLICT", message: "row exists" }), messages);
        const wordless = await errorFromShardAnswer(answer({ code: "CONFLICT" }), messages);

        expect(worded.message).toBe("row exists");
        expect(worded.code).toBe("CONFLICT");
        expect(wordless.message).toBe("shard refused");
        expect(wordless.status).toBe(409);
    });
});
