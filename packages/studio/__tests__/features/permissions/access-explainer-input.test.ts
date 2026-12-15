import { describe, expect, it } from "vitest";

import type { ExplainDraft } from "../../../src/features/permissions/access-explainer-input";
import { prepareExplain, verdictVariant } from "../../../src/features/permissions/access-explainer-input";

/** Interpolates like the studio's `t`, without the Lingui catalog. */
const t = ((id: string, values?: Record<string, unknown>) => id.replaceAll(/\{(\w+)\}/gu, (_, key: string) => String(values?.[key]))) as Parameters<
    typeof prepareExplain
>[1];

const draft = (overrides: Partial<ExplainDraft> = {}): ExplainDraft => {
    return { claimsText: "", functionPath: " docs:list ", nextRowText: "", operation: "read", rowText: "", table: " docs ", userId: "", ...overrides };
};

describe(prepareExplain, () => {
    it("sends the trimmed procedure and table, the user id as typed, and only the fields that were filled in", () => {
        expect.assertions(2);

        expect(prepareExplain(draft(), t)).toStrictEqual({ args: { functionPath: "docs:list", operation: "read", table: "docs" } });
        expect(
            prepareExplain(draft({ claimsText: '{"roles":["admin"]}', nextRowText: '{"a":2}', operation: "update", rowText: '{"a":1}', userId: " ada " }), t),
        ).toStrictEqual({
            args: {
                functionPath: "docs:list",
                identity: { roles: ["admin"] },
                nextRow: { a: 2 },
                operation: "update",
                row: { a: 1 },
                table: "docs",
                userId: " ada ",
            },
        });
    });

    it("decodes wire-tagged values, so a bigint column can be given", () => {
        expect.assertions(1);

        expect(prepareExplain(draft({ rowText: '{"n":["$lunora.wire$","bigint","9007199254740993"]}' }), t)).toStrictEqual({
            args: { functionPath: "docs:list", operation: "read", row: { n: 9_007_199_254_740_993n }, table: "docs" },
        });
    });

    it("refuses every field that is not a JSON object, and ignores the next row outside an update", () => {
        expect.assertions(2);

        expect(prepareExplain(draft({ claimsText: "[1]", nextRowText: "nope", rowText: "{" }), t)).toStrictEqual({
            fields: ["claims", "row"],
            message: "Not a JSON object: Identity claims, Row. Each must be a JSON object or left empty.",
        });
        expect(prepareExplain(draft({ nextRowText: "nope", operation: "update", rowText: '{"a":1}' }), t)).toMatchObject({ fields: ["next-row"] });
    });

    it("refuses claims without a user id, a write without its row, and an update without the row after it", () => {
        expect.assertions(3);

        expect(prepareExplain(draft({ claimsText: "{}", userId: "" }), t)).toMatchObject({ fields: ["user"] });
        expect(prepareExplain(draft({ operation: "delete" }), t)).toMatchObject({ fields: ["row"] });
        expect(prepareExplain(draft({ operation: "update", rowText: "{}" }), t)).toMatchObject({ fields: ["next-row"] });
    });
});

describe(verdictVariant, () => {
    it("marks a denial destructive, an allow secondary and anything else outlined", () => {
        expect.assertions(3);

        expect(verdictVariant("deny")).toBe("destructive");
        expect(verdictVariant("allow")).toBe("secondary");
        expect(verdictVariant("filter")).toBe("outline");
    });
});
