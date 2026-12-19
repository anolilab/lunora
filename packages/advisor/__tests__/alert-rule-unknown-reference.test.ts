import { defineSchema, defineTable } from "@lunora/server";
import { v } from "@lunora/values";
import { describe, expect, it } from "vitest";

import type { AdvisorAlerts, LintContext } from "../src";
import { fromServerSchema } from "../src";
import alertRuleUnknownReference from "../src/lints/static/alert-rule-unknown-reference";

const schema = fromServerSchema(defineSchema({ posts: defineTable({ title: v.string() }) }));

const alerts = (parts: Partial<AdvisorAlerts>): AdvisorAlerts => {
    return { channels: ["ops"], file: "alerts", functionPaths: ["posts:list"], hasNotify: true, rules: [], ...parts };
};

const run = (value: AdvisorAlerts | undefined) => alertRuleUnknownReference.run({ alerts: value, schema } satisfies LintContext);

describe("alert_rule_unknown_reference", () => {
    it("finds nothing without declaration evidence", () => {
        expect.assertions(1);
        expect(run(undefined)).toHaveLength(0);
    });

    it("accepts a rule scoped to a registered function and listing a declared channel", () => {
        expect.assertions(1);
        expect(run(alerts({ rules: [{ channels: ["ops"], line: 4, name: "slow", path: "posts:list" }] }))).toHaveLength(0);
    });

    it("flags a path no function has, naming the rule and its line", () => {
        expect.assertions(2);

        const findings = run(alerts({ rules: [{ line: 7, name: "slow", path: "posts:lst" }] }));

        expect(findings).toHaveLength(1);
        expect(findings[0]).toMatchObject({
            cacheKey: "alert_rule_unknown_reference:slow:path",
            metadata: { file: "alerts", line: 7 },
            name: "alert_rule_unknown_reference",
        });
    });

    it("flags a channel the declaration does not have", () => {
        expect.assertions(2);

        const findings = run(alerts({ rules: [{ channels: ["pager"], line: 5, name: "errors" }] }));

        expect(findings).toHaveLength(1);
        expect(findings[0]?.detail).toContain('"pager"');
    });

    it("makes no channel claim when the channels are not a static literal", () => {
        expect.assertions(1);
        expect(run(alerts({ channels: undefined, hasNotify: false, rules: [{ channels: ["pager"], line: 5, name: "errors" }] }))).toHaveLength(0);
    });

    it("flags declared channels with no notify config", () => {
        expect.assertions(1);
        expect(run(alerts({ hasNotify: false }))).toHaveLength(1);
    });
});
