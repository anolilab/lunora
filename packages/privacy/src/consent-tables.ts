/**
 * The consent module's tables, installed with `defineSchema(...).extend(consentExtension)` and prefixed
 * `consent_` by the extension key. A record is append-only: the app inserts a row and never updates or deletes
 * one, so a withdrawal is a new row and the earlier grant stays provable (GDPR Art. 7(1)).
 */
import type { SchemaExtension, TableDefinition } from "@lunora/server";
import { defineSchemaExtension, defineTable, v } from "@lunora/server";

/** The five tables, before the `consent_` prefix. */
const consentExtension: SchemaExtension<Record<"audit" | "domain" | "policy" | "record" | "subject", TableDefinition>, "consent"> = defineSchemaExtension(
    "consent",
    {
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
            }).index("byDomainId", ["domainId"]),

            /** `categories` is a JSON array of category names, so the policy row holds its own purposes. */
            policy: defineTable({
                categories: v.string(),
                policyId: v.string(),
                type: v.string(),
                version: v.string(),
            }).index("byPolicyId", ["policyId"]),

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
                language: v.optional(v.string()),
                metadata: v.optional(v.string()),
                policyId: v.string(),
                preferences: v.string(),
                region: v.optional(v.string()),
                subjectId: v.string(),
                type: v.string(),
                uiSource: v.optional(v.string()),
            })
                .index("byConsentId", ["consentId"])
                .index("bySubject", ["subjectId", "givenAt"]),

            subject: defineTable({
                createdAt: v.number(),
                externalId: v.optional(v.string()),
                identityProvider: v.optional(v.string()),
                linkedAt: v.optional(v.number()),
                subjectId: v.string(),
            })
                .index("bySubjectId", ["subjectId"])
                .index("byExternalId", ["externalId"]),
        },
    },
);

export default consentExtension;
