import { LunoraError, resolveHint } from "@lunora/errors";
import { isVisulimaError, renderError } from "@visulima/error";
import { describe, expect, it } from "vitest";

import { renderLunoraError } from "../../src/util/render-lunora-error";

describe("renderLunoraError", () => {
    it("renders the message and the code's catalog hint", () => {
        expect.hasAssertions();

        const out = renderLunoraError(new LunoraError("CONFLICT", "boom"));

        expect(out).toContain("boom");
        // The CONFLICT catalog hint (flattened) is rendered underneath.
        expect(out).toContain("optimistic concurrency conflict");
    });

    it("renders the cause explanation on its own line, ahead of the fix", () => {
        expect.hasAssertions();

        const out = renderLunoraError(new LunoraError("CONFLICT", "boom", { why: "row moved" }));

        expect(out).toContain("Why: row moved");
        expect(out.indexOf("Why: row moved")).toBeLessThan(out.indexOf("optimistic concurrency conflict"));
    });

    it("links a catalog code to its section of the error reference", () => {
        expect.hasAssertions();

        expect(renderLunoraError(new LunoraError("CONFLICT", "boom"))).toContain("Docs: https://lunora.sh/docs/errors#conflict");
    });

    it("tags the failure with a reason", () => {
        expect.hasAssertions();

        expect(renderLunoraError(new Error("nope"), { reason: "codegen failed" })).toContain("codegen failed: nope");
    });
});

/**
 * Contract test for the `@visulima/error` masquerade: `LunoraError` does NOT
 * extend `VisulimaError` (to stay zero-dependency + bundle-safe), it mirrors the
 * shape via `type = "VisulimaError"`. This pins that the renderer still
 * recognizes and renders it — if `@visulima/error` renames its discriminator or
 * hint/loc fields on an alpha bump, this goes red instead of silently dropping
 * hints in the CLI/overlay.
 */
describe("@visulima/error masquerade contract", () => {
    it("a raw LunoraError is recognized as a VisulimaError", () => {
        expect.hasAssertions();

        expect(isVisulimaError(new LunoraError("NOT_FOUND", "missing"))).toBe(true);
    });

    it("@visulima/error's renderError surfaces a raw LunoraError's message + hint", () => {
        expect.hasAssertions();

        const error = new LunoraError("RLS_REQUIRED", "denied", { hint: resolveHint({ code: "RLS_REQUIRED" }) });
        const out = renderError(error, { filterStacktrace: () => false });

        expect(out).toContain("denied");
        // A hint carried on `error.hint` is rendered. The constructor no longer copies the catalog
        // hint on (it stays out of browser bundles), so a caller attaches it through `resolveHint`.
        expect(out).toContain("secure-by-default");
    });
});
