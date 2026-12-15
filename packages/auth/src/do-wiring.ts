/**
 * The worker half of DO-backed auth: what `authHandler` and `resolveIdentity` become
 * when the auth tables live inside a Durable Object.
 *
 * ## Why this is a package function and not codegen output
 *
 * It used to be emitted inline by `@lunora/codegen` as a template string. Logic in a
 * template literal cannot be unit-tested — it is only ever typechecked after
 * generation, so a wrong header name or a mis-built URL compiles cleanly and fails in
 * production. Here it is ordinary code with ordinary tests, and codegen emits a call.
 */
import { LunoraError } from "@lunora/errors";

import { pinToJurisdiction } from "../../../shared/jurisdiction-pin";
import type { AuthAuditEntry, AuthAuditReader } from "./audit";
import { INTERNAL_SECRET_HEADER, READ_AUDIT_PATH, RESOLVE_SESSION_PATH } from "./auth-do";
import type { AuthDataPortLike } from "./data-port";
import { createDoAuthDataPort } from "./data-port";
import { isDiscoveryRequest, unlessNotFound } from "./discovery";
import { DEFAULT_AUTH_BASE_PATH, isAuthRoutePath } from "./handler";
import type { AuthJurisdictionMove } from "./jurisdiction-move";
import { createAuthJurisdictionMove, MOVE_PATH } from "./jurisdiction-move";
import type { SessionIdentity } from "./session-identity";
import { validClaimNames } from "./session-identity";

/**
 * Copy the declared claims the object answered with onto the identity. The reply is a
 * JSON body, so each value is narrowed here rather than trusted — to the same
 * string / boolean / finite-number set `resolveSessionIdentity` emits, the empty
 * string included, so both wirings return the same identity. A name the session
 * already sets is left alone; only own properties count, so a column named
 * `constructor` or `toString` is not mistaken for one.
 * @param identity The identity built from the session claims.
 * @param body The object's reply.
 * @param claims The declared column names the object was asked for.
 * @returns The identity, with the declared claims added.
 */
const copyDeclaredClaims = (identity: SessionIdentity, body: Record<string, unknown>, claims: ReadonlyArray<string>): SessionIdentity => {
    const extra: Record<string, string | number | boolean> = {};

    for (const claim of claims) {
        const value = body[claim];

        if (Object.hasOwn(identity, claim)) {
            continue;
        }

        if (typeof value === "boolean" || typeof value === "string" || (typeof value === "number" && Number.isFinite(value))) {
            extra[claim] = value;
        }
    }

    return Object.assign(identity, extra);
};

/** The slice of a Durable Object namespace this needs — structural, so tests need no runtime. */
export interface AuthNamespaceLike {
    // eslint-disable-next-line @typescript-eslint/method-signature-style -- method syntax keeps the parameter bivariant: a real `DurableObjectNamespace` takes a `DurableObjectId`, not `unknown`
    get(this: void, id: unknown): { fetch: (request: Request) => Promise<Response> };
    // eslint-disable-next-line @typescript-eslint/method-signature-style -- method syntax keeps the parameter bivariant: a real `DurableObjectNamespace` takes a `DurableObjectId`, not `unknown`
    idFromName(this: void, name: string): unknown;
    /** Jurisdiction-restricted subnamespace. Optional only so older binding types still fit; {@link createDoAuthWiring} fails closed without it when a jurisdiction is set. */
    // eslint-disable-next-line @typescript-eslint/method-signature-style -- method syntax keeps the parameter bivariant: a real `DurableObjectNamespace` takes a `DurableObjectId`, not `unknown`
    jurisdiction?(this: void, jurisdiction: AuthJurisdiction): AuthNamespaceLike;
}

/**
 * Cloudflare Durable Object data-residency jurisdiction. Widening union —
 * Cloudflare adds values over time.
 */
export type AuthJurisdiction = "eu" | "fedramp" | "us";

/** What {@link createDoAuthWiring} needs, already resolved against `env`. */
export interface DoAuthWiringOptions {
    /**
     * App-declared user columns to forward onto the identity, the same names the D1
     * wiring passes to `resolveSessionIdentity`. Sent to the object as the `claims`
     * query parameter on the internal session route. Empty or absent: none forwarded.
     */
    claims?: ReadonlyArray<string>;

    /**
     * The OAuth discovery paths the object serves outside `/api/auth` —
     * `authDiscoveryPaths(options)` over the same auth options the object builds.
     * Derived in the worker so a probe of any other path never costs a round-trip
     * to the object. Empty or absent: nothing is forwarded.
     */
    discoveryPaths?: ReadonlyArray<string>;

    /**
     * The Worker's `env`, read only to tell a development runtime (which cannot
     * pin a jurisdiction, so runs un-pinned with one logged line) from a deployed
     * one. Codegen passes it with `jurisdiction`.
     */
    env?: unknown;

    /**
     * Shared secret presented on the object's internal session route. `undefined`
     * means identity resolution fails closed — see {@link DoAuthWiring.resolveIdentity}.
     */
    internalSecret: string | undefined;

    /**
     * Pin the auth object to a data-residency jurisdiction — pass the worker's
     * `jurisdiction`. The object holds users, sessions, and credentials, so it must
     * live where the rest of the app's data does. The same name maps to a different
     * object per jurisdiction, so toggling this on an existing deployment starts a
     * fresh, empty auth object.
     */
    jurisdiction?: AuthJurisdiction;

    /** The bound namespace, or `undefined` when the binding is absent from `env`. */
    namespace: AuthNamespaceLike | undefined;

    /**
     * Name of the object instance holding the auth tables. Defaults to `"auth"`.
     *
     * One object owns the whole auth schema, so this exists to let an app pick the
     * name (or run separate objects per deployment/tenant) rather than being pinned to
     * a hardcoded one.
     */
    objectName?: string;
}

/** The worker options DO-backed auth replaces. */
export interface DoAuthWiring {
    /**
     * Reads the audit log out of the object, so the studio's audit feed works in DO
     * mode. Answers an empty page rather than throwing when the object is unreachable
     * or no secret is configured — an unavailable feed should read as empty, not 500
     * the studio.
     */
    auditReader: AuthAuditReader;

    /**
     * Forwards `/api/auth/*` to the object; `undefined` for anything else.
     *
     * The base path is fixed. It was configurable on both halves of DO-backed auth
     * and settable on neither: codegen's `AuthDeclaration` has no field for it, so
     * the emitted `createDoAuthWiring(...)` never passed one and an `AuthDO`
     * subclass that set its own served nothing.
     */
    authHandler: (request: Request) => Promise<Response | undefined>;

    /**
     * Reads every table of the object out, and writes rows back, for the worker's
     * admin export / import (`authData`). Present only with an internal secret and
     * a bound namespace; reaches the pinned object when auth is pinned.
     */
    dataPort?: AuthDataPortLike;

    /**
     * Forwards a `GET`/`HEAD` for one of {@link DoAuthWiringOptions.discoveryPaths}
     * to the object; `undefined` for anything else, and for the object's 404. The
     * worker calls it only after the app's own routes missed.
     */
    discoveryHandler: (request: Request) => Promise<Response | undefined>;

    /**
     * Copy the auth tables from the un-pinned object into the pinned one, and later
     * purge the un-pinned copy. Present only when a `jurisdiction` is set. Backs the
     * worker's `copyAuthToJurisdiction` and `purgeUnpinnedAuth` admin ops.
     */
    jurisdictionMove?: AuthJurisdictionMove;

    /**
     * Resolves a request's identity by asking the object. `null` when anonymous,
     * unreachable, or ungated.
     *
     * The claims are the D1 wiring's ({@link SessionIdentity}); each is absent when
     * the session does not carry it.
     */
    resolveIdentity: (request: Request) => Promise<SessionIdentity | null>;
}

/**
 * Build the worker-side wiring for an auth Durable Object.
 *
 * Every failure path answers "not authenticated" rather than throwing: this runs on
 * the request path for every request that touches `ctx.auth`, and a throw there would
 * turn a misconfiguration into a 500 on traffic that has nothing to do with auth.
 * The exception is a `jurisdiction` the namespace cannot express, which throws here.
 * @param options The resolved namespace, secret, and names.
 * @returns The `authHandler` / `resolveIdentity` pair.
 */
export const createDoAuthWiring = (options: DoAuthWiringOptions): DoAuthWiring => {
    const { env, internalSecret, jurisdiction, objectName = "auth" } = options;
    const claims: ReadonlyArray<string> = validClaimNames(options.claims);
    const discoveryPaths: ReadonlySet<string> = new Set(options.discoveryPaths);
    const unpinned = options.namespace;
    let { namespace } = options;

    // The one throw here, and deliberately at construction: a residency pin that
    // cannot be honoured is a deployment bug. Degrading to "not authenticated"
    // would hide it, and falling back to the unrestricted namespace would put the
    // auth tables outside the jurisdiction the app declared.
    //
    // The exception is development: the local runtime cannot pin and throws "not
    // implemented", so auth runs against the un-pinned object (see `shared/jurisdiction-pin.ts`).
    if (namespace && jurisdiction !== undefined) {
        namespace = pinToJurisdiction(namespace, jurisdiction, { env, label: "@lunora/auth" });
    }

    /** The object's stub, or `undefined` when the binding is missing. */
    const stub = (): undefined | { fetch: (request: Request) => Promise<Response> } => {
        if (!namespace) {
            return undefined;
        }

        return namespace.get(namespace.idFromName(objectName));
    };

    /**
     * POST a JSON body to one of the object's internal routes, with the secret header.
     * `undefined` when the call cannot be made or the object refused it.
     */
    const callInternal = async (path: string, origin: string, body: unknown): Promise<Response | undefined> => {
        if (!internalSecret) {
            return undefined;
        }

        const target = stub();

        if (!target) {
            return undefined;
        }

        const response = await target.fetch(
            new Request(new URL(path, origin), {
                body: JSON.stringify(body),
                headers: { "content-type": "application/json", [INTERNAL_SECRET_HEADER]: internalSecret },
                method: "POST",
            }),
        );

        return response.ok ? response : undefined;
    };

    // Only a pinned object has an un-pinned twin to copy from. When development skipped the
    // pin (see above) both names resolve to the one object, and copying it onto itself and
    // then purging the "source" would erase it, so there is no move to offer.
    const pinned = namespace;
    const jurisdictionMove =
        unpinned && pinned && pinned !== unpinned && jurisdiction !== undefined
            ? createAuthJurisdictionMove(async (side, body) => {
                  if (!internalSecret) {
                      throw new LunoraError(
                          "AUTH_MOVE_NOT_CONFIGURED",
                          "copying the auth object needs its internal secret; set the auth object's `internalSecret`",
                      );
                  }

                  const from = side === "source" ? unpinned : pinned;

                  return from.get(from.idFromName(objectName)).fetch(
                      new Request(new URL(MOVE_PATH, "https://auth-do.invalid"), {
                          body: JSON.stringify(body),
                          headers: { "content-type": "application/json", [INTERNAL_SECRET_HEADER]: internalSecret },
                          method: "POST",
                      }),
                  );
              })
            : undefined;

    const dataPort =
        internalSecret && pinned
            ? createDoAuthDataPort(async (body) =>
                  pinned.get(pinned.idFromName(objectName)).fetch(
                      new Request(new URL(MOVE_PATH, "https://auth-do.invalid"), {
                          body: JSON.stringify(body),
                          headers: { "content-type": "application/json", [INTERNAL_SECRET_HEADER]: internalSecret },
                          method: "POST",
                      }),
                  ),
              )
            : undefined;

    return {
        ...(dataPort === undefined ? {} : { dataPort }),
        ...(jurisdictionMove === undefined ? {} : { jurisdictionMove }),
        auditReader: {
            read: async (readOptions) => {
                // No request in scope here (the studio calls this out of band), so the
                // origin is a placeholder the object never reads — only the path matters.
                const response = await callInternal(READ_AUDIT_PATH, "https://auth-do.invalid", readOptions);

                if (!response) {
                    return [];
                }

                const body: null | { entries?: AuthAuditEntry[] } = await response.json();

                return body?.entries ?? [];
            },
        },
        authHandler: async (request) => {
            // Only auth routes go to the object; everything else falls through to the
            // Lunora worker exactly as it does in D1 mode.
            if (!isAuthRoutePath(new URL(request.url).pathname, DEFAULT_AUTH_BASE_PATH)) {
                return undefined;
            }

            return stub()?.fetch(request);
        },
        discoveryHandler: async (request) => {
            if (!isDiscoveryRequest(request, discoveryPaths)) {
                return undefined;
            }

            return unlessNotFound(await stub()?.fetch(request));
        },
        resolveIdentity: async (request) => {
            // Fail closed on a missing secret. The object would refuse the call anyway;
            // returning `null` here makes that an anonymous request rather than a
            // round-trip that is guaranteed to 401.
            if (!internalSecret) {
                // eslint-disable-next-line unicorn/no-null -- `resolveIdentity` returns `null` for an anonymous request; `undefined` is a different signal
                return null;
            }

            const target = stub();

            if (!target) {
                // eslint-disable-next-line unicorn/no-null -- anonymous: see above
                return null;
            }

            // Forward the caller's headers so the session cookie reaches the object,
            // then add the secret that authorises the question.
            const headers = new Headers(request.headers);

            headers.set(INTERNAL_SECRET_HEADER, internalSecret);

            const sessionUrl = new URL(RESOLVE_SESSION_PATH, request.url);

            if (claims.length > 0) {
                sessionUrl.searchParams.set("claims", claims.join(","));
            }

            const response = await target.fetch(new Request(sessionUrl, { headers }));

            if (!response.ok) {
                // eslint-disable-next-line unicorn/no-null -- anonymous: see above
                return null;
            }

            // The object is trusted, but its reply is still a JSON body: narrow each
            // claim rather than cast, and drop an absent one rather than forward it as
            // `undefined`, so the claims header stays minimal.
            const body: null | Record<string, unknown> = await response.json();
            const userId = body?.["userId"];

            if (!body || typeof userId !== "string" || userId.length === 0) {
                // eslint-disable-next-line unicorn/no-null -- anonymous: see above
                return null;
            }

            const identity: SessionIdentity = { userId };

            for (const claim of ["email", "name", "orgId", "role", "teamId"] as const) {
                const value = body[claim];

                if (typeof value === "string" && value.length > 0) {
                    identity[claim] = value;
                }
            }

            if (typeof body["expiresAtMs"] === "number" && Number.isFinite(body["expiresAtMs"])) {
                identity.expiresAtMs = body["expiresAtMs"];
            }

            return copyDeclaredClaims(identity, body, claims);
        },
    };
};
