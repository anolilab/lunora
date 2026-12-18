/**
 * `/_lunora/admin/tokens` — create, list and revoke named admin tokens, and
 * `/_lunora/admin/tokens/self` — which credential the caller holds.
 *
 * Management is root-only: the static admin token or an `adminGate` grant. A named token can
 * use the admin plane but cannot manage tokens, or one leaked token could mint
 * its own replacements and outlive its revocation.
 *
 * The secret is generated and hashed here, at the worker; the store (the
 * default shard) only ever receives the digest, and the create response is the
 * one place the secret appears.
 */
import { digestAdminTokenSecret, generateAdminToken, isValidAdminTokenName } from "../../../shared/admin-token";
import type { AdminTokenScope } from "../../../shared/admin-token-scope";
import { ADMIN_TOKEN_SCOPES, isAdminTokenScope } from "../../../shared/admin-token-scope";
import type { AdminRevocations } from "./admin-revocations";
import { earlierExpiry } from "./admin-revocations";
import { ADMIN_TOKEN_CACHE_TTL_MS } from "./admin-token-verifier";
import { LunoraError } from "./errors";

const ADMIN_TOKENS_PATH = "/_lunora/admin/tokens";
const ADMIN_TOKEN_SELF_PATH = "/_lunora/admin/tokens/self";

const CREATE_ADMIN_TOKEN_OP = "__lunora_admin__:createAdminToken";
const EXPIRE_ADMIN_TOKEN_OP = "__lunora_admin__:expireAdminToken";
const LIST_ADMIN_TOKENS_OP = "__lunora_admin__:listAdminTokens";
const REVOKE_ADMIN_TOKEN_OP = "__lunora_admin__:revokeAdminToken";

interface AdminTokenRouteDeps {
    /** Throw `ADMIN_FORBIDDEN` unless the caller holds any admin credential, a named token included. */
    assertAdmin: (request: Request) => void;
    /** Throw `ADMIN_FORBIDDEN` / `ADMIN_ROOT_REQUIRED` unless the caller holds root admin authority. */
    assertRootAdmin: (request: Request) => void;
    /** Run a token-store op on the default shard under the root token; throws the shard's error. */
    callStore: (functionPath: string, args: Record<string, unknown>) => Promise<unknown>;
    /** Forget this isolate's cached answers for a token name, on revoke, on expire and on create. */
    evict: (name: string) => void;
    /** Which admin credential an authorised request carries. */
    identify: (request: Request) => AdminTokenIdentity;

    now?: () => number;
    readJsonBody: (request: Request) => Promise<Record<string, unknown>>;

    /**
     * Where a revocation, and the time a rotation ends a token, is recorded outside the token store, so
     * restoring that store cannot revive the token. Absent when the app binds none, in which case no token can be created.
     */
    revocations: AdminRevocations | undefined;
}

/** One named admin token as `GET /_lunora/admin/tokens` lists it. The secret is never listed. */
interface AdminTokenSummary {
    /** Epoch ms. */
    createdAt: number;
    /** Epoch ms after which the token is refused; absent for a token that never expires. */
    expiresAt?: number;
    /** Epoch ms of the last verified use, refreshed at most once a minute. */
    lastUsedAt?: number;
    name: string;

    /**
     * Present and `true` when the token is revoked but its row is still stored, so it still holds the
     * name: revoke it again to clear the row. A revoked token is refused regardless.
     */
    revoked?: boolean;

    /** What the token may do beyond the admin plane. Empty for an ordinary token. */
    scopes: AdminTokenScope[];
}

/** The answer to `POST /_lunora/admin/tokens` — the only response that ever carries the secret. */
interface CreatedAdminToken {
    createdAt: number;
    expiresAt?: number;
    name: string;
    /** The bearer, `lnat.<name>.<secret>`. Shown once; store it now. */
    token: string;
}

/**
 * The answer to `GET /_lunora/admin/tokens/self`: the admin credential the request was authorised by.
 * `gate` is an `adminGate` grant, such as a verified Cloudflare Access identity.
 */
type AdminTokenIdentity =
    | { kind: "gate" }
    | {
          /** Epoch ms after which the token is refused; absent for a token that never expires. */
          expiresAt?: number;
          kind: "named";
          name: string;
          scopes: AdminTokenScope[];
      }
    | { kind: "root" };

const NO_STORE = { "cache-control": "no-store" };

/**
 * Whether the store kept the scopes a create asked for. A shard on an older build ignores `scopes` and still
 * answers success, and an unscoped create's reply may omit the field, so a missing list counts as none.
 */
const scopesKept = (requested: AdminTokenScope[], reply: unknown): boolean => {
    const kept: unknown[] = Array.isArray(reply) ? reply : [];

    return kept.length === requested.length && requested.every((scope) => kept.includes(scope));
};

const requireName = (name: unknown): string => {
    if (typeof name !== "string" || !isValidAdminTokenName(name)) {
        throw new LunoraError("admin token `name` must match /^[a-z0-9][a-z0-9_-]{0,63}$/", { code: "BAD_REQUEST", status: 400 });
    }

    return name;
};

/** The scopes a create asks for. Absent is none; an unknown scope is refused rather than minted without it. */
const requireScopes = (scopes: unknown): AdminTokenScope[] => {
    if (scopes === undefined) {
        return [];
    }

    if (!Array.isArray(scopes) || !scopes.every(isAdminTokenScope)) {
        throw new LunoraError(`admin token \`scopes\` must be a list of ${ADMIN_TOKEN_SCOPES.join(", ")}`, { code: "BAD_REQUEST", status: 400 });
    }

    return [...new Set(scopes)];
};

const DIGITS = /^\d{1,15}$/u;

/** A whole number from the query string, or `undefined` when the parameter is absent. */
const integerParameter = (parameters: URLSearchParams, key: string): number | undefined => {
    const raw = parameters.get(key);

    if (raw === null) {
        return undefined;
    }

    if (!DIGITS.test(raw)) {
        throw new LunoraError(`\`${key}\` must be a whole number of milliseconds`, { code: "BAD_REQUEST", status: 400 });
    }

    return Number(raw);
};

const nameMoved = (name: string): LunoraError =>
    new LunoraError(`the admin token named "${name}" is not the one given by \`createdAt\`; nothing was changed`, { code: "CONFLICT", status: 409 });

const buildAdminTokenRoutes = (deps: AdminTokenRouteDeps): Record<string, (request: Request) => Promise<Response>> => {
    const now = deps.now ?? Date.now;

    const create = async (request: Request): Promise<Response> => {
        const body = await deps.readJsonBody(request);
        const name = requireName(body.name);
        const scopes = requireScopes(body.scopes);
        const { expiresAt } = body;

        if (expiresAt !== undefined && (typeof expiresAt !== "number" || !Number.isFinite(expiresAt) || expiresAt <= now())) {
            throw new LunoraError("admin token `expiresAt` must be a future epoch-ms number", { code: "BAD_REQUEST", status: 400 });
        }

        // A token that cannot be reliably revoked must not exist: refuse before minting one.
        if (deps.revocations === undefined) {
            throw new LunoraError(
                'named admin tokens need the ADMIN_REVOCATIONS Durable Object binding; export AdminRevocationDO from the worker entry (`export { AdminRevocationDO } from "./lunora/_generated/adminRevocations.js"`) and bind it',
                { code: "ADMIN_TOKEN_NOT_CONFIGURED", status: 400 },
            );
        }

        const { secret, token } = generateAdminToken(name);
        // The issuance's identity is its createdAt. It must sit past every one already revoked under this
        // name, or a token re-created in the revoked one's millisecond would inherit its revocation.
        const latestRevoked = await deps.revocations.latestRevoked(name);
        const createdAt = latestRevoked === undefined ? now() : Math.max(now(), latestRevoked + 1);

        const stored = (await deps.callStore(CREATE_ADMIN_TOKEN_OP, {
            createdAt,
            digest: await digestAdminTokenSecret(secret),
            expiresAt,
            name,
            scopes,
        })) as Record<string, unknown>;

        if (!scopesKept(scopes, stored.scopes)) {
            // The secret was never returned, so the row holds only the name: remove it and the refused create leaves nothing behind.
            let removed: boolean;

            try {
                await deps.revocations.revoke(name, createdAt);
                const { revoked } = (await deps.callStore(REVOKE_ADMIN_TOKEN_OP, { createdAt, name })) as { revoked?: unknown };

                removed = revoked === true;
            } catch (error) {
                removed = false;
                // The response says what to do; the cause is only here, in the Worker logs. The secret is never in this path.
                // eslint-disable-next-line no-console -- the Worker log is the only place this cause is recorded
                console.warn(
                    `[lunora] admin token "${name}" was refused for its dropped scopes and its row was not removed: ${error instanceof Error ? error.message : String(error)}`,
                );
            } finally {
                deps.evict(name);
            }

            const recovery = removed ? "the token was removed, so retry" : `it could not be removed, so revoke "${name}" to free the name`;

            throw new LunoraError(`the store did not keep the scopes for admin token "${name}" (a shard on an older build ignores them); ${recovery}`, {
                code: "CONFLICT",
                status: 409,
            });
        }

        deps.evict(name);

        return Response.json({ ...stored, token }, { headers: NO_STORE, status: 201 });
    };

    // A token the revocation store holds is refused whatever its row says. It stays listed, flagged, because
    // its row can outlive the revocation (a restore brought it back, or deleting it failed after the
    // revocation was recorded) and still holds the name until a revoke clears it.
    const list = async (): Promise<Response> => {
        const { revocations } = deps;

        // Without the store every named token is refused, so a plain list would show unusable tokens as live.
        if (revocations === undefined) {
            throw new LunoraError(
                "no admin revocation store is bound, so named admin tokens are refused; export AdminRevocationDO and bind ADMIN_REVOCATIONS",
                {
                    code: "ADMIN_TOKEN_NOT_CONFIGURED",
                    status: 400,
                },
            );
        }

        const { tokens } = (await deps.callStore(LIST_ADMIN_TOKENS_OP, {})) as { tokens: AdminTokenSummary[] };
        const checked = await Promise.all(
            tokens.map(async (token): Promise<AdminTokenSummary> => {
                const recorded = await revocations.lookup(token.name, token.createdAt);
                const expiresAt = earlierExpiry(token.expiresAt, recorded.expiresAt);

                return { ...token, ...(expiresAt === undefined ? {} : { expiresAt }), ...(recorded.revoked ? { revoked: true } : {}) };
            }),
        );

        return Response.json({ tokens: checked }, { headers: NO_STORE });
    };

    // `createdAt` pins the issuance the caller saw, and `graceMs` ends the token that much later instead of now.
    const revoke = async (request: Request): Promise<Response> => {
        const { searchParams } = new URL(request.url);
        const name = requireName(searchParams.get("name") ?? undefined);
        const createdAt = integerParameter(searchParams, "createdAt");
        const graceMs = integerParameter(searchParams, "graceMs") ?? 0;

        if (deps.revocations === undefined) {
            throw new LunoraError("no admin revocation store is bound, so no named admin token can exist", { code: "ADMIN_TOKEN_NOT_CONFIGURED", status: 400 });
        }

        const { tokens } = (await deps.callStore(LIST_ADMIN_TOKENS_OP, {})) as { tokens: AdminTokenSummary[] };
        const issued = tokens.find((token) => token.name === name);

        if (issued === undefined) {
            throw new LunoraError(`no admin token named "${name}"`, { code: "NOT_FOUND", status: 404 });
        }

        if (createdAt !== undefined && createdAt !== issued.createdAt) {
            throw nameMoved(name);
        }

        if (graceMs > 0) {
            // Another isolate may have cached the token with its old expiry just before this, and honours that for one cache lifetime.
            const expiresAtMost = now() + Math.max(graceMs, ADMIN_TOKEN_CACHE_TTL_MS);

            try {
                // First, as for a revocation below: a restore brings the row's old expiry back, and only this record still ends the token.
                const recorded = await deps.revocations.expire(name, issued.createdAt, expiresAtMost);
                const { expiresAt } = (await deps.callStore(EXPIRE_ADMIN_TOKEN_OP, { createdAt: issued.createdAt, expiresAt: recorded, name })) as {
                    expiresAt?: number;
                };

                // The name changed hands after the list above.
                if (expiresAt === undefined) {
                    throw nameMoved(name);
                }

                return Response.json({ expiresAt, revoked: false }, { headers: NO_STORE });
            } finally {
                // A cached grant still carries the old expiry, and the outside record may have landed even if the row's update failed.
                deps.evict(name);
            }
        }

        try {
            // First, and its failure is the revoke's failure: the system never reports a token
            // revoked that the outside store would still honour once the token table is rewound.
            await deps.revocations.revoke(name, issued.createdAt);
            await deps.callStore(REVOKE_ADMIN_TOKEN_OP, { createdAt: issued.createdAt, name });
        } finally {
            // Once the outside record landed the token is revoked whatever happens next.
            deps.evict(name);
        }

        return Response.json({ revoked: true }, { headers: NO_STORE });
    };

    return {
        [ADMIN_TOKENS_PATH]: async (request) => {
            deps.assertRootAdmin(request);

            if (request.method === "GET") {
                return list();
            }

            if (request.method === "POST") {
                return create(request);
            }

            if (request.method === "DELETE") {
                return revoke(request);
            }

            return new Response(undefined, { headers: { allow: "GET, POST, DELETE" }, status: 405 });
        },
        // Open to a named token, unlike its parent: it answers only about the credential that was presented.
        [ADMIN_TOKEN_SELF_PATH]: (request) => {
            deps.assertAdmin(request);

            const answer =
                request.method === "GET"
                    ? Response.json(deps.identify(request), { headers: NO_STORE })
                    : new Response(undefined, { headers: { allow: "GET" }, status: 405 });

            return Promise.resolve(answer);
        },
    };
};

export { ADMIN_TOKEN_SELF_PATH, ADMIN_TOKENS_PATH, buildAdminTokenRoutes };
export type { AdminTokenIdentity, AdminTokenRouteDeps, AdminTokenSummary, CreatedAdminToken };
