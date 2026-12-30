import { defineSchema, defineTable } from "@lunora/server";
import { v } from "@lunora/values";
import { describe, expect, it } from "vitest";

import type { AdvisorQueryCallerCheck } from "../src";
import { ALL_LINTS, callerCheckInQuery, fromServerSchema } from "../src";

const schema = fromServerSchema(defineSchema({ messages: defineTable({ body: v.string() }) }));

const run = (queryCallerChecks?: AdvisorQueryCallerCheck[]) => callerCheckInQuery.run({ queryCallerChecks, schema });

describe("caller_check_in_query", () => {
    it("finds nothing without evidence", () => {
        expect.assertions(1);

        expect(run()).toStrictEqual([]);
    });

    it("suggests a guard, naming the query and its check", () => {
        expect.assertions(3);

        const [finding, ...rest] = run([{ check: "await requireMember(ctx, channelId)", exportName: "list", file: "messages", line: 12 }]);

        expect(rest).toStrictEqual([]);
        expect(finding).toMatchObject({ cacheKey: "caller_check_in_query:messages:list", level: "INFO", name: "caller_check_in_query" });
        expect(finding?.detail).toBe(
            "`list` (messages:12) checks its caller with `await requireMember(ctx, channelId)` and then reads the same rows for everyone who passes, so each write runs it again for every subscriber. Move the check to `.guard()` to run it once.",
        );
    });

    it("is part of the default set", () => {
        expect.assertions(1);

        expect(ALL_LINTS).toContain(callerCheckInQuery);
    });
});
