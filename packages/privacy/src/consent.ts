export type { ConsentApiOptions } from "./consent-api";
export { createConsentApi } from "./consent-api";
/** `@lunora/privacy/consent`: the consent records the c15t-compatible API writes, and the functions that store them. */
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
} from "./consent-record";
export { consentIdFor, domainIdFor, recordConsent } from "./consent-record";
export { default as consentExtension } from "./consent-tables";
