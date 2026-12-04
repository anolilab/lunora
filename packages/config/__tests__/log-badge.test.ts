import type { CodegenResult } from "@lunora/codegen";
import { describe, expect, it } from "vitest";

import { blockingFindingsMessage, reportCodegenFindings } from "../src/log-badge";

const errorAdvisory = (name: string): CodegenResult["advisories"][number] => {
    return {
        cacheKey: name,
        categories: ["SCHEMA"],
        description: "d",
        detail: "the problem",
        facing: "INTERNAL",
        level: "ERROR",
        metadata: {},
        name,
        remediation: "r",
        title: "t",
    };
};

describe("blockingFindingsMessage", () => {
    it("blocks on an ERROR advisory by default", () => {
        expect.assertions(1);

        expect(blockingFindingsMessage({ advisories: [errorAdvisory("unindexed_scan")], platformDiagnostics: [] })).toContain("unindexed_scan");
    });

    it("does not block on an ERROR advisory when the strict gate is opted out", () => {
        expect.assertions(1);

        expect(
            blockingFindingsMessage({ advisories: [errorAdvisory("unindexed_scan")], platformDiagnostics: [] }, { strictAdvisories: false }),
        ).toBeUndefined();
    });
});

describe("reportCodegenFindings", () => {
    it("counts findings accepted by an inline directive in one line instead of printing each", () => {
        expect.assertions(4);

        const errors: string[] = [];
        const warnings: string[] = [];
        const reason = { file: "lunora/a.ts", line: 1, reason: "single-tenant demo" };
        const accepted = [
            { ...errorAdvisory("accepted_rule"), suppressed: reason },
            { ...errorAdvisory("other_rule"), level: "WARN" as const, suppressed: reason },
        ];

        reportCodegenFindings(
            { advisories: [...accepted, errorAdvisory("open_rule")], platformDiagnostics: [] },
            { error: (message) => errors.push(message), warn: (message) => warnings.push(message) },
        );

        expect(errors).toHaveLength(1);
        expect(errors[0]).toContain("open_rule");
        expect(warnings).toHaveLength(1);
        expect(warnings[0]).toContain("2 advisory findings suppressed by lunora-advisor-exempt");
    });
});
