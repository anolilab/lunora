/**
 * The consent module's tables, installed with `defineSchema(...).extend(consentExtension)` and prefixed
 * `consent_` by the extension key. A record is append-only: the app inserts a row and never updates or deletes
 * one, so a withdrawal is a new row and the earlier grant stays provable (GDPR Art. 7(1)).
 */
import type { SchemaExtension, TableDefinition } from "@lunora/server";
import { defineSchemaExtension, defineTable, v } from "@lunora/server";

/**
 * The four tables, before the `consent_` prefix. The policy packs are code, served from the rules the app passes
 * (`consent-policy.ts`), and each record names its pack by id, so no table holds them.
 */
const consentExtension: SchemaExtension<Record<"audit" | "domain" | "record" | "subject", TableDefinition>, "consent"> = defineSchemaExtension("consent", {
    tables: {
        audit: defineTable({
            action: v.string(),
            at: v.number(),
            detail: v.optional(v.string()),
            subjectId: v.optional(v.string()),
        }).index("bySubject", ["subjectId"]),

        domain: defineTable({
            domainId: v.string(),
            host: v.string(),
        }).index("byDomainId", ["domainId"], { unique: true }),

        /**
         * One row per decision. `consentId` is derived from the subject, domain, policy and `givenAt`, so a
         * retried request writes nothing new. `preferences`, `choice` and `metadata` are JSON text. The rest are
         * the request's own fields, kept as sent: the schema's contract, not an interpretation of it.
         */
        record: defineTable({
            choice: v.optional(v.string()),
            consentAction: v.optional(v.string()),
            consentId: v.string(),
            country: v.optional(v.string()),
            domainId: v.string(),
            fingerprint: v.optional(v.string()),
            givenAt: v.number(),
            gpc: v.optional(v.boolean()),
            ipAddress: v.optional(v.string()),
            language: v.optional(v.string()),
            metadata: v.optional(v.string()),
            policyId: v.string(),
            preferences: v.string(),
            recordedAt: v.number(),
            region: v.optional(v.string()),
            subjectId: v.string(),
            type: v.string(),
            uiSource: v.optional(v.string()),
            userAgent: v.optional(v.string()),
        })
            .index("byConsentId", ["consentId"], { unique: true })
            .index("bySubject", ["subjectId", "givenAt"]),

        subject: defineTable({
            createdAt: v.number(),
            externalId: v.optional(v.string()),
            identityProvider: v.optional(v.string()),
            linkedAt: v.optional(v.number()),
            secretHash: v.optional(v.string()),
            subjectId: v.string(),
        })
            .index("bySubjectId", ["subjectId"], { unique: true })
            .index("byExternalId", ["externalId"]),
    },
});

export default consentExtension;
