/** `@lunora/privacy/consent`: the consent records the c15t-compatible API writes, and the functions that store them. */
export type { ConsentAudit, ConsentInput, ConsentRecord, ConsentStore, RecordConsentResult } from "./consent-record";
export { consentIdFor, recordConsent } from "./consent-record";
export { default as consentExtension } from "./consent-tables";
