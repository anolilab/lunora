/**
 * The c15t 3.3.0 routes the docs client calls, as a Fetch handler over the consent store. The app mounts it from
 * an httpRouter action and binds the store to its tables. A request is checked against the `@c15t/schema` contract
 * before anything is written, and the contract tests check every response against the same schemas.
 */
import { subjectCookieBannerInputSchema, subjectIdSchema } from "@c15t/schema";
import type { BaseIssue } from "valibot";
import { safeParse } from "valibot";

import type { ConsentRecord, ConsentStore, RecordConsentResult } from "./consent-record";
import { recordConsent } from "./consent-record";

interface ConsentApiOptions {
    /** The route prefix. Default `/c15t`, the base path of plan 695 D11. */
    readonly basePath?: string;
    /** The policy the server treats as current. A record made under another policy is not the latest. */
    readonly latestPolicyId: string;
    readonly now?: () => number;
    readonly store: ConsentStore;
}

type Handler = (request: Request) => Promise<Response>;

/** The c15t wire version this handler implements. */
const API_VERSION = "3.3.0";

const SUBJECT_ROUTE = /^\/subjects\/(?<id>[^/]+)$/u;

const failure = (status: number, message: string, code: string): Response => Response.json({ cause: { code }, message }, { status });

/**
 * Input that fails the schema keeps the upstream error shape, `fieldErrors` and `formErrors`, so the client can
 * show each message next to its field.
 */
const validationFailure = (issues: ReadonlyArray<BaseIssue<unknown>>): Response => {
    const fieldErrors: Record<string, string[]> = {};
    const formErrors: string[] = [];

    for (const issue of issues) {
        const key = issue.path?.[0]?.key;

        if (typeof key === "string") {
            fieldErrors[key] = [...(fieldErrors[key] ?? []), issue.message];
        } else {
            formErrors.push(issue.message);
        }
    }

    return Response.json({ cause: { code: "INPUT_VALIDATION_FAILED" }, fieldErrors, formErrors, message: "Invalid request" }, { status: 400 });
};

const readJson = async (request: Request): Promise<unknown> => {
    try {
        return await request.json();
    } catch {
        return undefined;
    }
};

/** The schema allows `null` for an optional field; a record stores the field as absent. */
const orUndefined = <T>(value: null | T | undefined): T | undefined => value ?? undefined;

const withoutUndefined = <T extends Record<string, unknown>>(fields: T): Partial<T> =>
    Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as Partial<T>;

const postSubject = async (request: Request, store: ConsentStore, latestPolicyId: string, now: number): Promise<Response> => {
    const body = await readJson(request);

    if (body === undefined) {
        return failure(400, "The request body is not JSON", "INVALID_JSON");
    }

    // v1 serves the cookie-banner path only. The policy-based and other-consent shapes are refused by this check.
    const parsed = safeParse(subjectCookieBannerInputSchema, body);

    if (!parsed.success) {
        return validationFailure(parsed.issues);
    }

    const input = parsed.output;

    // The consent model is opt-in in v1. The IAB and other models need their own policy handling.
    if (input.model !== undefined && input.model !== "opt-in") {
        return failure(400, `The consent model "${input.model}" is not supported yet`, "MODEL_UNSUPPORTED");
    }

    const result: RecordConsentResult = await recordConsent(
        store,
        {
            host: input.domain,
            policyId: input.policyId ?? latestPolicyId,
            preferences: input.preferences,
            subjectId: input.subjectId,
            type: input.type,
            givenAt: input.givenAt,
            choice: orUndefined(input.choice),
            consentAction: orUndefined(input.consentAction),
            country: orUndefined(input.country),
            fingerprint: orUndefined(input.fingerprint),
            gpc: orUndefined(input.gpc),
            language: orUndefined(input.language),
            metadata: orUndefined(input.metadata),
            region: orUndefined(input.region),
            uiSource: orUndefined(input.uiSource),
        },
        now,
    );

    return Response.json({
        appliedPreferences: result.record.preferences,
        consentId: result.record.consentId,
        domain: input.domain,
        domainId: result.record.domainId,
        givenAt: new Date(result.record.givenAt).toISOString(),
        metadata: input.metadata,
        ok: true,
        subjectId: result.record.subjectId,
        type: result.record.type,
        uiSource: result.record.uiSource,
    });
};

const consentItem = (record: ConsentRecord, latestPolicyId: string) => {
    return {
        choice: record.choice ?? null, // eslint-disable-line unicorn/no-null -- wire contract: c15t sends null for no recorded choice
        givenAt: new Date(record.givenAt).toISOString(),
        id: record.consentId,
        isLatestPolicy: record.policyId === latestPolicyId,
        policyId: record.policyId,
        preferences: record.preferences,
        type: record.type,
    };
};

const getSubject = async (subjectId: string, store: ConsentStore, latestPolicyId: string): Promise<Response> => {
    const id = safeParse(subjectIdSchema, subjectId);

    if (!id.success) {
        return validationFailure(id.issues);
    }

    const subject = await store.findSubject(subjectId);

    if (subject === undefined) {
        return failure(404, "The subject does not exist", "SUBJECT_NOT_FOUND");
    }

    const records = await store.listRecords(subjectId);

    return Response.json({
        consents: records.map((record) => consentItem(record, latestPolicyId)),
        isValid: records.length > 0,
        subject: withoutUndefined({
            createdAt: new Date(subject.createdAt).toISOString(),
            externalId: subject.externalId,
            id: subject.subjectId,
            identityProvider: subject.identityProvider,
        }),
    });
};

/**
 * The caller's own details as the server sees them. `ip` is always null: plan 695 D10 stores the address only when
 * the policy's proof config asks for it, and that is a legal question still open.
 */
const status = (request: Request, now: number): Response => {
    const { headers } = request;
    const country = headers.get("x-c15t-country") ?? headers.get("cf-ipcountry");
    const region = headers.get("x-c15t-region");

    return Response.json({
        client: {
            acceptLanguage: headers.get("accept-language"),
            ip: null, // eslint-disable-line unicorn/no-null -- wire contract: the address is not stored, plan 695 D10
            region: { countryCode: country ?? null, regionCode: region ?? null }, // eslint-disable-line unicorn/no-null -- wire contract: null when the edge sent no value
            userAgent: headers.get("user-agent"),
        },
        timestamp: new Date(now).toISOString(),
        version: API_VERSION,
    });
};

const createConsentApi = (options: ConsentApiOptions): Handler => {
    const base = options.basePath ?? "/c15t";
    const now = options.now ?? Date.now;

    return async (request) => {
        const { pathname } = new URL(request.url);

        if (!pathname.startsWith(`${base}/`)) {
            return failure(404, "Not found", "NOT_FOUND");
        }

        const route = pathname.slice(base.length);

        if (request.method === "POST" && route === "/subjects") {
            return postSubject(request, options.store, options.latestPolicyId, now());
        }

        const subject = SUBJECT_ROUTE.exec(route);

        if (request.method === "GET" && subject?.groups?.id !== undefined) {
            return getSubject(subject.groups.id, options.store, options.latestPolicyId);
        }

        if (request.method === "GET" && route === "/status") {
            return status(request, now());
        }

        return failure(404, "Not found", "NOT_FOUND");
    };
};

export type { ConsentApiOptions };
export { createConsentApi };
