import { describe, expect, it } from "vitest";

import type { ConsentInput } from "../src/consent";
import { consentExtension, consentIdFor, domainIdFor, recordConsent } from "../src/consent";
import memoryConsentStore from "./consent-store";

const CONSENT_ID_SHAPE = /^cns_[0-9a-f]{32}$/u;
const DOMAIN_ID_SHAPE = /^dom_[0-9a-f]{32}$/u;

const DECISION: ConsentInput = {
    givenAt: 1_800_000_000_000,
    host: "Example.com",
    policyId: "europe_opt_in",
    preferences: { marketing: false, necessary: true },
    subjectId: "sub_2jv6z8n4q9",
    type: "cookie_banner",
};

describe(domainIdFor, () => {
    it("is the same for one host in any letter case", async () => {
        await expect(domainIdFor("Example.com")).resolves.toBe(await domainIdFor("example.COM"));
    });

    it("has the dom_ prefix and 32 hex characters", async () => {
        await expect(domainIdFor("example.com")).resolves.toMatch(DOMAIN_ID_SHAPE);
    });
});

describe(consentIdFor, () => {
    const fields = { domainId: "dom_a", givenAt: DECISION.givenAt, policyId: DECISION.policyId, subjectId: DECISION.subjectId };

    it("is the same for the same decision", async () => {
        await expect(consentIdFor(fields)).resolves.toBe(await consentIdFor({ ...fields }));
    });

    it("changes with each field that names a decision", async () => {
        const base = await consentIdFor(fields);

        await expect(consentIdFor({ ...fields, givenAt: fields.givenAt + 1 })).resolves.not.toBe(base);
        await expect(consentIdFor({ ...fields, domainId: "dom_b" })).resolves.not.toBe(base);
        await expect(consentIdFor({ ...fields, policyId: "other_policy" })).resolves.not.toBe(base);
        await expect(consentIdFor({ ...fields, subjectId: "sub_other" })).resolves.not.toBe(base);
    });

    it("has the cns_ prefix and 32 hex characters", async () => {
        await expect(consentIdFor(fields)).resolves.toMatch(CONSENT_ID_SHAPE);
    });
});

describe(recordConsent, () => {
    it("creates the subject and the domain on first use, stores the record once, and audits it", async () => {
        const { audits, domains, records, store, subjects } = memoryConsentStore();

        const result = await recordConsent(store, DECISION, 42);

        expect(result.created).toBe(true);
        expect(result.record.consentId).toMatch(CONSENT_ID_SHAPE);
        expect(result.record.domainId).toBe(await domainIdFor("Example.com"));
        expect(records.get(result.record.consentId)).toStrictEqual(result.record);
        expect(subjects.get(DECISION.subjectId)).toStrictEqual({ createdAt: 42, subjectId: DECISION.subjectId });
        expect([...domains.values()]).toStrictEqual([{ domainId: result.record.domainId, host: "example.com" }]);
        expect(audits).toStrictEqual([{ action: "consent.recorded", at: 42, detail: result.record.consentId, subjectId: DECISION.subjectId }]);
    });

    it("keeps the request's own fields on the stored record", async () => {
        const { store } = memoryConsentStore();

        const result = await recordConsent(store, { ...DECISION, choice: { version: 3 }, country: "DE", gpc: true, uiSource: "banner" }, 1);

        expect(result.record).toMatchObject({ choice: { version: 3 }, country: "DE", gpc: true, type: "cookie_banner", uiSource: "banner" });
    });

    it("returns the stored record on a retry and writes nothing", async () => {
        const { audits, records, store } = memoryConsentStore();

        const first = await recordConsent(store, DECISION, 42);
        const retry = await recordConsent(store, DECISION, 99);

        expect(retry.created).toBe(false);
        expect(retry.record).toStrictEqual(first.record);
        expect(records.size).toBe(1);
        expect(audits).toHaveLength(1);
    });

    it("stores one record and one audit entry for two identical decisions that arrive together", async () => {
        const { audits, records, store } = memoryConsentStore();

        const results = await Promise.all([recordConsent(store, DECISION, 42), recordConsent(store, DECISION, 42)]);

        expect(results.filter((result) => result.created)).toHaveLength(1);
        expect(records.size).toBe(1);
        expect(audits).toHaveLength(1);
    });

    it("keeps an earlier grant when a later withdrawal is recorded", async () => {
        const { records, store } = memoryConsentStore();

        const grant = await recordConsent(store, { ...DECISION, preferences: { marketing: true, necessary: true } }, 1);
        const withdrawal = await recordConsent(
            store,
            { ...DECISION, givenAt: DECISION.givenAt + 60_000, preferences: { marketing: false, necessary: true } },
            2,
        );

        expect(withdrawal.created).toBe(true);
        expect(withdrawal.record.consentId).not.toBe(grant.record.consentId);
        expect(records.size).toBe(2);
        expect(records.get(grant.record.consentId)?.preferences).toStrictEqual({ marketing: true, necessary: true });
    });
});

describe("consentExtension", () => {
    it("declares the five consent tables under the consent key", () => {
        expect(consentExtension.key).toBe("consent");
        expect(Object.keys(consentExtension.tables).toSorted((a, b) => a.localeCompare(b))).toStrictEqual(["audit", "domain", "policy", "record", "subject"]);
    });
});
