/**
 * The consent API on workerd: a captured cookie-banner request goes through the Fetch handler, the WebCrypto digest
 * that makes the ids, and the schema check. The node suite runs the same code, so a runtime difference shows here.
 */
import { postSubjectOutputSchema } from "@c15t/schema";
import { safeParse } from "valibot";
import { describe, expect, it } from "vitest";

import { createConsentApi } from "../../src/consent";
import memoryConsentStore from "../consent-store";
import captured from "../fixtures/c15t-3.3.0-subjects.json";

const CONSENT_ID_SHAPE = /^cns_[0-9a-f]{32}$/u;

/** The first captured row. A missing row is a broken fixture, so the test fails at the source. */
const firstExchange = (): (typeof captured.exchanges)[number] => {
    const [exchange] = captured.exchanges;

    if (exchange === undefined) {
        throw new Error("the captured fixture has no rows");
    }

    return exchange;
};

describe("the consent api on workerd", () => {
    it("answers a captured cookie-banner post with a contract-valid body, and stores it once", async () => {
        expect.assertions(4);

        const exchange = firstExchange();

        const { records, store } = memoryConsentStore();
        const api = createConsentApi({ latestPolicyId: "europe_opt_in", now: () => 1_796_000_000_000, store });

        const response = await api(
            new Request("https://docs.example/c15t/subjects", {
                body: JSON.stringify(exchange.body),
                headers: { "content-type": "application/json" },
                method: "POST",
            }),
        );
        const body = (await response.json()) as Record<string, unknown>;

        expect(response.status).toBe(200);
        expect(safeParse(postSubjectOutputSchema, { ...body, givenAt: new Date(String(body.givenAt)) }).success).toBe(true);
        expect(String(body.consentId)).toMatch(CONSENT_ID_SHAPE);
        expect(records.size).toBe(1);
    });
});
