/**
 * Append-only consent records. The store port has no update and no delete: a changed choice is a new record
 * at a later `givenAt`, and a record that already exists is returned unchanged. The app implements the port
 * over `consent_record` and `consent_audit`.
 */

/** One decision. `preferences` maps each category to whether it was granted. */
export interface ConsentRecord {
    readonly consentId: string;
    readonly domainId: string;
    readonly givenAt: number;
    readonly policyId: string;
    readonly preferences: Readonly<Record<string, boolean>>;
    readonly subjectId: string;
}

export interface ConsentAudit {
    readonly action: string;
    readonly at: number;
    readonly detail?: string;
    readonly subjectId: string;
}

export interface ConsentStore {
    readonly findRecord: (consentId: string) => Promise<ConsentRecord | undefined>;
    readonly insertAudit: (entry: ConsentAudit) => Promise<void>;
    readonly insertRecord: (record: ConsentRecord) => Promise<void>;
}

export interface RecordConsentResult {
    /** `false` when the same decision was already stored, so the request wrote nothing. */
    readonly created: boolean;
    readonly record: ConsentRecord;
}

export type ConsentInput = Omit<ConsentRecord, "consentId">;

/**
 * The id hashes the four fields that name one decision. Two different choices with the same `givenAt` for the
 * same subject, domain and policy collide by design: the first one stored is the one kept.
 */
export const consentIdFor = async (input: Pick<ConsentRecord, "domainId" | "givenAt" | "policyId" | "subjectId">): Promise<string> => {
    const bytes = new TextEncoder().encode(JSON.stringify([input.subjectId, input.domainId, input.policyId, input.givenAt]));
    // eslint-disable-next-line n/no-unsupported-features/node-builtins -- WebCrypto is a global on Node 22 and workerd; the rule reads the bare name as the experimental node:crypto module
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));

    return `cns_${[...digest.subarray(0, 16)].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;
};

/** Store one decision. Retrying the same decision returns the stored record and writes no audit entry. */
export const recordConsent = async (store: ConsentStore, input: ConsentInput, now: number): Promise<RecordConsentResult> => {
    const consentId = await consentIdFor(input);
    const existing = await store.findRecord(consentId);

    if (existing !== undefined) {
        return { created: false, record: existing };
    }

    const record: ConsentRecord = { ...input, consentId };

    await store.insertRecord(record);
    await store.insertAudit({ action: "consent.recorded", at: now, detail: consentId, subjectId: input.subjectId });

    return { created: true, record };
};
