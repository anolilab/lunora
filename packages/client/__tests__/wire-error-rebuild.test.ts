import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { buildStreamError, parseErrorFrame } from "../src/wire-errors";

describe("rebuilding an error from a server frame", () => {
    let warn: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    });

    afterEach(() => {
        warn.mockRestore();
    });

    it("keeps a custom code without warning that it lacks a status", () => {
        expect.assertions(3);

        const error = buildStreamError(parseErrorFrame({ error: { code: "REBUILT_CUSTOM_CODE", message: "over the limit" }, type: "error" })) as Error & {
            code?: string;
            status?: number;
        };

        expect(error.code).toBe("REBUILT_CUSTOM_CODE");
        expect(error.status).toBe(500);
        expect(warn).not.toHaveBeenCalled();
    });

    it("still takes the catalogue status for a catalogue code", () => {
        expect.assertions(1);

        const error = buildStreamError(parseErrorFrame({ error: { code: "NOT_FOUND", message: "gone" }, type: "error" })) as Error & { status?: number };

        expect(error.status).toBe(404);
    });
});
