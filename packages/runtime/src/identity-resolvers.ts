/**
 * Identity-resolver layer — the generic, scheme-agnostic vocabulary for turning
 * an inbound request into a {@link ResolvedIdentity}, composing several such
 * verifiers, and validating their output against a declared claim contract at
 * the worker's trust boundary.
 *
 * `ResolvedIdentity` and the contract-gate wiring (`wrapResolverWithContract`)
 * were moved here from `create-worker.ts` (which re-exports the public names) so
 * the cohesive identity concern lives in its own module, mirroring the sibling
 * `*-admin-routes.ts` extraction pattern; `composeIdentityResolvers`/`routeIdentityResolvers` are
 * new in this module. Everything here is dependency-free of `createWorker`
 * internals; `IdentityContractLike` is a deliberate structural projection of
 * `@lunora/server`'s `IdentityContract` so `@lunora/runtime` stays free of an
 * `@lunora/server` dependency.
 *
 * Note: `@lunora/cloudflare-access` exports a similarly-purposed `composeResolvers`,
 * but it is a *variadic* first-match-wins helper for its own resolvers (returns the
 * anonymous sentinel, no options). These `*IdentityResolvers` combinators take a
 * resolver array plus error-mode options and are fail-closed — intentionally
 * separate primitives with distinct names to avoid confusing the two.
 */

import { isLunoraError } from "@lunora/errors";

import type { ExecutionContextLike } from "../../../shared/execution-context";
import { LunoraError } from "./errors";

/**
 * Identity resolved from the inbound request by `WorkerOptions.resolveIdentity`.
 *
 * The `userId` field is special — it becomes `ctx.auth.userId` inside the
 * Durable Object. Any other keys (`email`, `name`, custom roles, etc.) are
 * forwarded verbatim as `ctx.auth.getIdentity()`'s return value.
 *
 * Return `null` to signal that the request is anonymous; the runtime will
 * skip both `x-lunora-userid` and `x-lunora-identity` headers, and
 * `ctx.auth.userId` will be `undefined` on the shard side.
 *
 * Throw when the resolver could not tell who is calling (the auth database is
 * unreachable, a key set did not load): `null` would run the call as anonymous.
 * The runtime answers a throw `IDENTITY_UNAVAILABLE` / 503 and logs the error on
 * the server only, and a client keeps a queued write and retries it. A
 * `LunoraError` with a 4xx status is a verdict and passes through as thrown.
 *
 * A credential that verified but has EXPIRED is not anonymous: return the
 * identity with its past `exp` / `expiresAtMs` (or throw
 * `new LunoraError("…", { code: "TOKEN_EXPIRED", status: 401 })`). The runtime
 * answers an HTTP call with `TOKEN_EXPIRED` / 401 and drops a socket with close
 * code 4001, which is what tells a client to refresh and re-send — returning
 * `null` instead runs the call anonymous, and the app's own `UNAUTHORIZED`
 * check reads to the client as a verdict on the call.
 */
interface ResolvedIdentity {
    /** Arbitrary additional claims. Must be JSON-serialisable. */
    [key: string]: unknown;

    /**
     * JWT-standard expiry in epoch SECONDS. When present (and `expiresAtMs` is
     * absent), it is the credential's expiry: an HTTP call made after it is
     * refused with `TOKEN_EXPIRED` / 401, and the DO drops a socket once it lapses.
     */
    exp?: number;

    /**
     * Credential expiry in epoch MILLISECONDS. Preferred over `exp` when both
     * are present, with the same effect; omit for non-expiring sessions.
     */
    expiresAtMs?: number;

    /** Stable user identifier (e.g. `"user_2k3..."` or `"u_42"`). */
    userId: string;
}

/**
 * A verifier that turns an inbound request into a {@link ResolvedIdentity} (or
 * `null` for anonymous). Structurally identical to `WorkerOptions.resolveIdentity`,
 * so `.auth()`'s better-auth session resolver, a signed-preview-link verifier, a
 * per-tenant bearer check, an upstream-JWT reader, … are all just `IdentityResolver`s
 * — the identity layer is generic over every scheme, not coupled to any one.
 *
 * The optional third argument is the request's `ExecutionContext`, for a scheme
 * whose credential the platform supplies out-of-band rather than on the request
 * (`context.access` under Worker-scoped Cloudflare Access). It is `undefined`
 * wherever the host gave the worker no context.
 */
type IdentityResolver = (request: Request, env: unknown, context?: ExecutionContextLike) => Promise<ResolvedIdentity | null> | ResolvedIdentity | null;

/** Error policy for {@link composeIdentityResolvers} when a participant resolver throws. */
type ComposeIdentityResolversErrorMode = "fail-closed" | "skip";

/** Options for {@link composeIdentityResolvers}. */
interface ComposeIdentityResolversOptions {
    /**
     * What to do when a resolver throws. `"fail-closed"` (default, safe)
     * re-throws so a broken verifier fails the request rather than silently
     * falling through to a weaker one; `"skip"` swallows the error and tries the
     * next resolver (use only when a resolver's failure genuinely means "not my
     * scheme").
     */
    readonly onError?: ComposeIdentityResolversErrorMode;
}

/**
 * Compose several {@link IdentityResolver}s into one, first-match-wins: each is
 * tried in order and the first that returns a non-null identity short-circuits.
 * Generic over every scheme — the better-auth session resolver (obtained via the
 * builder's `derived.resolveIdentity` escape hatch) is just one entry in the list,
 * so composition never means losing it.
 *
 * A resolver that throws is handled per {@link ComposeIdentityResolversOptions.onError}
 * (default `"fail-closed"`: the error propagates).
 */
const composeIdentityResolvers = (resolvers: ReadonlyArray<IdentityResolver>, options: ComposeIdentityResolversOptions = {}): IdentityResolver => {
    const onError: ComposeIdentityResolversErrorMode = options.onError ?? "fail-closed";

    return async (request: Request, env: unknown, context?: ExecutionContextLike): Promise<ResolvedIdentity | null> => {
        for (const resolver of resolvers) {
            let resolved: ResolvedIdentity | null;

            try {
                // eslint-disable-next-line no-await-in-loop -- ordered first-match-wins: a later resolver must not run until the earlier one has settled (and short-circuit on the first hit)
                resolved = await resolver(request, env, context);
            } catch (error: unknown) {
                if (onError === "skip") {
                    continue;
                }

                throw error;
            }

            if (resolved) {
                return resolved;
            }
        }

        // eslint-disable-next-line unicorn/no-null -- `null` is the resolver contract's anonymous sentinel (matches WorkerOptions.resolveIdentity)
        return null;
    };
};

/**
 * A thin, generic helper over {@link composeIdentityResolvers} for the per-route case:
 * pick a resolver by `new URL(request.url).pathname`. Keys are matched by longest
 * path prefix; `"*"` is the fallback. Still fully generic — a route→resolver map,
 * with no portal / preview / tenant concepts baked in (those live in the app's
 * own resolvers).
 * @example
 * routeIdentityResolvers({ "/admin": adminResolver, "/partner": partnerResolver, "*": sessionResolver })
 */
const routeIdentityResolvers = (routes: Record<string, IdentityResolver>): IdentityResolver => {
    // Longest-prefix first so `/admin/x` prefers `/admin` over a shorter match;
    // `"*"` is excluded here and only used as the explicit fallback below.
    const prefixes = Object.keys(routes)
        .filter((key) => key !== "*")
        .toSorted((a, b) => b.length - a.length);

    return (request: Request, env: unknown, context?: ExecutionContextLike): Promise<ResolvedIdentity | null> | ResolvedIdentity | null => {
        const { pathname } = new URL(request.url);
        const matched = prefixes.find((prefix) => pathname === prefix || pathname.startsWith(prefix.endsWith("/") ? prefix : `${prefix}/`));
        const resolver = matched === undefined ? routes["*"] : routes[matched];

        if (resolver === undefined) {
            // eslint-disable-next-line unicorn/no-null -- anonymous sentinel: no route matched and no `"*"` fallback declared
            return null;
        }

        return resolver(request, env, context);
    };
};

/**
 * Call the app's resolver, answering a throw with the retryable `IDENTITY_UNAVAILABLE` (503).
 *
 * `null` is the resolver's way to say "anonymous"; a throw means it could not tell. Left alone, that throw reaches the
 * client as a 500 `INTERNAL` (or whatever code the app picked), which a client reads as a verdict on the call and,
 * for a queued offline write, drops the write the worker never looked at.
 *
 * A `LunoraError` with a 4xx status is the exception: a resolver that throws `UNAUTHORIZED`, `TOKEN_EXPIRED` or
 * `TOO_MANY_REQUESTS` on purpose is giving a verdict (the contract gate's `UNAUTHENTICATED` 401 is one), and the
 * client already has a rule for each. Matched structurally, since an app throws `@lunora/server`'s class as often as this one.
 *
 * The resolver's own message stays out of the answer (it can name a database or a key) and goes to the server log.
 * @throws {LunoraError} `IDENTITY_UNAVAILABLE` for any throw that is not a 4xx `LunoraError`.
 */
const resolveIdentityOrUnavailable = async (
    resolveIdentity: IdentityResolver,
    request: Request,
    env: unknown,
    context: ExecutionContextLike | undefined,
): Promise<ResolvedIdentity | null> => {
    try {
        return await resolveIdentity(request, env, context);
    } catch (error: unknown) {
        if (isLunoraError(error) && error.status >= 400 && error.status < 500) {
            throw error;
        }

        // eslint-disable-next-line no-console -- log the raw resolver error server-side; the client only gets the fixed answer below
        console.error("[lunora] identity resolver failed:", error);

        throw new LunoraError("The caller's identity could not be resolved right now. Retry the call.", {
            cause: error,
            code: "IDENTITY_UNAVAILABLE",
            status: 503,
        });
    }
};

/** The result of validating a candidate identity against an {@link IdentityContractLike}. */
type IdentityValidation = { ok: true } | { error: string; ok: false };

/**
 * Structural view of `@lunora/server`'s `IdentityContract` (from `defineIdentity`).
 * Kept structural so `@lunora/runtime` stays free of an `@lunora/server` dependency.
 * Keep the `onInvalid` union and `validate`/`IdentityValidation` shapes in sync with
 * `@lunora/server`'s `IdentityContract` — they are projected by hand, not imported.
 * The generated worker entry passes the app's `defineIdentity(...)` result here;
 * the worker validates every resolver's returned claims against it at the trust
 * boundary before they become `ctx.auth`.
 */
interface IdentityContractLike {
    /** Reject policy applied when validation fails: downgrade to anonymous, or reject the request (401). */
    readonly onInvalid: "anonymous" | "reject";
    /** Validate resolver-returned claims against the declared contract. */
    validate: (identity: Record<string, unknown>) => IdentityValidation;
}

/**
 * The trust-boundary identity gate. Given the worker's `resolveIdentity` and an
 * optional `defineIdentity(...)` contract, return a resolver that validates every
 * resolved identity against the declared claims BEFORE it becomes `ctx.auth`.
 *
 * Claims arrive from untrusted tokens; a forged / malformed set is either
 * downgraded to anonymous (`onInvalid: "anonymous"`, the safe default — the bad
 * identity never reaches a policy as valid) or rejected with a `401`
 * (`onInvalid: "reject"`), rather than flowing in as an unchecked cast. A valid
 * identity is returned unchanged, so undeclared claims are forwarded verbatim.
 *
 * When no contract is configured (or there is no `resolveIdentity`), the original
 * resolver is returned untouched — zero overhead and byte-identical behaviour.
 * Only the public data paths (RPC / WebSocket / HTTP-action / server-query) use
 * the wrapped resolver; the admin path keeps the raw one (admin is gated by the
 * bearer / Access, not the app's identity contract).
 */
const wrapResolverWithContract = (
    baseResolveIdentity: IdentityResolver | undefined,
    contract: IdentityContractLike | undefined,
): IdentityResolver | undefined => {
    if (contract === undefined || baseResolveIdentity === undefined) {
        return baseResolveIdentity;
    }

    return async (request: Request, env: unknown, context?: ExecutionContextLike): Promise<ResolvedIdentity | null> => {
        const resolved = await baseResolveIdentity(request, env, context);

        if (!resolved) {
            return resolved;
        }

        const result = contract.validate(resolved);

        if (result.ok) {
            return resolved;
        }

        if (contract.onInvalid === "reject") {
            throw new LunoraError(`identity claims failed the declared contract: ${result.error}`, { code: "UNAUTHENTICATED", status: 401 });
        }

        // eslint-disable-next-line unicorn/no-null -- downgrade a contract-violating identity to the anonymous sentinel
        return null;
    };
};

export type {
    ComposeIdentityResolversErrorMode,
    ComposeIdentityResolversOptions,
    IdentityContractLike,
    IdentityResolver,
    IdentityValidation,
    ResolvedIdentity,
};
export { composeIdentityResolvers, resolveIdentityOrUnavailable, routeIdentityResolvers, wrapResolverWithContract };
