import { checkConsentOutputSchema, getSubjectOutputSchema, listSubjectsOutputSchema, patchSubjectOutputSchema } from "@c15t/schema";
import { describe, expect, it } from "vitest";

import type { ConsentApiOptions } from "../src/consent";
import { createConsentApi } from "../src/consent";
import memoryConsentStore from "./consent-store";
import { bannerExchanges, expectContract, readWire, required } from "./consent-wire";
import { defaultClaims, signIdentityToken } from "./identity-token";

const KEY = "k".repeat(32);
const OTHER_KEY = "o".repeat(32);
// eslint-disable-next-line no-secrets/no-secrets -- a test key or path, not a credential
const LIST_PATH = "/c15t/subjects?externalId=user_123";
// eslint-disable-next-line no-secrets/no-secrets -- a test key or path, not a credential
const CHECK_BANNER_PATH = "/c15t/consents/check?externalId=user_123&type=cookie_banner";
// eslint-disable-next-line no-secrets/no-secrets -- a test key or path, not a credential
const CHECK_POLICY_PATH = "/c15t/consents/check?externalId=user_123&type=privacy_policy";

const API_KEY = "server-side-api-key-0123456789";
// After every captured decision, so the refusal of a clock ahead of the client's does not reject them.
const NOW = 1_796_040_000_000;

/** A clock that moves on each reading, so decisions recorded in order are received in order. */
const ticking = (): (() => number) => {
    let tick = 0;

    return () => {
        tick += 1;

        return NOW + tick;
    };
};

const setup = (overrides: Partial<ConsentApiOptions> = {}) => {
    const memory = memoryConsentStore();
    const api = createConsentApi({
        apiKey: API_KEY,
        identitySigningKey: KEY,
        now: ticking(),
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

/** The proof cookie value each seeded subject was given, by subject ID. */
const proofs = new Map<string, string>();

/** Stores the first banner decision, so the subject exists to link, and keeps the proof cookie it was given. */
const seedSubject = async (api: (request: Request) => Promise<Response>): Promise<string> => {
    const exchange = required(bannerExchanges[0]);
    const response = await api(send("POST", "/c15t/subjects", exchange.body));
    const setCookie = response.headers.get("set-cookie") ?? "";

    proofs.set(exchange.body.subjectId, setCookie.split(";")[0]?.slice("c15t_proof=".length) ?? "");

    return exchange.body.subjectId;
};

/** The request headers that carry the browser's proof of the subject, the cookie a visitor's browser holds. */
const withProof = (subjectId: string): Record<string, string> => {
    return { cookie: `c15t_proof=${proofs.get(subjectId) ?? ""}` };
};

describe("patch /c15t/subjects/:id", () => {
    it("links the subject when the identity token verifies, and the link shows on the subject", async () => {
        const { api, audits, subjects } = setup();
        const subjectId = await seedSubject(api);
        const token = await signIdentityToken(defaultClaims("user_123", NOW), KEY);

        const response = await api(send("PATCH", `/c15t/subjects/${subjectId}`, { externalId: "user_123", identityToken: token }, withProof(subjectId)));
        const body = await readWire(response);
        const subject = await readWire(await api(send("GET", `/c15t/subjects/${subjectId}`, undefined, bearer)));

        expect(response.status).toBe(200);

        expectContract(patchSubjectOutputSchema, body);

        expect(body).toStrictEqual({ subject: { externalId: "user_123", id: subjectId, identityProvider: "capture-idp" } });
        expect(subject).toMatchObject({ subject: { externalId: "user_123", identityProvider: "capture-idp" } });

        expectContract(getSubjectOutputSchema, subject);

        expect(subjects.get(subjectId)).toMatchObject({ externalId: "user_123" });
        expect(audits.at(-1)).toMatchObject({ action: "subject.linked", detail: "capture-idp", subjectId });
    });

    it("leaves the link out of an unauthenticated subject read, so the subject ID alone does not reveal the user", async () => {
        const { api } = setup();
        const subjectId = await seedSubject(api);
        const token = await signIdentityToken(defaultClaims("user_123", NOW), KEY);
        await api(send("PATCH", `/c15t/subjects/${subjectId}`, { externalId: "user_123", identityToken: token }));

        const response = await api(send("GET", `/c15t/subjects/${subjectId}`));
        const body = await readWire(response);

        expect(response.status).toBe(200);

        expectContract(getSubjectOutputSchema, body);

        expect(body).toMatchObject({ subject: { id: subjectId } });
        expect(body.subject).not.toHaveProperty("externalId");
        expect(body.subject).not.toHaveProperty("identityProvider");
    });

    it("leaves the link out when the subject read presents a key that is not the API key", async () => {
        const { api } = setup();
        const subjectId = await seedSubject(api);
        const token = await signIdentityToken(defaultClaims("user_123", NOW), KEY);
        await api(send("PATCH", `/c15t/subjects/${subjectId}`, { externalId: "user_123", identityToken: token }));

        const body = await readWire(await api(send("GET", `/c15t/subjects/${subjectId}`, undefined, { authorization: `Bearer ${OTHER_KEY}` })));

        expect(body.subject).not.toHaveProperty("externalId");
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

        const response = await api(send("PATCH", `/c15t/subjects/${subjectId}`, { externalId: "user_123" }, withProof(subjectId)));

        expect(response.status).toBe(200);
    });

    it("refuses a verified link from a caller without the subject's proof cookie, and links nothing", async () => {
        const { api, subjects } = setup();
        const subjectId = await seedSubject(api);
        const token = await signIdentityToken(defaultClaims("user_123", NOW), KEY);

        const response = await api(send("PATCH", `/c15t/subjects/${subjectId}`, { externalId: "user_123", identityToken: token }));

        expect(response.status).toBe(401);
        await expect(readWire(response)).resolves.toMatchObject({ cause: { code: "SUBJECT_PROOF_REQUIRED" } });
        expect(subjects.get(subjectId)?.externalId).toBeUndefined();
    });

    it("refuses a proof cookie whose secret is not the one the subject stores, and links nothing", async () => {
        const { api, subjects } = setup();
        const subjectId = await seedSubject(api);
        const token = await signIdentityToken(defaultClaims("user_123", NOW), KEY);

        const response = await api(
            send(
                "PATCH",
                `/c15t/subjects/${subjectId}`,
                { externalId: "user_123", identityToken: token },
                { cookie: `c15t_proof=${subjectId}.${"0".repeat(64)}` },
            ),
        );

        expect(response.status).toBe(401);
        await expect(readWire(response)).resolves.toMatchObject({ cause: { code: "SUBJECT_PROOF_REQUIRED" } });
        expect(subjects.get(subjectId)?.externalId).toBeUndefined();
    });

    it("refuses a proof cookie that names another subject, even with the right secret", async () => {
        const { api, subjects } = setup();
        const subjectId = await seedSubject(api);
        const secret = (proofs.get(subjectId) ?? "").split(".")[1] ?? "";
        const token = await signIdentityToken(defaultClaims("user_123", NOW), KEY);

        const response = await api(
            send("PATCH", `/c15t/subjects/${subjectId}`, { externalId: "user_123", identityToken: token }, { cookie: `c15t_proof=sub_other.${secret}` }),
        );

        expect(response.status).toBe(401);
        expect(subjects.get(subjectId)?.externalId).toBeUndefined();
    });

    it("refuses a body that is not JSON", async () => {
        const { api } = setup();
        const subjectId = await seedSubject(api);

        const response = await api(new Request(`https://docs.example/c15t/subjects/${subjectId}`, { body: "{not json", headers: bearer, method: "PATCH" }));

        expect(response.status).toBe(400);
        await expect(readWire(response)).resolves.toMatchObject({ cause: { code: "INVALID_JSON" } });
    });

    it("refuses a body without the external user ID", async () => {
        const { api, subjects } = setup();
        const subjectId = await seedSubject(api);

        const response = await api(send("PATCH", `/c15t/subjects/${subjectId}`, { identityProvider: "auth0" }, bearer));

        expect(response.status).toBe(400);
        await expect(readWire(response)).resolves.toMatchObject({ cause: { code: "INPUT_VALIDATION_FAILED" } });
        expect(subjects.get(subjectId)?.externalId).toBeUndefined();
    });

    it("refuses a provider the token does not name, so a token cannot be given one", async () => {
        const { api, subjects } = setup();
        const subjectId = await seedSubject(api);
        const token = await signIdentityToken({ ...defaultClaims("user_123", NOW), idp: undefined }, KEY);

        const response = await api(send("PATCH", `/c15t/subjects/${subjectId}`, { externalId: "user_123", identityProvider: "auth0", identityToken: token }));

        expect(response.status).toBe(401);
        await expect(readWire(response)).resolves.toMatchObject({ cause: { code: "IDENTITY_TOKEN_INVALID" } });
        expect(subjects.get(subjectId)?.externalId).toBeUndefined();
    });

    it("answers a repeat link to the same user and provider without writing again", async () => {
        const { api, audits } = setup();
        const subjectId = await seedSubject(api);
        await api(send("PATCH", `/c15t/subjects/${subjectId}`, { externalId: "user_123", identityProvider: "auth0" }, bearer));

        const response = await api(send("PATCH", `/c15t/subjects/${subjectId}`, { externalId: "user_123", identityProvider: "auth0" }, bearer));

        expect(response.status).toBe(200);
        expect(audits.filter((audit) => audit.action === "subject.linked")).toHaveLength(1);
    });

    it("refuses to re-link the same user under another provider, and keeps the first one", async () => {
        const { api, subjects } = setup();
        const subjectId = await seedSubject(api);
        await api(send("PATCH", `/c15t/subjects/${subjectId}`, { externalId: "user_123", identityProvider: "auth0" }, bearer));

        const response = await api(send("PATCH", `/c15t/subjects/${subjectId}`, { externalId: "user_123", identityProvider: "other" }, bearer));

        expect(response.status).toBe(409);
        expect(subjects.get(subjectId)).toMatchObject({ identityProvider: "auth0" });
    });

    it("links a subject to one user when two requests race for it, and refuses the other", async () => {
        const { api } = setup();
        const subjectId = await seedSubject(api);

        const statuses = await Promise.all([
            api(send("PATCH", `/c15t/subjects/${subjectId}`, { externalId: "user_123", identityProvider: "auth0" }, bearer)),
            api(send("PATCH", `/c15t/subjects/${subjectId}`, { externalId: "user_999", identityProvider: "auth0" }, bearer)),
        ]);

        expect(statuses.map((response) => response.status).toSorted((left, right) => left - right)).toStrictEqual([200, 409]);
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

    it("refuses every keyed route when the configured key is empty, as an unset secret would be", async () => {
        const { api } = setup({ apiKey: "" });
        const subjectId = await seedSubject(api);

        const list = await api(send("GET", LIST_PATH, undefined, { authorization: "Bearer " }));
        const check = await api(send("GET", CHECK_BANNER_PATH, undefined, { authorization: "Bearer " }));
        const link = await api(send("PATCH", `/c15t/subjects/${subjectId}`, { externalId: "user_123" }, { authorization: "Bearer " }));

        expect([list.status, check.status, link.status]).toStrictEqual([401, 401, 401]);
    });

    it("gives two decisions at the same time the same answer whatever order the store lists them in", async () => {
        const { api, records } = setup();
        const subjectId = await seedSubject(api);
        await api(send("PATCH", `/c15t/subjects/${subjectId}`, { externalId: "user_123" }, bearer));
        const original = required([...records.values()][0]);
        const clone = {
            ...original,
            consentId: `${original.consentId}-same-time`,
            preferences: { marketing: false, measurement: false, necessary: true },
        };
        // The earlier consent id is the latest decision of the two, so its preferences decide the answer.
        const winner = required([original, clone].toSorted((a, b) => a.consentId.localeCompare(b.consentId))[0]);
        const expected = Object.entries(winner.preferences).some(([category, granted]) => category !== "necessary" && granted);
        const check = async () => {
            const body = await readWire(await api(send("GET", CHECK_BANNER_PATH, undefined, bearer)));

            return body.results;
        };

        records.set(clone.consentId, clone);
        const listedOriginalFirst = await check();
        records.delete(original.consentId);
        records.set(original.consentId, original);
        const listedCloneFirst = await check();

        expect(listedCloneFirst).toStrictEqual(listedOriginalFirst);
        expect(listedOriginalFirst).toMatchObject({ cookie_banner: { hasConsent: expected } });
    });

    it("reports a withdrawal received last as the latest decision, even when its givenAt is earlier than the grant's", async () => {
        const { api } = setup();
        const [grant, withdrawal] = bannerExchanges.filter((exchange) => exchange.scenario === "returning-withdraw-reject-all");
        const { subjectId } = required(grant).body;
        await api(send("POST", "/c15t/subjects", required(grant).body));
        await api(send("PATCH", `/c15t/subjects/${subjectId}`, { externalId: "user_123" }, bearer));
        await api(send("POST", "/c15t/subjects", { ...required(withdrawal).body, givenAt: Number(required(grant).body.givenAt) - 60_000 }));

        const body = await readWire(await api(send("GET", CHECK_BANNER_PATH, undefined, bearer)));

        expect(body).toStrictEqual({ results: { cookie_banner: { hasConsent: false, isLatestPolicy: true } } });
    });
});
