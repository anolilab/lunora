/**
 * Bridge better-auth's request lifecycle into the {@link appendAuthAuditEntry}
 * trail.
 *
 * better-auth runs every endpoint through an optional `hooks.after` middleware.
 * We install one that classifies the endpoint `path` into an {@link AuthAuditEvent},
 * resolves the actor / client IP / User-Agent / outcome from the request +
 * resulting session, and appends a redacted row via the {@link SqlExecutor} the
 * app hands us at construction. The hook is wrapped so an audit failure can never
 * break an auth request.
 */

import { decodeBasicCredentials } from "@better-auth/core/oauth2";
import { getIPFromHeader } from "@better-auth/core/utils/ip";
import { cyrb53 } from "@lunora/values";
import { createAuthMiddleware, getOAuthState } from "better-auth/api";

import { onCloudflareEdge } from "../../../shared/on-cloudflare-edge";
import type { AppendAuthAuditEntry, AppendAuthAuditOptions, AuthAuditEvent, AuthAuditOutcome } from "./audit";
import { appendAuthAuditEntry } from "./audit";
import { registerAuditBeforeHook, registerAuditHookConfig, registerAuditRunConfig } from "./audit-hook-configs";
import type { SqlExecutor } from "./sql-store";

/** Configuration for {@link authAuditHook}. */
interface AuthAuditHookConfig extends AppendAuthAuditOptions {
    /**
     * Where to persist the trail — the same {@link SqlExecutor} seam better-auth's
     * store rides (`d1Executor(env.DB)`), so events land in the auth D1 database.
     */
    executor: SqlExecutor;

    /**
     * Optional export tap (pairs with SIEM forwarding): called with each redacted
     * entry right after it is persisted, so a deployment can fan events out to an
     * external sink. Rejections/throws are swallowed so forwarding can't break an
     * auth request.
     */
    onRecord?: (entry: AppendAuthAuditEntry) => Promise<void> | void;

    /**
     * When true, `x-forwarded-for` is trusted as a client-IP fallback when
     * `cf-connecting-ip` is absent — only enable this behind a proxy you control,
     * or the recorded IP is attacker-chosen. Behind a proxy that appends to the
     * header, also declare `advanced.ipAddress.trustedProxies`: without it a chain
     * records no IP, which a caller can bring about by sending the header itself.
     * An entry that is not a bare address (one with a port) records none either.
     * Defaults to `false`: off Cloudflare, with no trusted proxy configured, the
     * audit record's `ip` is omitted rather than populated from a spoofable header.
     */
    trustProxyHeaders?: boolean;
}

/**
 * Structural view of the fields we read off better-auth's after-hook context —
 * kept loose to avoid coupling to internal types.
 *
 * `body` is the parsed request body better-auth's middleware context exposes
 * as `ctx.body` — pinned present and populated (e.g. `.email`) in the after-hook
 * by `__tests__/audit-hooks.behaviour.test.ts` (plan 280 S0).
 */
interface AuditHookContext {
    body?: Record<string, unknown>;
    context?: {
        newSession?: { session?: { activeOrganizationId?: string; impersonatedBy?: string; userId?: string }; user?: { email?: string; id?: string } } | null;
        /** The instance's options, read for the proxies it was told to trust. */
        options?: { advanced?: { ipAddress?: { trustedProxies?: string[] } } };
        /** Cookies and headers the endpoint set on its way to the response, which the response is built from. */
        responseHeaders?: Headers;
        returned?: unknown;
        secret?: string;
        session?: { session?: { activeOrganizationId?: string; impersonatedBy?: string; userId?: string }; user?: { email?: string; id?: string } } | null;
    };
    headers?: Headers;
    /** The HTTP verb. better-auth sets it for a request over `handler`, not for a direct `auth.api.*` call. */
    method?: string;
    /** Path parameters, e.g. `{ userId }`. Can carry secrets, so only allow-listed keys are ever copied. */
    params?: Record<string, unknown>;
    path?: string;
    /** The parsed query string. Can carry secrets, so a value is only compared, never copied. */
    query?: Record<string, unknown>;
    request?: Request;
}

/**
 * Exact-suffix endpoint table, checked before the branches in {@link eventForPath}.
 * Suffixes are anchored to the whole segment path, never substrings like
 * `/admin/`, so an app `basePath` cannot change the result. Checking this table
 * first also keeps `/device/token` (a session issue) from falling into the
 * `ends("/token")` refresh branch, which is an order-sensitive trap the
 * substring branches cannot avoid.
 */
const SUFFIX_EVENTS: ReadonlyArray<readonly [suffix: string, event: AuthAuditEvent]> = [
    ["/admin/impersonate-user", "admin-impersonate-start"],
    ["/admin/stop-impersonating", "admin-impersonate-stop"],
    ["/admin/set-user-password", "admin-password-set"], // secret-scanner:allow -- endpoint path or event name, not a credential
    ["/admin/set-role", "admin-role-change"],
    ["/admin/revoke-user-session", "admin-session-revoke"],
    ["/admin/revoke-user-sessions", "admin-session-revoke"],
    ["/admin/ban-user", "admin-user-ban"],
    ["/admin/unban-user", "admin-user-unban"],
    ["/admin/create-user", "admin-user-create"],
    ["/admin/update-user", "admin-user-update"],
    ["/admin/remove-user", "admin-user-remove"],
    ["/api-key/create", "api-key-create"],
    ["/api-key/update", "api-key-update"],
    ["/api-key/delete", "api-key-delete"],
    ["/device/approve", "device-approve"],
    ["/device/deny", "device-deny"],
    ["/device/token", "sign-in"],
    // Before `/change-email`, which it ends with: the OTP flow changes the address itself, the plain request only sends a link.
    ["/email-otp/change-email", "email-change"],
    ["/email-otp/request-email-change", "email-change-request"],
    ["/change-email", "email-change-request"],
    ["/delete-user", "user-delete"],
    ["/delete-user/callback", "user-delete"],
    ["/delete-anonymous-user", "user-delete"],
    ["/forget-password/email-otp", "password-reset-request"], // secret-scanner:allow -- endpoint path or event name, not a credential
    // Also sends sign-in and verification codes; `refineEvent` keeps only the `forget-password` type.
    ["/email-otp/send-verification-otp", "password-reset-request"], // secret-scanner:allow -- endpoint path or event name, not a credential
    ["/two-factor/generate-backup-codes", "mfa-backup-codes-regenerate"],
    ["/one-time-token/generate", "one-time-token-create"],
    ["/one-time-token/verify", "sign-in"],
    ["/one-tap/callback", "sign-in"],
    ["/passkey/verify-authentication", "sign-in"],
    ["/passkey/verify-registration", "passkey-add"],
    ["/passkey/delete-passkey", "passkey-remove"],
    ["/passkey/update-passkey", "passkey-rename"],
    // Verification signs the caller in unless it attaches a number (see `refineEvent`).
    ["/phone-number/verify", "sign-in"],
    ["/siwe/verify", "sign-in"],
    ["/sso/callback", "sign-in"],
    ["/multi-session/set-active", "session-switch"],
    ["/multi-session/revoke", "session-revoke"],
    ["/oauth2/create-client", "oauth-client-create"], // also covers /admin/oauth2/create-client
    ["/oauth2/register", "oauth-client-create"],
    ["/oauth2/update-client", "oauth-client-update"], // also covers /admin/oauth2/update-client
    ["/oauth2/delete-client", "oauth-client-delete"],
    ["/oauth2/client/rotate-keys", "oauth-client-keys-rotate"],
    ["/oauth2/client/rotate-secret", "oauth-client-secret-rotate"],
    ["/oauth2/consent", "oauth-consent"],
    ["/oauth2/update-consent", "oauth-consent-update"],
    ["/oauth2/delete-consent", "oauth-consent-revoke"],
    ["/oauth2/revoke", "oauth-token-revoke"],
    // The code-grant token endpoint issues a session; eventForPath tells a refresh apart by grant_type.
    ["/oauth2/token", "oauth-token-issue"],
    // The end-session endpoint answers GET and POST, and can ask for a confirmation step; the
    // suffix is anchored, so the confirm path needs its own row.
    ["/oauth2/end-session", "sign-out"],
    ["/oauth2/end-session/confirm", "sign-out"],
    ["/organization/create", "org-create"],
    ["/organization/update", "org-update"],
    ["/organization/delete", "org-delete"],
    ["/organization/invite-member", "org-invitation-create"],
    ["/organization/accept-invitation", "org-invitation-accept"],
    ["/organization/reject-invitation", "org-invitation-reject"],
    ["/organization/cancel-invitation", "org-invitation-cancel"],
    ["/organization/leave", "org-member-leave"],
    ["/organization/remove-member", "org-member-remove"],
    ["/organization/update-member-role", "org-member-role-change"],
    ["/organization/set-active", "org-switch"],
    ["/organization/set-active-team", "org-team-switch"],
    ["/organization/create-role", "org-role-change"],
    ["/organization/update-role", "org-role-change"],
    ["/organization/delete-role", "org-role-change"],
    ["/organization/create-team", "org-team-create"],
    ["/organization/update-team", "org-team-update"],
    ["/organization/remove-team", "org-team-remove"],
    ["/organization/add-team-member", "org-team-member-add"],
    ["/organization/remove-team-member", "org-team-member-remove"],
    ["/sso/register", "sso-provider-register"],
    ["/sso/update-provider", "sso-provider-update"],
    ["/sso/delete-provider", "sso-provider-delete"],
];

/**
 * Compile a table suffix to a case-insensitive end-anchored pattern. A `:param`
 * segment matches exactly one path segment, so the template path the hook receives
 * (`/scim/v2/Users/:userId`) and a concrete path behind an app `basePath`
 * (`/api/auth/scim/v2/Users/u-123`) classify the same way.
 */
const suffixPattern = (suffix: string): RegExp =>
    new RegExp(
        `${suffix
            .split("/")
            .map((segment) => (segment.startsWith(":") ? "[^/]+" : segment.toLowerCase().replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)))
            .join("/")}$`,
    );

/**
 * Rows for paths that serve several endpoints, told apart only by HTTP method. Each
 * is checked before {@link SUFFIX_EVENTS}. A row matches only when the caller
 * supplies a method that equals its own: with no method (a direct `auth.api.*`
 * call, which the hook never sees a verb for) these paths stay unclassified. That is
 * deliberate, since server code is trusted and guessing a verb would turn a read into
 * a write row.
 */
const METHOD_EVENTS: ReadonlyArray<readonly [method: string, suffix: string, event: AuthAuditEvent]> = [
    ["POST", "/admin/oauth2/resources", "oauth-resource-create"],
    ["PATCH", "/admin/oauth2/resources/:identifier", "oauth-resource-update"],
    ["DELETE", "/admin/oauth2/resources/:identifier", "oauth-resource-delete"],
    ["POST", "/admin/oauth2/resources/:identifier/clients/:client_id", "oauth-resource-client-link"],
    ["DELETE", "/admin/oauth2/resources/:identifier/clients/:client_id", "oauth-resource-client-unlink"],
    ["POST", "/scim/v2/Users", "scim-user-create"],
    ["PATCH", "/scim/v2/Users/:userId", "scim-user-update"],
    ["PUT", "/scim/v2/Users/:userId", "scim-user-update"],
    ["DELETE", "/scim/v2/Users/:userId", "scim-user-delete"],
    ["POST", "/scim/v2/Groups", "scim-group-create"],
    ["PATCH", "/scim/v2/Groups/:groupId", "scim-group-update"],
    ["PUT", "/scim/v2/Groups/:groupId", "scim-group-update"],
    ["DELETE", "/scim/v2/Groups/:groupId", "scim-group-delete"],
];

const SUFFIX_PATTERNS = SUFFIX_EVENTS.map(([suffix, event]) => {
    return { event, pattern: suffixPattern(suffix) };
});

const METHOD_PATTERNS = METHOD_EVENTS.map(([method, suffix, event]) => {
    return { event, method, pattern: suffixPattern(suffix) };
});

// The substring and suffix branches `eventForPath` falls back to. Order matters inside:
// an earlier match wins, so reordering a branch changes the classification.
const branchEventForPath = (normalized: string): AuthAuditEvent | undefined => {
    const ends = (suffix: string): boolean => normalized === suffix || normalized.endsWith(suffix);

    if (ends("/sign-up/email") || ends("/sign-up")) {
        return "sign-up";
    }

    if (ends("/sign-in/social") || ends("/sign-in/magic-link") || ends("/sign-in/sso")) {
        return "sign-in-initiated";
    }

    if (
        normalized.includes("/sign-in/") ||
        normalized.includes("/callback/") ||
        normalized.includes("/saml2/sp/acs/") ||
        ends("/magic-link/verify") ||
        normalized.includes("/two-factor/verify-")
    ) {
        return "sign-in";
    }

    if (ends("/sign-out") || normalized.includes("/saml2/logout/") || normalized.includes("/saml2/sp/slo/")) {
        return "sign-out";
    }

    if (ends("/change-password") || ends("/set-password")) {
        return "password-change";
    }

    if (ends("/reset-password")) {
        return "password-reset";
    }

    if (ends("/request-password-reset") || ends("/forget-password")) {
        return "password-reset-request"; // secret-scanner:allow -- endpoint path or event name, not a credential
    }

    if (ends("/verify-email")) {
        return "email-verification";
    }

    if (normalized.includes("/two-factor/enable") || normalized.includes("/totp/enable")) {
        return "mfa-enable";
    }

    if (normalized.includes("/two-factor/disable") || normalized.includes("/totp/disable")) {
        return "mfa-disable";
    }

    if (ends("/refresh-token") || ends("/token")) {
        return "token-refresh";
    }

    if (ends("/revoke-session") || ends("/revoke-sessions") || ends("/revoke-other-sessions")) {
        return "session-revoke";
    }

    if (ends("/link-social")) {
        return "account-link";
    }

    if (ends("/unlink-account")) {
        return "account-unlink";
    }

    return undefined;
};

/**
 * Map a better-auth endpoint path to the security event it represents, or
 * `undefined` for endpoints not worth auditing (session reads, config, …). Match
 * is by suffix so a caller `basePath` prefix (`/api/auth`) never affects it.
 *
 * Sign-in is split by what the endpoint actually DOES (plan 280 §4):
 *
 * - `/sign-in/social`, `/sign-in/magic-link` and `@better-auth/sso`'s
 * `/sign-in/sso` only DISPATCH — the first mints a provider redirect URL, the
 * second sends an email, the third answers `{ url, redirect: true }` pointing
 * at the identity provider's authorization endpoint. Nobody is authenticated
 * yet, so these are `sign-in-initiated`, not `sign-in`. Without the `sso`
 * branch that path fell through to the `/sign-in/` substring below and every
 * SSO redirect mint was recorded as a completed, successful `sign-in` with no
 * actor — in exactly the flow where the "who authenticated" trail matters
 * most.
 * - `/callback/:id` (social + generic-oauth), `/magic-link/verify`,
 * `@better-auth/sso`'s `/sso/saml2/sp/acs/:providerId`, and every
 * `/two-factor/verify-*` (`verify-totp` / `verify-otp` / `verify-backup-code`
 * — all three complete a challenged sign-in the same way) are where a
 * session actually gets issued, so they join credential sign-ins
 * (`/sign-in/email`, `/sign-in/username`, `/sign-in/phone-number`, …) as
 * plain `sign-in`. They were NOT recorded at all before this change.
 *
 * The SAML assertion consumer service needs its own branch because it is the
 * one completion that carries no `/callback/` segment: `processSAMLResponse`
 * validates the assertion, resolves the user and calls `setSessionCookie`, all
 * under `/sso/saml2/sp/acs/:providerId`. Matching neither that substring nor
 * any other branch, it classified as `undefined` — the endpoint that issues
 * every SAML session left no audit row at all.
 *
 * SAML sign-OUT has the mirror-image problem, and two endpoints rather than
 * one. Neither ends in `/sign-out`, and both terminate the local session before
 * redirecting, so both are `sign-out` rather than an initiated event:
 *
 * - `/sso/saml2/logout/:providerId` — SP-initiated. Deletes the SAML session
 * keys, calls `deleteSession` on the current session token and
 * `deleteSessionCookie`, then redirects to the IdP's logout URL.
 * - `/sso/saml2/sp/slo/:providerId` — the SP's single-logout receiver, for the
 * IdP-initiated direction and for the response leg of an SP-initiated one.
 * Both `handleLogoutRequest` and `handleLogoutResponse` call `deleteSession`
 * and `deleteSessionCookie` the same way.
 *
 * Recording the SAML sign-in while leaving these silent is worse than either
 * gap alone: the trail would show a session opening and never closing, so a
 * reader cannot tell "still signed in" from "we stopped watching".
 *
 * There is no dedicated `/oauth2/callback/*` branch because the generic
 * `/callback/` check above already covers it, and covering it is CORRECT: an
 * OAuth callback is a completed sign-in whatever path prefix it arrives on. The
 * same substring also catches `@better-auth/sso`'s `/sso/callback/:providerId`,
 * which is where an SSO sign-in actually completes — `sso` is re-exported from
 * `@lunora/auth/plugins/enterprise`, so that path is live, not hypothetical.
 *
 * Checked against the installed `better-auth` and `@better-auth/*` dist for
 * 1.7.3: generic-oauth registers NO endpoints of its own (there is no
 * `/sign-in/oauth2`) — it registers providers used through the core
 * `/sign-in/social` and `/callback/:id`, and the one dist hit for a literal
 * `/oauth2/callback/` is inside `better-auth/plugins/oauth-popup`, which
 * `plugins.ts` does not re-export — so today the branch fires for the core
 * callback, and stays correct if the other becomes reachable.
 *
 * The plugin endpoints in {@link SUFFIX_EVENTS} are pinned against the installed
 * better-auth by `__tests__/audit-endpoint-coverage.test.ts`, which fails on any
 * endpoint it does not classify, so an upgrade cannot add one silently.
 *
 * The method-keyed rows are checked first, then the exact suffix table {@link SUFFIX_EVENTS},
 * then the substring branches.
 *
 * `method` only matters for {@link METHOD_EVENTS}, the paths that serve a read and a
 * write under one template (SCIM users, OAuth resources). Pass it whenever the verb
 * is known; a direct server call has none, and those paths are left unclassified.
 *
 * `grantType` is the request's `grant_type`. The OAuth token endpoint serves both the
 * initial grant and a refresh, and only the refresh is a token refresh.
 */
const eventForPath = (path: string, method?: string, grantType?: string): AuthAuditEvent | undefined => {
    const normalized = path.toLowerCase();
    const upperMethod = method?.toUpperCase();
    // A callback's last segment is the provider's id, so it can equal an endpoint name (`/callback/delete-user`). A callback
    // is a sign-in whatever ends it, so no other rule is consulted for it.
    const isCallback = normalized.includes("/callback/") || normalized.includes("/saml2/sp/acs/");
    const callbackEvent: AuthAuditEvent | undefined = isCallback ? "sign-in" : undefined;
    const isTokenRefresh = normalized.endsWith("/oauth2/token") && grantType === "refresh_token";
    const event: AuthAuditEvent | undefined =
        (isTokenRefresh ? "token-refresh" : undefined) ??
        METHOD_PATTERNS.find((row) => row.method === upperMethod && row.pattern.test(normalized))?.event ??
        (isCallback ? undefined : SUFFIX_PATTERNS.find((row) => row.pattern.test(normalized))?.event) ??
        branchEventForPath(normalized);

    return callbackEvent ?? event;
};

/** Pull the first present header off whichever of `headers` / `request.headers` exists. */
const header = (context: AuditHookContext, name: string): string | undefined => {
    const value = context.headers?.get(name) ?? context.request?.headers.get(name);

    return value ?? undefined;
};

/**
 * Resolve the client IP: `cf-connecting-ip` when present **and running on
 * Cloudflare**, where the edge sets it itself and a client cannot influence it.
 * Otherwise `undefined`, unless the caller has opted into `trustProxyHeaders`,
 * in which case `x-forwarded-for` is read the way better-auth reads it for rate
 * limiting: right to left past the instance's `advanced.ipAddress.trustedProxies`,
 * and with none declared only a single-value header. A proxy that appends keeps
 * the client's own value on the left, so the leftmost entry is never picked out of
 * a chain. No other proxy header is consulted — none is more trustworthy than
 * `x-forwarded-for`, and an attacker-chosen IP in an audit row is worse than a
 * missing one.
 *
 * The {@link onCloudflareEdge} gate is the same shared one `create-auth.ts`'s
 * `defaultIpAddressHeaders` applies, deliberately: off Cloudflare (the Node
 * host, a bare container) nothing overwrites `cf-connecting-ip`, so it is a
 * header like any other. Reading it there lets an attacker set the `ip` on every
 * sign-in / password-reset / mfa-disable row they generate — and this package's
 * two IP resolvers must not disagree about who a request came from.
 */
const resolveIp = (context: AuditHookContext, trustProxyHeaders: boolean | undefined): string | undefined => {
    if (onCloudflareEdge()) {
        const cfConnectingIp = header(context, "cf-connecting-ip");

        if (cfConnectingIp !== undefined) {
            return cfConnectingIp;
        }
    }

    if (trustProxyHeaders !== true) {
        return undefined;
    }

    const forwarded = header(context, "x-forwarded-for");

    if (forwarded === undefined) {
        return undefined;
    }

    const trustedProxies = context.context?.options?.advanced?.ipAddress?.trustedProxies;

    // The full address: better-auth's /64 default suits a rate-limit bucket, not an audit row.
    return getIPFromHeader(forwarded, { ipv6Subnet: 128, trustedProxies }) ?? undefined;
};

const stringOf = (value: unknown): string | undefined => (typeof value === "string" && value.length > 0 ? value : undefined);

/** Longest id copied into `detail`; a longer value is cut rather than dropped. */
const MAX_DETAIL_ID_LENGTH = 256;

/** An id cut to the detail limit, keeping a hash of the whole value so two long ids that share a prefix stay apart. */
const boundedDetailValue = (id: string): string =>
    id.length <= MAX_DETAIL_ID_LENGTH ? id : `${id.slice(0, MAX_DETAIL_ID_LENGTH - 15)}~${cyrb53(id).toString(16).padStart(14, "0")}`;

/**
 * An id read from a request body or response and copied into `detail`. Capped, because a caller can send any length
 * and a failed request is still written.
 */
const detailId = (value: unknown): string | undefined => {
    const id = stringOf(value);

    // An `@` marks an email, or a URL that carries userinfo. Neither is an id, and an identifier is exempt from redaction,
    // so it is never copied.
    if (id === undefined || id.includes("@")) {
        return undefined;
    }

    return boundedDetailValue(id);
};

const fieldOf = (value: unknown, key: string): unknown =>
    typeof value === "object" && value !== null && key in value ? (value as Record<string, unknown>)[key] : undefined;

/**
 * The session an event is performed by. A revoke, a switch or an email change is made by the request's session: a
 * revoke or switch can leave another account's session in `newSession`, and an immediate email change puts the new
 * address there, while the forensic actor is the account that was signed in. Every other event reads the identity it
 * produces, which is `newSession`.
 */
type SessionShape = NonNullable<NonNullable<AuditHookContext["context"]>["session"]>;

const actingSession = (context: AuditHookContext, event: AuthAuditEvent | undefined): SessionShape | null | undefined => {
    const requestSession = context.context?.session;
    const resultingSession = context.context?.newSession;

    return event === "session-revoke" || event === "session-switch" || event === "email-change"
        ? (requestSession ?? resultingSession)
        : (resultingSession ?? requestSession);
};

/**
 * Resolve actor id/email from the freshly-created session (sign-in/up) or the existing session.
 * An impersonated session names the administrator in `impersonatedBy`, and that is the actor: its
 * `user` is the impersonated account. The administrator's email is not on the session, so none is recorded.
 */
const resolveActor = (context: AuditHookContext, event: AuthAuditEvent | undefined): { actorEmail?: string; actorId?: string } => {
    const source = actingSession(context, event);
    const impersonator = stringOf(source?.session?.impersonatedBy);

    if (impersonator !== undefined) {
        return { actorId: impersonator };
    }

    const actorId = source?.user?.id ?? source?.session?.userId;
    const actorEmail = source?.user?.email;

    return {
        ...(actorId === undefined ? {} : { actorId }),
        ...(actorEmail === undefined ? {} : { actorEmail }),
    };
};

/**
 * The `Location` of a redirect answer, or `undefined` for any other. better-auth throws its redirects, so one arrives
 * as an `APIError` like a refusal does, told apart by its 3xx status.
 */
const redirectLocationOf = (context: AuditHookContext): string | undefined => {
    const returned = context.context?.returned;
    const status = Number(fieldOf(returned, "statusCode"));
    const headers = fieldOf(returned, "headers");

    return status >= 300 && status < 400 && headers instanceof Headers ? (headers.get("location") ?? undefined) : undefined;
};

/** better-auth reports a failure it redirects for as an `error` query parameter. */
const ERROR_PARAMETER = /^[^#]*[?&]error=/u;

/**
 * A redirect target as it reads back from the `Location` header, which drops the whitespace around it. A target no
 * header can carry never became a `Location`, so it is kept as it is and matches none.
 */
const asLocation = (target: string): string => {
    try {
        return new Headers({ location: target }).get("location") ?? target;
    } catch {
        return target;
    }
};

/** Whether a redirect went to `target`, a value from the request or the flow's state. */
const redirectsTo = (location: string, target: unknown): boolean => {
    const named = stringOf(target);

    return named !== undefined && location === asLocation(named);
};

/**
 * What an OAuth callback that links an account did, which {@link authAuditHook} reads from better-auth's parsed state
 * for the flow and from the account table. Pass it to {@link buildAuditEntry} to record the callback as an
 * `account-link`; a callback whose state carries no link signs in instead.
 */
interface AuthAuditLinkOutcome {
    /** Whether the provider account is attached to the user who started the link. */
    linked: boolean;
}

/** A single logout that carried neither a logout request nor a logout response: the one sign-out that redirects on failure. */
const isEmptySingleLogout = (context: AuditHookContext): boolean =>
    (context.path?.toLowerCase().includes("/saml2/sp/slo/") ?? false) &&
    ["SAMLRequest", "SAMLResponse"].every((key) => stringOf(context.body?.[key]) === undefined && stringOf(context.query?.[key]) === undefined);

/**
 * Whether a redirect that ends a flow other than a sign-in or an account link reports a failure. better-auth sends a
 * success to the target the caller named, which can carry an `error` parameter of the caller's choosing, so that
 * parameter alone decides nothing:
 *
 * - Every sign-out that redirects does so once the session is gone, except a single logout that carried no logout data.
 * - `/verify-email` sends a success to the request's own `callbackURL` and appends `error=` to it for a failure;
 * `/delete-user/callback` redirects there only once the account is deleted.
 */
const redirectFailed = (context: AuditHookContext, event: AuthAuditEvent, location: string): boolean => {
    if (event === "sign-out") {
        return isEmptySingleLogout(context);
    }

    return !redirectsTo(location, context.query?.["callbackURL"]) && ERROR_PARAMETER.test(location);
};

/**
 * An APIError-shaped return (thrown endpoints that dispatch captures into
 * `returned`) means the operation failed. Everything else is treated as success.
 *
 * A redirect is the exception: it ends a flow that worked as well as one that failed. A sign-in worked when it set a
 * session; any other event is settled by {@link redirectFailed}.
 */
const resolveOutcome = (context: AuditHookContext, event: AuthAuditEvent): AuthAuditOutcome => {
    const returned = context.context?.returned;
    const location = redirectLocationOf(context);

    if (location !== undefined) {
        const succeeded = event === "sign-in" ? Boolean(context.context?.newSession) : !redirectFailed(context, event, location);

        return succeeded ? "success" : "failure";
    }

    if (returned instanceof Error) {
        return "failure";
    }

    if (typeof returned === "object" && returned !== null && "status" in returned) {
        const status = Number((returned as { status?: unknown }).status);

        if (Number.isFinite(status) && status >= 400) {
            return "failure";
        }
    }

    return "success";
};

/**
 * RFC 5321's address-length ceiling — caps how much attacker-controlled request
 * body text can land in the forensic `targetEmail` column (§8 risk: a hostile
 * body's `email`/`username` is bound as a plain SQL parameter, never
 * interpreted, but is still worth bounding).
 */
const MAX_TARGET_EMAIL_LENGTH = 320;

/**
 * The attempted identifier for a sign-in-family event (`sign-in` or
 * `sign-in-initiated`) — `ctx.body.email`, falling back to `ctx.body.username`
 * (credential sign-in also accepts a username in some configurations). `undefined`
 * for every other event, and for a non-string/empty value. Deliberately a
 * TOP-LEVEL entry field (see {@link AppendAuthAuditEntry.targetEmail}), never a
 * `detail` key: `AUDIT_REDACT_RULES` (`./audit.ts`) scrubs email-shaped values
 * inside `detail` regardless of key name, which would erase exactly this datum.
 */
const resolveTargetEmail = (context: AuditHookContext, event: AuthAuditEvent): string | undefined => {
    if (event !== "sign-in" && event !== "sign-in-initiated") {
        return undefined;
    }

    const candidate = context.body?.["email"] ?? context.body?.["username"];

    if (typeof candidate !== "string" || candidate.length === 0) {
        return undefined;
    }

    return candidate.length > MAX_TARGET_EMAIL_LENGTH ? candidate.slice(0, MAX_TARGET_EMAIL_LENGTH) : candidate;
};

/**
 * The account an impersonated session acts as, which the administrator named in `impersonatedBy` acts for.
 * `undefined` for an ordinary session.
 */
const impersonatedUserId = (context: AuditHookContext, event: AuthAuditEvent | undefined): string | undefined => {
    const source = actingSession(context, event);

    if (stringOf(source?.session?.impersonatedBy) === undefined) {
        return undefined;
    }

    return stringOf(source?.user?.id);
};

/**
 * The owner of the session `/admin/revoke-user-session` is about to delete, keyed on the
 * per-request auth context that the before and after hooks share. Neither the request (a
 * session token) nor the response (`{ success: true }`) names the user, and once the session
 * is deleted nothing can, so {@link authAuditBeforeHook} reads it first.
 */
const REVOKED_SESSION_OWNERS = new WeakMap<object, string>();

/**
 * The subject of an admin action whose body names no `userId`: `create-user` acts on the
 * account its response returns, `stop-impersonating` on the impersonated session's user, and
 * a single-session revoke on the owner the before hook read.
 */
const adminSubject = (context: AuditHookContext, event: AuthAuditEvent): string | undefined => {
    if (event === "admin-session-revoke") {
        return context.context === undefined ? undefined : REVOKED_SESSION_OWNERS.get(context.context);
    }

    if (event === "admin-user-create") {
        return detailId(fieldOf(fieldOf(context.context?.returned, "user"), "id"));
    }

    if (event === "admin-impersonate-stop") {
        return detailId(fieldOf(fieldOf(context.context?.session, "user"), "id")) ?? detailId(fieldOf(fieldOf(context.context?.session, "session"), "userId"));
    }

    return undefined;
};

/**
 * Whether `/change-email` changed the address at once rather than sending a link. Better-auth sets a new session only on
 * that immediate path, and the session it sets carries the new address. A taken address, or a verified account, gets
 * `{ status: true }` with no new session, so it stays a request.
 */
const isImmediateEmailChange = (context: AuditHookContext): boolean => {
    const newEmail = stringOf(context.body?.["newEmail"])?.toLowerCase();

    return newEmail !== undefined && context.context?.newSession?.user?.email === newEmail;
};

/** A non-empty value in the cookie the end-session endpoint sets before asking to confirm; its clearing cookie has none. */
const LOGOUT_CONFIRMATION_COOKIE = /\.oauth_logout_confirmation=[^;]/u;

/** Whether a logout only asked the user to confirm: that page sets the confirmation cookie and ends no session. */
const isLogoutConfirmation = (context: AuditHookContext): boolean =>
    (context.context?.responseHeaders?.getSetCookie() ?? []).some((cookie) => LOGOUT_CONFIRMATION_COOKIE.test(cookie));

/** Device-flow errors that mean the user has not approved yet: the client polls again, and nothing failed. */
const DEVICE_POLL_PENDING: ReadonlySet<string> = new Set(["authorization_pending", "slow_down"]);

/**
 * Settle what a sign-in endpoint that answered with a redirect did. Not every such redirect ends a sign-in attempt:
 * a callback also completes an account link, and some redirects only move the browser on to the request that decides.
 */
const refineSignInRedirect = (context: AuditHookContext, path: string, location: string): AuthAuditEvent | undefined => {
    const isCallback = path.includes("/callback/");
    const hasError = ERROR_PARAMETER.test(location);
    // A provider that POSTs its answer is sent back to the same callback as a GET, which records the outcome.
    const isRepostedAsGet = isCallback && context.method === "POST";
    // The SAML consumer signs in on POST. Its GET only forwards a browser that is already signed in, and reading that
    // session can refresh it, which sets `newSession` as a sign-in would. The forward goes to the caller's `RelayState`,
    // which can name an error, so the session the consumer read tells it from a GET it sent to the error page.
    const isSamlForward = path.includes("/saml2/sp/acs/") && context.method === "GET" && Boolean(context.context?.session ?? context.context?.newSession);

    let refined: AuthAuditEvent | undefined;

    if (isRepostedAsGet || isSamlForward) {
        refined = undefined;
    } else if (context.context?.newSession || hasError) {
        refined = "sign-in";
    } else if (isCallback && context.query?.["state"] !== undefined) {
        // Without `state` the flow was started at the provider, and the redirect sends it back there to start over with one.
        refined = "account-link";
    }

    return refined;
};

/** Settle the events the path decides only with the request: an email change, a logout's confirmation step, and a reset code. */
const refinePathEvent = (context: AuditHookContext, event: AuthAuditEvent, path: string): AuthAuditEvent | undefined => {
    let refined: AuthAuditEvent | undefined = event;

    if (event === "email-change-request" && path.endsWith("/change-email") && isImmediateEmailChange(context)) {
        refined = "email-change";
    } else if (event === "sign-out" && path.endsWith("/oauth2/end-session") && isLogoutConfirmation(context)) {
        // Asking the user to confirm ends no session. `/oauth2/end-session/confirm` records the logout once it happens.
        refined = undefined;
    } else if (event === "password-reset-request" && path.endsWith("/email-otp/send-verification-otp")) {
        // The same endpoint sends sign-in and verification codes too; only a reset code is a password-reset request.
        refined = context.body?.["type"] === "forget-password" ? event : undefined;
    }

    return refined;
};

/**
 * Settle the endpoint's event from the request body and the response, where the path alone cannot tell.
 * Returns `undefined` for a device poll that is still waiting for approval, and for a redirect that settles nothing.
 */
const refineEvent = (context: AuditHookContext, event: AuthAuditEvent): AuthAuditEvent | undefined => {
    const path = context.path?.toLowerCase() ?? "";
    const returned = context.context?.returned;
    const location = redirectLocationOf(context);
    const pendingDevicePoll = DEVICE_POLL_PENDING.has(stringOf(fieldOf(fieldOf(returned, "body"), "error")) ?? "");

    let refined: AuthAuditEvent | undefined;

    if (event === "sign-in" && path.endsWith("/phone-number/verify")) {
        // Without `updatePhoneNumber` the code signs the caller in, unless sessions are disabled: a verified number then comes
        // back with no token, and nobody is signed in. With `updatePhoneNumber` the number is attached to an existing account.
        // A failed request is recorded as a failed sign-in attempt, as before. A successful one signs in only with a token.
        const hasToken = stringOf(fieldOf(returned, "token")) !== undefined;
        const signsIn = context.body?.["updatePhoneNumber"] !== true && (hasToken || resolveOutcome(context, event) === "failure");
        refined = signsIn ? "sign-in" : "phone-verification";
    } else if (event === "user-delete" && path.endsWith("/delete-user") && stringOf(fieldOf(returned, "message")) === "Verification email sent") {
        refined = "user-delete-request";
    } else if (event === "sign-in" && path.endsWith("/device/token") && pendingDevicePoll) {
        refined = undefined;
    } else if (event === "sign-in" && location !== undefined) {
        refined = refineSignInRedirect(context, path, location);
    } else {
        refined = refinePathEvent(context, event, path);
    }

    return refined;
};

/** The `client_id` in a consent request's `oauth_query`, which is the OAuth query string the consent page was opened with. */
const clientIdOf = (oauthQuery: unknown): string | undefined => {
    if (typeof oauthQuery !== "string") {
        return undefined;
    }

    return detailId(new URLSearchParams(oauthQuery).get("client_id") ?? undefined);
};

const BASIC_SCHEME = /^basic /iu;

/**
 * The organization an invitation answer names: an accept returns the invitation and the member it created, each
 * carrying the organization, and a cancel returns the cancelled invitation itself. Accepting, rejecting or cancelling
 * carries no organization id in the request.
 */
const invitationOrganizationId = (context: AuditHookContext, event: AuthAuditEvent): string | undefined => {
    if (!event.startsWith("org-invitation-")) {
        return undefined;
    }

    const returned = context.context?.returned;

    return (
        detailId(fieldOf(fieldOf(returned, "invitation"), "organizationId")) ??
        detailId(fieldOf(fieldOf(returned, "member"), "organizationId")) ??
        (event === "org-invitation-cancel" ? detailId(fieldOf(returned, "organizationId")) : undefined)
    );
};

/** The organization a switch moved to: the answer to `set-active` is that organization, and `null` when the switch cleared it. */
const switchedOrganizationId = (context: AuditHookContext, event: AuthAuditEvent): string | undefined =>
    event === "org-switch" ? detailId(fieldOf(context.context?.returned, "id")) : undefined;

/** The part of a value before any query or fragment. */
const BEFORE_QUERY = /^[^?#]*/u;

/** Schemes whose URIs name a resource by identifier and carry no payload, so a URI without a host is still a valid identifier. */
const HOSTLESS_IDENTIFIER_SCHEMES: ReadonlySet<string> = new Set(["did:", "urn:"]);

/**
 * A resource identifier is a URI, and a URI can carry credentials or a token in its query. Only the origin and path are
 * kept, so the trail names the resource without the secret that rode along with it.
 */
const resourceIdentifierOf = (value: unknown): string | undefined => {
    const identifier = stringOf(value);

    if (identifier === undefined) {
        return undefined;
    }

    try {
        // Clearing the userinfo, query and fragment keeps every scheme, where an origin would read as "null" for most.
        const url = new URL(identifier);

        url.username = "";
        url.password = "";
        url.search = "";
        url.hash = "";

        // A special scheme gives an empty path a trailing slash. Only that one is dropped, never a slash in a real path.
        const cleaned = url.pathname === "/" ? url.href.slice(0, -1) : url.href;

        // A URI with no host keeps only a scheme that names a resource by identifier. Any other (a `data:` URI, say) carries its
        // payload in the path, so it is not recorded, since an identifier is exempt from redaction.
        if (url.host === "") {
            return HOSTLESS_IDENTIFIER_SCHEMES.has(url.protocol) ? detailId(cleaned) : undefined;
        }

        return boundedDetailValue(cleaned);
    } catch {
        // Not a parseable URI, so the value before any query or fragment is all that is safe to keep.
        return detailId(BEFORE_QUERY.exec(identifier)?.[0]);
    }
};

/**
 * The client id a `client_secret_basic` credential names, decoded by better-auth's own reader so the row names the client
 * the server authenticated. Only the id is copied, never the secret.
 */
const clientIdFromBasic = (authorization: string | undefined): string | undefined => {
    if (authorization === undefined || !BASIC_SCHEME.test(authorization)) {
        return undefined;
    }

    try {
        return detailId(decodeBasicCredentials(authorization).clientId);
    } catch {
        // A malformed credential, or one without a separator, which would make the whole value the secret.
        return undefined;
    }
};

/** The client id a client-registration response returns, for `oauth-client-create` (its request does not carry one). */
const createdClientId = (context: AuditHookContext, event: AuthAuditEvent): string | undefined =>
    event === "oauth-client-create" && resolveOutcome(context, event) === "success" ? detailId(fieldOf(context.context?.returned, "client_id")) : undefined;

/** The role or roles a member is set to: one name, or several names joined, so a multi-role change keeps every role it assigned. */
const memberRoleOf = (value: unknown): string | undefined => {
    if (Array.isArray(value)) {
        return detailId(value.every((role) => typeof role === "string") ? value.join(",") : undefined);
    }

    return detailId(value);
};

/**
 * The organization a row names. A new organization or team is named by its request or response. A team change names the
 * organization its request selects, as the server scopes it, and defaults to the active one. An accept, reject or cancel is about its invitation's
 * organization, and the request is not trusted for it. Otherwise the request's organization, then the response's, then the session's.
 */
const organizationOf = (
    context: AuditHookContext,
    event: AuthAuditEvent,
    body: Record<string, unknown>,
    createdId: string | undefined,
    activeOrganizationId: string | undefined,
): string | undefined => {
    if (event === "org-create") {
        return createdId;
    }

    // Team endpoints take the organization the request names and default to the active one, as the server scopes them:
    // an update names it inside `data`, and a team switch only ever acts within the active organization.
    if (event === "org-team-switch") {
        return activeOrganizationId;
    }

    if (event === "org-team-update") {
        return detailId(fieldOf(body["data"], "organizationId")) ?? activeOrganizationId;
    }

    if (event.startsWith("org-team-") && event !== "org-team-create") {
        return detailId(body["organizationId"]) ?? activeOrganizationId;
    }

    if (event === "org-invitation-accept" || event === "org-invitation-reject" || event === "org-invitation-cancel") {
        return invitationOrganizationId(context, event);
    }

    return (
        detailId(body["organizationId"]) ??
        detailId(fieldOf(context.context?.returned, "organizationId")) ??
        invitationOrganizationId(context, event) ??
        switchedOrganizationId(context, event) ??
        activeOrganizationId
    );
};

/**
 * The organization, team, invitation and member ids an `org-*` row names. A create endpoint is named by its
 * response, since its request need not carry the new id; any other call falls back to the session's active organization.
 */
const organizationIds = (context: AuditHookContext, event: AuthAuditEvent): ReadonlyArray<readonly [key: string, value: string | undefined]> => {
    const body = context.body ?? {};
    const createdId = detailId(fieldOf(context.context?.returned, "id"));
    // Only a call that acts within the active organization is attributed to it. A switch, an invitation (which may belong to
    // another organization) or a create names its organization from the request or the response.
    const activeOrganizationId =
        event.startsWith("org-member-") ||
        event.startsWith("org-team-") ||
        event === "org-role-change" ||
        event === "org-update" ||
        event === "org-invitation-create"
            ? detailId(fieldOf(fieldOf(context.context?.session, "session"), "activeOrganizationId"))
            : undefined;
    // `remove-member` takes a member id or an email. The `@` check runs on the whole value, since cutting it first could leave
    // an email's prefix in the trail, and an email is never copied.
    const memberReferenceOf = (value: unknown): string | undefined => (typeof value === "string" && value.includes("@") ? undefined : detailId(value));
    const memberReference = memberReferenceOf(body["memberIdOrEmail"]);

    return [
        ["organizationId", organizationOf(context, event, body, createdId, activeOrganizationId)],
        ["teamId", detailId(body["teamId"]) ?? (event === "org-team-create" ? createdId : undefined)],
        ["roleId", detailId(body["roleId"]) ?? (event === "org-role-change" ? createdId : undefined)],
        ["roleName", detailId(body["roleName"]) ?? (event === "org-role-change" ? detailId(body["role"]) : undefined)],
        // The permission level a member is set to. A plain name, so it is kept as the request sent it.
        ["role", event === "org-member-role-change" ? memberRoleOf(body["role"]) : undefined],
        ["invitationId", detailId(body["invitationId"]) ?? (event === "org-invitation-create" ? createdId : undefined)],
        ["memberId", memberReferenceOf(body["memberId"]) ?? memberReference],
        ["targetUserId", detailId(body["userId"])],
    ];
};

/** The client, resource and consent ids an OAuth row names. */
const oauthIds = (context: AuditHookContext, event: AuthAuditEvent): ReadonlyArray<readonly [key: string, value: string | undefined]> => {
    const body = context.body ?? {};
    const params = context.params ?? {};

    // A proxy's HTTP Basic credential is not the client, so only a token exchange or a revoke reads one. There the server
    // authenticates the Basic credential before any body `client_id`, so the credential names the client.
    const basicClientId = event === "oauth-token-issue" || event === "oauth-token-revoke" ? clientIdFromBasic(header(context, "authorization")) : undefined;
    // A registration is named only by the client it created: a `client_id` in its request names nothing the server made.
    const clientId =
        event === "oauth-client-create"
            ? createdClientId(context, event)
            : (basicClientId ?? detailId(body["client_id"]) ?? detailId(params["client_id"]) ?? clientIdOf(body["oauth_query"]));

    return [
        ["clientId", clientId],
        // A resource is named by its path, or by the `identifier` a create request carries.
        ["resourceIdentifier", resourceIdentifierOf(params["identifier"] ?? body["identifier"])],
        // An update or revoke of a consent names it by its own id, not by a client.
        ["consentId", event === "oauth-consent-update" || event === "oauth-consent-revoke" ? detailId(body["id"]) : undefined],
    ];
};

/**
 * The ids an audit row names, per event family, copied from an allow-list only.
 * Bodies and params carry secrets (`rotate-secret` returns one, `set-user-password`
 * sends one) and emails (invitations), so no other field is ever copied.
 *
 * An `admin-*` row's `targetUserId` is the user the administrator acted on. An impersonated session's row names the
 * impersonated account as `targetUserId`, except an `admin-*` row, which keeps the user it acted on, and a team-membership
 * row, which names the user its body does.
 */
const resolveDetailIds = (context: AuditHookContext, event: AuthAuditEvent): Record<string, string> => {
    const body = context.body ?? {};
    const params = context.params ?? {};

    const createdId = detailId(fieldOf(context.context?.returned, "id"));

    const candidates = ((): ReadonlyArray<readonly [key: string, value: string | undefined]> => {
        if (event.startsWith("admin-")) {
            return [["targetUserId", detailId(body["userId"]) ?? adminSubject(context, event)]];
        }

        if (event.startsWith("org-")) {
            return organizationIds(context, event);
        }

        if (event.startsWith("oauth-")) {
            return oauthIds(context, event);
        }

        if (event === "token-refresh") {
            // A refresh grant names the client it refreshes for. Only the OAuth token endpoint authenticates a client with
            // Basic; on the session `/refresh-token` or the JWT `/token` that header is a proxy's login, not a client.
            const isOAuthToken = context.path?.toLowerCase().endsWith("/oauth2/token") === true;
            const basicClientId = isOAuthToken ? clientIdFromBasic(header(context, "authorization")) : undefined;

            return [["clientId", basicClientId ?? detailId(body["client_id"])]];
        }

        if (event.startsWith("scim-")) {
            // A SCIM resource id, not necessarily the better-auth user id. A create is collection-level, so its id comes from the response.
            return [
                ["scimUserId", detailId(params["userId"]) ?? (event === "scim-user-create" ? createdId : undefined)],
                ["scimGroupId", detailId(params["groupId"]) ?? (event === "scim-group-create" ? createdId : undefined)],
            ];
        }

        if (event.startsWith("api-key-")) {
            // The created key's id, or the `keyId` the caller named. The key secret is never copied.
            return [["keyId", event === "api-key-create" ? detailId(fieldOf(context.context?.returned, "id")) : detailId(body["keyId"])]];
        }

        if (event.startsWith("sso-provider-")) {
            return [["providerId", detailId(body["providerId"])]];
        }

        return [];
    })();

    // An impersonated session's rows are about the impersonated account. The entry is added last, so it overrides the
    // subject any body field names: a stray field cannot hide who was impersonated. A team membership change names the
    // user it acts on in the body, which is the subject.
    const namesUser = event.startsWith("org-team-member-");
    const impersonated = event.startsWith("admin-") || namesUser ? undefined : impersonatedUserId(context, event);
    const entries = [...candidates, ...(impersonated === undefined ? [] : [["targetUserId", impersonated] as const])];

    return Object.fromEntries(entries.flatMap(([key, value]) => (value === undefined ? [] : [[key, value] as const])));
};

/** The part of better-auth's context {@link oauthLinkOf} reads the account table through. */
interface AccountLookup {
    context: { internalAdapter: { findAccounts: (userId: string) => Promise<ReadonlyArray<{ providerId: string; updatedAt?: unknown }>> } };
}

/**
 * When {@link authAuditBeforeHook} saw an OAuth callback start, keyed on the per-request auth context, rounded down to
 * the second because an adapter may store an account's `updatedAt` in seconds.
 */
const CALLBACK_STARTED = new WeakMap<object, number>();

const isOAuthCallback = (path: string | undefined): boolean => path?.toLowerCase().includes("/callback/") ?? false;

/**
 * What an OAuth callback did when the flow it completes was started by `/link-social`, or `undefined` for any other
 * request. Only better-auth's parsed state for the flow tells a link from a sign-in: neither sets a session, and the
 * target a link redirects to is the caller's `callbackURL`.
 *
 * Every failed link redirects with `error=` appended to the flow's error URL, so a redirect that names no error is a
 * link that worked. The caller names both URLs, though, and a `callbackURL` that reads the same as a failure's target
 * is settled by whether the user's account from that provider was written since the callback started, to the second.
 * A write in that second from elsewhere, or a missing start time without {@link authAuditBeforeHook}, lets an account
 * the user already had read as linked.
 */
const oauthLinkOf = async (context: AccountLookup & AuditHookContext): Promise<AuthAuditLinkOutcome | undefined> => {
    if (!isOAuthCallback(context.path)) {
        return undefined;
    }

    let state: Awaited<ReturnType<typeof getOAuthState>>;

    try {
        state = await getOAuthState();
    } catch {
        // Outside a request better-auth has no state to read, as for an endpoint called directly.
        return undefined;
    }

    const userId = stringOf(state?.link?.userId);
    const providerId = stringOf(context.params?.["id"]);
    const location = redirectLocationOf(context);

    if (state === null || userId === undefined || providerId === undefined) {
        return undefined;
    }

    if (location === undefined || !ERROR_PARAMETER.test(location)) {
        return { linked: location !== undefined };
    }

    // The proxied completion (`/callback/:id/oauth-proxy`) sends a link that worked to its own query's `callbackURL`.
    if (!redirectsTo(location, state.callbackURL) && !redirectsTo(location, context.query?.["callbackURL"])) {
        return { linked: false };
    }

    const started = CALLBACK_STARTED.get(context.context);
    // A failed read leaves the row to the redirect, which went to the caller's own target.
    const accounts = await context.context.internalAdapter.findAccounts(userId).catch(() => undefined);
    const writtenNow = (account: { providerId: string; updatedAt?: unknown }): boolean => {
        const writtenAt = new Date(account.updatedAt as Date | number | string).getTime();

        // A time that does not parse cannot rule the account out, so the provider match decides.
        return account.providerId === providerId && (started === undefined || Number.isNaN(writtenAt) || writtenAt >= started);
    };

    return { linked: accounts?.some((account) => writtenNow(account)) ?? true };
};

/** The outcome a row records: a link by whether the account is attached, a refused consent as a failure. */
const resolveEntryOutcome = (context: AuditHookContext, event: AuthAuditEvent, link: AuthAuditLinkOutcome | undefined): AuthAuditOutcome => {
    if (event === "account-link" && link !== undefined) {
        return link.linked ? "success" : "failure";
    }

    return event === "oauth-consent" && context.body?.["accept"] === false ? "failure" : resolveOutcome(context, event);
};

/**
 * Build the entry a given after-hook context should record, or `undefined` when
 * the path is not an audited security event. Exported for direct unit testing of
 * the classification/extraction without spinning up better-auth.
 *
 * Does NOT attempt to distinguish a 2FA-challenged credential sign-in from a
 * fully successful one (a `sign-in-challenged` event, as an earlier design for
 * this change proposed) — pinned in `__tests__/audit-hooks.behaviour.test.ts`
 * (plan 280 S0): better-auth runs the APP's own `hooks.after` BEFORE the
 * `twoFactor` plugin's own after-hook that rewrites the response to
 * `{ twoFactorRedirect: true }` and nulls `ctx.context.newSession`. By the time
 * THIS hook runs, `context.returned`/`context.newSession` still reflect the
 * pre-interception, fully-successful sign-in — there is nothing here to detect
 * the challenge from. Distinguishing it would need a different seam (e.g. a
 * plugin-ordered-after-`twoFactor` hook, or reading `twoFactor`'s own
 * database state) and is left to a follow-up.
 */
const buildAuditEntry = (
    context: AuditHookContext,
    { now = Date.now(), oauthLink, trustProxyHeaders }: { now?: number; oauthLink?: AuthAuditLinkOutcome; trustProxyHeaders?: boolean } = {},
): AppendAuthAuditEntry | undefined => {
    const rawGrantType = context.body?.["grant_type"];
    const grantType = typeof rawGrantType === "string" ? rawGrantType : undefined;
    const endpointEvent = context.path === undefined ? undefined : eventForPath(context.path, context.method, grantType);
    // A callback that completes a link sets no session, so only the flow's state tells it from a sign-in.
    const isLink = oauthLink !== undefined && endpointEvent === "sign-in";
    let event: AuthAuditEvent | undefined = isLink ? "account-link" : undefined;

    if (!isLink && endpointEvent !== undefined) {
        event = refineEvent(context, endpointEvent);
    }

    if (event === undefined) {
        return undefined;
    }

    const ip = resolveIp(context, trustProxyHeaders);
    const userAgent = header(context, "user-agent");
    const targetEmail = resolveTargetEmail(context, event);

    return {
        ...resolveActor(context, event),
        event,
        outcome: resolveEntryOutcome(context, event, oauthLink),
        ts: now,
        ...(ip === undefined ? {} : { ip }),
        ...(targetEmail === undefined ? {} : { targetEmail }),
        ...(userAgent === undefined ? {} : { userAgent }),
        detail: { path: context.path, ...resolveDetailIds(context, event) },
    };
};

/**
 * Create the better-auth `hooks.after` middleware that records the auth/security
 * audit trail. Assign it to `hooks.after` (or compose via {@link withAuthAudit}).
 *
 * ```ts
 * const auth = createAuth({
 *     secret: env.AUTH_SECRET,
 *     database: lunoraD1Adapter(env.DB),
 *     hooks: { after: authAuditHook({ executor: d1Executor(env.DB), retention: 100_000 }) },
 * });
 * ```
 *
 * ## Behaviour change (plan 280) — `onRecord`/SIEM consumers keyed on `event` strings, read this
 *
 * | Endpoint                                          | Before              | After                 |
 * | -------------------------------------------------- | ------------------- | --------------------- |
 * | `/sign-in/email` (and other credential sign-ins)  | `sign-in`           | `sign-in` (unchanged) |
 * | `/sign-in/social`                                  | `sign-in`           | `sign-in-initiated`   |
 * | `/sign-in/magic-link`                              | `sign-in`           | `sign-in-initiated`   |
 * | `/callback/:id` (social + generic-oauth)          | _(not recorded)_    | `sign-in`             |
 * | `/magic-link/verify`                               | _(not recorded)_    | `sign-in`             |
 * | `/two-factor/verify-totp` / `-otp` / `-backup-code`| _(not recorded)_    | `sign-in`             |
 * | `/device/token`                                    | `token-refresh`     | `sign-in`             |
 * | `/request-password-reset`, `/forget-password`, `…/forget-password/email-otp`, `…/request-password-reset` | `password-reset` | `password-reset-request` |
 * | Any event in a session that is impersonating another user | actor is the impersonated user, with `actorEmail` | actor is the administrator (`impersonatedBy`), with no `actorEmail`; the impersonated user is `detail.targetUserId` |
 *
 * A caller matching on `event === "sign-in"` now sees FEWER events for
 * `/sign-in/social` and `/sign-in/magic-link` (they never actually authenticated
 * anyone) and MORE events for the four previously-unrecorded completion
 * endpoints — the net effect is a more truthful count, not a strictly larger or
 * smaller one. `sign-in-initiated` is a new event name (open `AuthAuditEvent`
 * union, so no wire/type break, but SIEM rules enumerating event names should
 * add it). A failed sign-in now also carries `targetEmail` (a keyed digest of the
 * attempted address/username) when the request body supplied one — see
 * {@link AppendAuthAuditEntry.targetEmail} — so credential-stuffing attempts can
 * be grouped by target even though they never produce an `actorEmail`.
 *
 * NOT changed: `/sign-in/email` under an active 2FA challenge still records
 * plain `sign-in` / `success` (not a distinct `sign-in-challenged` event) — see
 * {@link buildAuditEntry}'s docblock for why that distinction turned out not to
 * be buildable from this hook.
 */
const authAuditHook = (config: AuthAuditHookConfig): ReturnType<typeof createAuthMiddleware> => {
    const hook = createAuthMiddleware(async (context) => {
        try {
            // A context built outside better-auth (a test double, a hand-rolled call) may carry no instance to key on;
            // the row still records, only the admin-plane lookup is skipped.
            const instance: unknown = context.context.internalAdapter;

            if (typeof instance === "object" && instance !== null) {
                registerAuditRunConfig(instance, config);
            }

            const entry = buildAuditEntry(context, { oauthLink: await oauthLinkOf(context), trustProxyHeaders: config.trustProxyHeaders });

            if (entry !== undefined) {
                const persisted = await appendAuthAuditEntry(config.executor, entry, {
                    hashKey: context.context.secret,
                    redactDetail: config.redactDetail,
                    retention: config.retention,
                });

                if (config.onRecord !== undefined) {
                    await config.onRecord(persisted);
                }
            }
        } catch (error) {
            // An audit failure must never break an auth request. Log and move on.
            // eslint-disable-next-line no-console -- no injected logger at this layer (workerd/Node both capture console)
            console.error("@lunora/auth: audit hook failed to record event", error);
        }

        // CRITICAL: return `undefined`, NEVER a bare object. better-auth's after-hook
        // runner (`dispatch.mjs`'s `runAfterHooks`) treats ANY non-undefined value a
        // hook resolves to as the endpoint's NEW response and overwrites
        // `context.context.returned` with it — so a hook that ends `return {};` (this
        // function's shape until this fix) silently REPLACES every hooked endpoint's
        // real response body with `{}` on the wire: sign-up, sign-in, everything.
        // `undefined` does not throw (the opposite of what the old comment here
        // claimed) and is the true no-op — pinned empirically in
        // `__tests__/audit-hooks.behaviour.test.ts`'s "hooks.after return value"
        // suite (plan 280 S0), which reproduces the `{}` clobber and proves
        // `undefined` leaves the response byte-for-byte equivalent to no hook at all.
        return undefined;
    });

    registerAuditHookConfig(hook, config);

    return hook;
};

/**
 * Create the better-auth `hooks.before` middleware that reads what an audited endpoint
 * destroys: the owner of the session `/admin/revoke-user-session` deletes, so the
 * {@link authAuditHook} row can name the user as `detail.targetUserId`. Only the user id is
 * kept, never the session token. It also notes when an OAuth callback starts, so a link's row can
 * tell an account the callback wrote from one the user already had. Install it as `hooks.before`
 * next to `authAuditHook`, or let {@link withAuthAudit} install both.
 */
const authAuditBeforeHook = (): ReturnType<typeof createAuthMiddleware> => {
    const hook = createAuthMiddleware(async (context) => {
        try {
            const { sessionToken } = (context.body ?? {}) as { sessionToken?: unknown };

            if (isOAuthCallback(context.path)) {
                CALLBACK_STARTED.set(context.context, Math.floor(Date.now() / 1000) * 1000);
            }

            if (eventForPath(context.path, context.method) === "admin-session-revoke" && typeof sessionToken === "string" && sessionToken !== "") {
                const found = await context.context.internalAdapter.findSession(sessionToken);
                const userId = stringOf(found?.session.userId);

                if (userId !== undefined) {
                    REVOKED_SESSION_OWNERS.set(context.context, userId);
                }
            }
        } catch (error) {
            // A failed lookup costs the row its subject, never the revoke itself.
            // eslint-disable-next-line no-console -- no injected logger at this layer (workerd/Node both capture console)
            console.error("@lunora/auth: audit hook failed to read the revoked session", error);
        }

        // Any other value would replace the request context or short-circuit the endpoint.
        return undefined;
    });

    registerAuditBeforeHook(hook);

    return hook;
};

/**
 * Merge the audit middleware into a better-auth options object: `hooks.before`
 * reads what a revoke is about to delete, then `hooks.after` records the row.
 * Each composes with the hook the caller already set: the audit's before hook
 * runs ahead of the caller's, which may end the request, and the caller's after
 * hook runs ahead of the audit record. Returns a new options object.
 */
const withAuthAudit = <Options extends { hooks?: { after?: unknown; before?: unknown } }>(options: Options, config: AuthAuditHookConfig): Options => {
    const audit = authAuditHook(config);
    const capture = authAuditBeforeHook() as unknown as (context: unknown) => Promise<unknown>;
    const existing = options.hooks?.after as ((context: unknown) => Promise<unknown>) | undefined;
    const existingBefore = options.hooks?.before as ((context: unknown) => Promise<unknown>) | undefined;

    // The caller's result is what better-auth acts on: a context patch, or a response that ends the request.
    const before = existingBefore
        ? async (context: unknown): Promise<unknown> => {
              await capture(context);

              return existingBefore(context);
          }
        : capture;

    const after = existing
        ? async (context: unknown): Promise<unknown> => {
              const returned = await existing(context);

              await (audit as unknown as (context: unknown) => Promise<unknown>)(context);

              // The audit hook records a side effect and must never replace a
              // response the caller's own hook produced.
              return returned;
          }
        : audit;

    registerAuditHookConfig(after, config);
    registerAuditBeforeHook(before);

    return { ...options, hooks: { ...options.hooks, after, before } };
};

/**
 * Register a `hooks.after` you wrote around {@link authAuditHook} by hand, so admin-plane rows use the audit
 * settings from the first write. Pass the config you built the audit hook with. Without it, those rows pick the
 * settings up only after an auth request has run your wrapper in the isolate; {@link withAuthAudit} needs neither.
 */
const registerAuthAuditHook = (hook: object, config: AuthAuditHookConfig): void => {
    registerAuditHookConfig(hook, config);
};

export { authAuditBeforeHook, authAuditHook, buildAuditEntry, eventForPath, registerAuthAuditHook, withAuthAudit };
export type { AuthAuditHookConfig, AuthAuditLinkOutcome };
