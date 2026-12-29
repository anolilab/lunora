/**
 * The c15t 3.3.0 routes the docs client calls, as a Fetch handler over the consent store. The app mounts it from
 * an httpRouter action and binds the store to its tables. A request is checked against the `@c15t/schema` contract
 * before anything is written, and the contract tests check every response against the same schemas.
 */
import { patchSubjectInputSchema, subjectCookieBannerInputSchema, subjectIdSchema } from "@c15t/schema";
import type { BaseIssue } from "valibot";
import { minLength, object, pipe, safeParse } from "valibot";

import { onCloudflareEdge } from "../../../shared/on-cloudflare-edge";
import { readBodyTextCapped } from "../../../shared/read-body-text-capped";
import type { Refusal } from "./consent-decision";
import { checkDecision, checkTimestamp, isRefusal } from "./consent-decision";
import type { IdentityVerifier } from "./consent-identity";
import { bearerMatches, createIdentityVerifier } from "./consent-identity";
import type { ConsentPolicies, PolicyRules } from "./consent-policy";
import { createConsentPolicies, initBody, resolvePolicy } from "./consent-policy";
import type { ConsentRecord, ConsentStore, ConsentSubject, RecordConsentResult } from "./consent-record";
import { digestHex, recordConsent } from "./consent-record";

interface ConsentApiOptions {
    /** Presented as the bearer token of the `Authorization` header. Gates the list and check routes, and may link a subject without a token. */
    readonly apiKey?: string;
    /** The route prefix. Default `/c15t`, the base path of plan 695 D11. */
    readonly basePath?: string;
    /** Signs the identity tokens the app issues on sign-in. At least 32 bytes. Without it, only an API key can link. */
    readonly identitySigningKey?: string;
    readonly now?: () => number;
    /** The policy packs `GET /init` serves. Default: the recommended set from `@c15t/schema`. */
    readonly policyRules?: PolicyRules;
    /** Plan 695 D6: a link needs a verified token or the API key. Defaults to `true`. */
    readonly requireVerifiedLinks?: boolean;
    readonly store: ConsentStore;
}

type Handler = (request: Request) => Promise<Response>;

/** The c15t wire version this handler implements. */
const API_VERSION = "3.3.0";

const SUBJECT_ROUTE = /^\/subjects\/(?<id>[^/]+)$/u;

/** `sub_` and 17 base58 characters: the 96 random bits the client's generator puts in an ID. A shorter one is guessable. */
const SUBJECT_ID_FLOOR = object({ subjectId: pipe(subjectIdSchema, minLength(21, "The subject ID is too short")) });

const failure = (status: number, message: string, code: string, reason?: string): Response =>
    Response.json({ cause: reason === undefined ? { code } : { code, reason }, message }, { status });

const refuse = (refusal: Refusal): Response => failure(refusal.status, refusal.message, refusal.code, refusal.reason);

const alreadyLinked = (): Response => failure(409, "The subject is already linked to another user", "SUBJECT_ALREADY_LINKED");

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

/** A subject write is a few kilobytes. A larger body is refused before the schema sees it. */
const MAX_BODY_BYTES = 64 * 1024;

const tooLarge = (): Response => failure(413, "The request body is too large", "PAYLOAD_TOO_LARGE");

/**
 * The parsed body, or the response that refuses it. A declared `content-length` over the cap is refused before the
 * body is read; the reader stops at the cap, so a body that declares none is never buffered past it.
 */
const readJson = async (request: Request): Promise<Response | { readonly value: unknown }> => {
    if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
        return tooLarge();
    }

    let text: null | string;

    try {
        text = await readBodyTextCapped(request, MAX_BODY_BYTES);
    } catch {
        return failure(400, "The request body is not JSON", "INVALID_JSON");
    }

    // A chunked body declares no length, so the cap is enforced while the bytes arrive.
    if (text === null) {
        return tooLarge();
    }

    try {
        return { value: JSON.parse(text) };
    } catch {
        return failure(400, "The request body is not JSON", "INVALID_JSON");
    }
};

/** The schema allows `null` for an optional field; a record stores the field as absent. */
const orUndefined = <T>(value: null | T | undefined): T | undefined => value ?? undefined;

const withoutUndefined = <T extends Record<string, unknown>>(fields: T): Partial<T> =>
    Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as Partial<T>;

/** The browser's proof of a subject: a cookie holding the subject ID and a secret only the browser keeps. */
const PROOF_COOKIE = "c15t_proof";
const PROOF_MAX_AGE_SECONDS = 365 * 24 * 60 * 60;
const NO_PROOF = { storeIp: false, storeLanguage: false, storeUserAgent: false };

// eslint-disable-next-line n/no-unsupported-features/node-builtins -- WebCrypto is a global on Node 22 and workerd; the rule reads the bare name as node:crypto
const newSecret = (): string => [...crypto.getRandomValues(new Uint8Array(32))].map((byte) => byte.toString(16).padStart(2, "0")).join("");

const cookieValue = (header: null | string, name: string): string | undefined =>
    header
        ?.split(";")
        .map((pair) => pair.trim())
        .find((pair) => pair.startsWith(`${name}=`))
        ?.slice(name.length + 1);

/** Whether the request carries the secret whose digest the subject stores. A subject without a digest has no proof. */
const holdsProof = async (request: Request, subjectId: string, storedDigest: string | undefined): Promise<boolean> => {
    const presented = cookieValue(request.headers.get("cookie"), PROOF_COOKIE);
    const separator = presented?.indexOf(".") ?? -1;

    if (presented === undefined || storedDigest === undefined || separator < 0 || presented.slice(0, separator) !== subjectId) {
        return false;
    }

    return (await digestHex(presented.slice(separator + 1))) === storedDigest;
};

/** The field when the pack's proof config keeps it, and the request carries it. */
const kept = (value: null | string | undefined, keep: boolean): string | undefined => (keep ? (value ?? undefined) : undefined);

const postSubject = async (request: Request, deps: RouteDeps): Promise<Response> => {
    const { policies, store } = deps;
    const now = deps.now();
    const read = await readJson(request);

    if (read instanceof Response) {
        return read;
    }

    // v1 serves the cookie-banner path only. The policy-based and other-consent shapes are refused by this check.
    const parsed = safeParse(subjectCookieBannerInputSchema, read.value);

    if (!parsed.success) {
        return validationFailure(parsed.issues);
    }

    const input = parsed.output;

    const floor = safeParse(SUBJECT_ID_FLOOR, input);

    if (!floor.success) {
        return validationFailure(floor.issues);
    }

    // The banner models of the served packs are accepted. IAB needs its own policy handling and is refused.
    if (input.model === "iab") {
        return failure(400, `The consent model "${input.model}" is not supported yet`, "MODEL_UNSUPPORTED");
    }

    // A receipt is recorded as the client sent it. A clock more than ten minutes ahead of the server is refused, so
    // a retry of the same decision keeps the same consent id.
    const clock = checkTimestamp(input.givenAt, "givenAt", now);

    if (clock !== undefined) {
        return refuse(clock);
    }

    // The pack is the one the request's location gets, as `GET /init` serves it. A client that names another pack or
    // another version of it is refused as stale, so a new record cannot claim a pack that does not apply to the visitor.
    const policy = await resolvePolicy(policies, request.headers);

    if (policy === undefined) {
        return failure(400, "No policy pack applies to this request", "POLICY_UNRESOLVED");
    }

    const { policyId } = policy;

    // The pack's version, scope and receipts are checked before the Global Privacy Control override below rewrites the
    // preferences: an honest receipt of a grant must not be refused because the server then withholds it.
    const scoped = checkDecision(input, policy, now);

    if (isRefusal(scoped)) {
        return refuse(scoped);
    }

    // Under the Global Privacy Control signal the pack's listed categories are refused, whatever the client sent.
    const refused = input.gpc === true ? (policies.gpcDenied.get(policyId) ?? []) : [];
    const preferences = Object.fromEntries(Object.entries(scoped).map(([category, granted]) => [category, granted && !refused.includes(category)]));
    const proof = policies.proof.get(policyId) ?? NO_PROOF;

    // A new subject takes a secret. Its digest is stored, and the secret goes back to the browser in a cookie.
    const secret = (await store.findSubject(input.subjectId)) === undefined ? newSecret() : undefined;
    const secretHash = secret === undefined ? undefined : await digestHex(secret);

    const result: RecordConsentResult = await recordConsent(
        store,
        {
            host: input.domain,
            // Off the edge nothing overwrites the header, so a caller could write any address into the consent record.
            ipAddress: kept(onCloudflareEdge() ? request.headers.get("cf-connecting-ip") : undefined, proof.storeIp),
            policyId,
            preferences,
            subjectId: input.subjectId,
            type: input.type,
            userAgent: kept(request.headers.get("user-agent"), proof.storeUserAgent),
            givenAt: input.givenAt,
            choice: orUndefined(input.choice),
            consentAction: orUndefined(input.consentAction),
            country: orUndefined(input.country),
            fingerprint: orUndefined(input.fingerprint),
            gpc: orUndefined(input.gpc),
            language: kept(input.language, proof.storeLanguage),
            metadata: orUndefined(input.metadata),
            region: orUndefined(input.region),
            uiSource: orUndefined(input.uiSource),
        },
        now,
        secretHash,
    );

    const response = Response.json({
        appliedPreferences: result.record.preferences,
        consentId: result.record.consentId,
        domain: input.domain,
        domainId: result.record.domainId,
        givenAt: new Date(result.record.givenAt).toISOString(),
        metadata: result.record.metadata,
        ok: true,
        subjectId: result.record.subjectId,
        type: result.record.type,
        uiSource: result.record.uiSource,
    });

    // Set only when the stored subject holds this request's digest: a racing first request may have stored its own.
    const storedSubject = secret === undefined ? undefined : await store.findSubject(input.subjectId);

    if (secret !== undefined && storedSubject?.secretHash === secretHash) {
        response.headers.append(
            "set-cookie",
            `${PROOF_COOKIE}=${input.subjectId}.${secret}; Path=${deps.cookiePath}; HttpOnly; Secure; SameSite=Lax; Max-Age=${String(PROOF_MAX_AGE_SECONDS)}`,
        );
    }

    return response;
};

const consentItem = (record: ConsentRecord, ids: ReadonlySet<string>) => {
    return {
        choice: record.choice ?? null, // eslint-disable-line unicorn/no-null -- wire contract: c15t sends null for no recorded choice
        givenAt: new Date(record.givenAt).toISOString(),
        id: record.consentId,
        isLatestPolicy: ids.has(record.policyId),
        policyId: record.policyId,
        preferences: record.preferences,
        type: record.type,
    };
};

/** The link names the external user, so the subject read shows it only to the API key. */
const subjectView = (subject: ConsentSubject, keyed: boolean) =>
    withoutUndefined({
        createdAt: new Date(subject.createdAt).toISOString(),
        externalId: keyed ? subject.externalId : undefined,
        id: subject.subjectId,
        identityProvider: keyed ? subject.identityProvider : undefined,
    });

/**
 * Newest first by the server's receipt time, so a client clock cannot make an older withdrawal the latest decision.
 * Equal receipt times break on the consent id, so the order does not depend on the store.
 */
const newestFirst = (left: ConsentRecord, right: ConsentRecord): number => right.recordedAt - left.recordedAt || left.consentId.localeCompare(right.consentId);

/**
 * `isValid` is true when the newest decision of every requested type is under a pack being served. With no type
 * requested it is true, as the c15t backend answers it.
 */
const getSubject = async (
    subjectId: string,
    store: ConsentStore,
    policies: ConsentPolicies,
    types: ReadonlyArray<string>,
    keyed: boolean,
): Promise<Response> => {
    const id = safeParse(subjectIdSchema, subjectId);

    if (!id.success) {
        return validationFailure(id.issues);
    }

    const subject = await store.findSubject(subjectId);

    if (subject === undefined) {
        return failure(404, "The subject does not exist", "SUBJECT_NOT_FOUND");
    }

    const records = await store.listRecords(subjectId);
    const consents = records.filter((record) => types.length === 0 || types.includes(record.type)).map((record) => consentItem(record, policies.ids));

    return Response.json({
        consents,
        isValid: types.every((type) => {
            const latest = records.filter((record) => record.type === type).toSorted(newestFirst)[0];

            return latest !== undefined && policies.ids.has(latest.policyId);
        }),
        subject: subjectView(subject, keyed),
    });
};

interface LinkInput {
    readonly externalId: string;
    readonly identityProvider?: string;
    readonly identityToken?: string;
}

/**
 * The provider a link names, once the request has proved it. The API key is trusted as sent. Otherwise a verified
 * token names the user, and the body may name a provider only when the token names the same one.
 */
const proveLink = async (link: LinkInput, deps: LinkDeps, keyed: boolean): Promise<Response | { readonly provider?: string }> => {
    if (keyed || !deps.requireVerifiedLinks) {
        return { provider: link.identityProvider };
    }

    if (deps.verifier === undefined || link.identityToken === undefined) {
        return failure(401, "A verified identity token is required to link a subject", "IDENTITY_TOKEN_REQUIRED");
    }

    const claims = await deps.verifier(link.identityToken, deps.now);

    if (claims?.sub !== link.externalId || (link.identityProvider !== undefined && link.identityProvider !== claims.idp)) {
        return failure(401, "The identity token does not match this subject", "IDENTITY_TOKEN_INVALID");
    }

    return { provider: claims.idp };
};

/**
 * Links a subject to the external user it belongs to. A verified token names that user. The API key can link
 * without a token, for a server that has already authenticated the user. A subject linked to one user is not
 * re-linked to another.
 */
const patchSubject = async (request: Request, subjectId: string, deps: LinkDeps): Promise<Response> => {
    const id = safeParse(subjectIdSchema, subjectId);

    if (!id.success) {
        return validationFailure(id.issues);
    }

    const read = await readJson(request);

    if (read instanceof Response) {
        return read;
    }

    const parsed = safeParse(patchSubjectInputSchema, read.value);

    if (!parsed.success) {
        return validationFailure(parsed.issues);
    }

    // A server with the API key links without proof. Any other caller must hold the subject's proof cookie.
    const keyed = bearerMatches(request.headers.get("authorization"), deps.apiKey);
    const proof = await proveLink(parsed.output, deps, keyed);

    if (proof instanceof Response) {
        return proof;
    }

    const { externalId } = parsed.output;
    const { provider } = proof;

    const subject = await deps.store.findSubject(subjectId);

    if (subject === undefined) {
        return failure(404, "The subject does not exist", "SUBJECT_NOT_FOUND");
    }

    if (!keyed && !(await holdsProof(request, subjectId, subject.secretHash))) {
        return failure(401, "The subject's proof cookie is required to link it", "SUBJECT_PROOF_REQUIRED");
    }

    if (subject.externalId !== undefined && subject.externalId !== externalId) {
        return alreadyLinked();
    }

    // Linking the same user again changes nothing. A different provider is refused, so the stored one is never rewritten.
    if (subject.externalId === externalId) {
        const stored = subject.identityProvider ?? "unspecified";

        if (provider !== undefined && provider !== stored) {
            return failure(409, "The subject is already linked under another provider", "SUBJECT_ALREADY_LINKED");
        }

        return Response.json({ subject: { externalId, id: subjectId, identityProvider: stored } });
    }

    const linkProvider = provider ?? "unspecified";
    // The audit row names the provider, not the external ID, so it does not copy the user's identifier into a log.
    const linked = await deps.store.linkSubject(
        subjectId,
        { externalId, identityProvider: linkProvider, linkedAt: deps.now },
        { action: "subject.linked", at: deps.now, detail: linkProvider, subjectId },
    );

    if (!linked) {
        return alreadyLinked();
    }

    return Response.json({ subject: { externalId, id: subjectId, identityProvider: linkProvider } });
};

interface LinkDeps {
    readonly apiKey?: string;
    readonly now: number;
    readonly requireVerifiedLinks: boolean;
    readonly store: ConsentStore;
    readonly verifier?: IdentityVerifier;
}

/** Every subject linked to the external user, with each one's decisions. Needs the API key. */
const listSubjects = async (externalId: string, store: ConsentStore, policies: ConsentPolicies): Promise<Response> => {
    const subjects = await store.findSubjectsByExternalId(externalId);
    const views = await Promise.all(
        subjects.map(async (subject) => {
            const records = await store.listRecords(subject.subjectId);

            return {
                consents: records.map((record) => consentItem(record, policies.ids)),
                createdAt: new Date(subject.createdAt).toISOString(),
                externalId,
                id: subject.subjectId,
            };
        }),
    );

    return Response.json({ subjects: views });
};

/** Whether the latest decision for each type grants a category other than `necessary`, which is always on. */
const checkConsent = async (externalId: string, types: ReadonlyArray<string>, store: ConsentStore, policies: ConsentPolicies): Promise<Response> => {
    const subjects = await store.findSubjectsByExternalId(externalId);
    const recordLists = await Promise.all(subjects.map(async (subject) => store.listRecords(subject.subjectId)));
    const records = recordLists.flat();
    const results: Record<string, { hasConsent: boolean; isLatestPolicy: boolean }> = {};

    for (const type of types) {
        const latest = records.filter((record) => record.type === type).toSorted(newestFirst)[0];

        results[type] =
            latest === undefined
                ? { hasConsent: false, isLatestPolicy: false }
                : {
                      hasConsent: Object.entries(latest.preferences).some(([category, granted]) => category !== "necessary" && granted),
                      isLatestPolicy: policies.ids.has(latest.policyId),
                  };
    }

    return Response.json({ results });
};

/**
 * The caller's own details as the server sees them. `ip` is always null: plan 695 D10 stores the address only when
 * the policy's proof config asks for it, and that is a legal question still open.
 */
const status = (request: Request, now: number): Response => {
    const { headers } = request;

    return Response.json({
        client: {
            acceptLanguage: headers.get("accept-language"),
            ip: null, // eslint-disable-line unicorn/no-null -- wire contract: the address is not stored, plan 695 D10
            region: { countryCode: headers.get("cf-ipcountry"), regionCode: headers.get("cf-region-code") },
            userAgent: headers.get("user-agent"),
        },
        timestamp: new Date(now).toISOString(),
        version: API_VERSION,
    });
};

/** The value of a query parameter, or undefined when it is absent or empty. */
const queryValue = (searchParams: URLSearchParams, name: string): string | undefined => {
    const value = searchParams.get(name) ?? "";

    return value === "" ? undefined : value;
};

/** The comma-separated `type` parameter, trimmed. Empty when the caller names no type. */
const typeFilter = (searchParams: URLSearchParams): string[] =>
    (queryValue(searchParams, "type") ?? "")
        .split(",")
        .map((type) => type.trim())
        .filter((type) => type !== "");

const unauthorized = (): Response => failure(401, "The API key is required", "UNAUTHORIZED");

const notFound = (): Response => failure(404, "Not found", "NOT_FOUND");

/** The list and check routes read another user's decisions, so they answer only the API key. */
const listRoute = async (searchParams: URLSearchParams, store: ConsentStore, policies: ConsentPolicies): Promise<Response> => {
    const externalId = queryValue(searchParams, "externalId");

    if (externalId === undefined) {
        return failure(400, "externalId is required", "EXTERNAL_ID_REQUIRED");
    }

    return listSubjects(externalId, store, policies);
};

const checkRoute = async (searchParams: URLSearchParams, store: ConsentStore, policies: ConsentPolicies): Promise<Response> => {
    const externalId = queryValue(searchParams, "externalId");

    if (externalId === undefined) {
        return failure(400, "externalId is required", "EXTERNAL_ID_REQUIRED");
    }

    const types = typeFilter(searchParams);

    if (types.length === 0) {
        return failure(400, "type is required", "TYPE_REQUIRED");
    }

    return checkConsent(externalId, types, store, policies);
};

/** What every route reads. Built once per handler, so a request only adds its own clock reading. */
interface RouteDeps {
    readonly apiKey?: string;
    /** The path the proof cookie is scoped to: the route prefix, so the cookie goes to the consent routes only. */
    readonly cookiePath: string;
    readonly now: () => number;
    readonly policies: ConsentPolicies;
    readonly requireVerifiedLinks: boolean;
    readonly store: ConsentStore;
    readonly verifier?: IdentityVerifier;
}

const subjectRoute = async (request: Request, subjectId: string, deps: RouteDeps): Promise<Response> => {
    if (request.method === "GET") {
        const keyed = bearerMatches(request.headers.get("authorization"), deps.apiKey);

        return getSubject(subjectId, deps.store, deps.policies, typeFilter(new URL(request.url).searchParams), keyed);
    }

    if (request.method === "PATCH") {
        return patchSubject(request, subjectId, {
            apiKey: deps.apiKey,
            now: deps.now(),
            requireVerifiedLinks: deps.requireVerifiedLinks,
            store: deps.store,
            verifier: deps.verifier,
        });
    }

    return notFound();
};

const collectionRoute = async (request: Request, path: string, searchParams: URLSearchParams, deps: RouteDeps): Promise<Response> => {
    const keyed = bearerMatches(request.headers.get("authorization"), deps.apiKey);

    if (request.method === "POST" && path === "/subjects") {
        return postSubject(request, deps);
    }

    if (request.method === "GET" && path === "/status") {
        return status(request, deps.now());
    }

    if (request.method === "GET" && path === "/init") {
        return Response.json(await initBody(deps.policies, request.headers));
    }

    if (request.method === "GET" && path === "/subjects") {
        return keyed ? listRoute(searchParams, deps.store, deps.policies) : unauthorized();
    }

    if (request.method === "GET" && path === "/consents/check") {
        return keyed ? checkRoute(searchParams, deps.store, deps.policies) : unauthorized();
    }

    return notFound();
};

/** The prefix without trailing slashes. A trailing slash would make every route need `//`. */
const withoutTrailingSlashes = (prefix: string): string => {
    let end = prefix.length;

    while (end > 0 && prefix.charAt(end - 1) === "/") {
        end -= 1;
    }

    return prefix.slice(0, end);
};

const createConsentApi = (options: ConsentApiOptions): Handler => {
    const base = withoutTrailingSlashes(options.basePath ?? "/c15t");
    const deps: RouteDeps = {
        apiKey: options.apiKey,
        cookiePath: base === "" ? "/" : base,
        now: options.now ?? Date.now,
        policies: createConsentPolicies(options.policyRules),
        requireVerifiedLinks: options.requireVerifiedLinks ?? true,
        store: options.store,
        verifier: options.identitySigningKey === undefined ? undefined : createIdentityVerifier(options.identitySigningKey),
    };

    return async (request) => {
        const { pathname, searchParams } = new URL(request.url);

        if (!pathname.startsWith(`${base}/`)) {
            return notFound();
        }

        const path = pathname.slice(base.length);
        const subjectId = SUBJECT_ROUTE.exec(path)?.groups?.id;

        if (subjectId !== undefined) {
            return subjectRoute(request, subjectId, deps);
        }

        return collectionRoute(request, path, searchParams, deps);
    };
};

export type { ConsentApiOptions };
export { createConsentApi };
