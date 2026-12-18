/**
 * The consent port over the `consent_*` tables, on the in-memory harness. Each call runs in its own transaction, as
 * one internal function does.
 */
import type { ConsentRecord, DecisionWrite } from "@lunora/privacy/consent";
import { lunoraTest } from "@lunora/testing";
import { beforeEach, describe, expect, it } from "vitest";

import type { MutationCtx } from "../lunora/_generated/server";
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
        recordedAt: 2000,
        subjectId: SUBJECT_ID,
        type: "cookie_banner",
        ...overrides,
    };
};

/** The one transaction a decision is written in: its record, the subject and domain it needs, and its audit entry. */
const writeOf = (record: ConsentRecord, subjectId = SUBJECT_ID): DecisionWrite => {
    return {
        audit: { action: "consent.recorded", at: 9, detail: record.consentId, subjectId },
        domain: { domainId: DOMAIN_ID, host: "docs.example" },
        record,
        subject: { createdAt: 1, subjectId },
    };
};

describe("consent store over ctx.db", () => {
    let t: Harness;

    beforeEach(() => {
        t = lunoraTest(schema);
    });

    /** Runs one port call in its own transaction, the way an internal function does. */
    const run = <T>(fn: (ctx: MutationCtx) => Promise<T>): Promise<T> => t.run(async (ctx) => fn(appCtx(ctx)));

    it("stores a decision and reads it back with its JSON fields intact", async () => {
        expect.assertions(3);

        const stored = decision({ choice: { categories: { marketing: { value: false } } }, metadata: { timeToDecisionMs: 65 }, region: "DE" });

        await run((ctx) => consentWrites(ctx).recordDecision(writeOf(stored)));

        const found = await run((ctx) => consentReads(ctx).findRecord(stored.consentId));

        expect(found).toStrictEqual(stored);
        expect(found?.choice).toStrictEqual({ categories: { marketing: { value: false } } });
        await expect(run((ctx) => consentReads(ctx).findRecord("cns_missing"))).resolves.toBeUndefined();
    });

    it("leaves an optional field absent when the decision does not carry it", async () => {
        expect.assertions(2);

        await run((ctx) => consentWrites(ctx).recordDecision(writeOf(decision())));

        const found = await run((ctx) => consentReads(ctx).findRecord("cns_1"));

        expect(found).toStrictEqual(decision());
        expect(Object.keys(found ?? {})).not.toContain("choice");
    });

    it("keeps the first record stored under a consent id, and writes nothing for a retry", async () => {
        expect.assertions(4);

        const first = await run((ctx) => consentWrites(ctx).recordDecision(writeOf(decision())));
        const retry = await run((ctx) => consentWrites(ctx).recordDecision(writeOf(decision({ preferences: { marketing: true, necessary: true } }))));

        const records = await run((ctx) => consentReads(ctx).listRecords(SUBJECT_ID));
        const audits = await run((ctx) => ctx.db.query("consent_audit").collect());

        expect(first.created).toBe(true);
        expect(retry).toMatchObject({ created: false, record: { preferences: { marketing: false, necessary: true } } });
        expect(records).toHaveLength(1);
        expect(audits).toHaveLength(1);
    });

    it("lists a subject's records oldest first and leaves other subjects out", async () => {
        expect.assertions(2);

        await run((ctx) => consentWrites(ctx).recordDecision(writeOf(decision({ consentId: "cns_late", givenAt: 3000 }))));
        await run((ctx) => consentWrites(ctx).recordDecision(writeOf(decision({ consentId: "cns_early", givenAt: 2000 }))));
        await run((ctx) => consentWrites(ctx).recordDecision(writeOf(decision({ consentId: "cns_other", subjectId: "sub_2" }), "sub_2")));

        const records = await run((ctx) => consentReads(ctx).listRecords(SUBJECT_ID));

        expect(records.map((record) => record.consentId)).toStrictEqual(["cns_early", "cns_late"]);
        await expect(run((ctx) => consentReads(ctx).listRecords("sub_nobody"))).resolves.toStrictEqual([]);
    });

    it("stores a subject and a domain once, however many decisions name them", async () => {
        expect.assertions(3);

        await run((ctx) => consentWrites(ctx).recordDecision(writeOf(decision())));
        await run((ctx) => consentWrites(ctx).recordDecision(writeOf(decision({ consentId: "cns_2", givenAt: 2000 }))));

        const subjects = await run((ctx) => ctx.db.query("consent_subject").collect());
        const domains = await run((ctx) => ctx.db.query("consent_domain").collect());

        expect(subjects).toHaveLength(1);
        expect(domains).toHaveLength(1);
        await expect(run((ctx) => consentReads(ctx).findSubject(SUBJECT_ID))).resolves.toStrictEqual({ createdAt: 1, subjectId: SUBJECT_ID });
    });

    it("links a subject to an external user, and finds it by that user", async () => {
        expect.assertions(3);

        await run((ctx) => consentWrites(ctx).recordDecision(writeOf(decision())));
        await run((ctx) => consentWrites(ctx).recordDecision(writeOf(decision({ consentId: "cns_2", subjectId: "sub_2" }), "sub_2")));
        const linked = await run((ctx) =>
            consentWrites(ctx).linkSubject(
                SUBJECT_ID,
                { externalId: "user_7", identityProvider: "app", linkedAt: 5 },
                {
                    action: "subject.linked",
                    at: 5,
                    detail: "app",
                    subjectId: SUBJECT_ID,
                },
            ),
        );

        expect(linked).toBe(true);
        await expect(run((ctx) => consentReads(ctx).findSubject(SUBJECT_ID))).resolves.toMatchObject({ externalId: "user_7", identityProvider: "app" });
        await expect(run((ctx) => consentReads(ctx).findSubjectsByExternalId("user_7"))).resolves.toMatchObject([{ subjectId: SUBJECT_ID }]);
    });

    it("refuses a link to another user and writes no audit entry for it", async () => {
        expect.assertions(2);

        await run((ctx) => consentWrites(ctx).recordDecision(writeOf(decision())));
        await run((ctx) =>
            consentWrites(ctx).linkSubject(
                SUBJECT_ID,
                { externalId: "user_7", identityProvider: "app", linkedAt: 5 },
                { action: "subject.linked", at: 5, detail: "app", subjectId: SUBJECT_ID },
            ),
        );

        const linked = await run((ctx) =>
            consentWrites(ctx).linkSubject(
                SUBJECT_ID,
                { externalId: "user_8", identityProvider: "app", linkedAt: 6 },
                { action: "subject.linked", at: 6, detail: "app", subjectId: SUBJECT_ID },
            ),
        );
        const audits = await run((ctx) => ctx.db.query("consent_audit").collect());

        expect(linked).toBe(false);
        expect(audits).toHaveLength(2);
    });

    it("writes nothing when the subject to link does not exist", async () => {
        expect.assertions(2);

        const linked = await run((ctx) =>
            consentWrites(ctx).linkSubject(
                "sub_missing",
                { externalId: "user_7", identityProvider: "app", linkedAt: 5 },
                { action: "subject.linked", at: 5, detail: "app", subjectId: "sub_missing" },
            ),
        );

        expect(linked).toBe(false);
        await expect(run((ctx) => ctx.db.query("consent_subject").collect())).resolves.toStrictEqual([]);
    });
});
