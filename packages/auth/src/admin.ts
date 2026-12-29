import { LunoraError } from "@lunora/errors";
import { getAuthTables } from "better-auth/db";

import { SENSITIVE_FIELDS } from "../../../shared/identity-claims";
import { apiKeyConfigs } from "./api-key-config";
import { CANONICAL_EMAIL_FIELD, canonicalEmail, canonicalHolders } from "./canonical-email";
import type { LunoraAuth } from "./create-auth";
import findAll from "./find-all";
// Aliased: this module exposes methods of the same names, and a method body
// calling an identically-named import is a needless double-take.
import { createSignUpInvitation as issueSignUpInvitation, INVITATION_MODEL, isUsableInvitation } from "./invite-only";

/**
 * A timestamp as it leaves the admin API: epoch-ms (better-auth stores `Date`s,
 * which we normalize on output) or `null` when the column is unset.
 */
type AuthTimestamp = null | number;

/**
 * One user row as the admin API surfaces it. The fixed keys mirror better-auth's
 * core `user` table plus the `admin()` plugin columns (`role`/`banned`/…); the
 * index signature carries any app-defined `user.additionalFields` so callers
 * (the studio) can render them generically. Password material never lives on
 * this row (it's in the `account` table) and is never returned.
 */
interface AuthAdminUser {
    [key: string]: unknown;
    banExpires?: AuthTimestamp;
    banned?: boolean | null;
    banReason?: null | string;
    createdAt?: AuthTimestamp;
    email?: null | string;
    emailVerified?: boolean | null;
    id: string;
    image?: null | string;
    name?: null | string;
    role?: null | string;
    updatedAt?: AuthTimestamp;
}

/**
 * One session row as the admin API surfaces it. Mirrors better-auth's `session`
 * table; `impersonatedBy` is set when the session was minted by
 * {@link AuthAdmin.impersonateUser}. The signing `token` is stripped — it's a
 * bearer credential, and the only place we hand one back is the explicit
 * impersonation flow.
 */
interface AuthAdminSession {
    [key: string]: unknown;
    createdAt?: AuthTimestamp;
    expiresAt?: AuthTimestamp;
    id: string;
    impersonatedBy?: null | string;
    ipAddress?: null | string;
    userAgent?: null | string;
    userId: string;
}

/** One linked account (a credential or OAuth provider). All token material is stripped. */
interface AuthAccount {
    [key: string]: unknown;
    accountId?: null | string;
    createdAt?: AuthTimestamp;
    id: string;
    providerId?: null | string;
    scope?: null | string;
    userId: string;
}

/** One organization row (from the `organization` plugin). */
interface AuthOrganization {
    [key: string]: unknown;
    createdAt?: AuthTimestamp;
    id: string;
    name?: null | string;
    slug?: null | string;
}

/** One organization membership row. */
interface AuthMember {
    [key: string]: unknown;
    createdAt?: AuthTimestamp;
    id: string;
    organizationId: string;
    role?: null | string;
    userId: string;
}

/** One pending organization invitation. */
interface AuthInvitation {
    [key: string]: unknown;
    email?: null | string;
    expiresAt?: AuthTimestamp;
    id: string;
    organizationId: string;
    role?: null | string;
    status?: null | string;
}

/**
 * One sign-up invitation (from the `inviteOnly` plugin). Distinct from
 * {@link AuthInvitation}, which invites an existing account into an organization:
 * this one is what lets an address create an account at all.
 */
interface AuthSignUpInvitation {
    [key: string]: unknown;

    /** When an account was created for this address; `null` while the invitation is unspent. */
    acceptedAt?: AuthTimestamp;
    createdAt?: AuthTimestamp;
    email?: null | string;
    expiresAt?: AuthTimestamp;
    id: string;
    invitedBy?: null | string;

    /**
     * The plaintext invitation token — present **only** on the row
     * {@link AuthAdmin.createSignUpInvitation} returns, never on a listed one.
     * The stored `tokenHash` is in {@link SENSITIVE_FIELDS}, so it cannot leave
     * this plane by accident.
     */
    token?: string;
}

/**
 * One app a person has connected: their consent for an OAuth client, joined with what a reader needs
 * to recognise both. No token, secret or hash is on it.
 */
interface AuthOAuthConsent {
    [key: string]: unknown;
    clientId: string;
    /** The name the client registered with. A client picks its own, so check it against `redirectUris`. */
    clientName: null | string;
    createdAt: AuthTimestamp;
    id: string;
    /** When the client last got a refresh token under this consent, or `null` when none is stored. */
    lastTokenAt: AuthTimestamp;
    /** Where the client receives its sign-in answer. */
    redirectUris: string[];
    /** What the consent was given for, such as an organization. `null` when the app sets none. */
    referenceId: null | string;
    scopes: string[];
    userEmail: null | string;
    userId: null | string;
}

/** One team row (from the `organization` plugin with `teams.enabled`). */
interface AuthTeam {
    [key: string]: unknown;
    createdAt?: AuthTimestamp;
    id: string;
    name?: null | string;
    organizationId: string;
}

/** One team-membership row (teams). */
interface AuthTeamMember {
    [key: string]: unknown;
    createdAt?: AuthTimestamp;
    id: string;
    teamId: string;
    userId: string;
}

/**
 * One custom organization role (from the organization plugin's dynamic
 * access-control). `permission` is a JSON string of a `resource → actions[]` map
 * as stored; the studio parses it for display/editing.
 */
interface AuthOrgRole {
    [key: string]: unknown;
    createdAt?: AuthTimestamp;
    id: string;
    organizationId: string;
    permission?: null | string;
    role?: null | string;
}

/**
 * One API key. The hash (`key`) is stripped: the row is shown by its `start` /
 * `prefix`, and the plaintext was only ever returned to the creator.
 */
interface AuthApiKey {
    [key: string]: unknown;
    createdAt?: AuthTimestamp;
    enabled?: boolean;
    expiresAt?: AuthTimestamp | null;
    id: string;
    lastRequest?: AuthTimestamp | null;
    name?: null | string;
    prefix?: null | string;
    referenceId: string;
    start?: null | string;
}

/** One registered passkey. Credential secrets (`publicKey`) are stripped. */
interface AuthPasskey {
    [key: string]: unknown;
    createdAt?: AuthTimestamp;
    deviceType?: null | string;
    id: string;
    name?: null | string;
    userId: string;
}

/** A page of rows plus the unpaginated total. */
interface AuthPage<T> {
    rows: T[];
    total: number;
}

/**
 * Which admin surfaces a given auth instance supports, derived from the enabled
 * better-auth plugins (and any {@link CreateAuthAdminOptions.features} overrides).
 * The studio calls {@link AuthAdmin.capabilities} once and renders only the
 * panels whose capability is `true` — so a deployment that doesn't enable, say,
 * the `organization` plugin never shows an Organizations section.
 */
interface AuthCapabilities {
    /** Linked-account browsing/unlinking — core (the `account` table always exists). */
    accounts: boolean;
    /** The `admin()` plugin: ban/role/impersonate/create/delete/set-password. */
    admin: boolean;
    /** The `apiKey()` plugin: per-user API keys, listed and revoked from the user drawer. */
    apiKey: boolean;
    /** The `inviteOnly` plugin: sign-up invitations. */
    inviteOnly: boolean;
    /** An OAuth provider plugin (`oauthProvider()`, `mcp()`): the apps people have connected. */
    oauthProvider: boolean;
    /** The `organization` plugin: orgs, members, invitations. */
    organization: boolean;
    /** The `@better-auth/passkey` plugin: per-user passkeys. */
    passkey: boolean;
    /** The `two-factor` plugin: per-user 2FA status / disable. */
    twoFactor: boolean;
}

/**
 * One app/plugin-defined field the create-user form should render, derived from
 * the merged better-auth `user` table (core + plugin + `additionalFields`). Only
 * user-settable columns are surfaced — server-managed flags (`input: false`),
 * foreign keys (`references`), and the core columns the form already handles
 * (`email`/`name`/`role`/ban state/…) are filtered out upstream.
 */
interface AuthUserFieldSpec {
    /** Logical field name (the key passed back in `createUser`'s `data`). */
    name: string;
    /** Best-effort plugin id the field originates from (`username`, `phone-number`, …); `undefined` for app `additionalFields`. */
    plugin?: string;
    required: boolean;
    /** Coarse input kind the studio maps to a control (checkbox / number / date / text). */
    type: "boolean" | "date" | "number" | "string";
    unique: boolean;
}

/**
 * A rich, read-only description of the deployment's auth configuration for the
 * studio's config panel and dynamic create-user form. Unlike
 * {@link AuthCapabilities} (five booleans that gate panels), this exposes *what*
 * is configured — enabled plugins, email/password + social sign-in, the
 * user-settable fields, organization sub-features (teams / custom roles), and
 * the session + rate-limit policy — without ever leaking a secret.
 */
interface AuthConfigInfo {
    /** The same capability booleans {@link AuthAdmin.capabilities} returns, embedded so a single call drives the whole panel. */
    capabilities: AuthCapabilities;
    /** Whether email + password sign-in is enabled. */
    emailAndPassword: boolean;
    /** Organization plugin sub-features. */
    organization: {
        enabled: boolean;
        /** Custom roles / dynamic access control (`organizationRole` table present). */
        roles: boolean;
        /** Teams (`team` table present). */
        teams: boolean;
    };
    /** Enabled better-auth plugin ids, sorted. */
    plugins: string[];
    /** Rate-limit policy (window is in seconds). */
    rateLimit: { enabled: boolean; max?: number; window?: number };
    /** Session policy (all durations in seconds). */
    session: { cookieCache?: boolean; expiresIn?: number; freshAge?: number; updateAge?: number };
    /** Configured social/OAuth provider ids, sorted. */
    socialProviders: string[];
    /** User-settable extra fields for the create-user form (plugin + app `additionalFields`). */
    userFields: AuthUserFieldSpec[];
}

/** A scalar value usable in an adapter `where` clause / filter. */
type WhereValue = boolean | number | string;

/** One adapter `where` clause built by the list endpoints. */
interface WhereClause {
    field: string;
    operator?: "contains" | "eq";
    value: WhereValue;
}

/** Filtering / paging options for {@link AuthAdmin.listUsers}. */
interface ListUsersOptions {
    /** Column to filter on with `=` (defaults to `email` when `filterValue` is set). */
    filterField?: string;
    /** Exact-match filter value. */
    filterValue?: WhereValue;
    limit?: number;
    offset?: number;
    /** Substring search value (matched with `contains`). */
    search?: string;
    /** Column the `search` substring matches against (default `email`). */
    searchField?: string;
    /** Column to order by (default `createdAt`). */
    sortBy?: string;
    sortDirection?: "asc" | "desc";
}

/** The result of {@link AuthAdmin.impersonateUser}: a fresh session token to act as the target user. */
interface ImpersonationResult {
    expiresAt: AuthTimestamp;
    /** Bearer session token for the impersonated user. The caller is responsible for using it (e.g. setting the cookie). */
    token: string;
    user: AuthAdminUser;
}

/**
 * The full read + write surface the studio's auth dashboard drives, backed by
 * better-auth's tables. Returned by {@link createAuthAdmin}. The runtime accepts
 * a structurally-compatible object as its `authAdmin` option and exposes each
 * method behind an admin-token-gated endpoint. Methods whose backing plugin is
 * absent still exist (they're not conditionally omitted) but the studio gates
 * them on {@link AuthAdmin.capabilities}; calling one for an unconfigured plugin
 * surfaces the underlying adapter error.
 */
interface AuthAdmin {
    /** Directly add an existing user as an org member (server-side, no invitation/acceptance). Refuses a user who is already one. */
    addMember: (input: { organizationId: string; role?: string; userId: string }) => Promise<AuthMember>;
    /** Add a user to a team. Returns the existing row when the user is already on it. */
    addTeamMember: (input: { teamId: string; userId: string }) => Promise<AuthTeamMember>;
    banUser: (input: { expiresInSeconds?: number; reason?: string; userId: string }) => Promise<AuthAdminUser>;
    cancelInvitation: (input: { invitationId: string }) => Promise<void>;
    capabilities: () => Promise<AuthCapabilities>;
    /** Rich, read-only description of the auth configuration (plugins, fields, session policy, …). */
    config: () => Promise<AuthConfigInfo>;
    /** Create an organization; optionally seed an `owner` member for `ownerId`. */
    createOrganization: (input: {
        logo?: string;
        metadata?: Record<string, unknown>;
        name: string;
        ownerId?: string;
        slug?: string;
    }) => Promise<AuthOrganization>;
    /** Create a custom org role with a permission grant (a `resource → actions[]` map). */
    createOrgRole: (input: { organizationId: string; permission: Record<string, string[]>; role: string }) => Promise<AuthOrgRole>;

    /**
     * Invite an address to sign up, or refresh an existing invitation for it.
     * Needs the `inviteOnly` plugin — without it the row is written to a table
     * nothing reads, which is why the studio gates the panel on
     * {@link AuthCapabilities.inviteOnly}.
     */
    createSignUpInvitation: (input: { email: string; expiresInSeconds?: number; invitedBy?: string }) => Promise<AuthSignUpInvitation>;
    /** Create a team under an organization. */
    createTeam: (input: { name: string; organizationId: string }) => Promise<AuthTeam>;
    createUser: (input: { data?: Record<string, unknown>; email: string; name: string; password?: string; role?: string | string[] }) => Promise<AuthAdminUser>;

    /**
     * Revoke (delete) one API key by id. Needs the `apiKey()` plugin from `@lunora/auth/plugins/api-key`;
     * refuses with `API_KEY_STORAGE_UNSUPPORTED` for a key whose configuration uses
     * `storage: "secondary-storage"`, or when the plugin's storage is unknown.
     */
    deleteApiKey: (input: { apiKeyId: string }) => Promise<void>;

    /** Delete an organization and cascade-delete its members, invitations, teams, and custom roles. */
    deleteOrganization: (input: { organizationId: string }) => Promise<void>;
    /** Delete a custom org role. */
    deleteOrgRole: (input: { roleId: string }) => Promise<void>;
    deletePasskey: (input: { passkeyId: string }) => Promise<void>;
    disableTwoFactor: (input: { userId: string }) => Promise<void>;

    /**
     * Make sure an account exists with this address and the given credentials: create it when missing, bring it in line
     * when it exists. Safe to repeat, which is what makes it the call for seeding test accounts on a deployed worker.
     *
     * A missing user is created through {@link AuthAdmin.createUser}; when `inviteOnly()` is on, a short-lived sign-up
     * invitation is minted first so the create is admitted (a pending one is used as it is), and undone if the create fails. `role` is written again after the create, because app
     * `user.create.before` hooks commonly reset a role they do not allow. An existing user is never re-invited. Its
     * password is set (a credential account is linked when it has none), and its role, `emailVerified` and `data` are
     * written only when given. `data` reaches only the fields an app may set (its `additionalFields` and the plugin
     * fields the create-user form offers); a column the auth plane owns, such as `email`, `name`, `role`, the ban state
     * or a timestamp, is dropped, so the top-level arguments are the only way to set those.
     *
     * The password is never returned.
     */
    ensureUser: (input: {
        data?: Record<string, unknown>;
        email: string;
        emailVerified?: boolean;
        name: string;
        password?: string;
        role?: string | string[];
    }) => Promise<{ created: boolean; user: AuthAdminUser }>;
    impersonateUser: (input: { userId: string }) => Promise<ImpersonationResult>;
    /** Create a pending email invitation to an org (no acceptance side effects). */
    inviteMember: (input: { email: string; inviterId?: string; organizationId: string; role?: string }) => Promise<AuthInvitation>;
    listAccounts: (input: { userId: string }) => Promise<AuthAccount[]>;
    /** List a user's API keys (hash stripped). Needs the `apiKey()` plugin. */
    listApiKeys: (input: { userId: string }) => Promise<AuthApiKey[]>;
    listInvitations: (options: { limit?: number; offset?: number; organizationId: string }) => Promise<AuthPage<AuthInvitation>>;
    listMembers: (options: { limit?: number; offset?: number; organizationId: string }) => Promise<AuthPage<AuthMember>>;

    /**
     * The apps people have connected, newest consent first. Needs an OAuth provider plugin. A client
     * that skips consent leaves no row, so it is not listed.
     */
    listOAuthConsents: (options: { limit?: number; offset?: number }) => Promise<AuthPage<AuthOAuthConsent>>;

    listOrganizations: (options: { limit?: number; offset?: number }) => Promise<AuthPage<AuthOrganization>>;
    /** List an org's custom roles. */
    listOrgRoles: (options: { limit?: number; offset?: number; organizationId: string }) => Promise<AuthPage<AuthOrgRole>>;
    listPasskeys: (input: { userId: string }) => Promise<AuthPasskey[]>;
    listSessions: (options: { limit?: number; offset?: number; userId?: string }) => Promise<AuthPage<AuthAdminSession>>;

    /**
     * Sign-up invitations, newest first. Unfiltered on purpose: "pending" is
     * `acceptedAt === null && expiresAt > now`, and applying that after a page
     * would let page 1 come back empty while pending rows sat on page 2. The
     * caller has both columns and can label each row itself.
     */
    listSignUpInvitations: (options: { limit?: number; offset?: number }) => Promise<AuthPage<AuthSignUpInvitation>>;
    /** List a team's members. */
    listTeamMembers: (options: { limit?: number; offset?: number; teamId: string }) => Promise<AuthPage<AuthTeamMember>>;
    /** List an org's teams. */
    listTeams: (options: { limit?: number; offset?: number; organizationId: string }) => Promise<AuthPage<AuthTeam>>;
    listUsers: (options: ListUsersOptions) => Promise<AuthPage<AuthAdminUser>>;
    removeMember: (input: { memberId: string }) => Promise<void>;
    /** Delete a team and its memberships. */
    removeTeam: (input: { teamId: string }) => Promise<void>;
    /** Remove a member from a team. */
    removeTeamMember: (input: { teamMemberId: string }) => Promise<void>;

    /**
     * Delete a user, then the rows that belong to them in the plugin tables.
     * Rejects, leaving every row as it was, when the app's `user.delete.before`
     * hook throws or returns `false` (code `USER_DELETE_REFUSED`), or when the user
     * is the last owner of an organization (`LAST_ORGANIZATION_OWNER`). A failure
     * after the user row is gone is finished by calling this again.
     */
    removeUser: (input: { userId: string }) => Promise<void>;

    /**
     * Disconnect an app from the person who connected it: delete the consent, the codes not exchanged
     * yet and the refresh and access tokens stored under it. A signed (JWT) access token is not
     * stored, so one already issued works until it expires, unless the resource checks the consent
     * itself. Codes kept only in `secondaryStorage` cannot be listed: one stays usable until it
     * expires, 10 minutes by default.
     */
    revokeOAuthConsent: (input: { consentId: string }) => Promise<void>;
    /** Withdraw a sign-up invitation. Not retroactive — an account already created keeps existing; use {@link AuthAdmin.removeUser} for that. */
    revokeSignUpInvitation: (input: { email: string }) => Promise<void>;
    revokeUserSession: (input: { sessionId: string }) => Promise<void>;
    revokeUserSessions: (input: { userId: string }) => Promise<void>;
    setRole: (input: { role: string | string[]; userId: string }) => Promise<AuthAdminUser>;
    setUserPassword: (input: { newPassword: string; userId: string }) => Promise<void>;
    unbanUser: (input: { userId: string }) => Promise<AuthAdminUser>;
    unlinkAccount: (input: { accountId: string; userId: string }) => Promise<void>;
    /** Change a member's role. */
    updateMemberRole: (input: { memberId: string; role: string | string[] }) => Promise<AuthMember>;
    /** Update an organization's name/slug/logo/metadata. An empty `logo` clears it. */
    updateOrganization: (input: {
        logo?: string;
        metadata?: Record<string, unknown>;
        name?: string;
        organizationId: string;
        slug?: string;
    }) => Promise<AuthOrganization>;
    /** Replace a custom org role's permission grant. */
    updateOrgRole: (input: { permission: Record<string, string[]>; roleId: string }) => Promise<AuthOrgRole>;
    /** Rename a team. */
    updateTeam: (input: { name: string; teamId: string }) => Promise<AuthTeam>;
    updateUser: (input: { data: Record<string, unknown>; userId: string }) => Promise<AuthAdminUser>;
}

/** Options for {@link createAuthAdmin}. */
interface CreateAuthAdminOptions {
    /**
     * Force individual {@link AuthCapabilities} on or off regardless of which
     * plugins are detected — e.g. `{ impersonate: false }`-style opt-outs by
     * setting `admin: false`, or hiding linked accounts with `accounts: false`.
     * A capability is reported only when both its plugin is enabled *and* its
     * override isn't `false`.
     */
    features?: Partial<AuthCapabilities>;

    /**
     * User id recorded as the impersonator on sessions minted by
     * {@link AuthAdmin.impersonateUser}. Defaults to the impersonated user's own
     * id (a self-reference) since the trusted admin plane has no acting user.
     */
    impersonatedBy?: string;

    /**
     * How long (in seconds) an impersonation session lives. Must be a positive
     * finite integer. Capped at 24 × {@link DEFAULT_IMPERSONATION_SECONDS}
     * (86 400 s / 24 h). Defaults to {@link DEFAULT_IMPERSONATION_SECONDS}
     * (3 600 s / 1 h).
     */
    impersonationSeconds?: number;
}

/**
 * A normalized failure from an admin operation. better-auth throws `APIError`s
 * carrying a `body.code` (e.g. `USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL`); we
 * surface that `code` so the runtime can map it onto an HTTP status and the
 * studio can show a meaningful message instead of a generic 500.
 */
class LunoraAuthAdminError extends LunoraError {
    public constructor(message: string, code: string) {
        super(code, message, { name: "LunoraAuthAdminError" });
    }
}

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 500;
const DEFAULT_IMPERSONATION_SECONDS = 3600;
/** Hard ceiling on an impersonation session (24 h). */
const MAX_IMPERSONATION_SECONDS = DEFAULT_IMPERSONATION_SECONDS * 24;
/** Hard ceiling on a temporary-ban duration so a huge value can't overflow to an Invalid Date. */
const MAX_BAN_SECONDS = 100 * 365 * 24 * 60 * 60;
// Serialize credential writes per user inside one isolate. D1 has no
// transaction across the account lookup and link, so two concurrent
// setUserPassword calls could otherwise both insert a credential account.
const passwordWriteLocks = new Map<string, Promise<unknown>>();

const withPasswordWriteLock = async <T>(userId: string, work: () => Promise<T>): Promise<T> => {
    const previous = passwordWriteLocks.get(userId) ?? Promise.resolve();
    const current = previous.catch(() => undefined).then(work);

    passwordWriteLocks.set(userId, current);

    try {
        return await current;
    } finally {
        if (passwordWriteLocks.get(userId) === current) {
            passwordWriteLocks.delete(userId);
        }
    }
};

/** How long an admin-created org invitation stays valid (48 h), mirroring the plugin default. */
const INVITATION_TTL_MS = 48 * 60 * 60 * 1000;
/** How long the sign-up invitation `ensureUser` mints for a missing user stays valid: only long enough for the create that follows it. */
const ENSURE_INVITATION_TTL_SECONDS = 5 * 60;

/**
 * Plugin tables `removeUser` unwinds, each gated on the model actually being
 * installed. None of these declare `onDelete: "cascade"` in better-auth's schema
 * (only `session` and `account` do), so nothing removes them even on an
 * FK-enforcing backend — and D1 has FK enforcement off entirely.
 *
 * The `oauth*` and `deviceCode` rows are the sharp end: an `oauthAccessToken` is a
 * bearer credential a third party can present as the deleted user until its own
 * expiry, and a refresh token mints fresh ones. `deleteUserSessions` reaches only
 * the session-bound ones.
 *
 * `invitation` is keyed on `inviterId` — invitations the user *sent*; ones
 * addressed **to** them are keyed by email, not user, and deliberately stay. Audit
 * log rows are absent by design too (forensics outlive the account).
 *
 * Deliberately NOT here: `ssoProvider` and `oauthClient`. Their `userId` is the
 * admin who *registered* a tenant-wide resource (a SAML/OIDC domain config, a
 * dynamically-registered OAuth client), not a credential belonging to that user —
 * removing them would break login for every OTHER user of that domain or app.
 */
const USER_CASCADE = [
    { field: "userId", model: "member" },
    { field: "userId", model: "teamMember" },
    { field: "userId", model: "passkey" },
    // `referenceId` is the owning user for `apiKey()` rows (references: "user"), so a
    // deleted user's keys go too rather than outliving the account.
    { field: "referenceId", model: "apikey" },
    { field: "userId", model: "twoFactor" },
    { field: "userId", model: "oauthAccessToken" },
    { field: "userId", model: "oauthRefreshToken" },
    { field: "userId", model: "oauthConsent" },
    { field: "userId", model: "deviceCode" },
    { field: "userId", model: "walletAddress" },
    { field: "inviterId", model: "invitation" },
] as const;

const clampLimit = (limit?: number): number => Math.min(Math.max(Math.trunc(limit ?? DEFAULT_LIMIT), 1), MAX_LIMIT);
const clampOffset = (offset?: number): number => Math.max(0, Math.trunc(offset ?? 0));

/** Shape a raw adapter row for transport: drop sensitive columns, turn `Date`s into epoch-ms. */
const normalizeRow = (row: Record<string, unknown>): Record<string, unknown> => {
    const out: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(row)) {
        if (SENSITIVE_FIELDS.has(key)) {
            continue;
        }

        out[key] = value instanceof Date ? value.getTime() : value;
    }

    return out;
};

/** Mirror better-auth's admin plugin, which stores a multi-role value as a comma-joined string. */
const serializeRole = (role: string | string[]): string => (Array.isArray(role) ? role.join(",") : role);

/** A URL-safe slug from a name — lowercase, non-alphanumerics collapsed to single hyphens, trimmed. */
const slugify = (value: string): string =>
    value
        .toLowerCase()
        .replaceAll(/[^\da-z]+/g, "-")
        // Runs are already collapsed to a single "-", so trimming one leading/trailing
        // hyphen suffices — no `+` quantifier (which trips the ReDoS lint) is needed.
        .replaceAll(/^-|-$/g, "");

/**
 * Core `user` columns the create-user form handles explicitly (or that are
 * server-managed) and so must be excluded from the derived "extra fields" list,
 * even though they're not flagged `input: false`. `image` is deliberately *not*
 * here — an admin may want to set an avatar URL.
 */
const CORE_USER_FIELDS = new Set(["banExpires", "banned", "banReason", "createdAt", "email", "emailVerified", "id", "name", "role", "updatedAt"]);

/** Best-effort field → originating-plugin labels, purely for nicer UI grouping. */
const USER_FIELD_PLUGIN: Record<string, string> = {
    displayUsername: "username",
    phoneNumber: "phone-number",
    phoneNumberVerified: "phone-number",
    username: "username",
};

/** Collapse a better-auth field `type` to the coarse input kind the studio renders. */
const mapUserFieldType = (type: unknown): AuthUserFieldSpec["type"] => (type === "boolean" || type === "date" || type === "number" ? type : "string");

/**
 * Derive the user-settable extra fields for the create-user form from the merged
 * better-auth `user` table. Skips server-managed columns (`input: false`),
 * foreign keys (`references`), and the core columns the form already handles.
 */
const buildUserFields = (
    userFields: Record<string, { input?: boolean; references?: unknown; required?: boolean; type?: unknown; unique?: boolean }>,
): AuthUserFieldSpec[] => {
    const out: AuthUserFieldSpec[] = [];

    for (const [name, attribute] of Object.entries(userFields)) {
        if (attribute.input === false || attribute.references !== undefined || CORE_USER_FIELDS.has(name)) {
            continue;
        }

        out.push({
            name,
            plugin: USER_FIELD_PLUGIN[name],
            required: attribute.required === true,
            type: mapUserFieldType(attribute.type),
            unique: attribute.unique === true,
        });
    }

    return out;
};

/** Roles are stored comma-joined, so match the whole `owner` token: a substring test would count a custom role such as `nonowner`. */
const isOwnerRole = (role: unknown): boolean => typeof role === "string" && role.split(",").some((token) => token.trim() === "owner");

type AuthContext = Awaited<LunoraAuth["$context"]>;

interface OwnerMembership {
    id: string;
    organizationId: string;
    role: string;
}

/** The role tokens of `role` without `owner`, or `member` when nothing else is left. */
const withoutOwnerRole = (role: string): string =>
    role
        .split(",")
        .map((token) => token.trim())
        .filter((token) => token !== "" && token !== "owner")
        .join(",") || "member";

/**
 * Run a demotion's undo after a later step failed. Its own failure is dropped so
 * the caller rethrows the error that explains why the operation stopped.
 */
const undoAfterFailure = async (undo: () => Promise<void>): Promise<void> => {
    try {
        await undo();
    } catch {
        // The original failure is the one the caller reports.
    }
};

/**
 * Write `nextRole` (which holds no `owner` token) to an owner's member row, then
 * undo the write and refuse if the organization was left with no other owner.
 *
 * The owner check cannot be made atomic with the write: the memory and D1
 * adapters have no interactive transaction, and better-auth's adapter API has no
 * conditional write across rows. So the write goes first and the roster is read
 * after it. Of two concurrent demotions of the last two owners, the later read
 * sees both writes, so at least one request finds no owner and undoes its own
 * write. Under contention both may be refused; neither can leave the organization
 * ownerless, though a reader can briefly see it without one.
 *
 * Returns an undo for a caller that must back out after a later step fails.
 */
const demoteOwner = async (
    context_: AuthContext,
    member: OwnerMembership,
    nextRole: string,
): Promise<{ row: Record<string, unknown> | null; undo: () => Promise<void> }> => {
    const row = await context_.adapter.update<Record<string, unknown>>({
        model: "member",
        update: { role: nextRole },
        where: [{ field: "id", value: member.id }],
    });

    // Restores only while the row still holds the role written here, so a role change made in the meantime survives.
    const undo = async (): Promise<void> => {
        await context_.adapter.update({
            model: "member",
            update: { role: member.role },
            where: [
                { field: "id", value: member.id },
                { connector: "AND", field: "role", value: nextRole },
            ],
        });
    };

    let keepsOwner: boolean;

    try {
        const roster = await findAll<{ id?: string; role?: string }>(context_.adapter, {
            model: "member",
            where: [{ field: "organizationId", value: member.organizationId }],
        });

        keepsOwner = roster.some((candidate) => candidate.id !== member.id && isOwnerRole(candidate.role));
    } catch (error) {
        await undoAfterFailure(undo);

        throw error;
    }

    if (!keepsOwner) {
        await undoAfterFailure(undo);

        throw new LunoraAuthAdminError(
            `cannot remove or demote the last owner of organization ${member.organizationId} — transfer ownership or delete the organization first`,
            "LAST_ORGANIZATION_OWNER",
        );
    }

    return { row, undo };
};

/**
 * Delete a member row only while it still holds `role`, the role this call left
 * it with, and refuse if it was changed in the meantime.
 *
 * A concurrent `updateMemberRole` could re-promote a row this call demoted; a
 * removal of another owner could then count it as the remaining owner. Deleting
 * it regardless would leave that organization ownerless, so the delete is
 * conditional and a row that survives it ends the operation.
 */
const deleteMemberIfUnchanged = async (context_: AuthContext, memberId: string, role: string): Promise<void> => {
    await context_.adapter.delete({
        model: "member",
        where: [
            { field: "id", value: memberId },
            { connector: "AND", field: "role", value: role },
        ],
    });

    const survivor = await context_.adapter.findOne<{ id?: string }>({ model: "member", where: [{ field: "id", value: memberId }] });

    if (survivor) {
        throw new LunoraAuthAdminError(`member ${memberId} changed role during its removal — retry`, "MEMBERSHIP_CHANGED");
    }
};

/**
 * Delete the row `where` names and refuse when there was none. A plain `delete` reports nothing, so a removal of an
 * id that matches no row, or one a concurrent call already took, would answer as if it had removed something.
 */
const deleteExisting = async (
    context_: AuthContext,
    model: string,
    where: Parameters<AuthContext["adapter"]["deleteMany"]>[0]["where"],
    notFound: readonly [message: string, code: string],
): Promise<void> => {
    if ((await context_.adapter.deleteMany({ model, where })) === 0) {
        throw new LunoraAuthAdminError(...notFound);
    }
};

/** What ties a consent and its tokens together: one person's grant to one client, for one reference. */
interface OAuthGrantRow {
    clientId: string;
    id: string;
    referenceId?: null | string;
    userId?: null | string;
}

/** A list column: an array, or the JSON text some adapters hand back for one. */
const storedList = (stored: unknown): string[] => {
    let list = stored;

    if (typeof stored === "string") {
        try {
            list = JSON.parse(stored);
        } catch {
            return [];
        }
    }

    return Array.isArray(list) ? list.filter((entry): entry is string => typeof entry === "string") : [];
};

/** Values per `in` query. D1 binds at most 100 parameters to one statement. */
const IN_CHUNK = 50;

/** The rows of `model` whose `field` is one of `values`. */
const findByField = async <T>(context_: AuthContext, model: string, field: string, values: ReadonlyArray<null | string | undefined>): Promise<T[]> => {
    const wanted = [...new Set(values.filter((value): value is string => typeof value === "string"))];

    const chunks = Array.from({ length: Math.ceil(wanted.length / IN_CHUNK) }, (_, index) => wanted.slice(index * IN_CHUNK, (index + 1) * IN_CHUNK));

    const rows = await Promise.all(chunks.map(async (value) => findAll<T>(context_.adapter, { model, where: [{ field, operator: "in", value }] })));

    return rows.flat();
};

/**
 * Whether two rows belong to the same grant. A grant without a reference is not the same person's grant for an organization.
 * The provider takes an empty reference for none, so this does too.
 */
const isSameGrant = (a: Omit<OAuthGrantRow, "id">, b: Omit<OAuthGrantRow, "id">): boolean =>
    a.clientId === b.clientId && a.userId === b.userId && (a.referenceId ?? "") === (b.referenceId ?? "");

/** The grant an authorization code was issued for, or `undefined` for a verification value of another kind. */
const grantOfCode = (value: string): Omit<OAuthGrantRow, "id"> | undefined => {
    try {
        const { query, referenceId, type, userId } = JSON.parse(value) as {
            query?: { client_id?: string };
            referenceId?: string;
            type?: string;
            userId?: string;
        };

        return type === "authorization_code" && query?.client_id !== undefined ? { clientId: query.client_id, referenceId, userId } : undefined;
    } catch {
        return undefined;
    }
};

/**
 * Delete what lets a client act under `consent`: codes it has not exchanged yet, and its access and refresh tokens. The provider
 * looks at the consent for neither an exchange nor a refresh, so anything left behind keeps the app connected.
 */
const deleteGrantCredentials = async (context_: AuthContext, consent: OAuthGrantRow): Promise<void> => {
    // Tokens without a user are a client's own, not part of anyone's grant.
    if (!consent.userId) {
        return;
    }

    // Codes first: an exchange makes tokens, which the deletes below then find.
    const codes = await findAll<{ id: string; value: string }>(context_.adapter, {
        model: "verification",
        where: [{ field: "value", operator: "contains", value: '"type":"authorization_code"' }],
    });

    for (const { id, value } of codes) {
        const grant = grantOfCode(value);

        if (grant !== undefined && isSameGrant(grant, consent)) {
            // eslint-disable-next-line no-await-in-loop -- a person has at most a few open codes for one client
            await context_.adapter.deleteMany({ model: "verification", where: [{ field: "id", value: id }] });
        }
    }

    // eslint-disable-next-line unicorn/no-null -- a nullable column: "no reference" is stored as NULL or as an empty string
    const references = consent.referenceId ? [consent.referenceId] : [null, ""];

    // Access tokens reference refresh tokens, so they go first.
    for (const model of ["oauthAccessToken", "oauthRefreshToken"]) {
        for (const referenceId of references) {
            // By what they belong to and not by id: a refresh replaces the row a read would have named.
            // eslint-disable-next-line no-await-in-loop -- in order: see above
            await context_.adapter.deleteMany({
                model,
                where: [
                    { field: "clientId", value: consent.clientId },
                    { connector: "AND", field: "userId", value: consent.userId },
                    { connector: "AND", field: "referenceId", value: referenceId },
                ],
            });
        }
    }
};

interface OAuthClientRow {
    clientId: string;
    name?: null | string;
    redirectUris?: unknown;
}

interface OAuthConsentRow extends OAuthGrantRow {
    createdAt?: AuthTimestamp;
    scopes?: unknown;
}

interface OAuthTokenRow extends OAuthGrantRow {
    createdAt?: Date | number | string;
}

/** Join a consent with its client, its person's address and, out of `tokens`, the last one issued under it. */
const toConnectedApp = (
    consent: OAuthConsentRow,
    client: OAuthClientRow | undefined,
    userEmail: string | undefined,
    tokens: ReadonlyArray<OAuthTokenRow>,
): AuthOAuthConsent => {
    const issued = tokens.filter((token) => isSameGrant(token, consent)).map((token) => new Date(token.createdAt ?? 0).getTime());

    /* eslint-disable unicorn/no-null -- a wire response: JSON drops `undefined` keys */
    return {
        clientId: consent.clientId,
        clientName: client?.name ?? null,
        createdAt: consent.createdAt ?? null,
        id: consent.id,
        lastTokenAt: issued.length === 0 ? null : Math.max(...issued),
        redirectUris: storedList(client?.redirectUris),
        referenceId: consent.referenceId ?? null,
        scopes: storedList(consent.scopes),
        userEmail: userEmail ?? null,
        userId: consent.userId ?? null,
    };
    /* eslint-enable unicorn/no-null */
};

/** What {@link demoteUserOwnerships} leaves for the caller: a re-check of the demotions, and the way back. */
interface OwnershipDemotions {
    /** Refuse (`MEMBERSHIP_CHANGED`) when another admin changed a demoted row's role since it was demoted. */
    confirm: () => Promise<void>;
    undo: () => Promise<void>;
}

/**
 * First half of removing a user's memberships without orphaning an organization:
 * demote each owned membership through {@link demoteOwner}, which refuses when the
 * user is an organization's last owner. Nothing is deleted here, so the caller can
 * still back out (`undo`) if the user turns out not to be deletable.
 *
 * The roster check inside `demoteOwner` counts a demoted row as no longer an
 * owner, so a concurrent `updateMemberRole` that re-promotes it lets another
 * removal count it as the remaining owner. `confirm` catches that while the user
 * is still intact. A re-promotion landing after it, before the user's rows go,
 * is not caught: nothing offers a conditional write across the user and its rows.
 *
 * `removeUser` unwinds `member` rows, so without this the org survives with zero
 * owners: nobody can administer it, invite to it, or delete it, and the operator
 * gets no signal that it happened. Transferring ownership or calling
 * `deleteOrganization` first are both explicit acts; silently orphaning an org is
 * not one of them.
 */
const demoteUserOwnerships = async (context_: AuthContext, userId: string): Promise<OwnershipDemotions> => {
    const memberships = await findAll<{ id?: string; organizationId?: string; role?: string }>(context_.adapter, {
        model: "member",
        where: [{ field: "userId", value: userId }],
    });

    const undos: (() => Promise<void>)[] = [];
    const demoted: { id: string; role: string }[] = [];
    const undo = async (): Promise<void> => {
        await Promise.all(undos.map(async (step) => undoAfterFailure(step)));
    };

    try {
        for (const membership of memberships) {
            if (typeof membership.id !== "string" || typeof membership.role !== "string") {
                continue;
            }

            if (typeof membership.organizationId === "string" && isOwnerRole(membership.role)) {
                const nextRole = withoutOwnerRole(membership.role);

                // Sequential: each refusal must be able to undo exactly the demotions that already landed.
                // eslint-disable-next-line no-await-in-loop -- see above
                const demotion = await demoteOwner(context_, { id: membership.id, organizationId: membership.organizationId, role: membership.role }, nextRole);

                undos.push(demotion.undo);
                demoted.push({ id: membership.id, role: nextRole });
            }
        }
    } catch (error) {
        await undo();

        throw error;
    }

    const confirm = async (): Promise<void> => {
        for (const { id, role } of demoted) {
            // Sequential: the first changed row ends the check.
            // eslint-disable-next-line no-await-in-loop -- see above
            const row = await context_.adapter.findOne<{ role?: string }>({ model: "member", where: [{ field: "id", value: id }] });

            // A row that is gone was removed by someone else, which is not a re-promotion.
            if (row && row.role !== role) {
                throw new LunoraAuthAdminError(`member ${id} changed role while its user was being removed — retry`, "MEMBERSHIP_CHANGED");
            }
        }
    };

    return { confirm, undo };
};

/**
 * Delete the `teamMember` rows that tie `userId` to any team of `organizationId`.
 *
 * Each team is matched on equality of `teamId` and `userId` together, because not
 * every adapter supports an `in` operator. Teams are looked up by `organizationId`
 * so another organization's memberships are left alone.
 */
const deleteOrganizationTeamMemberships = async (context_: Awaited<LunoraAuth["$context"]>, organizationId: string, userId: string): Promise<void> => {
    const teams = await findAll<{ id: string }>(context_.adapter, {
        model: "team",
        where: [{ field: "organizationId", value: organizationId }],
    });

    await Promise.all(
        teams.map(({ id }) =>
            context_.adapter.deleteMany({
                model: "teamMember",
                where: [
                    { field: "teamId", value: id },
                    { field: "userId", value: userId },
                ],
            }),
        ),
    );
};

/**
 * Refuse `email` when an account other than `exceptUserId` holds it in any casing or Unicode form.
 * better-auth's `findUserByEmail` matches the stored address exactly, so an account written before addresses
 * were lowercased, or imported as it was, would slip past it; {@link canonicalHolders} matches on the
 * canonical column, and folds the addresses of rows that do not have a value in it yet.
 */
const assertEmailFree = async (context_: AuthContext, email: string, exceptUserId: string | undefined): Promise<void> => {
    const holders = await canonicalHolders(context_.adapter, email);

    if (holders.some((holder) => holder.id !== exceptUserId)) {
        throw new LunoraAuthAdminError("a user with this email already exists", "USER_ALREADY_EXISTS");
    }
};

/**
 * Run a write that sets `email`, reporting a lost race for the address as USER_ALREADY_EXISTS: the check before
 * it cannot see a concurrent write, and a store's unique index refusing this one surfaces as a backend error.
 */
const writeClaimingEmail = async <R>(
    context_: AuthContext,
    email: string | undefined,
    exceptUserId: string | undefined,
    write: () => Promise<R>,
): Promise<R> => {
    try {
        return await write();
    } catch (error) {
        if (email !== undefined) {
            try {
                await assertEmailFree(context_, email, exceptUserId);
            } catch (lookupError) {
                // Only a confirmed holder replaces the write's error; a failed lookup says nothing about the write.
                if (lookupError instanceof LunoraAuthAdminError && lookupError.code === "USER_ALREADY_EXISTS") {
                    throw lookupError;
                }
            }
        }

        throw error;
    }
};

/** Refuse a password outside the deployment's length bounds, the same way for a password set and one given at create. */
const assertPasswordLength = (context_: AuthContext, password: string): void => {
    const min = context_.password.config.minPasswordLength;
    const max = context_.password.config.maxPasswordLength;

    if (password.length < min) {
        throw new LunoraAuthAdminError(`password must be at least ${min.toString()} characters`, "PASSWORD_TOO_SHORT");
    }

    if (password.length > max) {
        throw new LunoraAuthAdminError(`password must be at most ${max.toString()} characters`, "PASSWORD_TOO_LONG");
    }
};

/**
 * Re-throw an unknown error as a {@link LunoraAuthAdminError}, lifting a
 * better-auth `APIError`'s `body.code` when present so the caller sees a stable
 * machine code rather than an opaque message.
 */
const asAdminError = (error: unknown): LunoraAuthAdminError => {
    if (error instanceof LunoraAuthAdminError) {
        return error;
    }

    const candidate = error as { body?: { code?: string; message?: string }; code?: string; message?: string } | undefined;
    const code = candidate?.body?.code ?? candidate?.code ?? "AUTH_ADMIN_ERROR";
    const message = candidate?.body?.message ?? candidate?.message ?? "auth admin operation failed";

    return new LunoraAuthAdminError(message, code);
};

/**
 * Build the studio's auth user-management plane on top of better-auth.
 *
 * Pass the result as the runtime's `authAdmin` option; the runtime exposes each
 * method behind an admin-token-gated `/_lunora/admin/auth/*` endpoint. The set
 * of usable surfaces is reported by {@link AuthAdmin.capabilities} — derived
 * from the enabled better-auth plugins, so enabling `admin()`, `organization()`,
 * `twoFactor()`, or the passkey plugin in the auth config is what lights up the
 * matching dashboard panels.
 *
 * **Trust model — important.** These operations talk to better-auth's
 * `internalAdapter` (and `adapter`/password hasher) **directly**, deliberately
 * bypassing the plugins' own endpoints, which require the caller to hold an
 * admin-role session. That session check is the wrong gate here: the runtime
 * already authorizes every call with `LUNORA_ADMIN_TOKEN`, so this helper acts
 * as a trusted server-side operator. It is therefore not an end-user-callable
 * API — never expose it on a path that isn't admin-token gated.
 *
 * `auth.$context` is a promise (better-auth resolves the adapter, password
 * config, etc. lazily); we memoize it so the first call pays the cost once.
 */
const createAuthAdmin = (auth: LunoraAuth, options: CreateAuthAdminOptions = {}): AuthAdmin => {
    // `auth.$context` is a single resolved-once promise; holding the reference
    // memoizes the (lazy) adapter/password-config resolution across calls.
    const context = auth.$context;
    const features = options.features ?? {};

    /** Derive the five capability booleans from the enabled plugin ids + `features` overrides. Single source shared by `capabilities()` and `config()` so the config panel and the capability gate can't drift. */
    const deriveCapabilities = (authOptions: Awaited<LunoraAuth["$context"]>["options"]): AuthCapabilities => {
        const ids = new Set((authOptions.plugins ?? []).map((plugin) => plugin.id));
        const has = (id: string): boolean => ids.has(id);

        return {
            accounts: features.accounts ?? true,
            apiKey: features.apiKey ?? has("api-key"),
            admin: features.admin ?? has("admin"),
            inviteOnly: features.inviteOnly ?? has("lunora-invite-only"),
            // By its table: the provider is mounted by more than one plugin.
            oauthProvider: features.oauthProvider ?? getAuthTables(authOptions)["oauthConsent"] !== undefined,
            organization: features.organization ?? has("organization"),
            passkey: features.passkey ?? has("passkey"),
            twoFactor: features.twoFactor ?? has("two-factor"),
        };
    };

    /** Resolve the better-auth context once, then run `fn`, normalizing any thrown `APIError`. */
    const withContext = async <R>(function_: (context_: Awaited<LunoraAuth["$context"]>) => Promise<R>): Promise<R> => {
        try {
            return await function_(await context);
        } catch (error) {
            throw asAdminError(error);
        }
    };

    const toUser = (row: Record<string, unknown>): AuthAdminUser => normalizeRow(row) as AuthAdminUser;

    /** Page a model via the raw adapter with optional where/sort; shared by every list endpoint. */
    const page = async <T>(
        context_: Awaited<LunoraAuth["$context"]>,
        model: string,
        options_: { limit?: number; offset?: number; sortBy?: { direction: "asc" | "desc"; field: string }; where?: WhereClause[] },
    ): Promise<AuthPage<T>> => {
        const where = options_.where && options_.where.length > 0 ? options_.where : undefined;
        const [rows, total] = await Promise.all([
            context_.adapter.findMany<Record<string, unknown>>({
                limit: clampLimit(options_.limit),
                model,
                offset: clampOffset(options_.offset),
                sortBy: options_.sortBy,
                where,
            }),
            context_.adapter.count({ model, where }),
        ]);

        return { rows: rows.map((row) => normalizeRow(row) as T), total };
    };

    /** Bring an existing user in line with what `ensureUser` was given. No invitation: minting one for a spent address would re-open it. */
    const updateExistingUser = async (
        plane: AuthAdmin,
        userId: string,
        wanted: { data: Record<string, unknown>; emailVerified?: boolean; password?: string; role?: string | string[] },
    ): Promise<AuthAdminUser> => {
        if (wanted.password !== undefined) {
            await plane.setUserPassword({ newPassword: wanted.password, userId });
        }

        const row = await withContext((context_) => context_.internalAdapter.findUserById(userId));

        if (!row) {
            throw new LunoraAuthAdminError("user not found", "USER_NOT_FOUND");
        }

        let user = toUser(row);

        if (wanted.role !== undefined && user.role !== serializeRole(wanted.role)) {
            user = await plane.setRole({ role: wanted.role, userId });
        }

        const patch = {
            ...wanted.data,
            ...(wanted.emailVerified !== undefined && user.emailVerified !== wanted.emailVerified ? { emailVerified: wanted.emailVerified } : {}),
        };

        return Object.keys(patch).length > 0 ? plane.updateUser({ data: patch, userId }) : user;
    };

    /**
     * Let `ensureUser`'s create through `inviteOnly()`, and answer how to undo that if the create fails. A pending
     * invitation already admits it and is left alone: re-issuing would void a link already sent. A spent or expired row
     * is the record of an earlier admission, so a failed create puts it back as it was rather than deleting it.
     */
    const admitEnsuredCreate = async (plane: AuthAdmin, email: string): Promise<(() => Promise<void>) | undefined> => {
        const where = [{ field: "email", value: email }];
        const prior = await withContext((context_) => context_.adapter.findOne<Record<string, unknown>>({ model: INVITATION_MODEL, where }));

        if (isUsableInvitation(prior)) {
            return undefined;
        }

        await plane.createSignUpInvitation({ email, expiresInSeconds: ENSURE_INVITATION_TTL_SECONDS });
        const issued = await withContext((context_) =>
            context_.adapter.findOne<Record<string, unknown>>({ model: INVITATION_MODEL, where: [{ field: "email", value: email }] }),
        );
        const issuedAcceptedAt = (issued?.["acceptedAt"] ?? null) as null | string | number | boolean | Date;
        const issuedTokenHash = issued?.["tokenHash"];

        if (prior === null) {
            return async () => {
                await withContext(async (context_) => {
                    await context_.adapter.delete({
                        model: INVITATION_MODEL,
                        where: [
                            { field: "email", value: email },
                            { connector: "AND", field: "acceptedAt", value: issuedAcceptedAt },
                            ...(typeof issuedTokenHash === "string"
                                ? [{ connector: "AND" as const, field: "tokenHash", value: issuedTokenHash }]
                                : []),
                        ],
                    });
                });
            };
        }

        const {
            acceptedAt: priorAcceptedAt,
            expiresAt: priorExpiresAt,
            invitedBy: priorInvitedBy,
            tokenHash: priorTokenHash,
        } = prior as {
            acceptedAt: Date | null;
            expiresAt: Date;
            invitedBy: null | string;
            tokenHash: string;
        };

        return async () => {
            if (typeof issuedTokenHash !== "string") {
                return;
            }

            await withContext(async (context_) => {
                await context_.adapter.update({
                    model: INVITATION_MODEL,
                    update: { acceptedAt: priorAcceptedAt, expiresAt: priorExpiresAt, invitedBy: priorInvitedBy, tokenHash: priorTokenHash },
                    // Only restore the row our own invitation write produced: a
                    // concurrent acceptance or re-invite has already moved on.
                    where: [
                        { field: "email", value: email },
                        { connector: "AND", field: "tokenHash", value: issuedTokenHash },
                        { connector: "AND", field: "acceptedAt", value: issuedAcceptedAt },
                    ],
                });
            });
        };
    };

    const authAdmin: AuthAdmin = {
        banUser: ({ expiresInSeconds, reason, userId }) =>
            withContext(async (context_) => {
                // Omitting `expiresInSeconds` is a permanent ban; a provided-but-non-positive/
                // non-finite value is a caller error (mirrors impersonateUser) rather than a
                // silent permanent ban. Clamp valid values to a sane finite ceiling so a huge
                // value can't overflow to an Invalid Date.
                // eslint-disable-next-line unicorn/no-null -- permanent ban must explicitly null banExpires (see below)
                let banExpires: Date | null = null;

                if (expiresInSeconds !== undefined) {
                    if (!Number.isInteger(expiresInSeconds) || expiresInSeconds <= 0) {
                        throw new LunoraAuthAdminError("expiresInSeconds must be a positive finite integer", "INVALID_BAN_SECONDS");
                    }

                    const seconds = Math.min(expiresInSeconds, MAX_BAN_SECONDS);

                    banExpires = new Date(Date.now() + seconds * 1000);
                }

                const user = await context_.internalAdapter.updateUser(userId, {
                    // `null` (not `undefined`) for a permanent ban so the adapter clears any prior
                    // `banExpires` rather than skipping it — otherwise a temp-ban-then-permanent-ban
                    // escalation leaves the old expiry and the "permanent" ban silently lapses.
                    banExpires,
                    banned: true,
                    banReason: reason ?? "No reason",
                });

                // Mirror the plugin: a ban revokes the user's live sessions.
                await context_.internalAdapter.deleteUserSessions(userId);

                return toUser(user as Record<string, unknown>);
            }),

        cancelInvitation: ({ invitationId }) =>
            withContext(async (context_) => {
                await deleteExisting(context_, "invitation", [{ field: "id", value: invitationId }], ["invitation not found", "INVITATION_NOT_FOUND"]);
            }),

        capabilities: () => withContext((context_) => Promise.resolve(deriveCapabilities(context_.options))),

        // ── Directly add an existing user to an org (no invitation/acceptance). ──
        addMember: ({ organizationId, role, userId }) =>
            withContext(async (context_) => {
                const existing = await context_.adapter.findOne({
                    model: "member",
                    where: [
                        { field: "organizationId", value: organizationId },
                        { field: "userId", value: userId },
                    ],
                });

                if (existing) {
                    throw new LunoraAuthAdminError("the user is already a member of this organization", "MEMBER_ALREADY_EXISTS");
                }

                const member = await context_.adapter.create({
                    data: { createdAt: new Date(), organizationId, role: role === undefined || role === "" ? "member" : role, userId },
                    model: "member",
                });

                return normalizeRow(member) as AuthMember;
            }),

        addTeamMember: ({ teamId, userId }) =>
            withContext(async (context_) => {
                const existing = await context_.adapter.findOne<Record<string, unknown>>({
                    model: "teamMember",
                    where: [
                        { field: "teamId", value: teamId },
                        { field: "userId", value: userId },
                    ],
                });
                const teamMember =
                    existing ??
                    (await context_.adapter.create<Record<string, unknown>>({
                        data: { createdAt: new Date(), teamId, userId },
                        model: "teamMember",
                    }));

                return normalizeRow(teamMember) as AuthTeamMember;
            }),

        // Rich introspection for the config panel + dynamic create-user form. Reads
        // only from the resolved better-auth options (no DB, no secrets).
        config: () =>
            withContext((context_) => {
                const authOptions = context_.options;
                const capabilities = deriveCapabilities(authOptions);
                const ids = new Set((authOptions.plugins ?? []).map((plugin) => plugin.id));

                const tables = getAuthTables(authOptions);
                const session = authOptions.session ?? {};
                const rateLimit = authOptions.rateLimit ?? {};

                return Promise.resolve({
                    capabilities,
                    emailAndPassword: authOptions.emailAndPassword?.enabled ?? false,
                    organization: {
                        enabled: capabilities.organization,
                        roles: Boolean(tables["organizationRole"]),
                        teams: Boolean(tables["team"]),
                    },
                    plugins: [...ids].toSorted((a, b) => a.localeCompare(b)),
                    rateLimit: { enabled: rateLimit.enabled ?? false, max: rateLimit.max, window: rateLimit.window },
                    session: {
                        cookieCache: session.cookieCache?.enabled,
                        expiresIn: session.expiresIn,
                        freshAge: session.freshAge,
                        updateAge: session.updateAge,
                    },
                    socialProviders: Object.keys(authOptions.socialProviders ?? {}).toSorted((a, b) => a.localeCompare(b)),
                    userFields: buildUserFields((tables["user"]?.fields ?? {}) as Parameters<typeof buildUserFields>[0]),
                });
            }),

        createOrganization: ({ logo, metadata, name, ownerId, slug }) =>
            withContext(async (context_) => {
                const finalSlug = slug !== undefined && slug !== "" ? slugify(slug) : slugify(name);

                if (finalSlug === "") {
                    throw new LunoraAuthAdminError("could not derive a slug from the organization name", "ORG_SLUG_INVALID");
                }

                const existing = await context_.adapter.findOne<Record<string, unknown>>({
                    model: "organization",
                    where: [{ field: "slug", value: finalSlug }],
                });

                if (existing) {
                    throw new LunoraAuthAdminError("an organization with this slug already exists", "ORG_SLUG_TAKEN");
                }

                const organization = await context_.adapter.create({
                    data: {
                        createdAt: new Date(),
                        logo: logo === undefined || logo === "" ? undefined : logo,
                        metadata: metadata === undefined ? undefined : JSON.stringify(metadata),
                        name,
                        slug: finalSlug,
                    },
                    model: "organization",
                });

                if (ownerId !== undefined && ownerId !== "") {
                    await context_.adapter.create({
                        data: { createdAt: new Date(), organizationId: (organization as { id: string }).id, role: "owner", userId: ownerId },
                        model: "member",
                    });
                }

                return normalizeRow(organization) as AuthOrganization;
            }),

        createOrgRole: ({ organizationId, permission, role }) =>
            withContext(async (context_) => {
                const created = await context_.adapter.create({
                    data: { createdAt: new Date(), organizationId, permission: JSON.stringify(permission), role },
                    model: "organizationRole",
                });

                return normalizeRow(created) as AuthOrgRole;
            }),

        createTeam: ({ name, organizationId }) =>
            withContext(async (context_) => {
                const team = await context_.adapter.create({
                    data: { createdAt: new Date(), name, organizationId },
                    model: "team",
                });

                return normalizeRow(team) as AuthTeam;
            }),

        deleteOrganization: ({ organizationId }) =>
            withContext(async (context_) => {
                const tables = getAuthTables(context_.options);

                await context_.adapter.deleteMany({ model: "member", where: [{ field: "organizationId", value: organizationId }] });
                await context_.adapter.deleteMany({ model: "invitation", where: [{ field: "organizationId", value: organizationId }] });

                // FK cascade may be off (D1), so unwind teams → team members explicitly.
                if (tables["team"]) {
                    const teams = await findAll<{ id: string }>(context_.adapter, {
                        model: "team",
                        where: [{ field: "organizationId", value: organizationId }],
                    });

                    for (const team of teams) {
                        // eslint-disable-next-line no-await-in-loop -- sequential per-team cascade; team counts are small
                        await context_.adapter.deleteMany({ model: "teamMember", where: [{ field: "teamId", value: team.id }] });
                    }

                    await context_.adapter.deleteMany({ model: "team", where: [{ field: "organizationId", value: organizationId }] });
                }

                if (tables["organizationRole"]) {
                    await context_.adapter.deleteMany({ model: "organizationRole", where: [{ field: "organizationId", value: organizationId }] });
                }

                await deleteExisting(context_, "organization", [{ field: "id", value: organizationId }], ["organization not found", "ORGANIZATION_NOT_FOUND"]);
            }),

        deleteOrgRole: ({ roleId }) =>
            withContext(async (context_) => {
                await deleteExisting(context_, "organizationRole", [{ field: "id", value: roleId }], ["organization role not found", "ORG_ROLE_NOT_FOUND"]);
            }),

        // Create a pending email invitation. `inviterId` is DB-required; when the
        // caller omits it, attribute the invite to the org's owner (else any member).
        inviteMember: ({ email, inviterId, organizationId, role }) =>
            withContext(async (context_) => {
                let resolvedInviter = inviterId;

                if (resolvedInviter === undefined || resolvedInviter === "") {
                    const members = await findAll<{ role?: string; userId?: string }>(context_.adapter, {
                        model: "member",
                        where: [{ field: "organizationId", value: organizationId }],
                    });
                    const owner = members.find((member) => isOwnerRole(member.role));

                    resolvedInviter = (owner ?? members[0])?.userId;
                }

                if (resolvedInviter === undefined || resolvedInviter === "") {
                    throw new LunoraAuthAdminError("provide an inviter — the organization has no members to attribute the invitation to", "INVITER_REQUIRED");
                }

                const invitation = await context_.adapter.create({
                    data: {
                        createdAt: new Date(),
                        email: email.toLowerCase(),
                        expiresAt: new Date(Date.now() + INVITATION_TTL_MS),
                        inviterId: resolvedInviter,
                        organizationId,
                        role: role === undefined || role === "" ? "member" : role,
                        status: "pending",
                    },
                    model: "invitation",
                });

                return normalizeRow(invitation) as AuthInvitation;
            }),

        listOrgRoles: ({ limit, offset, organizationId }) =>
            withContext((context_) =>
                page<AuthOrgRole>(context_, "organizationRole", {
                    limit,
                    offset,
                    sortBy: { direction: "desc", field: "createdAt" },
                    where: [{ field: "organizationId", value: organizationId }],
                }),
            ),

        listTeamMembers: ({ limit, offset, teamId }) =>
            withContext((context_) =>
                page<AuthTeamMember>(context_, "teamMember", {
                    limit,
                    offset,
                    where: [{ field: "teamId", value: teamId }],
                }),
            ),

        listTeams: ({ limit, offset, organizationId }) =>
            withContext((context_) =>
                page<AuthTeam>(context_, "team", {
                    limit,
                    offset,
                    sortBy: { direction: "desc", field: "createdAt" },
                    where: [{ field: "organizationId", value: organizationId }],
                }),
            ),

        removeTeam: ({ teamId }) =>
            withContext(async (context_) => {
                await context_.adapter.deleteMany({ model: "teamMember", where: [{ field: "teamId", value: teamId }] });
                await deleteExisting(context_, "team", [{ field: "id", value: teamId }], ["team not found", "TEAM_NOT_FOUND"]);
            }),

        removeTeamMember: ({ teamMemberId }) =>
            withContext(async (context_) => {
                await deleteExisting(context_, "teamMember", [{ field: "id", value: teamMemberId }], ["team member not found", "TEAM_MEMBER_NOT_FOUND"]);
            }),

        updateMemberRole: ({ memberId, role }) =>
            withContext(async (context_) => {
                const nextRole = serializeRole(role);
                const current = await context_.adapter.findOne<{ organizationId?: string; role?: string }>({
                    model: "member",
                    where: [{ field: "id", value: memberId }],
                });

                let member: Record<string, unknown> | null;

                if (
                    current &&
                    typeof current.organizationId === "string" &&
                    typeof current.role === "string" &&
                    isOwnerRole(current.role) &&
                    !isOwnerRole(nextRole)
                ) {
                    const demotion = await demoteOwner(context_, { id: memberId, organizationId: current.organizationId, role: current.role }, nextRole);

                    member = demotion.row;
                } else {
                    member = await context_.adapter.update<Record<string, unknown>>({
                        model: "member",
                        update: { role: nextRole },
                        where: [{ field: "id", value: memberId }],
                    });
                }

                // A `null` result means the adapter didn't echo the row (some adapters
                // don't on `update`), NOT that no row matched `memberId` — synthesize the
                // updated row from the inputs rather than treat it as not-found. The
                // organization comes from the row read above: the audit entry has no
                // other source for it.
                return normalizeRow(member ?? { id: memberId, organizationId: current?.organizationId, role: nextRole }) as AuthMember;
            }),

        updateOrganization: ({ logo, metadata, name, organizationId, slug }) =>
            withContext(async (context_) => {
                const update: Record<string, unknown> = {};

                if (name !== undefined) {
                    update["name"] = name;
                }

                if (slug !== undefined && slug !== "") {
                    update["slug"] = slugify(slug);
                }

                if (logo !== undefined) {
                    // eslint-disable-next-line unicorn/no-null -- better-auth skips an `undefined` field, so only `null` clears the column
                    update["logo"] = logo === "" ? null : logo;
                }

                if (metadata !== undefined) {
                    update["metadata"] = JSON.stringify(metadata);
                }

                // No updatable field was supplied (e.g. the edit dialog submitted with
                // every field left blank): skip the adapter call — some adapters reject
                // an empty `update` with a driver error — and report the id back as a
                // no-op success.
                if (Object.keys(update).length === 0) {
                    return normalizeRow({ id: organizationId }) as AuthOrganization;
                }

                const organization = await context_.adapter.update<Record<string, unknown>>({
                    model: "organization",
                    update,
                    where: [{ field: "id", value: organizationId }],
                });

                // A `null` result means the adapter didn't echo the row, NOT that no row
                // matched `organizationId` — synthesize a minimal success row rather than
                // treat it as not-found.
                return normalizeRow(organization ?? { id: organizationId }) as AuthOrganization;
            }),

        updateOrgRole: ({ permission, roleId }) =>
            withContext(async (context_) => {
                const updated = await context_.adapter.update<Record<string, unknown>>({
                    model: "organizationRole",
                    update: { permission: JSON.stringify(permission), updatedAt: new Date() },
                    where: [{ field: "id", value: roleId }],
                });

                // A `null` result means the adapter didn't echo the row, NOT that no row
                // matched `roleId`. Read it back, since the inputs do not name the
                // organization the audit entry records; synthesize from the inputs when
                // that read finds nothing or fails. The update has already committed, so a
                // failed read must not turn it into a reported failure.
                const row =
                    updated ??
                    (await context_.adapter
                        .findOne<Record<string, unknown>>({ model: "organizationRole", where: [{ field: "id", value: roleId }] })
                        .catch(() => undefined));

                return normalizeRow(row ?? { id: roleId, permission: JSON.stringify(permission) }) as AuthOrgRole;
            }),

        updateTeam: ({ name, teamId }) =>
            withContext(async (context_) => {
                const team = await context_.adapter.update<Record<string, unknown>>({
                    model: "team",
                    update: { name, updatedAt: new Date() },
                    where: [{ field: "id", value: teamId }],
                });

                // A `null` result means the adapter didn't echo the row, NOT that no row
                // matched `teamId`. Read it back for the organization, tolerating a failed
                // read as `updateOrgRole` does.
                const row =
                    team ??
                    (await context_.adapter
                        .findOne<Record<string, unknown>>({ model: "team", where: [{ field: "id", value: teamId }] })
                        .catch(() => undefined));

                return normalizeRow(row ?? { id: teamId, name }) as AuthTeam;
            }),

        // The one op that genuinely builds a row rather than mutating one. Replicates
        // the plugin's create-user handler over `internalAdapter` (lowercase + dedupe
        // email, create the row, then link a credential account when a password is given).
        createUser: ({ data, email, name, password, role }) =>
            withContext(async (context_) => {
                // `data` is spread over the top-level fields below, so its `email` is the address the row gets.
                const normalizedEmail = (typeof data?.["email"] === "string" ? data["email"] : email).toLowerCase();

                await assertEmailFree(context_, normalizedEmail, undefined);

                // `data` carries app-defined `additionalFields`. It is spread last and so
                // can override `role` (matching the better-auth admin plugin's `createUser`);
                // this is acceptable because the whole plane is admin-token gated.
                //
                // `isAnonymous` is the exception, and it is dropped rather than trusted:
                // `inviteOnly()` reads that flag to decide a row is a throwaway identity
                // rather than a registration, so letting it through here would make the
                // studio's create-user action the one path that skips the invitation
                // requirement. better-auth keeps it out of every request-parsed payload
                // for the same reason (`input: false`); this plane parses nothing.
                const safeData = { ...data };

                delete safeData["isAnonymous"];
                delete safeData["email"];

                const user = await writeClaimingEmail(context_, normalizedEmail, undefined, async () =>
                    context_.internalAdapter.createUser(
                        {
                            email: normalizedEmail,
                            name,
                            role: role === undefined ? undefined : serializeRole(role),
                            ...safeData,
                        } as Parameters<typeof context_.internalAdapter.createUser>[0],
                        // better-auth 1.7 takes the caller's provenance as a second argument
                        // (it reaches database hooks); this whole plane is admin-token gated,
                        // so it reports itself the same way better-auth's own admin plugin does.
                        { method: "admin" },
                    ),
                );

                if (password !== undefined && password !== "") {
                    const hashed = await context_.password.hash(password);

                    await context_.internalAdapter.linkAccount({
                        // An account is scoped by `accountId` alone. 1.7.0 briefly added a
                        // required `issuer` and scoped by `(issuer, accountId)`, and its
                        // prereleases briefly renamed this field to `providerAccountId`;
                        // 1.7.3 reverted both, so neither appears here.
                        accountId: user.id,
                        password: hashed,
                        providerId: "credential",
                        userId: user.id,
                    });
                }

                return toUser(user as Record<string, unknown>);
            }),

        // Find-or-create over the plane's own primitives, so the safeguards they keep (the canonical-email claim,
        // `isAnonymous` dropped) apply here unchanged; the password rules are checked up front, once.
        ensureUser: async ({ data, email, emailVerified, name, password, role }) => {
            const wantedEmail = canonicalEmail(email);
            const wantedPassword = password === undefined || password === "" ? undefined : password;

            // Roles are stored comma-joined, so `[]` or a blank entry would clear the role the user has.
            if (role !== undefined && (Array.isArray(role) ? role.length === 0 || role.some((entry) => entry.trim() === "") : role.trim() === "")) {
                throw new LunoraAuthAdminError("`role` is required", "ROLE_REQUIRED");
            }

            // Checked before any write: `createUser` hashes whatever it is given, so a password the rules refuse would
            // otherwise leave a user (and an invitation) behind for the very call that reports the refusal.
            const { holders, passwordEnabled, safeData } = await withContext(async (context_) => {
                if (wantedPassword !== undefined) {
                    assertPasswordLength(context_, wantedPassword);
                }

                // The same fields the create-user form offers: a seed file's `data` that names ban state, a role or the
                // address would otherwise change account controls the top-level arguments never asked for.
                const settable = new Set(
                    buildUserFields((getAuthTables(context_.options)["user"]?.fields ?? {}) as Parameters<typeof buildUserFields>[0]).map(
                        (field) => field.name,
                    ),
                );

                return {
                    holders: await canonicalHolders(context_.adapter, wantedEmail),
                    passwordEnabled: context_.options.emailAndPassword?.enabled === true,
                    safeData: Object.fromEntries(Object.entries(data ?? {}).filter(([key]) => settable.has(key))),
                };
            });

            if (holders.length > 1) {
                throw new LunoraAuthAdminError("more than one user holds this email", "USER_ALREADY_EXISTS");
            }

            const [holder] = holders;

            if (holder !== undefined) {
                return {
                    created: false,
                    user: await updateExistingUser(authAdmin, holder.id, { data: safeData, emailVerified, password: wantedPassword, role }),
                };
            }

            if (wantedPassword !== undefined && !passwordEnabled) {
                throw new LunoraAuthAdminError("email/password sign-in is disabled for this deployment", "EMAIL_PASSWORD_DISABLED");
            }

            // A sign-up invitation lets the create through `inviteOnly()`; without the plugin it would be dead weight.
            const { inviteOnly } = await authAdmin.capabilities();

            const undoAdmission = inviteOnly ? await admitEnsuredCreate(authAdmin, wantedEmail) : undefined;
            let user: AuthAdminUser;

            try {
                user = await authAdmin.createUser({ data: safeData, email, name, password: wantedPassword, role });
            } catch (error) {
                // The create's own error is the one to report; a failed clean-up must not replace it.
                await undoAdmission?.().catch(() => undefined);

                throw error;
            }

            // App `user.create.before` hooks commonly reset a role they do not allow, so the saved one is written again.
            if (role !== undefined) {
                user = await authAdmin.setRole({ role, userId: user.id });
            }

            if (emailVerified !== undefined) {
                user = await authAdmin.updateUser({ data: { emailVerified }, userId: user.id });
            }

            return { created: true, user };
        },

        // Never report a revoke that left a verifying copy behind. A key whose configuration
        // uses `storage: "secondary-storage"` is read from that storage first, under keys the
        // plugin derives privately, so only the plugin's own owner-session endpoint can remove
        // it; this refuses rather than delete the row and leave the stored copy verifying.
        deleteApiKey: ({ apiKeyId }) =>
            withContext(async (context_) => {
                const unsupported = (): LunoraAuthAdminError =>
                    new LunoraAuthAdminError(
                        "this api key may be held outside the database; revoke it through better-auth's api-key endpoint",
                        "API_KEY_STORAGE_UNSUPPORTED",
                    );
                const configurations = apiKeyConfigs(context_.options.plugins);

                if (configurations === undefined) {
                    throw unsupported();
                }

                const existing = await context_.adapter.findOne<{ configId?: string | null }>({
                    model: "apikey",
                    where: [{ field: "id", value: apiKeyId }],
                });

                if (existing === null) {
                    // A key held only in secondary storage has no row to find.
                    if (configurations.some((config) => config.storage !== "database")) {
                        throw unsupported();
                    }

                    throw new LunoraAuthAdminError("api key not found", "API_KEY_NOT_FOUND");
                }

                // Mirrors the plugin's own resolution, which tests `!configId`: no `configId`, `""` and `"default"` are the same configuration.
                const isDefault = (configId: string | null | undefined): boolean =>
                    configId === undefined || configId === null || configId === "" || configId === "default";
                const configuration = configurations.find((config) =>
                    isDefault(existing.configId) ? isDefault(config.configId) : config.configId === existing.configId,
                );

                if (configuration?.storage !== "database") {
                    throw unsupported();
                }

                // A concurrent revoke can remove the row between the read above and here; only the one that removed it
                // may report success.
                await deleteExisting(context_, "apikey", [{ field: "id", value: apiKeyId }], ["api key not found", "API_KEY_NOT_FOUND"]);
            }),

        deletePasskey: ({ passkeyId }) =>
            withContext(async (context_) => {
                await deleteExisting(context_, "passkey", [{ field: "id", value: passkeyId }], ["passkey not found", "PASSKEY_NOT_FOUND"]);
            }),

        disableTwoFactor: ({ userId }) =>
            withContext(async (context_) => {
                await context_.adapter.deleteMany({ model: "twoFactor", where: [{ field: "userId", value: userId }] });
                await context_.internalAdapter.updateUser(userId, { twoFactorEnabled: false });
            }),

        impersonateUser: (() => {
            const inflight = new Map<string, Promise<ImpersonationResult>>();

            return ({ userId }: { userId: string }): Promise<ImpersonationResult> => {
                const running = inflight.get(userId);

                if (running !== undefined) {
                    return running;
                }

                const execution = withContext(async (context_) => {
                    const user = await context_.internalAdapter.findUserById(userId);

                    if (!user) {
                        throw new LunoraAuthAdminError("user not found", "USER_NOT_FOUND");
                    }

                    const rawSeconds = options.impersonationSeconds;
                    let ttlSeconds = DEFAULT_IMPERSONATION_SECONDS;

                    if (rawSeconds !== undefined) {
                        if (!Number.isInteger(rawSeconds) || !Number.isFinite(rawSeconds) || rawSeconds <= 0) {
                            throw new LunoraAuthAdminError("impersonationSeconds must be a positive finite integer", "INVALID_IMPERSONATION_SECONDS");
                        }

                        ttlSeconds = Math.min(rawSeconds, MAX_IMPERSONATION_SECONDS);
                    }
                    const expiresAt = new Date(Date.now() + ttlSeconds * 1000);
                    const session = await context_.internalAdapter.createSession(
                        userId,
                        true,
                        { expiresAt, impersonatedBy: options.impersonatedBy ?? userId },
                        true,
                    );

                    return {
                        expiresAt: session.expiresAt instanceof Date ? session.expiresAt.getTime() : expiresAt.getTime(),
                        token: session.token,
                        user: toUser(user),
                    };
                }).finally(() => {
                    if (inflight.get(userId) === execution) {
                        inflight.delete(userId);
                    }
                });

                inflight.set(userId, execution);

                return execution;
            };
        })(),

        listAccounts: ({ userId }) =>
            withContext(async (context_) => {
                const rows = await findAll<Record<string, unknown>>(context_.adapter, { model: "account", where: [{ field: "userId", value: userId }] });

                return rows.map((row) => normalizeRow(row) as AuthAccount);
            }),

        listInvitations: ({ limit, offset, organizationId }) =>
            withContext((context_) =>
                page<AuthInvitation>(context_, "invitation", {
                    limit,
                    offset,
                    where: [{ field: "organizationId", value: organizationId }],
                }),
            ),

        // Delegates to `./invite-only.ts` rather than re-implementing the upsert:
        // the validation, the TTL ceiling and the unique-index fallback all live
        // with the plugin that owns the table. Only the timestamp shape is this
        // layer's business — the admin plane hands back epoch-ms, like every other
        // row it returns.
        createSignUpInvitation: ({ email, expiresInSeconds, invitedBy }) =>
            withContext(async () => {
                const issued = await issueSignUpInvitation(auth, { email, expiresInSeconds, invitedBy });

                // `normalizeRow` strips `token`, and must — it is what keeps the
                // column out of every *listed* row. Putting it back is deliberate:
                // issuing is the one moment the plaintext is meant to leave the
                // server, and it is never readable again.
                return { ...(normalizeRow({ ...issued }) as AuthSignUpInvitation), token: issued.token };
            }),

        listSignUpInvitations: ({ limit, offset }) =>
            withContext((context_) =>
                page<AuthSignUpInvitation>(context_, INVITATION_MODEL, {
                    limit,
                    offset,
                    sortBy: { direction: "desc", field: "createdAt" },
                }),
            ),

        // Addresses are stored in canonical form, so the delete matches on the same form.
        revokeOAuthConsent: ({ consentId }) =>
            withContext(async (context_) => {
                const consent = await context_.adapter.findOne<OAuthGrantRow>({ model: "oauthConsent", where: [{ field: "id", value: consentId }] });

                if (consent === null) {
                    throw new LunoraAuthAdminError("oauth consent not found", "OAUTH_CONSENT_NOT_FOUND");
                }

                // Before the consent, so a failure here can be tried again. And after it, for what the client got in
                // the meantime. Without the consent it gets no new code; only a token request answered during the
                // second pass itself can still slip through, as the adapter has no lock across these tables.
                await deleteGrantCredentials(context_, consent);
                await deleteExisting(context_, "oauthConsent", [{ field: "id", value: consentId }], ["oauth consent not found", "OAUTH_CONSENT_NOT_FOUND"]);
                await deleteGrantCredentials(context_, consent);
            }),

        revokeSignUpInvitation: ({ email }) =>
            withContext(async (context_) => {
                await deleteExisting(
                    context_,
                    INVITATION_MODEL,
                    [{ field: "email", value: canonicalEmail(email) }],
                    ["sign-up invitation not found", "SIGN_UP_INVITATION_NOT_FOUND"],
                );
            }),

        listMembers: ({ limit, offset, organizationId }) =>
            withContext((context_) =>
                page<AuthMember>(context_, "member", {
                    limit,
                    offset,
                    sortBy: { direction: "desc", field: "createdAt" },
                    where: [{ field: "organizationId", value: organizationId }],
                }),
            ),

        listOrganizations: ({ limit, offset }) =>
            withContext((context_) => page<AuthOrganization>(context_, "organization", { limit, offset, sortBy: { direction: "desc", field: "createdAt" } })),

        listApiKeys: ({ userId }) =>
            withContext(async (context_) => {
                const rows = await findAll<Record<string, unknown>>(context_.adapter, { model: "apikey", where: [{ field: "referenceId", value: userId }] });

                // `key` is the stored hash; it never leaves the server.
                return rows.map((row) => {
                    const safe = normalizeRow(row);

                    delete safe["key"];

                    return safe as AuthApiKey;
                });
            }),

        listOAuthConsents: ({ limit, offset }) =>
            withContext(async (context_) => {
                const consents = await page<OAuthConsentRow>(context_, "oauthConsent", {
                    limit,
                    offset,
                    sortBy: { direction: "desc", field: "createdAt" },
                });
                const userIds = consents.rows.map((row) => row.userId);
                const [clients, users, tokens] = await Promise.all([
                    findByField<OAuthClientRow>(
                        context_,
                        "oauthClient",
                        "clientId",
                        consents.rows.map((row) => row.clientId),
                    ),
                    findByField<{ email?: string; id: string }>(context_, "user", "id", userIds),
                    findByField<OAuthTokenRow>(context_, "oauthRefreshToken", "userId", userIds),
                ]);
                const clientById = new Map(clients.map((client) => [client.clientId, client]));
                const emailById = new Map(users.map((user) => [user.id, user.email]));
                const rows = consents.rows.map((consent) =>
                    toConnectedApp(consent, clientById.get(consent.clientId), emailById.get(consent.userId ?? ""), tokens),
                );

                return { rows, total: consents.total };
            }),

        listPasskeys: ({ userId }) =>
            withContext(async (context_) => {
                const rows = await findAll<Record<string, unknown>>(context_.adapter, { model: "passkey", where: [{ field: "userId", value: userId }] });

                return rows.map((row) => normalizeRow(row) as AuthPasskey);
            }),

        listSessions: ({ limit, offset, userId }) =>
            withContext((context_) =>
                page<AuthAdminSession>(context_, "session", {
                    limit,
                    offset,
                    sortBy: { direction: "desc", field: "createdAt" },
                    where: userId === undefined || userId === "" ? undefined : [{ field: "userId", value: userId }],
                }),
            ),

        listUsers: ({ filterField, filterValue, limit, offset, search, searchField, sortBy, sortDirection }) =>
            withContext((context_) => {
                const where: WhereClause[] = [];

                if (search !== undefined && search !== "") {
                    where.push({ field: searchField ?? "email", operator: "contains", value: search });
                }

                if (filterValue !== undefined) {
                    where.push({ field: filterField ?? "email", operator: "eq", value: filterValue });
                }

                return page<AuthAdminUser>(context_, "user", {
                    limit,
                    offset,
                    sortBy: { direction: sortDirection ?? "desc", field: sortBy ?? "createdAt" },
                    where,
                });
            }),

        removeMember: ({ memberId }) =>
            withContext(async (context_) => {
                const tables = getAuthTables(context_.options);
                const member = await context_.adapter.findOne<{ organizationId?: string; role?: string; userId?: string }>({
                    model: "member",
                    where: [{ field: "id", value: memberId }],
                });

                if (!member || typeof member.organizationId !== "string" || typeof member.role !== "string") {
                    await deleteExisting(context_, "member", [{ field: "id", value: memberId }], ["member not found", "MEMBER_NOT_FOUND"]);

                    return;
                }

                // Demoted before the delete so the owner guard covers removal too: a deleted row cannot be undone
                // faithfully, a role can.
                const owner = isOwnerRole(member.role);
                const leftRole = owner ? withoutOwnerRole(member.role) : member.role;
                const demotion = owner
                    ? await demoteOwner(context_, { id: memberId, organizationId: member.organizationId, role: member.role }, leftRole)
                    : undefined;

                try {
                    // The team rows are keyed on the user, not the member, so they outlive the removal unless unwound here.
                    // Unwound first: the member row is what a retry needs to find the user and org if this fails midway.
                    if (typeof member.userId === "string" && tables["teamMember"] && tables["team"]) {
                        await deleteOrganizationTeamMemberships(context_, member.organizationId, member.userId);
                    }

                    await deleteMemberIfUnchanged(context_, memberId, leftRole);
                } catch (error) {
                    if (demotion) {
                        await undoAfterFailure(demotion.undo);
                    }

                    throw error;
                }
            }),

        // `internalAdapter.deleteUser` removes only `session`/`account`/`user` rows.
        // FK cascade may be off (D1), so unwind {@link USER_CASCADE} explicitly —
        // orphaned `twoFactor` rows would retain the TOTP secret and backup codes of
        // an account that no longer exists.
        //
        // The user goes first, because that is where an app's `user.delete.before`
        // hook can refuse (by throwing, or by returning `false`, which better-auth
        // reports as nothing at all). Only the owner demotions precede it: they are
        // checked just before it and undone if the delete is refused, so a refused
        // removal changes nothing. Nothing after it can refuse, so once the row is
        // gone a retry always finishes.
        //
        // The cascade is several non-atomic writes, so a failure in it leaves the
        // user gone and some rows behind. Every step is idempotent and keyed on the
        // user id, not the user row, so re-running `removeUser` finishes them: it finds
        // no user, skips the hook and the owner guard (the departed user's membership
        // administers nothing), and deletes what is left.
        removeUser: ({ userId }) =>
            withContext(async (context_) => {
                const tables = getAuthTables(context_.options);
                const user = await context_.internalAdapter.findUserById(userId);

                if (user) {
                    const demotions: OwnershipDemotions = tables["member"]
                        ? await demoteUserOwnerships(context_, userId)
                        : { confirm: async () => {}, undo: async () => {} };

                    try {
                        await demotions.confirm();
                        await context_.internalAdapter.deleteUser(userId);

                        // A hook that returns `false` leaves `deleteUser` resolving with the user still there.
                        if (await context_.internalAdapter.findUserById(userId)) {
                            throw new LunoraAuthAdminError("the user was not deleted: a `user.delete.before` hook refused it", "USER_DELETE_REFUSED");
                        }
                    } catch (error) {
                        // A delete that failed after the row went still leaves the user gone: keep the demotions, a retry finishes.
                        const gone = await context_.internalAdapter.findUserById(userId).then(
                            (row) => !row,
                            () => false,
                        );

                        if (!gone) {
                            await demotions.undo();
                        }

                        throw error;
                    }
                }

                await Promise.all(
                    USER_CASCADE.filter(({ model }) => tables[model]).map(({ field, model }) =>
                        context_.adapter.deleteMany({ model, where: [{ field, value: userId }] }),
                    ),
                );

                // `deleteUser` clears the cached sessions as its last step; when that step failed the user is gone and only this reaches them.
                await context_.internalAdapter.deleteUserSessions(userId);
            }),

        // Keyed on the session *id*, not its token: tokens are bearer credentials we
        // deliberately never surface to the studio. Resolve the row to recover its
        // token, then delete via `internalAdapter.deleteSession` — which also clears
        // secondary (KV) storage, unlike a raw `adapter.delete` on the DB row.
        revokeUserSession: ({ sessionId }) =>
            withContext(async (context_) => {
                const session = await context_.adapter.findOne<{ token?: string }>({ model: "session", where: [{ field: "id", value: sessionId }] });

                if (!session?.token) {
                    throw new LunoraAuthAdminError("session not found", "SESSION_NOT_FOUND");
                }

                await context_.internalAdapter.deleteSession(session.token);
            }),

        revokeUserSessions: ({ userId }) =>
            withContext(async (context_) => {
                await context_.internalAdapter.deleteUserSessions(userId);
            }),

        setRole: ({ role, userId }) =>
            withContext(async (context_) => {
                const user = await context_.internalAdapter.updateUser(userId, { role: serializeRole(role) });

                return toUser(user as Record<string, unknown>);
            }),

        setUserPassword: ({ newPassword, userId }) =>
            withPasswordWriteLock(userId, () =>
            withContext(async (context_) => {
                assertPasswordLength(context_, newPassword);

                // Existence first: hashing is a deliberately expensive KDF, and an
                // unknown user should not be able to make the admin plane pay it.
                if (!(await context_.internalAdapter.findUserById(userId))) {
                    throw new LunoraAuthAdminError("user not found", "USER_NOT_FOUND");
                }

                // `updatePassword` is an updateMany filtered on `providerId: "credential"`
                // — zero matching rows is a silent no-op. A user created without a
                // password (or via OAuth) has no credential account yet, so create it.
                const accounts = await context_.internalAdapter.findAccounts(userId);
                const hasCredential = accounts.some((account) => account.providerId === "credential");

                // Creating one on a deployment with email+password turned off would
                // plant a password login that goes live the day the feature is enabled.
                // Rotating an EXISTING credential stays allowed — that account was a
                // deliberate act whenever it was made.
                if (!hasCredential && context_.options.emailAndPassword?.enabled !== true) {
                    throw new LunoraAuthAdminError("email/password sign-in is disabled for this deployment", "EMAIL_PASSWORD_DISABLED");
                }

                const hashed = await context_.password.hash(newPassword);

                if (hasCredential) {
                    await context_.internalAdapter.updatePassword(userId, hashed);
                } else {
                    await context_.internalAdapter.linkAccount({
                        // Same shape as the create-user path above: `accountId`, no
                        // `issuer`, and not the `providerAccountId` 1.7.0's prereleases
                        // briefly used.
                        accountId: userId,
                        password: hashed,
                        providerId: "credential",
                        userId,
                    });
                }
            })),

        unbanUser: ({ userId }) =>
            withContext(async (context_) => {
                // `null` (not `undefined`) so the adapter clears the columns rather than skipping them.
                // eslint-disable-next-line unicorn/no-null -- DB columns must be explicitly nulled to clear a ban
                const user = await context_.internalAdapter.updateUser(userId, { banExpires: null, banned: false, banReason: null });

                return toUser(user as Record<string, unknown>);
            }),

        unlinkAccount: ({ accountId, userId }) =>
            withContext(async (context_) => {
                // Scope the delete to the owning user so an `accountId` can't reach another user's row.
                await deleteExisting(
                    context_,
                    "account",
                    [
                        { field: "id", value: accountId },
                        { connector: "AND", field: "userId", value: userId },
                    ],
                    ["account not found", "ACCOUNT_NOT_FOUND"],
                );
            }),

        updateUser: ({ data, userId }) =>
            withContext(async (context_) => {
                const normalizedEmail = typeof data["email"] === "string" ? data["email"].toLowerCase() : undefined;

                if (normalizedEmail !== undefined) {
                    // A user keeping its own address in another casing is not a conflict.
                    await assertEmailFree(context_, normalizedEmail, userId);
                }

                // The canonical address is derived from `email` by a database hook; one supplied without
                // an address change would be written as given and could shadow another account's.
                const patch = Object.fromEntries(Object.entries(data).filter(([field]) => field !== CANONICAL_EMAIL_FIELD));
                const user = await writeClaimingEmail(context_, normalizedEmail, userId, async () =>
                    context_.internalAdapter.updateUser(userId, normalizedEmail === undefined ? patch : { ...patch, email: normalizedEmail }),
                );

                return toUser(user as Record<string, unknown>);
            }),
    };

    return authAdmin;
};

export type {
    AuthAccount,
    AuthAdmin,
    AuthAdminSession,
    AuthAdminUser,
    AuthApiKey,
    AuthCapabilities,
    AuthConfigInfo,
    AuthInvitation,
    AuthMember,
    AuthOAuthConsent,
    AuthOrganization,
    AuthOrgRole,
    AuthPage,
    AuthPasskey,
    AuthSignUpInvitation,
    AuthTeam,
    AuthTeamMember,
    AuthTimestamp,
    AuthUserFieldSpec,
    CreateAuthAdminOptions,
    ImpersonationResult,
    ListUsersOptions,
};
export { createAuthAdmin, LunoraAuthAdminError };
