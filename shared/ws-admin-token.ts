/**
 * Ephemeral admin WebSocket sub-token. A browser
 * `WebSocket` can't set an `Authorization` header, so the studio's admin socket
 * credential has to ride the `?token=` query string — which lands in access
 * logs, browser history, and `Referer` headers. Instead of leaking the master
 * `LUNORA_ADMIN_TOKEN` there, the worker mints a short-lived HMAC-signed
 * sub-token (via `POST /_lunora/admin/ws-token`, itself authenticated by the
 * master token in the header) and every WS admin gate accepts it:
 *
 *     token = "v1." + expEpochMs + "." +
 *             base64url(HMAC_SHA256(key = LUNORA_ADMIN_TOKEN, msg = "v1." + expEpochMs))
 *
 * Stateless by construction: the worker and the Durable Object both hold
 * `LUNORA_ADMIN_TOKEN` in `env`, so either isolate can verify a token the other
 * minted with no shared state — and rotating the master token instantly
 * invalidates every outstanding sub-token. The default TTL is 60s: long enough
 * that workerd's coarse `Date.now()` (it advances on I/O) and a slow handshake
 * can't race the expiry, short enough that a leaked URL is stale by the time a
 * log is read.
 *
 * A named admin token with the `studio:live` scope mints a `v2` ticket instead (see {@link mintNamedWsAdminToken}): the same
 * signature, plus the token's issuance and scopes. It is only half of an admission, because a stateless ticket cannot know
 * about a revocation: the worker asks the revocation store on every upgrade, and tells the shard with a signal whose
 * expiry ends the socket's authority. The `v1` verifier below never accepts a `v2` ticket, so every root-only socket gate
 * stays root-only.
 *
 * The HMAC envelope (base64url codec, key cache, constant-time verify via
 * `crypto.subtle.verify`) is `shared/hmac-url.ts` — the one canonical
 * definition, so a padding or verify fix there covers this token too.
 *
 * Like its siblings, this is deliberately **not** a package: consumers
 * (`@lunora/runtime` mints + verifies, `@lunora/do` verifies) import it by
 * relative path and the bundler (packem/rollup) inlines it — no runtime
 * dependency edge. Keep it genuinely zero-dependency (relative/built-in imports
 * only) or inlining breaks. Consumers must drop `outDir`/`rootDir` from their
 * `tsconfig.json` (a set `rootDir` raises TS6059 for this out-of-package file
 * under `tsc --noEmit`).
 */
import { isValidAdminTokenName } from "./admin-token";
import type { AdminTokenScope } from "./admin-token-scope";
import { isAdminTokenScope } from "./admin-token-scope";
import { fromBase64Url, signCanonical, verifyCanonical } from "./hmac-url";

/** Version tag baked into (and verified on) every minted token. */
const WS_ADMIN_TOKEN_VERSION = "v1";

/**
 * Default sub-token lifetime. Do not shorten below a few seconds: workerd's
 * `Date.now()` is coarse and a slow WS handshake could race the expiry.
 */
const WS_ADMIN_TOKEN_TTL_MS = 60_000;

/** A freshly minted ephemeral WS admin token plus its absolute expiry. */
interface MintedWsAdminToken {
    /** Epoch ms after which the token no longer verifies. */
    expiresAtMs: number;
    /** The `v1.<expEpochMs>.<base64url signature>` wire token. */
    token: string;
}

/**
 * Mint a short-lived WS admin sub-token signed with `secret` (the master admin
 * token). Only the worker mints — the mint endpoint is gated by the master
 * token in the `Authorization` header, so possession of a sub-token never
 * grants the ability to mint another.
 */
const mintWsAdminToken = async (secret: string, options: { now?: number; ttlMs?: number } = {}): Promise<MintedWsAdminToken> => {
    const expiresAtMs = (options.now ?? Date.now()) + (options.ttlMs ?? WS_ADMIN_TOKEN_TTL_MS);
    const canonical = `${WS_ADMIN_TOKEN_VERSION}.${String(expiresAtMs)}`;
    const signature = await signCanonical(secret, canonical);

    return { expiresAtMs, token: `${canonical}.${signature}` };
};

/**
 * Verify a WS admin sub-token against `secret`: split `[version, exp, sig]`,
 * require the `v1` version and a finite, unexpired epoch-ms expiry, then
 * recompute the HMAC over `"v1." + exp` and constant-time compare (via
 * `crypto.subtle.verify`). Malformed, expired, tampered, and wrong-secret
 * tokens all return `false` — never throws.
 */
const verifyWsAdminToken = async (secret: string, token: string, now: number = Date.now()): Promise<boolean> => {
    if (secret.length === 0 || token.length === 0) {
        return false;
    }

    const parts = token.split(".");

    if (parts.length !== 3) {
        return false;
    }

    const [version, expString, signature] = parts as [string, string, string];

    if (version !== WS_ADMIN_TOKEN_VERSION || signature.length === 0) {
        return false;
    }

    const expiresAtMs = Number(expString);

    if (!Number.isFinite(expiresAtMs) || expiresAtMs <= now) {
        return false;
    }

    let signatureBytes: Uint8Array;

    try {
        signatureBytes = fromBase64Url(signature);
    } catch {
        return false;
    }

    return verifyCanonical(secret, `${version}.${expString}`, signatureBytes);
};

/** Version tag of a ticket minted for a named admin token; the root ticket's `v1` never verifies as one, nor this as that. */
const NAMED_WS_ADMIN_TOKEN_VERSION = "v2";

/**
 * How long a named token's admin socket keeps its authority after the upgrade. The socket then closes (`4001`) and the
 * client reconnects with a fresh ticket, which a revoked or expired token can no longer mint. This is the bound on how long
 * a revoked token's open socket keeps working, so keep it short; the cost of shortening it is a reconnect per window.
 */
const NAMED_WS_ADMIN_SOCKET_WINDOW_MS = 120_000;

/** A verified ticket minted for a named admin token. */
interface NamedWsAdminTicket {
    /** Epoch ms at which the token issuance this ticket was minted for was created; with `name` it identifies that issuance. */
    createdAt: number;
    /** Epoch ms after which the ticket no longer verifies. */
    expiresAtMs: number;
    name: string;
    scopes: AdminTokenScope[];
    /** Epoch ms at which the named token itself expires, absent when it never does. */
    tokenExpiresAt?: number;
}

/**
 * Mint the ticket that opens the admin socket of a named admin token:
 *
 *     token = "v2." + expEpochMs + "." + name + "." + createdAt + "." + (tokenExpiresAt | "0") + "." + (scopes | "-") + "." +
 *             base64url(HMAC_SHA256(key = LUNORA_ADMIN_TOKEN, msg = everything before it))
 *
 * Its expiry never passes the token's own. It carries the issuance (`name`, `createdAt`) so the upgrade can ask the
 * revocation store about exactly that token, and the scopes so the socket inherits them. Stateless like its root sibling,
 * but unlike it a ticket alone does not admit a socket: the worker also checks revocation when the socket opens.
 */
const mintNamedWsAdminToken = async (
    secret: string,
    token: { createdAt: number; expiresAt?: number; name: string; scopes: ReadonlyArray<AdminTokenScope> },
    options: { now?: number; ttlMs?: number } = {},
): Promise<MintedWsAdminToken> => {
    // Whole milliseconds: a fractional expiry would add a `.` to the dot-separated ticket.
    const expiresAtMs = Math.floor(
        Math.min((options.now ?? Date.now()) + (options.ttlMs ?? WS_ADMIN_TOKEN_TTL_MS), token.expiresAt ?? Number.POSITIVE_INFINITY),
    );
    const scopes = token.scopes.length === 0 ? "-" : [...new Set(token.scopes)].toSorted().join(",");
    const canonical = `${NAMED_WS_ADMIN_TOKEN_VERSION}.${String(expiresAtMs)}.${token.name}.${String(token.createdAt)}.${String(Math.floor(token.expiresAt ?? 0))}.${scopes}`;

    return { expiresAtMs, token: `${canonical}.${await signCanonical(secret, canonical)}` };
};

/** Whether `token` is shaped like a named ticket, so a caller can tell a refusal from a token that is simply not one. */
const isNamedWsAdminToken = (token: string): boolean => token.startsWith(`${NAMED_WS_ADMIN_TOKEN_VERSION}.`);

/**
 * Verify a named ticket's signature. Never throws. Expiry and revocation are the caller's to check (`expiresAtMs`), so it
 * can tell a ticket that was genuine and has lapsed, which it refuses, from a string that was never a ticket.
 */
const verifyNamedWsAdminToken = async (secret: string, token: string): Promise<NamedWsAdminTicket | undefined> => {
    const parts = token.split(".");

    if (secret.length === 0 || parts.length !== 7) {
        return undefined;
    }

    const [version, expString, name, createdString, tokenExpString, scopeList, signature] = parts as [string, string, string, string, string, string, string];
    const expiresAtMs = Number(expString);
    const createdAt = Number(createdString);
    const tokenExpiresAt = Number(tokenExpString);

    if (
        version !== NAMED_WS_ADMIN_TOKEN_VERSION ||
        !isValidAdminTokenName(name) ||
        signature.length === 0 ||
        !Number.isFinite(expiresAtMs) ||
        !Number.isFinite(createdAt) ||
        !Number.isFinite(tokenExpiresAt)
    ) {
        return undefined;
    }

    let signatureBytes: Uint8Array;

    try {
        signatureBytes = fromBase64Url(signature);
    } catch {
        return undefined;
    }

    if (!(await verifyCanonical(secret, parts.slice(0, -1).join("."), signatureBytes))) {
        return undefined;
    }

    return {
        createdAt,
        expiresAtMs,
        name,
        scopes: scopeList === "-" ? [] : scopeList.split(",").filter(isAdminTokenScope),
        ...(tokenExpiresAt === 0 ? {} : { tokenExpiresAt }),
    };
};

/**
 * Canonical string the socket binding is signed over. A constant: the binding
 * identifies the master token, not the socket, so every socket authorized under
 * one token derives the same value.
 */
const ADMIN_SOCKET_BINDING_CANONICAL = `${WS_ADMIN_TOKEN_VERSION}.admin-socket-binding`;

/**
 * Fingerprint of the master admin token, stamped on an admin socket's
 * hibernation attachment at upgrade and re-derived from `env` on every later
 * admin read.
 *
 * The token itself authorizes ONCE, at the upgrade; the socket then lives for
 * hours. Rotating or clearing `LUNORA_ADMIN_TOKEN` closes the HTTP admin plane
 * on the next request, and without this it closed nothing on the socket plane —
 * a 60-second sub-token bought 60 seconds to OPEN a socket that then served
 * `runSql` output for the rest of its life. Comparing the stamped fingerprint
 * against the current one makes rotation a revocation there too.
 *
 * An HMAC rather than the token: the value rides a hibernation attachment that
 * admin introspection can summarise, and a fingerprint that leaks tells an
 * attacker nothing it can present.
 */
const adminSocketBinding = async (secret: string): Promise<string> => signCanonical(secret, ADMIN_SOCKET_BINDING_CANONICAL);

export type { MintedWsAdminToken, NamedWsAdminTicket };
export {
    adminSocketBinding,
    isNamedWsAdminToken,
    mintNamedWsAdminToken,
    mintWsAdminToken,
    NAMED_WS_ADMIN_SOCKET_WINDOW_MS,
    verifyNamedWsAdminToken,
    verifyWsAdminToken,
    WS_ADMIN_TOKEN_TTL_MS,
    WS_ADMIN_TOKEN_VERSION,
};
