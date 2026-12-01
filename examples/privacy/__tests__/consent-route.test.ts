/**
 * The c15t consent route mounted on the example's `httpRouter`, on the in-memory harness. The route's runners call
 * the harness's own transactions, so a request reaches the same internal functions a deployed Worker calls, and the
 * rows it writes are read back from the tables.
 */
import { readFileSync } from "node:fs";

import { lunoraTest } from "@lunora/testing";
import type { HttpActionCtx } from "lunorash/server";
import { beforeEach, describe, expect, it } from "vitest";

import type { MutationCtx } from "../lunora/_generated/server.js";
import {
    findDomain,
    findRecord,
    findSubject,
    findSubjectsByExternalId,
    insertAudit,
    insertDomain,
    insertRecord,
    insertSubject,
    linkSubject,
    listRecords,
} from "../lunora/consent";
import { app } from "../lunora/http";
import schema from "../lunora/schema";

type Harness = ReturnType<typeof lunoraTest>;

interface CapturedExchange {
    readonly body: Record<string, unknown>;
    readonly scenario: string;
}

/** The captured docs-client requests the package's contract tests replay. The first banner decision is the one posted here. */
const captured = JSON.parse(readFileSync(new URL("../../../packages/privacy/__tests__/fixtures/c15t-3.3.0-subjects.json", import.meta.url), "utf8")) as {
    exchanges: CapturedExchange[];
};
const banner = captured.exchanges.find((exchange) => exchange.body.model !== "iab");

if (banner === undefined) {
    throw new Error("the captured fixture has no banner decision");
}

const BASE = "https://docs.example/c15t";
const CONSENT_RECORD = "consent_record";
const CONSENT_AUDIT = "consent_audit";
const PREFIX = /^consent:/u;

/** The harness context lacks the `orm` surface codegen adds to `MutationCtx`. The route reads only `db`, so the cast bridges that gap. */
const appCtx = (ctx: unknown): MutationCtx => ctx as MutationCtx;

/** A generated function reference, as `internal.consent.<name>` carries it. */
interface Reference {
    readonly __lunoraRef: string;
}

/**
 * The route passes the generated references, which a deployed runtime resolves. The harness calls the functions
 * themselves, so each reference is mapped back to its export here.
 */
const FUNCTIONS: Readonly<Record<string, unknown>> = {
    findDomain,
    findRecord,
    findSubject,
    findSubjectsByExternalId,
    insertAudit,
    insertDomain,
    insertRecord,
    insertSubject,
    linkSubject,
    listRecords,
};

/** The body of a response, typed as the test expects it. The route's contract is checked in the package's own tests. */
const bodyOf = async <T>(response: Response): Promise<T> => await response.json();

interface Accepted {
    readonly consentId: string;
}

interface Subject {
    readonly consents: { readonly id: string; readonly preferences: Record<string, boolean> }[];
    readonly isValid: boolean;
}

const functionOf = (reference: Reference): unknown => FUNCTIONS[reference.__lunoraRef.replace(PREFIX, "")];

describe("the c15t consent route on the example's httpRouter", () => {
    let t: Harness;
    let env: { __lunoraCtx: HttpActionCtx };

    beforeEach(() => {
        t = lunoraTest(schema);
        // An httpAction's runners forward to the same internal functions a deployed action calls. The route uses only these two.
        env = {
            __lunoraCtx: {
                runMutation: async (reference: Reference, args: unknown) =>
                    t.run(async (ctx) => appCtx(ctx).runMutation(functionOf(reference) as Parameters<MutationCtx["runMutation"]>[0], args as never)),
                runQuery: async (reference: Reference, args: unknown) =>
                    t.run(async (ctx) => appCtx(ctx).runQuery(functionOf(reference) as Parameters<MutationCtx["runQuery"]>[0], args as never)),
            } as unknown as HttpActionCtx,
        };
    });

    const send = (path: string, init?: RequestInit): Promise<Response> => Promise.resolve(app.fetch(new Request(`${BASE}${path}`, init), env));

    const post = (body: unknown): Promise<Response> =>
        send("/subjects", { body: JSON.stringify(body), headers: { "content-type": "application/json" }, method: "POST" });

    const rowCount = (table: string): Promise<number> =>
        t.run(async (ctx) => {
            const rows = await appCtx(ctx)
                .db.query(table as "consent_record")
                .collect();

            return rows.length;
        });

    it("stores a captured banner decision and reads it back through the subject route", async () => {
        expect.assertions(7);

        const posted = await post(banner.body);
        const accepted = await bodyOf<Accepted>(posted);

        expect(posted.status).toBe(200);
        expect(accepted).toMatchObject({ ok: true, subjectId: banner.body.subjectId, type: "cookie_banner" });

        const read = await send(`/subjects/${String(banner.body.subjectId)}?type=cookie_banner`);
        const subject = await bodyOf<Subject>(read);

        expect(read.status).toBe(200);
        expect(subject.consents.map((consent) => consent.id)).toStrictEqual([accepted.consentId]);
        expect(subject.consents[0]?.preferences).toStrictEqual(banner.body.preferences);
        expect(subject.isValid).toBe(true);
        await expect(rowCount(CONSENT_RECORD)).resolves.toBe(1);
    });

    it("writes nothing for a retry of the same decision", async () => {
        expect.assertions(3);

        const first = await bodyOf<Accepted>(await post(banner.body));
        const second = await bodyOf<Accepted>(await post(banner.body));

        expect(second.consentId).toBe(first.consentId);
        await expect(rowCount(CONSENT_RECORD)).resolves.toBe(1);
        await expect(rowCount(CONSENT_AUDIT)).resolves.toBe(1);
    });

    it("refuses a decision whose clock runs more than ten minutes ahead of the server", async () => {
        expect.assertions(2);

        const response = await post({ ...banner.body, givenAt: Date.now() + 3_600_000 });

        expect(response.status).toBe(400);
        await expect(rowCount(CONSENT_RECORD)).resolves.toBe(0);
    });

    it("answers the keyed list route with 401 when no API key is configured", async () => {
        expect.assertions(1);

        const response = await send("/subjects?externalId=user_7");

        expect(response.status).toBe(401);
    });

    it("answers an unknown path under the prefix with 404", async () => {
        expect.assertions(1);

        const response = await send("/nope");

        expect(response.status).toBe(404);
    });
});
