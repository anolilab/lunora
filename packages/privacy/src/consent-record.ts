/**
 * Append-only consent records. The store port has no update and no delete: a changed choice is a new record
 * at a later `givenAt`, and a record that already exists is returned unchanged. The app implements the port
 * over the `consent_*` tables.
 */

/** A JSON object the request sent as is. The schema check happens before a value reaches this module. */
type JsonObject = Readonly<Record<string, unknown>>;

/** One decision. `preferences` maps each category to whether it was granted. */
interface ConsentRecord {
    readonly choice?: JsonObject;
    readonly consentAction?: string;
    readonly consentId: string;
    readonly country?: string;
    readonly domainId: string;
    readonly fingerprint?: string;
    readonly givenAt: number;
    readonly gpc?: boolean;
    /** The client address, stored only when the pack's proof config asks for it. */
    readonly ipAddress?: string;
    readonly language?: string;
    readonly metadata?: JsonObject;
    readonly policyId: string;
    readonly preferences: Readonly<Record<string, boolean>>;
    /** The server's clock when the decision was received. The latest decision is the newest by this time. */
    readonly recordedAt: number;
    readonly region?: string;
    readonly subjectId: string;
    readonly type: string;
    readonly uiSource?: string;
    /** The request's user agent, stored only when the pack's proof config asks for it. */
    readonly userAgent?: string;
}

/** What the request states. The host is resolved to a domain row, and the server sets the receipt time. */
type ConsentInput = Omit<ConsentRecord, "consentId" | "domainId" | "recordedAt"> & { readonly host: string };

interface ConsentSubject {
    readonly createdAt: number;
    readonly externalId?: string;
    readonly identityProvider?: string;
    readonly linkedAt?: number;
    /** A `digestHex` of the secret the browser holds in its proof cookie. Absent for a subject without one. */
    readonly secretHash?: string;
    readonly subjectId: string;
}

/** The fields a verified identity link sets on a subject. */
interface ConsentLink {
    readonly externalId: string;
    readonly identityProvider: string;
    readonly linkedAt: number;
}

interface ConsentDomain {
    readonly domainId: string;
    readonly host: string;
}

interface ConsentAudit {
    readonly action: string;
    readonly at: number;
    readonly detail?: string;
    readonly subjectId: string;
}

/** Everything one decision writes. The store commits it as one unit or not at all. */
interface DecisionWrite {
    readonly audit: ConsentAudit;
    readonly domain: ConsentDomain;
    readonly record: ConsentRecord;
    readonly subject: ConsentSubject;
}

interface RecordConsentResult {
    /** `false` when the same decision was already stored, so the request wrote nothing. */
    readonly created: boolean;
    readonly record: ConsentRecord;
}

interface ConsentStore {
    readonly findRecord: (consentId: string) => Promise<ConsentRecord | undefined>;
    readonly findSubject: (subjectId: string) => Promise<ConsentSubject | undefined>;
    /** Every subject linked to the external user ID, oldest first. */
    readonly findSubjectsByExternalId: (externalId: string) => Promise<ReadonlyArray<ConsentSubject>>;

    /**
     * Sets the link fields and writes the audit entry in one transaction. Returns `false`, and writes nothing, when the
     * subject is missing or linked to another user, or to the same user under another provider. A subject already linked
     * to the same user under the same provider is left as it is, and returns `true`.
     */
    readonly linkSubject: (subjectId: string, link: ConsentLink, audit: ConsentAudit) => Promise<boolean>;
    /** Every record of the subject, oldest first. */
    readonly listRecords: (subjectId: string) => Promise<ReadonlyArray<ConsentRecord>>;

    /**
     * Writes the decision with its subject, domain and audit entry in one transaction. A record already stored under
     * the consent id is returned unchanged, and nothing is written. Concurrent calls for one decision store one record.
     */
    readonly recordDecision: (write: DecisionWrite) => Promise<RecordConsentResult>;
}

/** The first 16 bytes of SHA-256, hex. A collision between two decisions is not a realistic path. */
const digestHex = async (value: string): Promise<string> => {
    // eslint-disable-next-line n/no-unsupported-features/node-builtins -- WebCrypto is a global on Node 22 and workerd; the rule reads the bare name as the experimental node:crypto module
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));

    return [...digest.subarray(0, 16)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
};

/** A domain's id depends only on its host, so every request from one host maps to one row. */
const domainIdFor = async (host: string): Promise<string> => `dom_${await digestHex(JSON.stringify(["domain", host.toLowerCase()]))}`;

/**
 * The id hashes the four fields that name one decision. Two different choices with the same `givenAt` for the
 * same subject, domain and policy collide by design: the first one stored is the one kept.
 */
const consentIdFor = async (input: Pick<ConsentRecord, "domainId" | "givenAt" | "policyId" | "subjectId">): Promise<string> =>
    `cns_${await digestHex(JSON.stringify([input.subjectId, input.domainId, input.policyId, input.givenAt]))}`;

/**
 * Store one decision. The subject and the domain are created on first use, and a new subject takes `secretHash`.
 * Retrying the same decision returns the stored record and writes no audit entry.
 */
const recordConsent = async (store: ConsentStore, input: ConsentInput, now: number, secretHash?: string): Promise<RecordConsentResult> => {
    const { host, ...fields } = input;
    const domainId = await domainIdFor(host);
    const consentId = await consentIdFor({ domainId, givenAt: input.givenAt, policyId: input.policyId, subjectId: input.subjectId });

    return store.recordDecision({
        audit: { action: "consent.recorded", at: now, detail: consentId, subjectId: input.subjectId },
        domain: { domainId, host: host.toLowerCase() },
        record: { ...fields, consentId, domainId, recordedAt: now },
        subject: { createdAt: now, subjectId: input.subjectId, ...(secretHash === undefined ? {} : { secretHash }) },
    });
};

export type {
    ConsentAudit,
    ConsentDomain,
    ConsentInput,
    ConsentLink,
    ConsentRecord,
    ConsentStore,
    ConsentSubject,
    DecisionWrite,
    JsonObject,
    RecordConsentResult,
};
export { consentIdFor, digestHex, domainIdFor, recordConsent };
