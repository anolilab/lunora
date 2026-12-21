import { describe, expect, it } from "vitest";

import { foldIdentifier } from "../../../shared/sql-identifier";

describe(foldIdentifier, () => {
    it("folds ASCII letters and nothing else, as SQLite compares identifiers", () => {
        expect.assertions(4);

        expect(foldIdentifier("Notes_By_Text")).toBe("notes_by_text");
        expect(foldIdentifier("already_lower_1")).toBe("already_lower_1");
        // `toLowerCase()` would fold these, and SQLite keeps `Ä` and `ä` distinct.
        expect(foldIdentifier("ÄPFEL")).toBe("Äpfel");
        expect(foldIdentifier("İSTANBUL")).toBe("İstanbul");
    });
});
