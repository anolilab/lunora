/**
 * The consent port over the `consent_*` tables, on the in-memory harness. Each call runs in its own transaction, as
 * one internal function does.
 */
import type { ConsentRecord } from "@lunora/privacy/consent";
import { lunoraTest } from "@lunora/testing";
import { beforeEach, describe, expect, it } from "vitest";

import type { MutationCtx } from "../lunora/_generated/server.js";
import { consentReads, consentWrites } from "../lunora/consent";
import schema from "../lunora/schema";

type Harness = ReturnType<typeof lunoraTest>;

/** The harness context lacks the `orm` surface codegen adds to `MutationCtx`. The port only reads `db`, so the cast bridges that gap. */
const appCtx = (ctx: unknown): MutationCtx => ctx as MutationCtx;

const DOMAIN_ID = "dom_1";
const SUBJECT_ID = "sub_1";

const decision = (overrides: Partial<ConsentRecord> = {}): ConsentRecord => {
    return {
        consentId: "cns_1",
        domainId: DOMAIN_ID,
        givenAt: 1000,
        policyId: "pol_1",
        preferences: { marketing: false, necessary: true },
        subjectId: SUBJECT_ID,
        type: "cookie_banner",
        ...overrides,
    };
};

describe("consent store over ctx.db", () => {
    let t: Harness;

    beforeEach(() => {
        t = lunoraTest(schema);
    });

    /** Runs one port call in a mutation transaction, the way an internal mutation does. */
    const write = <T>(fn: (ctx: MutationCtx) => Promise<T>): Promise<T> => t.run(async (ctx) => fn(appCtx(ctx)));

    const read = <T>(fn: (ctx: MutationCtx) => Promise<T>): Promise<T> => t.run(async (ctx) => fn(appCtx(ctx)));

    it("stores a decision and reads it back with its JSON fields intact", async () => {
        expect.assertions(3);

        const stored = decision({ choice: { categories: { marketing: { value: false } } }, metadata: { timeToDecisionMs: 65 }, region: "DE" });

        await write((ctx) => consentWrites(ctx).insertRecord(stored));

        const found = await read((ctx) => consentReads(ctx).findRecord(stored.consentId));

        expect(found).toStrictEqual(stored);
        expect(found?.choice).toStrictEqual({ categories: { marketing: { value: false } } });
        await expect(read((ctx) => consentReads(ctx).findRecord("cns_missing"))).resolves.toBeUndefined();
    });

    it("leaves an optional field absent when the decision does not carry it", async () => {
        expect.assertions(2);

        await write((ctx) => consentWrites(ctx).insertRecord(decision()));

        const found = await read((ctx) => consentReads(ctx).findRecord("cns_1"));

        expect(found).toStrictEqual(decision());
        expect(Object.keys(found ?? {})).not.toContain("choice");
    });

    it("keeps the first record stored under a consent id, and writes nothing for a retry", async () => {
        expect.assertions(2);

        await write((ctx) => consentWrites(ctx).insertRecord(decision()));
        await write((ctx) => consentWrites(ctx).insertRecord(decision({ preferences: { marketing: true, necessary: true } })));

        const records = await read((ctx) => consentReads(ctx).listRecords(SUBJECT_ID));

        expect(records).toHaveLength(1);
        expect(records[0]?.preferences).toStrictEqual({ marketing: false, necessary: true });
    });

    it("lists a subject's records oldest first and leaves other subjects out", async () => {
        expect.assertions(2);

        await write((ctx) => consentWrites(ctx).insertRecord(decision({ consentId: "cns_late", givenAt: 3000 })));
        await write((ctx) => consentWrites(ctx).insertRecord(decision({ consentId: "cns_early", givenAt: 2000 })));
        await write((ctx) => consentWrites(ctx).insertRecord(decision({ consentId: "cns_other", subjectId: "sub_2" })));

        const records = await read((ctx) => consentReads(ctx).listRecords(SUBJECT_ID));

        expect(records.map((record) => record.consentId)).toStrictEqual(["cns_early", "cns_late"]);
        await expect(read((ctx) => consentReads(ctx).listRecords("sub_nobody"))).resolves.toStrictEqual([]);
    });

    it("inserts a subject and a domain once, however often they are written", async () => {
        expect.assertions(3);

        await write((ctx) => consentWrites(ctx).insertSubject({ createdAt: 1, subjectId: SUBJECT_ID }));
        await write((ctx) => consentWrites(ctx).insertSubject({ createdAt: 2, subjectId: SUBJECT_ID }));
        await write((ctx) => consentWrites(ctx).insertDomain({ domainId: DOMAIN_ID, host: "docs.example" }));
        await write((ctx) => consentWrites(ctx).insertDomain({ domainId: DOMAIN_ID, host: "docs.example" }));

        const subjects = await read((ctx) => ctx.db.query("consent_subject").collect());
        const domains = await read((ctx) => ctx.db.query("consent_domain").collect());

        expect(subjects).toHaveLength(1);
        await expect(read((ctx) => consentReads(ctx).findSubject(SUBJECT_ID))).resolves.toStrictEqual({ createdAt: 1, subjectId: SUBJECT_ID });
        expect(domains).toHaveLength(1);
    });

    it("links a subject to an external user, and finds it by that user", async () => {
        expect.assertions(3);

        await write((ctx) => consentWrites(ctx).insertSubject({ createdAt: 1, subjectId: SUBJECT_ID }));
        await write((ctx) => consentWrites(ctx).insertSubject({ createdAt: 2, subjectId: "sub_2" }));
        await write((ctx) => consentWrites(ctx).linkSubject(SUBJECT_ID, { externalId: "user_7", identityProvider: "app", linkedAt: 5 }));

        await expect(read((ctx) => consentReads(ctx).findSubject(SUBJECT_ID))).resolves.toStrictEqual({
            createdAt: 1,
            externalId: "user_7",
            identityProvider: "app",
            linkedAt: 5,
            subjectId: SUBJECT_ID,
        });

        const linked = await read((ctx) => consentReads(ctx).findSubjectsByExternalId("user_7"));

        expect(linked.map((subject) => subject.subjectId)).toStrictEqual([SUBJECT_ID]);
        await expect(read((ctx) => consentReads(ctx).findSubjectsByExternalId("user_nobody"))).resolves.toStrictEqual([]);
    });

    it("writes nothing when the subject to link does not exist", async () => {
        expect.assertions(1);

        await write((ctx) => consentWrites(ctx).linkSubject("sub_missing", { externalId: "user_7", identityProvider: "app", linkedAt: 5 }));

        await expect(read((ctx) => ctx.db.query("consent_subject").collect())).resolves.toStrictEqual([]);
    });

    it("appends an audit entry for each call", async () => {
        expect.assertions(1);

        await write((ctx) => consentWrites(ctx).insertAudit({ action: "consent.recorded", at: 9, detail: "cns_1", subjectId: SUBJECT_ID }));

        const rows = await read((ctx) => ctx.db.query("consent_audit").collect());

        expect(
            rows.map(({ action, at, detail, subjectId }) => {
                return { action, at, detail, subjectId };
            }),
        ).toStrictEqual([{ action: "consent.recorded", at: 9, detail: "cns_1", subjectId: SUBJECT_ID }]);
    });
});
