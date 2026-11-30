import { describe, expect, it } from "vitest";

import type { ConsentAudit, ConsentInput, ConsentRecord, ConsentStore } from "../src/consent";
import { consentExtension, consentIdFor, recordConsent } from "../src/consent";

const CONSENT_ID_SHAPE = /^cns_[0-9a-f]{32}$/u;

const DECISION: ConsentInput = {
    domainId: "dom_example",
    givenAt: 1_800_000_000_000,
    policyId: "europe_opt_in",
    preferences: { marketing: false, necessary: true },
    subjectId: "sub_2jv6z8n4q9",
};

/** An in-memory store that keeps every operation, so a test can see whether a row was ever rewritten. */
const memoryStore = () => {
    const rows = new Map<string, ConsentRecord>();
    const audits: ConsentAudit[] = [];
    const operations: string[] = [];

    const store: ConsentStore = {
        findRecord: async (consentId) => {
            operations.push("find");

            return rows.get(consentId);
        },
        insertAudit: async (entry) => {
            operations.push("audit");
            audits.push(entry);
        },
        insertRecord: async (record) => {
            operations.push("insert");

            if (rows.has(record.consentId)) {
                throw new Error(`insert over existing ${record.consentId}: the store must never rewrite a record`);
            }

            rows.set(record.consentId, record);
        },
    };

    return { audits, operations, rows, store };
};

describe(consentIdFor, () => {
    it("is the same for the same decision", async () => {
        await expect(consentIdFor(DECISION)).resolves.toBe(await consentIdFor({ ...DECISION }));
    });

    it("changes with each field that names a decision", async () => {
        const base = await consentIdFor(DECISION);

        await expect(consentIdFor({ ...DECISION, givenAt: DECISION.givenAt + 1 })).resolves.not.toBe(base);
        await expect(consentIdFor({ ...DECISION, domainId: "dom_other" })).resolves.not.toBe(base);
        await expect(consentIdFor({ ...DECISION, policyId: "other_policy" })).resolves.not.toBe(base);
        await expect(consentIdFor({ ...DECISION, subjectId: "sub_other" })).resolves.not.toBe(base);
    });

    it("has the cns_ prefix and 32 hex characters", async () => {
        await expect(consentIdFor(DECISION)).resolves.toMatch(CONSENT_ID_SHAPE);
    });
});

describe(recordConsent, () => {
    it("stores a new decision once and audits it", async () => {
        const { audits, rows, store } = memoryStore();

        const result = await recordConsent(store, DECISION, 42);

        expect(result.created).toBe(true);
        expect(result.record.consentId).toBe(await consentIdFor(DECISION));
        expect(rows.get(result.record.consentId)).toStrictEqual(result.record);
        expect(audits).toStrictEqual([{ action: "consent.recorded", at: 42, detail: result.record.consentId, subjectId: DECISION.subjectId }]);
    });

    it("returns the stored record on a retry and writes nothing", async () => {
        const { audits, operations, store } = memoryStore();

        const first = await recordConsent(store, DECISION, 42);
        operations.length = 0;
        const retry = await recordConsent(store, DECISION, 99);

        expect(retry.created).toBe(false);
        expect(retry.record).toStrictEqual(first.record);
        expect(operations).toStrictEqual(["find"]);
        expect(audits).toHaveLength(1);
    });

    it("keeps an earlier grant when a later withdrawal is recorded", async () => {
        const { rows, store } = memoryStore();

        const grant = await recordConsent(store, { ...DECISION, preferences: { marketing: true, necessary: true } }, 1);
        const withdrawal = await recordConsent(
            store,
            { ...DECISION, givenAt: DECISION.givenAt + 60_000, preferences: { marketing: false, necessary: true } },
            2,
        );

        expect(withdrawal.created).toBe(true);
        expect(withdrawal.record.consentId).not.toBe(grant.record.consentId);
        expect(rows.size).toBe(2);
        expect(rows.get(grant.record.consentId)?.preferences).toStrictEqual({ marketing: true, necessary: true });
    });
});

describe("consentExtension", () => {
    it("declares the five consent tables under the consent key", () => {
        expect(consentExtension.key).toBe("consent");
        expect(Object.keys(consentExtension.tables).toSorted((a, b) => a.localeCompare(b))).toStrictEqual(["audit", "domain", "policy", "record", "subject"]);
    });
});
