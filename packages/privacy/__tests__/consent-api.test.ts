import { getSubjectOutputSchema, postSubjectOutputSchema, statusOutputSchema } from "@c15t/schema";
import { describe, expect, it } from "vitest";

import { createConsentApi } from "../src/consent";
import memoryConsentStore from "./consent-store";
import { bannerExchanges, captured, expectContract, readWire, required } from "./consent-wire";

const iabExchange = captured.exchanges.find((exchange) => exchange.body.model === "iab");

// Later than every captured decision (2026-11-30 09:47 UTC), so the server clock is not behind the client's.
const NOW = 1_796_040_000_000;

const setup = () => {
    const memory = memoryConsentStore();
    const api = createConsentApi({ now: () => NOW, store: memory.store });

    return { api, ...memory };
};

const postJson = (body: unknown, path = "/c15t/subjects"): Request =>
    new Request(`https://docs.example${path}`, { body: JSON.stringify(body), headers: { "content-type": "application/json" }, method: "POST" });

const get = (path: string, headers: Record<string, string> = {}): Request => new Request(`https://docs.example${path}`, { headers });

describe("post /c15t/subjects against the captured client requests", () => {
    it.each(bannerExchanges.map((exchange) => [`${String(exchange.index)} ${exchange.scenario}`, exchange] as const))(
        "answers %s with a contract-valid body",
        async (_name, exchange) => {
            const { api } = setup();

            const response = await api(postJson(exchange.body));
            const body = await readWire(response);

            expect(response.status).toBe(200);

            expectContract(postSubjectOutputSchema, body);

            expect(body).toMatchObject({ domain: exchange.body.domain, ok: true, subjectId: exchange.body.subjectId, type: "cookie_banner" });
        },
    );

    it("answers with the same appliedPreferences as the client sent for an accept-all", async () => {
        const { api } = setup();

        const body = await readWire(await api(postJson(required(bannerExchanges[0]).body)));

        expect(body.appliedPreferences).toStrictEqual(required(bannerExchanges[0]).body.preferences);
    });

    it("stores one record per captured decision", async () => {
        const { api, records } = setup();

        for (const exchange of bannerExchanges) {
            // Each POST must land before the next, so the store sees the decisions in the captured order.
            // eslint-disable-next-line no-await-in-loop -- sequential by design, see the comment above
            await api(postJson(exchange.body));
        }

        expect(records.size).toBe(bannerExchanges.length);
        expect(required([...records.values()][0])).toMatchObject({ policyId: "europe_opt_in", type: "cookie_banner" });
    });

    it("returns the same consent id on a retry and writes no second record", async () => {
        const { api, operations, records } = setup();
        const exchange = required(bannerExchanges[0]);

        const first = await readWire(await api(postJson(exchange.body)));
        operations.length = 0;
        const retry = await readWire(await api(postJson(exchange.body)));

        expect(retry.consentId).toBe(first.consentId);
        expect(operations.filter((operation) => operation.startsWith("insert"))).toStrictEqual([]);
        expect(records.size).toBe(1);
    });

    it("keeps the first grant when the same subject withdraws later", async () => {
        const { api, records } = setup();
        const pair = bannerExchanges.filter((exchange) => exchange.scenario === "returning-withdraw-reject-all");
        const grant = required(pair[0]);
        const withdrawal = required(pair[1]);

        expect(grant.body.subjectId).toBe(withdrawal.body.subjectId);

        const granted = await readWire(await api(postJson(grant.body)));
        const withdrawn = await readWire(await api(postJson(withdrawal.body)));

        expect(withdrawn.consentId).not.toBe(granted.consentId);
        expect(records.size).toBe(2);
        expect(records.get(String(granted.consentId))?.preferences).toStrictEqual(grant.body.preferences);
    });

    it("refuses the IAB shape, which v1 does not serve", async () => {
        const { api, records } = setup();

        const response = await api(postJson(required(iabExchange).body));

        expect(response.status).toBe(400);
        expect(records.size).toBe(0);
    });
});

describe("post /c15t/subjects validation", () => {
    it("names the field when a required one is missing, and stores nothing", async () => {
        const { api, records } = setup();
        const withoutPreferences = Object.fromEntries(Object.entries(required(bannerExchanges[0]).body).filter(([key]) => key !== "preferences"));

        const response = await api(postJson(withoutPreferences));
        const body = await readWire(response);

        expect(response.status).toBe(400);
        expect(body).toMatchObject({ cause: { code: "INPUT_VALIDATION_FAILED" } });
        expect(Object.keys(body.fieldErrors as Record<string, unknown>)).toContain("preferences");
        expect(records.size).toBe(0);
    });

    it("refuses a body that is not JSON", async () => {
        const { api, records } = setup();

        const response = await api(new Request("https://docs.example/c15t/subjects", { body: "{not json", method: "POST" }));

        expect(response.status).toBe(400);
        await expect(readWire(response)).resolves.toMatchObject({ cause: { code: "INVALID_JSON" } });
        expect(records.size).toBe(0);
    });

    it("refuses a givenAt more than ten minutes ahead of the server clock, and stores nothing", async () => {
        const { api, records } = setup();
        const ahead = { ...required(bannerExchanges[0]).body, givenAt: NOW + 11 * 60_000 };

        const response = await api(postJson(ahead));

        expect(response.status).toBe(400);
        await expect(readWire(response)).resolves.toMatchObject({ cause: { code: "INPUT_VALIDATION_FAILED" } });
        expect(records.size).toBe(0);
    });

    it("accepts a givenAt nine minutes ahead of the server clock", async () => {
        const { api } = setup();

        const response = await api(postJson({ ...required(bannerExchanges[0]).body, givenAt: NOW + 9 * 60_000 }));

        expect(response.status).toBe(200);
    });
});

describe("get /c15t/subjects/:id", () => {
    it("returns the subject's decisions, contract-valid, after a post", async () => {
        const { api } = setup();
        const exchange = required(bannerExchanges[0]);
        await api(postJson(exchange.body));

        const response = await api(get(`/c15t/subjects/${exchange.body.subjectId}`));
        const body = await readWire(response);
        const consents = body.consents as { isLatestPolicy: boolean }[];

        expect(response.status).toBe(200);

        expectContract(getSubjectOutputSchema, body);

        expect(body).toMatchObject({ isValid: true, subject: { id: exchange.body.subjectId } });
        expect(consents).toHaveLength(1);
        expect(required(consents[0]).isLatestPolicy).toBe(true);
    });

    it("is valid for a requested type with a decision under a pack being served", async () => {
        const { api } = setup();
        const exchange = required(bannerExchanges[0]);
        await api(postJson(exchange.body));

        const body = await readWire(await api(get(`/c15t/subjects/${exchange.body.subjectId}?type=cookie_banner`)));

        expect(body).toMatchObject({ isValid: true, consents: [{ type: "cookie_banner" }] });
    });

    it("is not valid for a requested type with no decision, and lists only the requested types", async () => {
        const { api } = setup();
        const exchange = required(bannerExchanges[0]);
        await api(postJson(exchange.body));

        const body = await readWire(await api(get(`/c15t/subjects/${exchange.body.subjectId}?type=marketing_survey`)));

        expect(body).toMatchObject({ isValid: false, consents: [] });
    });

    it("is not valid for a requested type whose decision is under a pack no longer served", async () => {
        const { api } = setup();
        const exchange = required(bannerExchanges[0]);
        await api(postJson({ ...exchange.body, policyId: "retired_pack" }));

        const body = await readWire(await api(get(`/c15t/subjects/${exchange.body.subjectId}?type=cookie_banner`)));

        expect(body).toMatchObject({ isValid: false, consents: [{ isLatestPolicy: false }] });
    });

    it("answers 404 for a subject that was never stored", async () => {
        const { api } = setup();

        const response = await api(get("/c15t/subjects/sub_2jv6z8n4q9"));

        expect(response.status).toBe(404);
        await expect(readWire(response)).resolves.toMatchObject({ cause: { code: "SUBJECT_NOT_FOUND" } });
    });

    it("refuses an id that is not a subject id", async () => {
        const { api } = setup();

        const response = await api(get("/c15t/subjects/not-a-subject"));

        expect(response.status).toBe(400);
    });
});

describe("get /c15t/status", () => {
    it("returns a contract-valid body with the caller's country from the edge header", async () => {
        const { api } = setup();

        const response = await api(get("/c15t/status", { "accept-language": "de-DE", "cf-ipcountry": "DE", "user-agent": "test-agent" }));
        const body = await readWire(response);

        expect(response.status).toBe(200);

        expectContract(statusOutputSchema, body);

        expect(body).toMatchObject({ client: { acceptLanguage: "de-DE", region: { countryCode: "DE" }, userAgent: "test-agent" }, version: "3.3.0" });
    });

    it("leaves the IP address out of the status body, as plan 695 D10 requires", async () => {
        const { api } = setup();

        const body = await readWire(await api(get("/c15t/status", { "x-forwarded-for": "203.0.113.7" })));

        expect(JSON.stringify(body)).not.toContain("203.0.113.7");
    });
});

describe("routing", () => {
    it("answers 404 for a path outside the base path", async () => {
        const { api } = setup();

        const response = await api(get("/privacy/files"));

        expect(response.status).toBe(404);
    });

    it("answers 404 for an unknown route under the base path", async () => {
        const { api } = setup();

        const response = await api(get("/c15t/nothing-here"));

        expect(response.status).toBe(404);
    });

    it("serves the same routes under a base path the app chooses", async () => {
        const memory = memoryConsentStore();
        const api = createConsentApi({ basePath: "/api/consent", now: () => NOW, store: memory.store });

        const response = await api(postJson(required(bannerExchanges[0]).body, "/api/consent/subjects"));

        expect(response.status).toBe(200);
    });
});
