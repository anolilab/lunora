/**
 * An in-memory consent store for the tests. It keeps every operation, so a test can see whether a row was written
 * again, and an insert over an existing record throws, as the unique index on `consentId` would.
 */
import type { ConsentAudit, ConsentDomain, ConsentRecord, ConsentStore, ConsentSubject } from "../src/consent";

interface MemoryConsentStore {
    readonly audits: ConsentAudit[];
    readonly domains: Map<string, ConsentDomain>;
    readonly operations: string[];
    readonly records: Map<string, ConsentRecord>;
    readonly store: ConsentStore;
    readonly subjects: Map<string, ConsentSubject>;
}

const memoryConsentStore = (): MemoryConsentStore => {
    const records = new Map<string, ConsentRecord>();
    const subjects = new Map<string, ConsentSubject>();
    const domains = new Map<string, ConsentDomain>();
    const audits: ConsentAudit[] = [];
    const operations: string[] = [];

    const store: ConsentStore = {
        findDomain: async (domainId) => {
            operations.push("findDomain");

            return domains.get(domainId);
        },
        findRecord: async (consentId) => {
            operations.push("findRecord");

            return records.get(consentId);
        },
        findSubject: async (subjectId) => {
            operations.push("findSubject");

            return subjects.get(subjectId);
        },
        insertAudit: async (entry) => {
            operations.push("insertAudit");
            audits.push(entry);
        },
        insertDomain: async (domain) => {
            operations.push("insertDomain");
            domains.set(domain.domainId, domain);
        },
        insertRecord: async (record) => {
            operations.push("insertRecord");

            if (records.has(record.consentId)) {
                throw new Error(`insert over existing ${record.consentId}: the store must never rewrite a record`);
            }

            records.set(record.consentId, record);
        },
        insertSubject: async (subject) => {
            operations.push("insertSubject");
            subjects.set(subject.subjectId, subject);
        },

        findSubjectsByExternalId: async (externalId) => {
            // eslint-disable-next-line no-secrets/no-secrets -- an operation label, not a credential
            operations.push("findSubjectsByExternalId");

            return [...subjects.values()].filter((subject) => subject.externalId === externalId);
        },
        linkSubject: async (subjectId, link) => {
            operations.push("linkSubject");
            const existing = subjects.get(subjectId);

            if (existing !== undefined) {
                subjects.set(subjectId, { ...existing, ...link });
            }
        },
        listRecords: async (subjectId) => [...records.values()].filter((record) => record.subjectId === subjectId),
    };

    return { audits, domains, operations, records, store, subjects };
};

export default memoryConsentStore;
