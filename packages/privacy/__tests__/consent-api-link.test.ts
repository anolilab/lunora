import { readFileSync } from "node:fs";

import { checkConsentOutputSchema, getSubjectOutputSchema, listSubjectsOutputSchema, patchSubjectOutputSchema } from "@c15t/schema";
import type { GenericSchema } from "valibot";
import { safeParse } from "valibot";
import { describe, expect, it } from "vitest";

import type { ConsentApiOptions } from "../src/consent";
import { createConsentApi } from "../src/consent";
import memoryConsentStore from "./consent-store";
import { defaultClaims, signIdentityToken } from "./identity-token";

interface CapturedExchange {
    readonly body: Record<string, unknown> & { readonly domain: string; readonly subjectId: string };
    readonly scenario: string;
}

const captured = JSON.parse(readFileSync(new URL("fixtures/c15t-3.3.0-subjects.json", import.meta.url), "utf8")) as { exchanges: CapturedExchange[] };
const bannerExchanges = captured.exchanges.filter((exchange) => exchange.body.model !== "iab");

/** A fixture row the file names by position. A missing row is a broken fixture, so it fails here rather than later. */
const required = <T>(value: T | undefined): T => {
    if (value === undefined) {
        throw new Error("the captured fixture is missing a row");
    }

    return value;
};

const KEY = "k".repeat(32);
const OTHER_KEY = "o".repeat(32);
// eslint-disable-next-line no-secrets/no-secrets -- a test key or path, not a credential
const LIST_PATH = "/c15t/subjects?externalId=user_123";
// eslint-disable-next-line no-secrets/no-secrets -- a test key or path, not a credential
const CHECK_BANNER_PATH = "/c15t/consents/check?externalId=user_123&type=cookie_banner";
// eslint-disable-next-line no-secrets/no-secrets -- a test key or path, not a credential
const CHECK_POLICY_PATH = "/c15t/consents/check?externalId=user_123&type=privacy_policy";

const API_KEY = "server-side-api-key-0123456789";
const NOW = 1_796_000_000_000;
const LATEST_POLICY = "europe_opt_in";
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u;

const setup = (overrides: Partial<ConsentApiOptions> = {}) => {
    const memory = memoryConsentStore();
    const api = createConsentApi({
        apiKey: API_KEY,
        identitySigningKey: KEY,
        latestPolicyId: LATEST_POLICY,
        now: () => NOW,
        store: memory.store,
        ...overrides,
    });

    return { api, ...memory };
};

const send = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Request =>
    new Request(`https://docs.example${path}`, {
        body: body === undefined ? undefined : JSON.stringify(body),
        headers: { "content-type": "application/json", ...headers },
        method,
    });

const bearer = { authorization: `Bearer ${API_KEY}` };

const readWire = async (response: Response): Promise<Record<string, unknown>> =>
    JSON.parse(await response.text(), (_key, value: unknown) => (typeof value === "string" && ISO.test(value) ? new Date(value) : value)) as Record<
        string,
        unknown
    >;

const expectContract = (schema: GenericSchema, body: unknown): void => {
    const result = safeParse(schema, body);

    expect(result.issues ?? [], "contract issues").toStrictEqual([]);
    expect(result.success).toBe(true);
};

/** Stores the first banner decision, so the subject exists to link. */
const seedSubject = async (api: (request: Request) => Promise<Response>): Promise<string> => {
    const exchange = required(bannerExchanges[0]);
    await api(send("POST", "/c15t/subjects", exchange.body));

    return exchange.body.subjectId;
};

describe("patch /c15t/subjects/:id", () => {
    it("links the subject when the identity token verifies, and the link shows on the subject", async () => {
        const { api, audits, subjects } = setup();
        const subjectId = await seedSubject(api);
        const token = await signIdentityToken(defaultClaims("user_123", NOW), KEY);

        const response = await api(send("PATCH", `/c15t/subjects/${subjectId}`, { externalId: "user_123", identityToken: token }));
        const body = await readWire(response);
        const subject = await readWire(await api(send("GET", `/c15t/subjects/${subjectId}`)));

        expect(response.status).toBe(200);

        expectContract(patchSubjectOutputSchema, body);

        expect(body).toStrictEqual({ subject: { externalId: "user_123", id: subjectId, identityProvider: "capture-idp" } });
        expect(subject).toMatchObject({ subject: { externalId: "user_123", identityProvider: "capture-idp" } });

        expectContract(getSubjectOutputSchema, subject);

        expect(subjects.get(subjectId)).toMatchObject({ externalId: "user_123" });
        expect(audits.at(-1)).toStrictEqual({ action: "subject.linked", at: NOW, detail: "capture-idp", subjectId });
    });

    it("refuses a link with no token and no API key, and links nothing", async () => {
        const { api, subjects } = setup();
        const subjectId = await seedSubject(api);

        const response = await api(send("PATCH", `/c15t/subjects/${subjectId}`, { externalId: "user_123" }));

        expect(response.status).toBe(401);
        await expect(readWire(response)).resolves.toMatchObject({ cause: { code: "IDENTITY_TOKEN_REQUIRED" } });
        expect(subjects.get(subjectId)?.externalId).toBeUndefined();
    });

    it("refuses a forged token, and links nothing", async () => {
        const { api, subjects } = setup();
        const subjectId = await seedSubject(api);
        const forged = await signIdentityToken(defaultClaims("user_123", NOW), OTHER_KEY);

        const response = await api(send("PATCH", `/c15t/subjects/${subjectId}`, { externalId: "user_123", identityToken: forged }));

        expect(response.status).toBe(401);
        await expect(readWire(response)).resolves.toMatchObject({ cause: { code: "IDENTITY_TOKEN_INVALID" } });
        expect(subjects.get(subjectId)?.externalId).toBeUndefined();
    });

    it("refuses a valid token that names a different user", async () => {
        const { api } = setup();
        const subjectId = await seedSubject(api);
        const token = await signIdentityToken(defaultClaims("user_999", NOW), KEY);

        const response = await api(send("PATCH", `/c15t/subjects/${subjectId}`, { externalId: "user_123", identityToken: token }));

        expect(response.status).toBe(401);
    });

    it("links with the API key and no token", async () => {
        const { api } = setup();
        const subjectId = await seedSubject(api);

        const response = await api(send("PATCH", `/c15t/subjects/${subjectId}`, { externalId: "user_123", identityProvider: "auth0" }, bearer));

        expect(response.status).toBe(200);
        await expect(readWire(response)).resolves.toMatchObject({ subject: { identityProvider: "auth0" } });
    });

    it("refuses to re-link a subject to another user", async () => {
        const { api } = setup();
        const subjectId = await seedSubject(api);
        await api(send("PATCH", `/c15t/subjects/${subjectId}`, { externalId: "user_123" }, bearer));

        const response = await api(send("PATCH", `/c15t/subjects/${subjectId}`, { externalId: "user_999" }, bearer));

        expect(response.status).toBe(409);
        await expect(readWire(response)).resolves.toMatchObject({ cause: { code: "SUBJECT_ALREADY_LINKED" } });
    });

    it("answers 404 for a subject that was never stored", async () => {
        const { api } = setup();

        const response = await api(send("PATCH", "/c15t/subjects/sub_2jv6z8n4q9", { externalId: "user_123" }, bearer));

        expect(response.status).toBe(404);
    });

    it("links without a token when the app turns requireVerifiedLinks off", async () => {
        const { api } = setup({ requireVerifiedLinks: false });
        const subjectId = await seedSubject(api);

        const response = await api(send("PATCH", `/c15t/subjects/${subjectId}`, { externalId: "user_123" }));

        expect(response.status).toBe(200);
    });
});

describe("get /c15t/subjects?externalId=", () => {
    it("lists the subjects linked to the user, with each one's decisions", async () => {
        const { api } = setup();
        const subjectId = await seedSubject(api);
        await api(send("PATCH", `/c15t/subjects/${subjectId}`, { externalId: "user_123" }, bearer));

        const response = await api(send("GET", LIST_PATH, undefined, bearer));
        const body = await readWire(response);

        expect(response.status).toBe(200);

        expectContract(listSubjectsOutputSchema, body);

        expect(body.subjects).toHaveLength(1);
    });

    it("refuses without the API key", async () => {
        const { api } = setup();

        const response = await api(send("GET", LIST_PATH));

        expect(response.status).toBe(401);
    });

    it("needs externalId", async () => {
        const { api } = setup();

        const response = await api(send("GET", "/c15t/subjects", undefined, bearer));

        expect(response.status).toBe(400);
        await expect(readWire(response)).resolves.toMatchObject({ cause: { code: "EXTERNAL_ID_REQUIRED" } });
    });
});

describe("get /c15t/consents/check", () => {
    it("reports consent for a linked user after an accept-all", async () => {
        const { api } = setup();
        const subjectId = await seedSubject(api);
        await api(send("PATCH", `/c15t/subjects/${subjectId}`, { externalId: "user_123" }, bearer));

        const response = await api(send("GET", CHECK_BANNER_PATH, undefined, bearer));
        const body = await readWire(response);

        expect(response.status).toBe(200);

        expectContract(checkConsentOutputSchema, body);

        expect(body).toStrictEqual({ results: { cookie_banner: { hasConsent: true, isLatestPolicy: true } } });
    });

    it("reports no consent once the latest decision is a reject-all", async () => {
        const { api } = setup();
        const [grant, withdrawal] = bannerExchanges.filter((exchange) => exchange.scenario === "returning-withdraw-reject-all");
        const { subjectId } = required(grant).body;
        await api(send("POST", "/c15t/subjects", required(grant).body));
        await api(send("POST", "/c15t/subjects", required(withdrawal).body));
        await api(send("PATCH", `/c15t/subjects/${subjectId}`, { externalId: "user_123" }, bearer));

        const body = await readWire(await api(send("GET", CHECK_BANNER_PATH, undefined, bearer)));

        expect(body).toStrictEqual({ results: { cookie_banner: { hasConsent: false, isLatestPolicy: true } } });
    });

    it("reports no consent for a type the user never decided", async () => {
        const { api } = setup();
        const subjectId = await seedSubject(api);
        await api(send("PATCH", `/c15t/subjects/${subjectId}`, { externalId: "user_123" }, bearer));

        const body = await readWire(await api(send("GET", CHECK_POLICY_PATH, undefined, bearer)));

        expect(body).toStrictEqual({ results: { privacy_policy: { hasConsent: false, isLatestPolicy: false } } });
    });

    it("refuses without the API key", async () => {
        const { api } = setup();

        const response = await api(send("GET", CHECK_BANNER_PATH));

        expect(response.status).toBe(401);
    });

    it("needs type", async () => {
        const { api } = setup();

        const response = await api(send("GET", "/c15t/consents/check?externalId=user_123", undefined, bearer));

        expect(response.status).toBe(400);
        await expect(readWire(response)).resolves.toMatchObject({ cause: { code: "TYPE_REQUIRED" } });
    });
});
