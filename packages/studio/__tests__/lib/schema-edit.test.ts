import { afterEach, describe, expect, it, vi } from "vitest";

import { applyEdit } from "../../src/lib/schema-edit";

const EDIT = { kind: "add-table", table: "notes" } as unknown as Parameters<typeof applyEdit>[0];

describe(applyEdit, () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("surfaces a text/plain refusal instead of a JSON parse error", async () => {
        expect.assertions(1);

        vi.stubGlobal("fetch", async () => new Response("cross-origin request refused", { headers: { "Content-Type": "text/plain" }, status: 403 }));

        await expect(applyEdit(EDIT)).resolves.toStrictEqual({ kind: "error", message: "cross-origin request refused" });
    });

    it("falls back to the status when the refusal has no body", async () => {
        expect.assertions(1);

        vi.stubGlobal("fetch", async () => new Response("", { status: 502 }));

        await expect(applyEdit(EDIT)).resolves.toStrictEqual({ kind: "error", message: "schema edit failed (502)" });
    });

    it("still reads a JSON error body", async () => {
        expect.assertions(1);

        vi.stubGlobal("fetch", async () => Response.json({ error: "bad table" }, { status: 400 }));

        await expect(applyEdit(EDIT)).resolves.toStrictEqual({ kind: "error", message: "bad table" });
    });
});
