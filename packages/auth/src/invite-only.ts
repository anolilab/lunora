/**
 * Invite-only sign-up — an account may only be created for an address an
 * administrator has invited.
 *
 * # Why a plugin and not a hook
 *
 * The enforcement itself is one `databaseHooks.user.create.before` (the same
 * seam `./email-gate.ts` uses, and the only one every account-minting path goes
 * through — `/sign-up/email`, an OAuth callback creating a new user, magic-link,
 * `admin.createUser`). What a hook cannot do is declare the table the invitations
 * live in. A better-auth plugin's `schema` flows into `getAuthTables`, so
 * `authTables()`, `compileMigrationsSql`, and the Durable-Object DDL in
 * `./do-schema.ts` all pick `signUpInvitation` up with nothing further to write.
 *
 * # Wiring
 *
 * ```ts
 * import { createAuth, createSignUpInvitation } from "@lunora/auth";
 * import { inviteOnly } from "@lunora/auth/plugins";
 *
 * export const auth = createAuth({
 *     database: env.DB,
 *     emailAndPassword: { enabled: true, requireEmailVerification: true },
 *     plugins: [inviteOnly()],
 *     secret: env.AUTH_SECRET,
 * });
 *
 * // …then, from your own admin-authorized code:
 * const invite = await createSignUpInvitation(auth, { email: "ada@example.com" });
 * const link = `https://app.example/sign-up?email=${encodeURIComponent(invite.email)}&invite=${invite.token}`;
 *
 * await sendMail(invite.email, `You can now sign up: ${link}`);
 * ```
 *
 * `invite.token` is the only time that value exists in the clear — see the
 * security section below. `@lunora/auth-ui` reads both parameters off the URL and
 * submits the token with the form.
 *
 * Nothing signs up before that first invitation exists, including you — see
 * {@link InviteOnlyOptions.allowFirstUser}. Leave `emailAndPassword.disableSignUp`
 * **off**: the invitee still uses the ordinary sign-up form, and closing it would
 * leave them nothing to submit.
 *
 * # Security — two checks, because the paths differ
 *
 * An invitation carries a **secret token**: 256 CSPRNG bits, handed back in the
 * clear exactly once when the invitation is issued, stored only as a SHA-256.
 * The invitee brings it back in the sign-up link (`?invite=…`).
 *
 * The token is checked on `/sign-up/email` only. Password sign-up is the one place
 * where anyone may claim any address, so it is the one place a shared secret is
 * required. Other paths that mint an account are admitted against an invitation
 * only when the new account's email is proven:
 *
 * - `databaseHooks.user.create.before` — the universal backstop. An unspent,
 *   unexpired invitation must exist for the address, and the creation must prove
 *   the address: `user.emailVerified === true` (magic link, email OTP, or an OAuth
 *   or SSO provider that reported the address verified), or a trusted route
 *   (`/sign-up/email`, `/admin/create-user`), or no endpoint at all (server code).
 *   Any other creation, such as an OAuth or SSO account the provider did not verify
 *   or a SCIM provisioning, is refused, so an unverified provider cannot accept an
 *   invitation. The refusal is the same error as no invitation, so it reveals
 *   nothing about the list.
 * - `hooks.before` on `/sign-up/email` — additionally requires the token, and
 *   re-checks that the invitation is unspent and unexpired so a stale link earns
 *   the same vague rejection a wrong token does.
 *
 * Without the token this would be guessable in bulk, and that is not theoretical:
 * the common case is inviting a team, where addresses are `first.last@company`.
 * The rejection is also deliberately uniform — missing token, wrong token,
 * expired invitation and never-invited address all answer
 * `SIGN_UP_INVITE_INVALID` with one message, so the form cannot be used to sift
 * a directory for which addresses are on the list.
 *
 * What the token does **not** do is make an invitation single-use against a
 * simultaneous request, or survive being forwarded: whoever holds the link can
 * spend the seat, so treat it as a bearer credential and send it to the invitee
 * rather than to a shared inbox. `requireEmailVerification` remains worth setting
 * — better-auth writes the user row before it mails the verification token, so
 * verification is what stops a spent invitation from becoming a usable session.
 *
 * A row with no `tokenHash` — one an OAuth-only deployment never needed, or a
 * leftover from before tokens — cannot satisfy password sign-up at all. There is
 * nothing to present that matches. Re-invite to mint one.
 *
 * # What it refuses that you may not expect
 *
 * Plugins that mint an account from something other than a real mailbox still
 * synthesize an address — `siwe` writes `<wallet>@<domain>`, `phoneNumber`'s
 * sign-up-on-verification writes a temp address of its own. Neither can match an
 * invitation, so the gate **rejects** them — but only once the first account
 * exists. With {@link InviteOnlyOptions.allowFirstUser} on, the bootstrap runs
 * before the address is ever compared, so the first wallet sign-in is what claims
 * it. Do not combine those plugins with this one.
 *
 * `anonymous()` is the one carve-out, because anonymous sign-in is not
 * registration — see {@link isAnonymousUser}. Installing both gives you "browse
 * anonymously, invitation required to keep an account": the throwaway identity is
 * admitted, and converting it into a real account is gated like any other sign-up.
 *
 * `AuthAdmin.createUser` (`./admin.ts`) mints through the same internal adapter, so
 * the studio's create-user action is gated too. Issue an invitation first, or call
 * {@link createSignUpInvitation} from the same operator flow.
 */

import { defineErrorCodes } from "@better-auth/core/utils/error-codes";
import { LunoraError } from "@lunora/errors";
import type { BetterAuthOptions, BetterAuthPlugin } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";

import { canonicalEmail } from "./canonical-email";
import type { LunoraAuth } from "./create-auth";

const BOOTSTRAP_MODEL = "signUpBootstrap";

/** How long an unfinished bootstrap claim blocks another sign-up attempt. */
const BOOTSTRAP_CLAIM_LEASE_MS = 30_000;

/** The model name the invitations table is registered (and migrated) under. */
const INVITATION_MODEL = "signUpInvitation";

/** How long an invitation stays usable when the caller doesn't say (7 days). */
const DEFAULT_TTL_SECONDS = 7 * 24 * 60 * 60;

/** Longest invitation TTL accepted (1 year) — past this a huge value overflows to an Invalid Date. */
const MAX_TTL_SECONDS = 365 * 24 * 60 * 60;

/** Ceiling on {@link listSignUpInvitations}, so the default call cannot read an unbounded table into the isolate. */
const MAX_LISTED = 500;

/**
 * Rejection is a **400, not a 403**. better-auth's `/sign-up/email` catches a 403
 * from `user.create.before` and answers with a fabricated success — a synthetic
 * user object it never persisted — whenever `requireEmailVerification` or
 * `autoSignIn: false` is set (`api/routes/sign-up.mjs`, `shouldReturnGenericDuplicateResponse`).
 * That is deliberate anti-enumeration on their side, and it would silently swallow
 * this gate in the very configuration the docblock above recommends: the uninvited
 * caller would be told the account exists. `./email-gate.ts` maps to 400/422/429
 * for the same reason.
 */
const ERROR_CODES = defineErrorCodes({
    // Deliberately one code and one message for every way a token can fail —
    // missing, wrong, expired, or for an address nobody invited. Distinguishing
    // them would turn the sign-up form back into the oracle the token exists to
    // close: "wrong token" tells you the address IS invited.
    SIGN_UP_INVITE_INVALID: "That sign-up invitation is not valid. Ask an administrator for a new invitation link.",
    // Sentence case: `@lunora/auth-ui`'s `mapAuthError` renders a server message
    // verbatim in the sign-up card's banner, beside better-auth's own
    // ("Invalid email or password").
    SIGN_UP_INVITE_REQUIRED: "Sign-up is invite-only — ask an administrator for an invitation.",
});

/**
 * Bytes of entropy per invitation token. 256 bits, from the platform CSPRNG — a
 * token is the only thing standing between a guessable address and its seat, so
 * this is not a place to be clever about length.
 */
const TOKEN_BYTES = 32;

/** One pending or spent sign-up invitation. */
interface SignUpInvitation {
    /** When an account was created for this address; `null` while the invitation is unspent. */
    acceptedAt: Date | null;
    createdAt: Date;
    /** The invited address in canonical form (`canonicalEmail`) — the only thing an invitation is matched on. */
    email: string;
    expiresAt: Date;
    id: string;
    /** Free-form attribution (a user id, an operator name); never read by the gate. */
    invitedBy: null | string;
}

/**
 * What {@link createSignUpInvitation} hands back: the stored row plus the one
 * and only sight of the plaintext `token`. Nothing reads it back afterwards —
 * the database holds a SHA-256 of it — so an invitation link that is lost is
 * reissued, not recovered.
 */
interface IssuedSignUpInvitation extends SignUpInvitation {
    /** Put this in the sign-up link as `?invite=…`. Never stored, never logged, never listed. */
    token: string;
}

/** Options for {@link inviteOnly}. */
interface InviteOnlyOptions {
    /**
     * Let the very first account through uninvited, so a fresh deployment can be
     * bootstrapped without seeding a row.
     *
     * **Off by default.** The check is "the `user` table is empty", which two
     * concurrent sign-ups can both observe, and the window it opens is the gap
     * between deploying and the owner signing up — whoever finds the URL first
     * gets an account on a deployment whose whole point is that nobody does. Seed
     * the first invitation with {@link createSignUpInvitation} instead (a one-off
     * call at worker init, or an internal mutation you run once).
     * @default false
     */
    allowFirstUser?: boolean;
}

/** better-auth's resolved adapter, named the way `./admin.ts` names it rather than re-declared structurally. */
type AuthAdapter = Awaited<LunoraAuth["$context"]>["adapter"];

/** better-auth's `user.create.before` / `.after` hook signatures, derived so an upstream rename fails to compile. */
type DatabaseHooks = NonNullable<BetterAuthOptions["databaseHooks"]>;
type UserCreateAfter = NonNullable<NonNullable<NonNullable<DatabaseHooks["user"]>["create"]>["after"]>;
type UserCreateBefore = NonNullable<NonNullable<NonNullable<DatabaseHooks["user"]>["create"]>["before"]>;

/**
 * Routes whose account creation may admit an invited address without a verified
 * email. `/sign-up/email` is covered by the token check in `hooks.before`.
 * `/admin/create-user` is the admin plugin, behind admin authorization. An absent
 * endpoint context means server code is calling the internal adapter directly, as
 * `AuthAdmin.createUser` does; that path is admin-token gated.
 *
 * Every other route is untrusted: better-auth creates OAuth and SSO users with the
 * provider's own `emailVerified`, and several providers always report `false`.
 */
const TRUSTED_CREATE_PATHS: ReadonlySet<string> = new Set(["/admin/create-user", "/sign-up/email"]);

/** Whether this creation proves the address, so an invitation may admit it. */
const provesAddress = (user: { emailVerified?: unknown }, endpoint: Parameters<UserCreateBefore>[1]): boolean =>
    user["emailVerified"] === true || !endpoint || TRUSTED_CREATE_PATHS.has(endpoint.path);

/** A local part, exactly one `@`, and a domain. Kept free of adjacent quantifiers so it cannot backtrack. */
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+$/;

/**
 * Enough of an address to be worth storing: {@link EMAIL_SHAPE} plus a dotted
 * domain. Not RFC 5322 — better-auth validates the address the invitee actually
 * submits, and this only has to refuse the typos and the empty strings that would
 * otherwise sit in the table matching nothing.
 */
const looksLikeEmail = (email: string): boolean => {
    if (!EMAIL_SHAPE.test(email)) {
        return false;
    }

    const domain = email.slice(email.indexOf("@") + 1);

    return domain.includes(".") && !domain.startsWith(".") && !domain.endsWith(".");
};

/** Shape a raw adapter row as a {@link SignUpInvitation}. Every adapter this package ships parses `date` columns back to `Date` (`./adapter.ts`, `supportsDates: false`). */
const toInvitation = (row: Record<string, unknown>): SignUpInvitation => {
    return {
        // eslint-disable-next-line unicorn/no-null -- `null` is the stored "unspent" value, not an absent key.
        acceptedAt: row["acceptedAt"] instanceof Date ? row["acceptedAt"] : null,
        createdAt: row["createdAt"] as Date,
        email: String(row["email"]),
        expiresAt: row["expiresAt"] as Date,
        id: String(row["id"]),
        // eslint-disable-next-line unicorn/no-null -- ditto: the column is nullable.
        invitedBy: typeof row["invitedBy"] === "string" ? row["invitedBy"] : null,
    };
};

/**
 * A fresh invitation token, URL-safe so it survives an email client, a query
 * string, and a copy-paste. Base64url of {@link TOKEN_BYTES} CSPRNG bytes; no
 * dependency, and `crypto.getRandomValues` is present on workerd and Node alike.
 */
const mintToken = (): string =>
    btoa(String.fromCodePoint(...crypto.getRandomValues(new Uint8Array(TOKEN_BYTES))))
        .replaceAll("+", "-")
        .replaceAll("/", "_")
        .replaceAll("=", "");

/**
 * SHA-256 of a token, hex. **Only the hash is stored.** A leaked database — a
 * backup, a log of a `SELECT *`, the studio's own table browser — then yields
 * nothing usable, which is why the plaintext is returned exactly once at issue
 * time and never again.
 *
 * No salt and no KDF on purpose: this is a 256-bit random value, not a password,
 * so there is nothing to brute-force and nothing for a rainbow table to hold.
 */
const hashToken = async (token: string): Promise<string> => {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));

    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
};

/**
 * Compare two hex digests without leaking where they diverge. Length is checked
 * first and is not secret (every digest is the same length), then every
 * remaining character is examined whatever the earlier ones said.
 */
const digestsMatch = (a: string, b: string): boolean => {
    if (a.length !== b.length) {
        return false;
    }

    let difference = 0;

    for (let index = 0; index < a.length; index += 1) {
        // eslint-disable-next-line no-bitwise -- accumulating differences without branching is the point.
        difference |= (a.codePointAt(index) ?? 0) ^ (b.codePointAt(index) ?? 0);
    }

    return difference === 0;
};

/** Read `user.email` off a hook payload, normalized. The parameter is structural so both hook signatures pass without a cast. */
const emailOf = (user: { email?: unknown }): string | undefined => {
    if (typeof user.email !== "string") {
        return undefined;
    }

    const normalized = canonicalEmail(user.email);

    return normalized === "" ? undefined : normalized;
};

/** better-auth's own id for the `anonymous()` plugin — the only thing that puts an `isAnonymous` field on `user`. */
const ANONYMOUS_PLUGIN_ID = "anonymous";

/** Whether `anonymous()` is installed. Both uses of the flag below are unsafe without it — see {@link isAnonymousUser}. */
const hasAnonymousPlugin = (options: BetterAuthOptions): boolean => (options.plugins ?? []).some((plugin) => plugin.id === ANONYMOUS_PLUGIN_ID);

/**
 * Whether the row being created is better-auth's `anonymous()` user — the one
 * carve-out in the gate below, because anonymous sign-in is not registration.
 *
 * Converting an anonymous user to a real account stays gated: better-auth creates
 * a SECOND, non-anonymous row and links the anonymous one afterwards, so that row
 * reaches this hook without the flag.
 *
 * **Only trusted when `anonymous()` is installed**, which is what makes the flag
 * unreachable from a request body: the plugin declares `isAnonymous` as
 * `input: false`, so better-auth strips it from every payload it parses. An app
 * that declares the same column through `user.additionalFields` — a leftover, or
 * a hand-rolled guest mode — makes it body-settable, and a bare
 * `{ isAnonymous: true }` would then walk straight through the invitation gate.
 *
 * Typed as an index signature rather than `{ isAnonymous?: unknown }` like its
 * neighbour {@link emailOf}: the hook payload is `User & Record<string, unknown>`,
 * which has no property in common with an all-optional type, so the weak-type
 * check rejects it.
 */
const isAnonymousUser = (user: Readonly<Record<string, unknown>>): boolean => user["isAnonymous"] === true;

/** Whether an already-loaded invitation row is present, unspent, and unexpired. */
const isUsableInvitation = (row: null | Record<string, unknown>): boolean => {
    if (row === null || row["acceptedAt"] instanceof Date) {
        return false;
    }

    return row["expiresAt"] instanceof Date && row["expiresAt"].getTime() > Date.now();
};

/** Whether `email` has an invitation that is present, unspent, and unexpired. */
const hasUsableInvitation = async (adapter: AuthAdapter, email: string): Promise<boolean> =>
    isUsableInvitation(await adapter.findOne<Record<string, unknown>>({ model: INVITATION_MODEL, where: [{ field: "email", value: email }] }));

/**
 * Warn once per auth context when the password provider is on without
 * `requireEmailVerification`. The token already stops address-guessing (see the
 * security section above); this is about the residual risk the token cannot
 * cover — a link that reached the wrong person. It is the difference between
 * whoever holds a forwarded link holding a session immediately and holding none
 * until someone clicks a link delivered to the address itself. Mirrors `./plugins-enterprise.ts`'s `sso()` warning: it
 * does not change the default, it just refuses to let the gap be silent.
 */
const warnIfVerificationOff = (options: BetterAuthOptions): void => {
    if (options.emailAndPassword?.enabled !== true || options.emailAndPassword.requireEmailVerification === true) {
        return;
    }

    // eslint-disable-next-line no-console -- a configuration warning for the developer, written when the plugin is set up
    console.warn(
        "@lunora/auth: inviteOnly() is installed with password sign-up but without " +
            "`emailAndPassword: { requireEmailVerification: true }`. The invitation link is a bearer " +
            "credential, so anyone it reaches — a forwarded mail, a shared inbox — can sign up as that " +
            "address, and without verification they hold a session the moment they do.",
    );
};

/**
 * A better-auth server plugin that refuses to create an account for an address
 * with no unspent invitation, and the `signUpInvitation` table those live in.
 *
 * Issue invitations with {@link createSignUpInvitation}; there is no HTTP
 * endpoint for it on purpose. Who counts as an administrator is your
 * application's question — call it from a mutation you already authorize, the
 * same trust model `createAuthAdmin` documents.
 *
 * The return type is better-auth's own `BetterAuthPlugin` rather than the
 * precise shape of the schema map, for the reason `./ui-config.ts` spells out:
 * an anonymous inferred type is the difference between a build that emits
 * declarations and one that fails in the bundler alone.
 */
const inviteOnly = (options: InviteOnlyOptions = {}): BetterAuthPlugin => {
    // The bootstrap check is a `COUNT(*)` over `user`, and it runs on every
    // *uninvited* attempt — an attacker's lever. It can only ever go from true to
    // false (a database does not lose its users), so once one exists stop asking.
    //
    // Shared by both hooks below on purpose: if the route hook demanded a token
    // while the bootstrap window was open, `allowFirstUser` would be silently
    // inert for password sign-up — which is the only way most deployments would
    // ever use it.
    let mayBootstrap = options.allowFirstUser ?? false;

    // Set from `init`, which better-auth runs at instance construction — before any
    // request reaches either hook. `false` until then fails SAFE: the window closes
    // early rather than staying open.
    let anonymousInstalled = false;

    const hasNoRealUsers = async (adapter: AuthAdapter): Promise<boolean> => {
        if (!mayBootstrap) {
            return false;
        }

        const users = await adapter.count({ model: "user" });

        // An anonymous row is not an account. `anonymous()` mints one on first page
        // load, which is the whole point of it — so counting those burns the single
        // bootstrap seat before the owner ever opens /sign-up, and the window never
        // reopens. The deployment is then un-bootstrappable, which is the exact
        // outcome `allowFirstUser` exists to prevent.
        //
        // Subtracted rather than filtered with `ne`: a row written before the plugin
        // was installed has `isAnonymous` NULL, and `NULL <> 1` is NULL, so an
        // `ne`-filtered count would omit real accounts and hold the window OPEN on a
        // populated deployment. Counting the anonymous rows and subtracting treats
        // every NULL as an account, which errs toward closing.
        const anonymous = anonymousInstalled && users > 0 ? await adapter.count({ model: "user", where: [{ field: "isAnonymous", value: true }] }) : 0;

        if (users - anonymous > 0) {
            mayBootstrap = false;

            return false;
        }

        return true;
    };

    /** Whether a request may proceed without an invitation token; does not take the claim. */
    const bootstrapSeatAvailable = async (adapter: AuthAdapter): Promise<boolean> => {
        if (!(await hasNoRealUsers(adapter))) {
            return false;
        }

        const claim = await adapter.findOne<Record<string, unknown>>({
            model: BOOTSTRAP_MODEL,
            where: [{ field: "claimKey", value: "global" }],
        });
        const expiresAt = claim?.["expiresAt"];

        return claim === null || typeof expiresAt !== "number" || expiresAt <= Date.now();
    };

    /** Atomically take the one bootstrap seat, allowing recovery after a crashed/failed create. */
    const claimBootstrap = async (adapter: AuthAdapter): Promise<boolean> => {
        if (!(await bootstrapSeatAvailable(adapter))) {
            return false;
        }

        const now = Date.now();
        const expiresAt = now + BOOTSTRAP_CLAIM_LEASE_MS;

        try {
            await adapter.create({ data: { claimKey: "global", expiresAt }, model: BOOTSTRAP_MODEL });

            return true;
        } catch (error) {
            const existing = await adapter.findOne<Record<string, unknown>>({
                model: BOOTSTRAP_MODEL,
                where: [{ field: "claimKey", value: "global" }],
            });

            if (existing === null) {
                throw error;
            }

            const existingExpiresAt = existing["expiresAt"];

            if (typeof existingExpiresAt === "number" && existingExpiresAt > now) {
                return false;
            }

            const updated = await adapter.update({
                model: BOOTSTRAP_MODEL,
                update: { expiresAt },
                where: [
                    { field: "claimKey", value: "global" },
                    ...(typeof existingExpiresAt === "number" ? [{ connector: "AND" as const, field: "expiresAt", value: existingExpiresAt }] : []),
                ],
            });

            return updated !== null;
        }
    };

    return {
        $ERROR_CODES: ERROR_CODES,

        /**
         * The token check, on `/sign-up/email` only.
         *
         * Password sign-up is the one route where anyone may claim any address,
         * so it is the one place a shared secret is required. Other routes admit
         * an invitation only when the new account's email is proven (see
         * `provesAddress`); none of them can present a token.
         *
         * This runs before the route, so a bad token means no user row at all,
         * and it runs *in addition to* the `user.create.before` gate below.
         */
        hooks: {
            before: [
                {
                    handler: createAuthMiddleware(async (context) => {
                        const body = (context.body ?? {}) as { email?: unknown; inviteToken?: unknown };
                        const email = typeof body.email === "string" ? canonicalEmail(body.email) : "";
                        const presented = typeof body.inviteToken === "string" ? body.inviteToken : "";

                        // One rejection for every failure below, so the response
                        // cannot be read as "this address is on the list".
                        const refuse = (): never => {
                            throw new APIError("BAD_REQUEST", ERROR_CODES.SIGN_UP_INVITE_INVALID);
                        };

                        if (email === "") {
                            refuse();
                        }

                        if (await bootstrapSeatAvailable(context.context.adapter)) {
                            return;
                        }

                        if (presented === "") {
                            refuse();
                        }

                        const row = await context.context.adapter.findOne<Record<string, unknown>>({
                            model: INVITATION_MODEL,
                            where: [{ field: "email", value: email }],
                        });

                        const stored = row === null ? undefined : row["tokenHash"];

                        // Hash the presented token even when there is nothing to
                        // compare it against, so a missing invitation and a wrong
                        // token cost the same.
                        const presentedHash = await hashToken(presented);

                        // Usability is checked HERE as well as in `user.create.before`,
                        // not only there: the database gate answers
                        // `SIGN_UP_INVITE_REQUIRED`, and letting a spent or expired
                        // invitation past this hook to earn that code tells the holder
                        // of a stale link that the address IS on the list — the exact
                        // distinction the uniform rejection exists to hide.
                        if (typeof stored !== "string" || !digestsMatch(stored, presentedHash) || !isUsableInvitation(row)) {
                            refuse();
                        }
                    }),
                    matcher: (context) => context.path === "/sign-up/email",
                },
            ],
        },
        id: "lunora-invite-only",
        init: (context) => {
            warnIfVerificationOff(context.options);

            const { adapter } = context;

            anonymousInstalled = hasAnonymousPlugin(context.options);

            const before: UserCreateBefore = async (user, endpoint) => {
                if (anonymousInstalled && isAnonymousUser(user)) {
                    return;
                }

                const email = emailOf(user);

                if (email !== undefined && provesAddress(user, endpoint) && (await hasUsableInvitation(adapter, email))) {
                    return;
                }

                if (await claimBootstrap(adapter)) {
                    return;
                }

                throw new APIError("BAD_REQUEST", ERROR_CODES.SIGN_UP_INVITE_REQUIRED);
            };

            // Spending the invitation in the *after* hook, keyed by email again rather
            // than by carrying state across from `before`, means a failed create
            // doesn't burn it. It cannot let a second account through: `user.email` is
            // unique, so the only sign-up that reaches here for an address is the one
            // that got it.
            const after: UserCreateAfter = async (user) => {
                if (anonymousInstalled && isAnonymousUser(user)) {
                    return;
                }

                if (mayBootstrap) {
                    await adapter.delete({ model: BOOTSTRAP_MODEL, where: [{ field: "claimKey", value: "global" }] }).catch(() => undefined);
                }

                const email = emailOf(user);

                // An anonymous user's generated address marks no invitation spent,
                // so the write is a wasted round trip.
                if (email === undefined) {
                    return;
                }

                await adapter.update({ model: INVITATION_MODEL, update: { acceptedAt: new Date() }, where: [{ field: "email", value: email }] });
            };

            return { options: { databaseHooks: { user: { create: { after, before } } } } };
        },
        schema: {
            [BOOTSTRAP_MODEL]: {
                fields: {
                    claimKey: { required: true, type: "string", unique: true },
                    expiresAt: { required: true, type: "number" },
                },
            },
            [INVITATION_MODEL]: {
                fields: {
                    acceptedAt: { required: false, type: "date" },
                    // Nullable because a row can outlive the token that made it —
                    // and because a deployment that only signs up through OAuth
                    // never needs one. The password path treats "no hash" exactly
                    // like a wrong hash: there is nothing to present, so nothing
                    // matches.
                    tokenHash: { required: false, type: "string" },
                    createdAt: { defaultValue: () => new Date(), required: true, type: "date" },
                    email: { required: true, type: "string", unique: true },
                    expiresAt: { required: true, type: "date" },
                    invitedBy: { required: false, type: "string" },
                },
            },
        },
    };
};

/**
 * Invite `email` to sign up, or refresh an existing invitation for it.
 *
 * Re-inviting an address updates the row in place — a new expiry, and `acceptedAt`
 * cleared — because `email` is unique. That is also how you re-open a seat after
 * deleting the account that took it.
 *
 * This is a trusted server-side call with no authorization of its own; gate it
 * the way you gate any other administrative action. Delivering the invitation is
 * yours too: nothing here sends mail, so the returned row is the whole handoff.
 *
 * Nothing prunes the table — a spent or expired row stays until you delete it with
 * {@link revokeSignUpInvitation}, which is also what keeps it a record of who was
 * let in.
 *
 * Each call mints a **new token** and returns it in the clear, once. Only its
 * SHA-256 is stored, so re-inviting an address invalidates the previous link, and
 * a link that was never delivered is reissued rather than looked up.
 */
const createSignUpInvitation = async (
    auth: LunoraAuth,
    input: { email: string; expiresInSeconds?: number; invitedBy?: string },
): Promise<IssuedSignUpInvitation> => {
    const email = canonicalEmail(input.email);

    if (!looksLikeEmail(email)) {
        throw new LunoraError("VALIDATION_ERROR", `not an email address to invite: ${JSON.stringify(input.email)}`);
    }

    const { expiresInSeconds = DEFAULT_TTL_SECONDS } = input;

    if (!Number.isInteger(expiresInSeconds) || expiresInSeconds <= 0 || expiresInSeconds > MAX_TTL_SECONDS) {
        throw new LunoraError("VALIDATION_ERROR", `expiresInSeconds must be a positive integer no greater than ${String(MAX_TTL_SECONDS)}`);
    }

    const expiresAt = new Date(Date.now() + expiresInSeconds * 1000);
    const token = mintToken();
    const tokenHash = await hashToken(token);
    // eslint-disable-next-line unicorn/no-null -- clearing a prior acceptance needs an explicit null; `undefined` would leave the old value.
    const invitedBy = input.invitedBy ?? null;
    const context = await auth.$context;
    const where = [{ field: "email", value: email }];

    const existing = await context.adapter.findOne<Record<string, unknown>>({ model: INVITATION_MODEL, where });

    if (existing) {
        const snapshotHash = existing["tokenHash"];
        // Conditional on the row we read: a concurrent issuer that already
        // rotated the token must not have its link invalidated by our retry.
        const updated = await context.adapter.update<Record<string, unknown>>({
            model: INVITATION_MODEL,
            // eslint-disable-next-line unicorn/no-null -- clearing a prior acceptance needs SQL NULL
            update: { acceptedAt: null, expiresAt, invitedBy, tokenHash },
            where: [
                { field: "email", value: email },
                ...(typeof snapshotHash === "string" ? [{ connector: "AND" as const, field: "tokenHash", value: snapshotHash }] : []),
            ],
        });

        if (updated) {
            return { ...toInvitation(updated), token };
        }

        throw new LunoraError("CONFLICT", "this invitation was re-issued concurrently; ask again for the latest link");
    }

    try {
        const created = await context.adapter.create<Record<string, unknown>>({
            data: { createdAt: new Date(), email, expiresAt, invitedBy, tokenHash },
            model: INVITATION_MODEL,
        });

        return { ...toInvitation(created), token };
    } catch (error) {
        const raced = await context.adapter.findOne<Record<string, unknown>>({ model: INVITATION_MODEL, where });

        if (raced !== null) {
            // Do not overwrite the winner's token hash: that would return a dead
            // plaintext link to this caller and invalidate the winner's link.
            throw new LunoraError("CONFLICT", "this invitation was issued concurrently; ask again for the latest link", { cause: error });
        }

        throw error;
    }
};

/**
 * The most recent invitations, newest first, up to a fixed ceiling of
 * {@link MAX_LISTED}. `pendingOnly` drops the spent and the expired, which is the
 * list an operator usually wants; the unfiltered form doubles as the record of who
 * was let in.
 *
 * Deliberately not paged. "Pending" is two conditions, one of them a comparison
 * against `now`, and filtering those after a page would let page 1 come back empty
 * while pending invitations sat on page 2. An operator list that outgrows the
 * ceiling wants a query against the `signUpInvitation` table, not an offset.
 */
const listSignUpInvitations = async (auth: LunoraAuth, options: { pendingOnly?: boolean } = {}): Promise<SignUpInvitation[]> => {
    const context = await auth.$context;

    const rows = await context.adapter.findMany<Record<string, unknown>>({
        limit: MAX_LISTED,
        model: INVITATION_MODEL,
        sortBy: { direction: "desc", field: "createdAt" },
    });

    const invitations = rows.map((row) => toInvitation(row));

    return options.pendingOnly === true ? invitations.filter((row) => row.acceptedAt === null && row.expiresAt.getTime() > Date.now()) : invitations;
};

/**
 * Withdraw the invitation for `email`. Deletes the row, so it also forgets a spent
 * one — the account it created is untouched, and removing that is
 * `AuthAdmin.removeUser`'s job.
 *
 * Not retroactive, and not atomic against a sign-up already in flight: better-auth
 * creates the user without wrapping the `before` hook and the insert in one
 * transaction, so a revoke landing between the two lets that one account through.
 * There is no conditional consume in the adapter contract to close it with. Treat
 * revocation as "no further sign-ups", and `AuthAdmin.removeUser` as the way to
 * undo one that already happened.
 */
const revokeSignUpInvitation = async (auth: LunoraAuth, input: { email: string }): Promise<void> => {
    const context = await auth.$context;

    await context.adapter.delete({ model: INVITATION_MODEL, where: [{ field: "email", value: canonicalEmail(input.email) }] });
};

/** Rows read per pass while pruning. Small enough to stay cheap on a scheduled worker, large enough that a backlog drains in few round-trips. */
const PRUNE_PAGE = 100;

/** The stored expiry, whichever shape the adapter hands back (a Date, as better-auth maps it, or serialised). */
const rowExpiryOf = (row: Record<string, unknown>): Date | undefined => {
    const value = row["expiresAt"];

    if (value instanceof Date) {
        return value;
    }

    if (typeof value === "number" || typeof value === "string") {
        const date = new Date(value);

        return Number.isNaN(date.getTime()) ? undefined : date;
    }

    return undefined;
};

/**
 * Delete invitations that expired without being used, and report how many went.
 *
 * Only the dead ones: a spent invitation is the record of who was let in, and an
 * unexpired one is still live, so both stay. Nothing calls this for you — an app
 * that invites at any volume should put it on a cron; one that doesn't can leave
 * the rows.
 *
 * Bounded by `limit` and therefore incremental: a backlog larger than one pass
 * takes several. It reads a page and deletes row by row rather than issuing one
 * ranged `deleteMany`, because a `lt` comparison against a `date` column is the
 * kind of thing that behaves differently on each of the three adapters this
 * package ships, and a prune job is not where that should be discovered.
 */

/**
 * Delete the expired, unspent invitations in `invitations`, up to `budget`, and
 * report how many went.
 *
 * Deletes by `id` rather than by address: an operator re-inviting the same
 * address between the read and the delete updates that row in place, and matching
 * on the identifier at least keeps the delete pointed at the row that was
 * actually inspected. The adapter contract has no conditional delete, so a
 * re-invite landing inside that window still loses — it is an admin action racing
 * a cron, and the answer is to re-invite.
 */
const deleteDead = async (
    adapter: AuthAdapter,
    invitations: SignUpInvitation[],
    now: number,
    budget: number,
): Promise<{ movedLater: number; removed: number }> => {
    const dead = invitations.filter((row) => row.acceptedAt === null && row.expiresAt.getTime() <= now).slice(0, budget);

    let movedLater = 0;
    let removed = 0;

    for (const invitation of dead) {
        // Sequential rather than `Promise.all`: this runs on a scheduled worker
        // against the same store as live sign-ups, and a burst of concurrent
        // deletes is the wrong thing to spend that budget on. The predicate is
        // repeated in the delete so a concurrent re-invite of the same row wins.
        // eslint-disable-next-line no-await-in-loop -- see above.
        const count = await adapter.deleteMany({
            model: INVITATION_MODEL,
            where: [
                { field: "id", value: invitation.id },
                // eslint-disable-next-line unicorn/no-null -- unspent invitations store SQL NULL for acceptedAt
                { connector: "AND", field: "acceptedAt", value: null },
                { connector: "AND", field: "expiresAt", value: invitation.expiresAt },
            ],
        });

        removed += count;

        if (count === 0) {
            // A guarded miss is either a spent row (still sorting among expired)
            // or one re-invited to a later expiry (which moved behind them). The
            // latter must not be counted as a survivor at its old position, or
            // the next offset would skip an unread expired row.
            // eslint-disable-next-line no-await-in-loop -- only on a guarded miss, to tell the two apart
            const current = await adapter.findOne<Record<string, unknown>>({ model: INVITATION_MODEL, where: [{ field: "id", value: invitation.id }] });

            if (current !== null) {
                const currentExpiry = rowExpiryOf(current);
                const { acceptedAt } = current;

                if ((acceptedAt === null || acceptedAt === undefined) && currentExpiry instanceof Date && currentExpiry.getTime() > now) {
                    movedLater += 1;
                }
            }
        }
    }

    return { movedLater, removed };
};

const pruneSignUpInvitations = async (auth: LunoraAuth, options: { limit?: number } = {}): Promise<number> => {
    const requested = options.limit ?? MAX_LISTED;

    if (!Number.isInteger(requested) || requested <= 0) {
        throw new LunoraError("VALIDATION_ERROR", "limit must be a positive integer");
    }

    const budget = Math.min(requested, MAX_LISTED);
    const context = await auth.$context;
    const now = Date.now();

    let deleted = 0;
    let offset = 0;

    // Ordered by expiry rather than creation, which is what makes this terminate
    // *and* make progress. Every expired row sorts ahead of every live one, so the
    // first live row means there is nothing left to find — and a table whose
    // oldest rows are all spent no longer starves the scan the way an
    // oldest-created-first page did.
    while (deleted < budget) {
        // eslint-disable-next-line no-await-in-loop -- pages are walked in order; the early exit below is the bound.
        const page = await context.adapter.findMany<Record<string, unknown>>({
            limit: PRUNE_PAGE,
            model: INVITATION_MODEL,
            offset,
            sortBy: { direction: "asc", field: "expiresAt" },
        });

        if (page.length === 0) {
            break;
        }

        const invitations = page.map((row) => toInvitation(row));

        // eslint-disable-next-line no-await-in-loop -- see above.
        const { movedLater, removed } = await deleteDead(context.adapter, invitations, now, budget - deleted);

        deleted += removed;

        // Past the expired ones: everything after this page sorts later still, so
        // there is nothing left to find.
        if (invitations.some((row) => row.expiresAt.getTime() > now)) {
            break;
        }

        // Only by what stayed in the expired prefix. Deleting compacts the rows
        // behind it, and a re-invited row moved to a later expiry behind them, so
        // counting either as a survivor at its old position would skip unread rows.
        offset += page.length - removed - movedLater;
    }

    return deleted;
};

export type { InviteOnlyOptions, IssuedSignUpInvitation, SignUpInvitation };
export {
    createSignUpInvitation,
    hashToken as hashSignUpInvitationToken,
    INVITATION_MODEL,
    inviteOnly,
    isUsableInvitation,
    listSignUpInvitations,
    pruneSignUpInvitations,
    revokeSignUpInvitation,
};
