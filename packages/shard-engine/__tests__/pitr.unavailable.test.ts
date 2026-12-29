import { isLunoraError } from "@lunora/errors";
import { describe, expect, it } from "vitest";

import { armRestore, readBookmark } from "../src/pitr";

describe("pitr — unavailable runtime", () => {
    it.each([
        ["readBookmark", () => readBookmark({})],
        ["armRestore", () => armRestore({}, { bookmark: "b" })],
    ])("%s rejects with a branded 409 PITR_UNAVAILABLE", async (_name, call) => {
        expect.assertions(3);

        const error = await call().catch((error_: unknown) => error_);

        expect(isLunoraError(error)).toBe(true);
        expect((error as { code: string }).code).toBe("PITR_UNAVAILABLE");
        expect((error as { status: number }).status).toBe(409);
    });
});
