import { describe, expect, it } from "vitest";

import { LunoraError, toErrorResponse } from "../src/errors";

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

    it("toErrorResponse maps a structural ConflictError shape to 409", async () => {
        expect.assertions(2);

        // Structurally identical to what `@lunora/do` throws — the runtime
        // does not take a hard dependency on that package, so we recognise
        // the shape (name + numeric status + string code) instead.
        const conflict = new LunoraError("stale version", { code: "CONFLICT", status: 409 });
        const response = toErrorResponse(conflict);

        expect(response.status).toBe(409);
        // The runtime edge now attaches the code's catalog hint (matchObject
        // ignores the extra `hint` key added for `CONFLICT`).
        await expect(response.json()).resolves.toMatchObject({ error: { code: "CONFLICT", message: "stale version" } });
    });

    it("attaches the catalog hint for a non-internal code", async () => {
        expect.assertions(1);

        const response = toErrorResponse(new LunoraError("boom", { code: "CONFLICT", status: 409 }));

        // `expect.anything()` matches the (defined) `hint` array without pinning
        // its exact contents to the catalog.
        await expect(response.json()).resolves.toMatchObject({ error: { hint: expect.anything() } });
    });

    it("toErrorResponse maps a structural LunoraError shape (name + code + status) to its status", async () => {
        expect.assertions(2);

        // `@lunora/do`'s `CountRlsUnsupportedError` (and any future
        // cross-package error mirroring LunoraError's shape) lets the runtime
        // route it without an `instanceof` check, so the DO package stays
        // free of a runtime dep on `@lunora/server`.
        const countUnsupported = new LunoraError("count() is not supported in an RLS-restricted context", { code: "COUNT_RLS_UNSUPPORTED", status: 422 });
        const response = toErrorResponse(countUnsupported);

        expect(response.status).toBe(422);
        await expect(response.json()).resolves.toEqual({
            error: {
                code: "COUNT_RLS_UNSUPPORTED",
                docsUrl: "https://lunora.sh/docs/errors#count_rls_unsupported",
                message: "count() is not supported in an RLS-restricted context",
            },
        });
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
