/**
 * The c15t consent API's store, over the `consent_*` tables, and the internal functions that run it.
 *
 * The port (`ConsentStore` from `@lunora/privacy/consent`) is bound to a query's or a mutation's `ctx.db` here. An
 * HTTP action has no `ctx.db`, so `remoteConsentStore` reaches the same functions through `ctx.runQuery` and
 * `ctx.runMutation`, one call per port method. The functions are internal: a client cannot call them, so a record
 * is written only through the route, which checks each request first.
 *
 * A decision is written by one mutation: its record, its audit entry, and any subject or domain it needs. A mutation
 * runs as one transaction on the shard, so a retry that races the first attempt finds the stored record and writes
 * nothing, and a record is never stored without its audit entry.
 */
import type { ConsentRecord, ConsentStore, DecisionWrite, JsonObject, RecordConsentResult } from "@lunora/privacy/consent";
import { createConsentApi } from "@lunora/privacy/consent";
import type { HttpActionCtx } from "lunorash/server";
import { v } from "lunorash/values";

import type { Doc as Document_ } from "./_generated/dataModel";
import { internal } from "./_generated/internal";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { internalMutation, internalQuery } from "./_generated/server";

type Reader = Pick<QueryCtx, "db">;
type Writer = Pick<MutationCtx, "db">;
// eslint-disable-next-line no-secrets/no-secrets -- a port method name, not a credential
type ConsentReads = Pick<ConsentStore, "findRecord" | "findSubject" | "findSubjectsByExternalId" | "listRecords">;
type ConsentWrites = Pick<ConsentStore, "linkSubject" | "recordDecision">;

/** Keep only the keys with a value, so an unset optional column is absent rather than `undefined`. */
const defined = <T extends object>(value: T): T => Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as T;

/** The JSON column a record keeps `choice` and `metadata` in. Absent stays absent. */
const jsonText = (value: JsonObject | undefined): string | undefined => (value === undefined ? undefined : JSON.stringify(value));

const jsonObjectOf = (text: string | undefined): JsonObject | undefined => (text === undefined ? undefined : (JSON.parse(text) as JsonObject));

const subjectOf = (row: Document_<"consent_subject">) =>
    defined({
        createdAt: row.createdAt,
        externalId: row.externalId,
        identityProvider: row.identityProvider,
        linkedAt: row.linkedAt,
        secretHash: row.secretHash,
        subjectId: row.subjectId,
    });

const recordOf = (row: Document_<"consent_record">): ConsentRecord =>
    defined({
        choice: jsonObjectOf(row.choice),
        consentAction: row.consentAction,
        consentId: row.consentId,
        country: row.country,
        domainId: row.domainId,
        fingerprint: row.fingerprint,
        givenAt: row.givenAt,
        gpc: row.gpc,
        ipAddress: row.ipAddress,
        language: row.language,
        metadata: jsonObjectOf(row.metadata),
        policyId: row.policyId,
        preferences: JSON.parse(row.preferences) as Record<string, boolean>,
        recordedAt: row.recordedAt,
        region: row.region,
        subjectId: row.subjectId,
        type: row.type,
        uiSource: row.uiSource,
        userAgent: row.userAgent,
    });

const subjectRow = async (ctx: Reader, subjectId: string) =>
    (await ctx.db
        .query("consent_subject")
        .withIndex("bySubjectId", (q) => q.eq("subjectId", subjectId))
        .first()) ?? undefined;

const domainRow = async (ctx: Reader, domainId: string) =>
    (await ctx.db
        .query("consent_domain")
        .withIndex("byDomainId", (q) => q.eq("domainId", domainId))
        .first()) ?? undefined;

const recordRow = async (ctx: Reader, consentId: string) =>
    (await ctx.db
        .query("consent_record")
        .withIndex("byConsentId", (q) => q.eq("consentId", consentId))
        .first()) ?? undefined;

/** The reads the port needs. Each returns `undefined` for a row that is absent, as the port states. */
const consentReads = (ctx: Reader): ConsentReads => {
    return {
        findRecord: async (consentId) => {
            const row = await recordRow(ctx, consentId);

            return row === undefined ? undefined : recordOf(row);
        },
        findSubject: async (subjectId) => {
            const row = await subjectRow(ctx, subjectId);

            return row === undefined ? undefined : subjectOf(row);
        },
        findSubjectsByExternalId: async (externalId) => {
            const rows = await ctx.db
                .query("consent_subject")
                .withIndex("byExternalId", (q) => q.eq("externalId", externalId))
                .collect();

            return rows.map((row) => subjectOf(row)).toSorted((a, b) => a.createdAt - b.createdAt);
        },
        listRecords: async (subjectId) => {
            const rows = await ctx.db
                .query("consent_record")
                .withIndex("bySubject", (q) => q.eq("subjectId", subjectId))
                .order("asc")
                .collect();

            return rows.map((row) => recordOf(row));
        },
    };
};

const ensureRow = async (find: () => Promise<unknown>, insert: () => Promise<unknown>): Promise<void> => {
    if ((await find()) !== undefined) {
        return;
    }

    try {
        await insert();
    } catch (error) {
        if ((await find()) === undefined) {
            throw error;
        }
    }
};

/** The writes the port needs. Each one is a single transaction, so none of them can leave a partial decision. */
const consentWrites = (ctx: Writer): ConsentWrites => {
    return {
        linkSubject: async (subjectId, link, audit) => {
            const row = await subjectRow(ctx, subjectId);

            if (row === undefined) {
                return false;
            }

            if (row.externalId === link.externalId && row.identityProvider === link.identityProvider) {
                return true;
            }

            if (row.externalId !== undefined) {
                return false;
            }

            await ctx.db.patch("consent_subject", row._id, { ...link });
            await ctx.db.insert("consent_audit", defined({ ...audit }));

            const stored = await subjectRow(ctx, subjectId);

            return stored?.externalId === link.externalId && stored.identityProvider === link.identityProvider;
        },
        recordDecision: async (write: DecisionWrite): Promise<RecordConsentResult> => {
            const existing = await recordRow(ctx, write.record.consentId);

            if (existing !== undefined) {
                return { created: false, record: recordOf(existing) };
            }

            await ensureRow(
                () => subjectRow(ctx, write.subject.subjectId),
                () => ctx.db.insert("consent_subject", defined({ ...write.subject })),
            );
            await ensureRow(
                () => domainRow(ctx, write.domain.domainId),
                () => ctx.db.insert("consent_domain", { ...write.domain }),
            );

            try {
                await ctx.db.insert(
                    "consent_record",
                    defined({
                        ...write.record,
                        choice: jsonText(write.record.choice),
                        metadata: jsonText(write.record.metadata),
                        preferences: JSON.stringify(write.record.preferences),
                    }),
                );
            } catch (error) {
                const raced = await recordRow(ctx, write.record.consentId);

                if (raced === undefined) {
                    throw error;
                }

                return { created: false, record: recordOf(raced) };
            }

            await ctx.db.insert("consent_audit", defined({ ...write.audit }));

            return { created: true, record: write.record };
        },
    };
};

/** What an HTTP action hands the port: the two runners it reaches the internal functions through. */
type RemoteRunners = Pick<HttpActionCtx, "runMutation" | "runQuery">;

/**
 * The port for an HTTP action. Each method is one internal function call. The functions answer an absent row with
 * `null`, which the port reads as `undefined`.
 */
const remoteConsentStore = (ctx: RemoteRunners): ConsentStore => {
    return {
        findRecord: async (consentId) => (await ctx.runQuery(internal.consent.findRecord, { consentId })) ?? undefined,
        findSubject: async (subjectId) => (await ctx.runQuery(internal.consent.findSubject, { subjectId })) ?? undefined,
        findSubjectsByExternalId: async (externalId) => ctx.runQuery(internal.consent.findSubjectsByExternalId, { externalId }),
        linkSubject: async (subjectId, link, audit) => ctx.runMutation(internal.consent.linkSubject, { audit, link, subjectId }),
        listRecords: async (subjectId) => ctx.runQuery(internal.consent.listRecords, { subjectId }),
        recordDecision: async (write) => ctx.runMutation(internal.consent.recordDecision, { write }),
    };
};

const JSON_OBJECT = v.record(v.string(), v.any());

const RECORD = v.object({
    choice: v.optional(JSON_OBJECT),
    consentAction: v.optional(v.string()),
    consentId: v.string(),
    country: v.optional(v.string()),
    domainId: v.string(),
    fingerprint: v.optional(v.string()),
    givenAt: v.number(),
    gpc: v.optional(v.boolean()),
    ipAddress: v.optional(v.string()),
    language: v.optional(v.string()),
    metadata: v.optional(JSON_OBJECT),
    policyId: v.string(),
    preferences: v.record(v.string(), v.boolean()),
    recordedAt: v.number(),
    region: v.optional(v.string()),
    subjectId: v.string(),
    type: v.string(),
    uiSource: v.optional(v.string()),
    userAgent: v.optional(v.string()),
});

const SUBJECT = v.object({
    createdAt: v.number(),
    externalId: v.optional(v.string()),
    identityProvider: v.optional(v.string()),
    linkedAt: v.optional(v.number()),
    secretHash: v.optional(v.string()),
    subjectId: v.string(),
});

const DOMAIN = v.object({ domainId: v.string(), host: v.string() });

const AUDIT = v.object({ action: v.string(), at: v.number(), detail: v.optional(v.string()), subjectId: v.string() });

const LINK = v.object({ externalId: v.string(), identityProvider: v.string(), linkedAt: v.number() });

const DECISION_WRITE = v.object({ audit: AUDIT, domain: DOMAIN, record: RECORD, subject: SUBJECT });

export { consentReads, consentWrites };

/**
 * The c15t consent API, bound to one HTTP action's runners. The keys are Worker secrets, read per request. Without
 * `CONSENT_API_KEY` the keyed routes answer 401; without `CONSENT_IDENTITY_KEY` a link needs the API key.
 */
export const consentApiFor = (ctx: RemoteRunners): ReturnType<typeof createConsentApi> =>
    createConsentApi({
        apiKey: process.env.CONSENT_API_KEY,
        identitySigningKey: process.env.CONSENT_IDENTITY_KEY,
        store: remoteConsentStore(ctx),
    });

export const findRecord = internalQuery
    .input({ consentId: v.string() })
    .query(async ({ args, ctx }) => (await consentReads(ctx).findRecord(args.consentId)) ?? null);

export const findSubject = internalQuery
    .input({ subjectId: v.string() })
    .query(async ({ args, ctx }) => (await consentReads(ctx).findSubject(args.subjectId)) ?? null);

export const findSubjectsByExternalId = internalQuery
    .input({ externalId: v.string() })
    .query(async ({ args, ctx }) => consentReads(ctx).findSubjectsByExternalId(args.externalId));

export const listRecords = internalQuery.input({ subjectId: v.string() }).query(async ({ args, ctx }) => consentReads(ctx).listRecords(args.subjectId));

export const recordDecision = internalMutation
    .input({ write: DECISION_WRITE })
    .mutation(async ({ args, ctx }) => consentWrites(ctx).recordDecision(args.write));

export const linkSubject = internalMutation
    .input({ audit: AUDIT, link: LINK, subjectId: v.string() })
    .mutation(async ({ args, ctx }) => consentWrites(ctx).linkSubject(args.subjectId, args.link, args.audit));
