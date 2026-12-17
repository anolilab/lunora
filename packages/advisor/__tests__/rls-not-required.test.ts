import { defineSchema, defineTable } from "@lunora/server";
import { v } from "@lunora/values";
import { describe, expect, it } from "vitest";

import type { AdvisorRlsProcedure } from "../src";
import { fromServerSchema } from "../src";
import rlsNotRequired from "../src/lints/static/rls-not-required";

const tables = {
    documents: defineTable({ ownerId: v.string(), title: v.string() }),
    emojis: defineTable({ glyph: v.string() }).public(),
    messages: defineTable({ content: v.string() }),
};

const proc = (overrides: Partial<AdvisorRlsProcedure> = {}): AdvisorRlsProcedure => {
    return {
        exportName: "listDocuments",
        file: "documents",
        rlsTables: [],
        tablesRead: ["documents"],
        tablesWritten: [],
        usesRls: false,
        visibility: "public",
        ...overrides,
    };
};

const run = (rlsProcedures: AdvisorRlsProcedure[] | undefined, required = false) =>
    rlsNotRequired.run({ rlsProcedures, schema: fromServerSchema(required ? defineSchema(tables).rls("required") : defineSchema(tables)) });

describe("rls_not_required", () => {
    it("names, once, every table public procedures reach without rls() on a schema that does not require it", () => {
        expect.assertions(2);

        const findings = run([
            proc(),
            proc({ exportName: "send", file: "messages", tablesRead: [], tablesWritten: ["messages"] }),
            proc({ exportName: "edit" }),
        ]);

        expect(findings).toHaveLength(1);
        expect(findings[0]).toMatchObject({
            cacheKey: "rls_not_required",
            level: "WARN",
            metadata: {
                procedures: { documents: ["documents:edit", "documents:listDocuments"], messages: ["messages:send"] },
                tables: ["documents", "messages"],
            },
            name: "rls_not_required",
        });
    });

    it("does not count a procedure whose imported builder it cannot read as unguarded, beside one it can", () => {
        expect.assertions(1);

        const findings = run([proc({ exportName: "setRole", rlsUnresolved: true }), proc({ exportName: "send", file: "messages", tablesRead: ["messages"] })]);

        expect(findings[0]?.metadata).toStrictEqual({ procedures: { messages: ["messages:send"] }, tables: ["messages"] });
    });

    it('is silent once the schema is .rls("required")', () => {
        expect.assertions(1);

        expect(run([proc()], true)).toStrictEqual([]);
    });

    it("ignores procedures that use rls(), internal procedures and .public() tables", () => {
        expect.assertions(1);

        expect(run([proc({ usesRls: true }), proc({ visibility: "internal" }), proc({ tablesRead: ["emojis"] })])).toStrictEqual([]);
    });

    it("does not offer internal procedures as a way around the mode, which refuses them too", () => {
        expect.assertions(2);

        expect(rlsNotRequired.remediation).not.toMatch(/move privileged work/u);
        expect(rlsNotRequired.remediation).toContain("refuses internal procedures, crons and actions too");
    });

    it("finds nothing without the codegen feeder's procedure evidence", () => {
        expect.assertions(1);

        expect(run(undefined)).toStrictEqual([]);
    });
});
