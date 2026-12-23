import { isAPIError } from "better-auth/api";
import { parseUserInput } from "better-auth/db";

import { CLAIM_NAME, MAX_CLAIM_NAMES, RESERVED_CLAIMS, SENSITIVE_FIELDS } from "../../../shared/identity-claims";
import type { LunoraAuth } from "./create-auth";

/**
 * The claims both built-in wirings (D1 and the auth Durable Object) put on the
 * Lunora identity, derived from one better-auth `getSession` result. Each optional
 * claim is absent — never `undefined`, `null` or `""` — when the session does not
 * carry it, so the identity header stays minimal and an absent claim reads as absent.
 */
// A type alias, not an interface: only an alias gets the implicit index signature that
// lets it stand where the runtime's `ResolvedIdentity` (`[key: string]: unknown`) is expected.
type SessionIdentity = {
    /** Profile claim `ctx.auth.getIdentity()` is documented to carry. */
    email?: string;

    /**
     * The session's expiry (epoch ms). The runtime forwards it as the socket's
     * credential expiry (`x-lunora-identity-exp`); without it a signed-out, banned or
     * lapsed user keeps streaming RLS-scoped rows over an already-open WebSocket.
     */
    expiresAtMs?: number;

    /** Profile claim `ctx.auth.getIdentity()` is documented to carry. */
    name?: string;

    /**
     * The session's active organization (`organization()` plugin), present only
     * while the user is still a member of it. Named `orgId` because that is the claim
     * the `@lunora/jwt-auth` presets emit, so tenant-scoped code reads one name
     * whichever authority issued the identity.
     */
    orgId?: string;

    /**
     * The user's `role` column, comma-joined for several roles — what
     * `rls(policies, { roles })` and `auth.can(...)` read. Present only when the
     * column is `input: false` (as `admin()` declares it), so only the server can
     * write it; a column the sign-up or update-user body can set is never forwarded.
     */
    role?: string;

    /**
     * The session's active team (`organization({ teams: { enabled: true } })`),
     * present only while it belongs to `orgId` and the user is still on it.
     */
    teamId?: string;

    userId: string;
};

/** The parts of a better-auth `getSession` result the identity is built from. */
interface SessionLike {
    session: { activeOrganizationId?: unknown; activeTeamId?: unknown; expiresAt?: unknown };
    user: { [column: string]: unknown; email?: unknown; id?: unknown; name?: unknown; role?: unknown };
}

const nonEmpty = (value: unknown): string | undefined => (typeof value === "string" && value.length > 0 ? value : undefined);

/**
 * The JSON-safe value of one app-declared user column, or `undefined` when the
 * column must not be forwarded: a `null` or unset column (an older user created
 * before the column existed), a secret-bearing column, a reserved claim name, or a
 * value that does not survive JSON (objects, arrays, functions).
 * @param column The column name as declared in the auth config's `user.additionalFields`.
 * @param value The column's value on the session user.
 * @returns The claim value, or `undefined` to omit it.
 */
const forwardableClaim = (column: string, value: unknown): string | number | boolean | undefined => {
    if (RESERVED_CLAIMS.has(column) || SENSITIVE_FIELDS.has(column)) {
        return undefined;
    }

    if (typeof value === "string" || typeof value === "boolean") {
        return value;
    }

    if (typeof value === "number") {
        return Number.isFinite(value) ? value : undefined;
    }

    // better-auth hands back a `Date` for date columns; a claim is JSON, so send the ISO string.
    if (value instanceof Date) {
        return Number.isNaN(value.getTime()) ? undefined : value.toISOString();
    }

    return undefined;
};

/**
 * Keep only well-formed column names that may become claims, at most
 * {@link MAX_CLAIM_NAMES} of them. Each entry is checked as one name, so an entry that
 * smuggles a separator (`"plan,secret"`) is dropped whole rather than split into two
 * accepted names. Reserved and secret-bearing names are dropped here too, so the worker
 * never asks for, or copies, a name the session owns.
 * @param names The candidate names.
 * @returns The names to forward.
 */
const validClaimNames = (names: ReadonlyArray<string> | undefined): string[] =>
    (names ?? []).filter((name) => CLAIM_NAME.test(name) && !RESERVED_CLAIMS.has(name) && !SENSITIVE_FIELDS.has(name)).slice(0, MAX_CLAIM_NAMES);

/**
 * Parse a comma-separated claim list (the internal session route's `claims` query
 * parameter), keeping only well-formed column names. A malformed name is dropped, not
 * an error: the list only ever narrows what is forwarded.
 * @param raw The comma-separated list, or `null` when absent.
 * @returns The names to forward, at most {@link MAX_CLAIM_NAMES}.
 */
const parseClaimNames = (raw: null | string | undefined): string[] => {
    if (raw === null || raw === undefined || raw === "") {
        return [];
    }

    return validClaimNames(raw.split(",").map((name) => name.trim()));
};

/** The app-declared claims a session user carries, keyed by column name. */
const forwardedClaims = (user: SessionLike["user"], claims: ReadonlyArray<string>): Record<string, string | number | boolean> => {
    const out: Record<string, string | number | boolean> = {};

    for (const column of claims) {
        const value = forwardableClaim(column, user[column]);

        if (value !== undefined) {
            out[column] = value;
        }
    }

    return out;
};

/**
 * Whether the `admin()` plugin's ban is in force. better-auth enforces a ban only
 * when a session row is created, so an API key (which never creates one) outlives
 * it unless the resolver checks too. A cookie-cached session carries the pre-ban
 * user, which is why `createAuth` defaults the cookie cache off when the admin
 * plugin is installed: the session is then read from the store, which `banUser`
 * has emptied. An app that turns the cache on again waits out its window. A
 * lapsed `banExpires` reads as not banned, matching the plugin.
 */
const isBanned = (user: SessionLike["user"], now: number): boolean => {
    if (user["banned"] !== true) {
        return false;
    }

    const expires = user["banExpires"];

    if (expires === null || expires === undefined) {
        return true;
    }

    const expiresAtMs = expires instanceof Date ? expires.getTime() : new Date(expires as number | string).getTime();

    // An unreadable expiry must not lift a ban.
    return Number.isNaN(expiresAtMs) || expiresAtMs > now;
};

/**
 * Reduce a better-auth session to the Lunora identity, taking `orgId` / `teamId`
 * from the session as-is. Unverified: {@link resolveSessionIdentity} is what the
 * wirings call.
 * @param session The `auth.api.getSession` result, or `null` when signed out.
 * @param claims The app-declared user columns to forward.
 * @param options How to treat the `role` column.
 * @param options.forwardRole Whether the user's `role` column is server-owned, so it may
 * become the role claim RLS reads. Off by default, so a caller that cannot tell drops it.
 * @returns The identity, or `null` for an anonymous request.
 */
const identityFromSession = (
    session: SessionLike | null | undefined,
    claims: ReadonlyArray<string> = [],
    options: { forwardRole?: boolean } = {},
): SessionIdentity | null => {
    const userId = nonEmpty(session?.user.id);

    if (session === null || session === undefined || userId === undefined || isBanned(session.user, Date.now())) {
        // eslint-disable-next-line unicorn/no-null -- `null` is the resolver contract's anonymous sentinel
        return null;
    }

    const { activeOrganizationId, activeTeamId, expiresAt } = session.session;
    const email = nonEmpty(session.user.email);
    const name = nonEmpty(session.user.name);
    const orgId = nonEmpty(activeOrganizationId);
    const role = options.forwardRole === true ? nonEmpty(session.user.role) : undefined;
    const teamId = nonEmpty(activeTeamId);

    return {
        ...forwardedClaims(session.user, claims),
        ...(email === undefined ? {} : { email }),
        // better-auth hands back a `Date`; anything else means the adapter did not
        // hydrate it, and omitting beats guessing.
        ...(expiresAt instanceof Date ? { expiresAtMs: expiresAt.getTime() } : {}),
        ...(name === undefined ? {} : { name }),
        ...(orgId === undefined ? {} : { orgId }),
        ...(role === undefined ? {} : { role }),
        ...(teamId === undefined ? {} : { teamId }),
        userId,
    };
};

type AuthOptions = Parameters<typeof parseUserInput>[0];

// Keyed by the instance's options object, which lives as long as the instance, so the
// parser check (a thrown APIError for every `admin()` app) runs once per instance, not
// once per request.
const roleServerOwned = new WeakMap<AuthOptions, boolean>();

/**
 * Whether better-auth refuses a `role` in a sign-up or update-user body, so only the
 * server can have written the column. Asked of better-auth's own body parser rather
 * than read off one field definition: the parser lets the plugins' user fields (the
 * `admin()` role is `input: false`) win over `user.additionalFields`, while the stored
 * table schema merges the other way, so neither definition alone says which one a
 * request is checked against. Anything but the refusal (the value accepted, a
 * validator error) counts as writable.
 */
const isRoleServerOwned = (options: AuthOptions): boolean => {
    let owned = roleServerOwned.get(options);

    if (owned === undefined) {
        try {
            parseUserInput(options, { role: "admin" }, "update");
            owned = false;
        } catch (error) {
            // A literal, not `BASE_ERROR_CODES.FIELD_NOT_ALLOWED.code`: a peer version without that
            // entry would make this line throw for every request instead of failing closed.
            owned = isAPIError(error) && error.body?.code === "FIELD_NOT_ALLOWED";
        }

        roleServerOwned.set(options, owned);
    }

    return owned;
};

/**
 * Read the session the request presents. A bad cookie reads as no session, but a
 * presented API key that is revoked, expired or unknown makes better-auth throw a
 * 401 or 403. Both mean "no identity"; any other failure (a store outage, a rate
 * limit) still propagates so it is not mistaken for an anonymous caller.
 */
const readSession = async (auth: LunoraAuth, headers: Headers): Promise<Awaited<ReturnType<LunoraAuth["api"]["getSession"]>> | undefined> => {
    try {
        return await auth.api.getSession({ headers });
    } catch (error) {
        if (isAPIError(error) && (error.statusCode === 401 || error.statusCode === 403)) {
            return undefined;
        }

        throw error;
    }
};

/**
 * Resolve a request's session to the Lunora identity: `ctx.auth.userId` plus the
 * claims `ctx.auth.getIdentity()` returns. Both built-in wirings (the D1 resolver
 * codegen emits and the auth Durable Object) call this.
 *
 * `orgId` / `teamId` are checked against the store before they are emitted, because
 * the session's `activeOrganizationId` / `activeTeamId` outlive the membership they
 * stand for. better-auth (1.7.7) clears them only on the caller's own current
 * session: a member removed by someone else, the other sessions of a member who
 * left, every member of a deleted organization, and anyone removed through
 * `createAuthAdmin` or SCIM (which write the tables directly, past any endpoint
 * hook) keep them. `setActiveOrganization` never clears `activeTeamId` either, so a
 * switch leaves the previous organization's team behind. Checking here covers every
 * one of those paths; clearing sessions on removal would cover only the endpoints,
 * and the session cookie cache would still serve the old value on top.
 *
 * The cost is one `member` read (plus `team` and `teamMember` when a team is active)
 * per resolution of a session that has an active organization, and the worker
 * memoises resolutions per credential, so the claim can lag a removal by up to that
 * memo window. A read that throws propagates rather than emitting an unchecked claim.
 * @param auth The better-auth instance.
 * @param headers The request headers carrying the session.
 * @returns The identity, or `null` for an anonymous request.
 */
const resolveSessionIdentity = async (auth: LunoraAuth, headers: Headers, claims: ReadonlyArray<string> = []): Promise<SessionIdentity | null> => {
    const session = await readSession(auth, headers);
    const { adapter, options } = await auth.$context;
    const identity = identityFromSession(session, claims, { forwardRole: isRoleServerOwned(options) });

    if (identity === null || (identity.orgId === undefined && identity.teamId === undefined)) {
        return identity;
    }

    const { orgId, teamId, ...verified } = identity;

    if (orgId === undefined) {
        return verified;
    }

    const { userId } = identity;
    const [member, team, teamMember] = await Promise.all([
        adapter.findOne({
            model: "member",
            where: [
                { field: "organizationId", value: orgId },
                { field: "userId", value: userId },
            ],
        }),
        teamId === undefined
            ? undefined
            : adapter.findOne({
                  model: "team",
                  where: [
                      { field: "id", value: teamId },
                      { field: "organizationId", value: orgId },
                  ],
              }),
        teamId === undefined
            ? undefined
            : adapter.findOne({
                  model: "teamMember",
                  where: [
                      { field: "teamId", value: teamId },
                      { field: "userId", value: userId },
                  ],
              }),
    ]);

    if (!member) {
        return verified;
    }

    return { ...verified, orgId, ...(team && teamMember ? { teamId } : {}) };
};

export type { SessionIdentity };
export { identityFromSession, parseClaimNames, resolveSessionIdentity, validClaimNames };
