/**
 * An in-memory consent store for the tests. It keeps every operation, so a test can see what was called, and it
 * holds the port's contract: a decision already stored is returned unchanged, and a link that conflicts writes nothing.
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
        findRecord: async (consentId) => {
            operations.push("findRecord");

            return records.get(consentId);
        },
        findSubject: async (subjectId) => {
            operations.push("findSubject");

            return subjects.get(subjectId);
        },
        findSubjectsByExternalId: async (externalId) => {
            // eslint-disable-next-line no-secrets/no-secrets -- an operation label, not a credential
            operations.push("findSubjectsByExternalId");

            return [...subjects.values()].filter((subject) => subject.externalId === externalId);
        },
        linkSubject: async (subjectId, link, audit) => {
            operations.push("linkSubject");
            const existing = subjects.get(subjectId);

            if (existing === undefined) {
                return false;
            }

            if (existing.externalId === link.externalId && existing.identityProvider === link.identityProvider) {
                return true;
            }

            if (existing.externalId !== undefined) {
                return false;
            }

            subjects.set(subjectId, { ...existing, ...link });
            audits.push(audit);

            return true;
        },
        listRecords: async (subjectId) => {
            operations.push("listRecords");

            return [...records.values()].filter((record) => record.subjectId === subjectId);
        },
        recordDecision: async ({ audit, domain, record, subject }) => {
            operations.push("recordDecision");
            const existing = records.get(record.consentId);

            if (existing !== undefined) {
                return { created: false, record: existing };
            }

            if (!subjects.has(subject.subjectId)) {
                subjects.set(subject.subjectId, subject);
            }

            if (!domains.has(domain.domainId)) {
                domains.set(domain.domainId, domain);
            }

            records.set(record.consentId, record);
            audits.push(audit);

            return { created: true, record };
        },
    };

    return { audits, domains, operations, records, store, subjects };
};

export default memoryConsentStore;
