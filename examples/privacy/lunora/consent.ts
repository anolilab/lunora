/**
 * The c15t consent API's store, over the `consent_*` tables, and the internal functions that run it.
 *
 * The port (`ConsentStore` from `@lunora/privacy/consent`) is bound to a query's or a mutation's `ctx.db` here. An
 * HTTP action has no `ctx.db`, so `remoteConsentStore` reaches the same functions through `ctx.runQuery` and
 * `ctx.runMutation`, one call per port method. The functions are internal: a client cannot call them, so a record
 * is written only through the route, which checks each request first.
 *
 * Every insert checks for its row first and writes nothing when it is there, so a retry of a request that raced
 * its first attempt leaves one row. A mutation runs as one transaction on the shard, so that check cannot
 * interleave with another write. The port's calls within one request are separate transactions, though: a
 * request that fails between `insertRecord` and `insertAudit` leaves the record without its audit row.
 */
import type { ConsentRecord, ConsentStore, ConsentSubject, JsonObject } from "@lunora/privacy/consent";
import { createConsentApi } from "@lunora/privacy/consent";
import type { HttpActionCtx } from "lunorash/server";
import { v } from "lunorash/values";

import type { Doc as Document_ } from "./_generated/dataModel.js";
import { internal } from "./_generated/internal.js";
import type { MutationCtx, QueryCtx } from "./_generated/server.js";
import { internalMutation, internalQuery } from "./_generated/server.js";

type Reader = Pick<QueryCtx, "db">;
type Writer = Pick<MutationCtx, "db">;
// eslint-disable-next-line no-secrets/no-secrets -- a port method name, not a credential
type ConsentReads = Pick<ConsentStore, "findDomain" | "findRecord" | "findSubject" | "findSubjectsByExternalId" | "listRecords">;
type ConsentWrites = Pick<ConsentStore, "insertAudit" | "insertDomain" | "insertRecord" | "insertSubject" | "linkSubject">;

/** Keep only the keys with a value, so an unset optional column is absent rather than `undefined`. */
const defined = <T extends object>(value: T): T => Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as T;

/** The JSON column a record keeps `choice` and `metadata` in. Absent stays absent. */
const jsonText = (value: JsonObject | undefined): string | undefined => (value === undefined ? undefined : JSON.stringify(value));

const jsonObjectOf = (text: string | undefined): JsonObject | undefined => (text === undefined ? undefined : (JSON.parse(text) as JsonObject));

const subjectOf = (row: Document_<"consent_subject">): ConsentSubject =>
    defined({
        createdAt: row.createdAt,
        externalId: row.externalId,
        identityProvider: row.identityProvider,
        linkedAt: row.linkedAt,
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
        language: row.language,
        metadata: jsonObjectOf(row.metadata),
        policyId: row.policyId,
        preferences: JSON.parse(row.preferences) as Record<string, boolean>,
        region: row.region,
        subjectId: row.subjectId,
        type: row.type,
        uiSource: row.uiSource,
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
        findDomain: async (domainId) => {
            const row = await domainRow(ctx, domainId);

            return row === undefined ? undefined : { domainId: row.domainId, host: row.host };
        },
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

/** The writes the port needs. Each one is idempotent: a row that is already stored is left as it is. */
const consentWrites = (ctx: Writer): ConsentWrites => {
    return {
        insertAudit: async (entry) => {
            await ctx.db.insert("consent_audit", defined({ ...entry }));
        },
        insertDomain: async (domain) => {
            if ((await domainRow(ctx, domain.domainId)) === undefined) {
                await ctx.db.insert("consent_domain", { ...domain });
            }
        },
        insertRecord: async (record) => {
            // The first record stored under an id is the one kept, as the consent id is derived from the decision's fields.
            if ((await recordRow(ctx, record.consentId)) === undefined) {
                await ctx.db.insert(
                    "consent_record",
                    defined({
                        ...record,
                        choice: jsonText(record.choice),
                        metadata: jsonText(record.metadata),
                        preferences: JSON.stringify(record.preferences),
                    }),
                );
            }
        },
        insertSubject: async (subject) => {
            if ((await subjectRow(ctx, subject.subjectId)) === undefined) {
                await ctx.db.insert("consent_subject", defined({ ...subject }));
            }
        },
        linkSubject: async (subjectId, link) => {
            const row = await subjectRow(ctx, subjectId);

            if (row !== undefined) {
                await ctx.db.patch("consent_subject", row._id, { ...link });
            }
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
        findDomain: async (domainId) => (await ctx.runQuery(internal.consent.findDomain, { domainId })) ?? undefined,
        findRecord: async (consentId) => (await ctx.runQuery(internal.consent.findRecord, { consentId })) ?? undefined,
        findSubject: async (subjectId) => (await ctx.runQuery(internal.consent.findSubject, { subjectId })) ?? undefined,
        findSubjectsByExternalId: async (externalId) => ctx.runQuery(internal.consent.findSubjectsByExternalId, { externalId }),
        insertAudit: async (entry) => ctx.runMutation(internal.consent.insertAudit, { entry }),
        insertDomain: async (domain) => ctx.runMutation(internal.consent.insertDomain, { domain }),
        insertRecord: async (record) => ctx.runMutation(internal.consent.insertRecord, { record }),
        insertSubject: async (subject) => ctx.runMutation(internal.consent.insertSubject, { subject }),
        linkSubject: async (subjectId, link) => ctx.runMutation(internal.consent.linkSubject, { link, subjectId }),
        listRecords: async (subjectId) => ctx.runQuery(internal.consent.listRecords, { subjectId }),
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
    language: v.optional(v.string()),
    metadata: v.optional(JSON_OBJECT),
    policyId: v.string(),
    preferences: v.record(v.string(), v.boolean()),
    region: v.optional(v.string()),
    subjectId: v.string(),
    type: v.string(),
    uiSource: v.optional(v.string()),
});

const SUBJECT = v.object({
    createdAt: v.number(),
    externalId: v.optional(v.string()),
    identityProvider: v.optional(v.string()),
    linkedAt: v.optional(v.number()),
    subjectId: v.string(),
});

const DOMAIN = v.object({ domainId: v.string(), host: v.string() });

const AUDIT = v.object({ action: v.string(), at: v.number(), detail: v.optional(v.string()), subjectId: v.string() });

const LINK = v.object({ externalId: v.string(), identityProvider: v.string(), linkedAt: v.number() });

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

export const findDomain = internalQuery
    .input({ domainId: v.string() })
    .query(async ({ args, ctx }) => (await consentReads(ctx).findDomain(args.domainId)) ?? null);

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

export const insertAudit = internalMutation.input({ entry: AUDIT }).mutation(async ({ args, ctx }) => consentWrites(ctx).insertAudit(args.entry));

export const insertDomain = internalMutation.input({ domain: DOMAIN }).mutation(async ({ args, ctx }) => consentWrites(ctx).insertDomain(args.domain));

export const insertRecord = internalMutation.input({ record: RECORD }).mutation(async ({ args, ctx }) => consentWrites(ctx).insertRecord(args.record));

export const insertSubject = internalMutation.input({ subject: SUBJECT }).mutation(async ({ args, ctx }) => consentWrites(ctx).insertSubject(args.subject));

export const linkSubject = internalMutation
    .input({ link: LINK, subjectId: v.string() })
    .mutation(async ({ args, ctx }) => consentWrites(ctx).linkSubject(args.subjectId, args.link));
