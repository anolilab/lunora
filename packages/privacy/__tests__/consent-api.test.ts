import { getSubjectOutputSchema, postSubjectOutputSchema, statusOutputSchema } from "@c15t/schema";
import { recommendedPolicyRules } from "@c15t/schema/types";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ConsentRecord } from "../src/consent";
import { createConsentApi } from "../src/consent";
import memoryConsentStore from "./consent-store";
import { bannerExchanges, captured, expectContract, fingerprintFor, readWire, required, without } from "./consent-wire";

const iabExchange = captured.exchanges.find((exchange) => exchange.body.model === "iab");

// After every captured decision, so the refusal of a clock ahead of the client's does not reject them.
const NOW = 1_796_040_000_000;

const PROOF_COOKIE_SHAPE = /^c15t_proof=sub_[^;.]+\.[0-9a-f]{64}; Path=\/c15t; HttpOnly; Secure; SameSite=Lax; Max-Age=\d+$/u;
const DIGEST_SHAPE = /^[0-9a-f]{32}$/u;

/** A clock that moves on each reading, so decisions recorded in order are received in order. */
const setup = () => {
    const memory = memoryConsentStore();
    let tick = 0;
    const api = createConsentApi({
        now: () => {
            tick += 1;

            return NOW + tick;
        },
        store: memory.store,
    });

    return { api, ...memory };
};

/** Moves the stored decisions that match under a pack the API no longer serves, as a retired pack leaves them. */
const retireWhere = (records: Map<string, ConsentRecord>, matches: (record: ConsentRecord) => boolean): void => {
    for (const [consentId, record] of records) {
        if (matches(record)) {
            records.set(consentId, { ...record, policyId: "retired_pack" });
        }
    }
};

const postJson = (body: unknown, path = "/c15t/subjects"): Request =>
    new Request(`https://docs.example${path}`, { body: JSON.stringify(body), headers: { "content-type": "application/json" }, method: "POST" });

const get = (path: string, headers: Record<string, string> = {}): Request => new Request(`https://docs.example${path}`, { headers });

/** A decision under the California opt-out pack, as a client holding that pack's `/init` body sends it. It has no receipts: an opt-out visitor sees no banner. */
const usOptOutBody = async (): Promise<Record<string, unknown>> => {
    return {
        ...without(required(bannerExchanges[0]).body, "choice"),
        fingerprint: await fingerprintFor("US", "CA"),
        model: "opt-out",
        policyId: "us_privacy_states_opt_out",
    };
};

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
        const { api, audits, records } = setup();
        const exchange = required(bannerExchanges[0]);

        const first = await readWire(await api(postJson(exchange.body)));
        const retry = await readWire(await api(postJson(exchange.body)));

        expect(retry.consentId).toBe(first.consentId);
        expect(records.size).toBe(1);
        expect(audits).toHaveLength(1);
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
    afterEach(() => {
        vi.unstubAllGlobals();
    });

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

    it("sets an HttpOnly proof cookie scoped to the route prefix when it creates the subject", async () => {
        const { api } = setup();

        const response = await api(postJson(required(bannerExchanges[0]).body));

        expect(response.headers.get("set-cookie")).toMatch(PROOF_COOKIE_SHAPE);
    });

    it("sets no proof cookie on a retry, and stores only a digest of the secret", async () => {
        const { api, subjects } = setup();
        const exchange = required(bannerExchanges[0]);
        const first = await api(postJson(exchange.body));
        const retry = await api(postJson(exchange.body));
        const secret = (first.headers.get("set-cookie") ?? "").split("; ")[0]?.split(".")[1] ?? "";

        expect(retry.headers.get("set-cookie")).toBeNull();
        expect(subjects.get(exchange.body.subjectId)?.secretHash).toMatch(DIGEST_SHAPE);
        expect(subjects.get(exchange.body.subjectId)?.secretHash).not.toBe(secret);
    });

    it("keeps the client address, user agent and language when the pack's proof config asks for them", async () => {
        vi.stubGlobal("navigator", { userAgent: "Cloudflare-Workers" });

        const { api, records } = setup();

        await api(
            new Request("https://docs.example/c15t/subjects", {
                body: JSON.stringify(required(bannerExchanges[0]).body),
                headers: { "cf-connecting-ip": "203.0.113.7", "cf-ipcountry": "DE", "content-type": "application/json", "user-agent": "test-agent" },
                method: "POST",
            }),
        );

        expect([...records.values()]).toMatchObject([{ ipAddress: "203.0.113.7", language: "en", userAgent: "test-agent" }]);
    });

    it("does not store a cf-connecting-ip header off the Cloudflare edge, where a caller can write it", async () => {
        const { api, records } = setup();

        await api(
            new Request("https://docs.example/c15t/subjects", {
                body: JSON.stringify(required(bannerExchanges[0]).body),
                headers: { "cf-connecting-ip": "203.0.113.9", "content-type": "application/json", "user-agent": "test-agent" },
                method: "POST",
            }),
        );

        expect([...records.values()]).toMatchObject([{ userAgent: "test-agent" }]);
        expect([...records.values()][0]?.ipAddress).toBeUndefined();
    });

    it("drops the client address, user agent and language when the pack's proof config does not keep them", async () => {
        const rules = recommendedPolicyRules().map((rule) => {
            return { ...rule, proof: { storeIp: false, storeLanguage: false, storeUserAgent: false } };
        });
        const memory = memoryConsentStore();
        const api = createConsentApi({ now: () => NOW, policyRules: rules, store: memory.store });

        await api(
            new Request("https://docs.example/c15t/subjects", {
                body: JSON.stringify(required(bannerExchanges[0]).body),
                headers: { "cf-connecting-ip": "203.0.113.7", "cf-ipcountry": "DE", "content-type": "application/json", "user-agent": "test-agent" },
                method: "POST",
            }),
        );
        const [stored] = [...memory.records.values()];

        expect(stored?.ipAddress).toBeUndefined();
        expect(stored?.language).toBeUndefined();
        expect(stored?.userAgent).toBeUndefined();
    });

    it("refuses a body over the size cap before it is parsed, and stores nothing", async () => {
        const { api, records } = setup();

        const response = await api(postJson({ ...required(bannerExchanges[0]).body, metadata: { note: "x".repeat(70_000) } }));

        expect(response.status).toBe(413);
        await expect(readWire(response)).resolves.toMatchObject({ cause: { code: "PAYLOAD_TOO_LARGE" } });
        expect(records.size).toBe(0);
    });

    it("stops reading a chunked body at the size cap instead of buffering it", async () => {
        const { api, records } = setup();
        const chunk = new Uint8Array(16 * 1024);
        let pulled = 0;
        const body = new ReadableStream<Uint8Array>({
            pull: (controller) => {
                pulled += 1;
                controller.enqueue(chunk);

                if (pulled === 1000) {
                    controller.close();
                }
            },
        });

        // A chunked upload declares no `content-length`, so only the reader can stop it.
        const response = await api(
            new Request("https://docs.example/c15t/subjects", {
                body,
                duplex: "half",
                headers: { "content-type": "application/json" },
                method: "POST",
            } as RequestInit),
        );

        expect(response.status).toBe(413);
        expect(pulled).toBeLessThan(20);
        expect(records.size).toBe(0);
    });

    it("refuses a subject ID too short to be unguessable, and stores nothing", async () => {
        const { api, records } = setup();

        const response = await api(postJson({ ...required(bannerExchanges[0]).body, subjectId: "sub_2jv6z8n4q9" }));

        expect(response.status).toBe(400);
        await expect(readWire(response)).resolves.toMatchObject({ cause: { code: "INPUT_VALIDATION_FAILED" } });
        expect(records.size).toBe(0);
    });

    it("accepts the shortest subject ID the floor allows", async () => {
        const { api } = setup();

        const response = await api(postJson({ ...required(bannerExchanges[0]).body, subjectId: `sub_${"2".repeat(17)}` }));

        expect(response.status).toBe(200);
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

    it("refuses a named policy that does not apply to the request's location, and stores nothing", async () => {
        const { api, records } = setup();

        const response = await api(postJson({ ...required(bannerExchanges[0]).body, policyId: "us_privacy_states_opt_out" }));

        expect(response.status).toBe(422);
        await expect(readWire(response)).resolves.toMatchObject({ cause: { code: "STALE_POLICY", reason: "decision-mismatch" } });
        expect(records.size).toBe(0);
    });

    it("records a US opt-out decision under the opt-out pack its location gets", async () => {
        const { api, records } = setup();
        const body = await usOptOutBody();

        const response = await api(
            new Request("https://docs.example/c15t/subjects", {
                body: JSON.stringify(body),
                headers: { "cf-ipcountry": "US", "cf-region-code": "CA", "content-type": "application/json" },
                method: "POST",
            }),
        );

        expect(response.status).toBe(200);
        expect([...records.values()]).toMatchObject([{ policyId: "us_privacy_states_opt_out" }]);
    });

    it("stores the categories a California pack denies under GPC as refused, whatever the client sent", async () => {
        const { api, records } = setup();
        const body = { ...(await usOptOutBody()), gpc: true, preferences: { marketing: true, measurement: true, necessary: true } };

        const response = await api(
            new Request("https://docs.example/c15t/subjects", {
                body: JSON.stringify(body),
                headers: { "cf-ipcountry": "US", "cf-region-code": "CA", "content-type": "application/json" },
                method: "POST",
            }),
        );
        const stored = [...records.values()];

        expect(response.status).toBe(200);
        expect(stored).toMatchObject([{ preferences: { marketing: false, measurement: false, necessary: true } }]);
        await expect(readWire(response)).resolves.toMatchObject({ appliedPreferences: { marketing: false, measurement: false, necessary: true } });
    });

    it("keeps the categories the client grants when GPC is not set", async () => {
        const { api, records } = setup();
        const body = { ...required(bannerExchanges[0]).body, preferences: { marketing: true, measurement: true, necessary: true } };

        await api(postJson(body));

        expect([...records.values()]).toMatchObject([{ preferences: { marketing: true, measurement: true, necessary: true } }]);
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
        const { api, records } = setup();
        const exchange = required(bannerExchanges[0]);
        await api(postJson(exchange.body));
        retireWhere(records, () => true);

        const body = await readWire(await api(get(`/c15t/subjects/${exchange.body.subjectId}?type=cookie_banner`)));

        expect(body).toMatchObject({ isValid: false, consents: [{ isLatestPolicy: false }] });
    });

    it("is not valid when the newest decision is under a pack no longer served, though an older one is served", async () => {
        const { api, records } = setup();
        const [grant, withdrawal] = bannerExchanges.filter((exchange) => exchange.scenario === "returning-withdraw-reject-all");
        const { subjectId } = required(grant).body;
        await api(postJson(required(grant).body));
        await api(postJson(required(withdrawal).body));
        const newestRecordedAt = Math.max(...[...records.values()].map((record) => record.recordedAt));

        retireWhere(records, (record) => record.recordedAt === newestRecordedAt);

        const body = await readWire(await api(get(`/c15t/subjects/${subjectId}?type=cookie_banner`)));

        expect(body).toMatchObject({ isValid: false });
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

    it("serves the routes under a base path with a trailing slash as under the path without one", async () => {
        const memory = memoryConsentStore();
        const api = createConsentApi({ basePath: "/api/consent/", now: () => NOW, store: memory.store });

        const response = await api(postJson(required(bannerExchanges[0]).body, "/api/consent/subjects"));

        expect(response.status).toBe(200);
    });

    it("serves the same routes under a base path the app chooses", async () => {
        const memory = memoryConsentStore();
        const api = createConsentApi({ basePath: "/api/consent", now: () => NOW, store: memory.store });

        const response = await api(postJson(required(bannerExchanges[0]).body, "/api/consent/subjects"));

        expect(response.status).toBe(200);
    });
});
