/**
 * Auth instance + request handler — added by `lunora registry add auth`.
 *
 * This file is YOURS: it's copied into your project so you own and edit it.
 * `@lunora/auth` is a thin wrapper over better-auth — `createAuth(options)` is
 * `betterAuth(options)` with a clearer error when `secret` is missing, and it
 * passes every better-auth option (`socialProviders`, `plugins`, `session`, …)
 * straight through. See https://www.better-auth.com/docs for the full surface.
 *
 * What this exports:
 *   - `authOptions(env)` — the better-auth options: email/password with
 *     verification, and the `organization()` + `admin()` plugins the kit's
 *     tenancy runs on. `lunora/server.ts` hands it to `.auth({ d1, options })`,
 *     which builds the request instance over `lunoraD1Adapter`, builds the
 *     migration instance over raw D1 from THE SAME options (so the plugin tables
 *     and columns are migrated too), and serves `/api/auth/*`.
 *   - `getAuth(env)` — a memoized instance over the same options, for the two
 *     reads `.auth()` does not expose: the session + member lookup in
 *     `resolveIdentity`, and the member count the organization hooks project.
 */
import { AsyncLocalStorage } from "node:async_hooks";

import type { LunoraAuth, LunoraAuthOptions } from "@lunora/auth";
import { createAuth, isDevEnvironment, lunoraD1Adapter } from "@lunora/auth";
import { admin, organization, twoFactor, uiConfig } from "@lunora/auth/plugins";
import { passkey } from "@lunora/auth/plugins/passkey";
import { isLunoraError, LunoraError } from "@lunora/errors";
import { createMailerFromEnv } from "@lunora/mail";
import { APIError } from "better-auth/api";
import type { ExecutionContextLike, ShardNamespaceLike } from "lunorash/runtime";
import { createShardClient } from "lunorash/runtime";

import { internal } from "../_generated/internal";
import { INVITATION_EXPIRES_SECONDS } from "../seats";

/**
 * The Worker env bindings this module needs. Lunora generates a richer `Env`
 * for your project; this is the minimal slice `buildAuth` reads. `DB` is your
 * D1 binding (declared in `wrangler.jsonc`); better-auth accepts a D1Database
 * directly as its `database`.
 */
export interface AuthEnv {
    /** better-auth encryption secret (min 32 chars). Set as a secret. */
    BETTER_AUTH_SECRET: string;
    /** Public base URL of your app, e.g. "http://localhost:8787". */
    BETTER_AUTH_URL?: string;
    /** Cloudflare D1 binding better-auth persists users/sessions into. */
    DB: unknown;
    /** The shard namespace — the organization hooks write the admin projection through it. */
    SHARD: ShardNamespaceLike;
}

/**
 * The request's `ExecutionContext`, set around each Worker `fetch` by `lunora/server.ts`.
 * better-auth's `backgroundTasks` handler is one process-wide option, so it reads the
 * context of the request in flight from here.
 */
export const requestContext = new AsyncLocalStorage<ExecutionContextLike>();

/**
 * Send a transactional auth email (verification link, password reset) through
 * `@lunora/mail`. In a dev environment this is captured into the studio's Mail
 * inbox; in production it delivers via the `SEND_EMAIL` binding (or
 * `RESEND_API_KEY`). `createMailerFromEnv` owns the capture-vs-deliver decision,
 * so auth mail behaves exactly like `api.mail.sendEmail`.
 *
 * If mail isn't set up yet (`MAIL_FROM` unset — you haven't run `lunora add
 * email`), the link is logged to the console **in development only** so sign-up
 * / reset still work before you wire mail. In production this fails closed: auth
 * links are bearer credentials, so we throw rather than write them to Worker
 * logs where anyone with log access could use them to take over the account.
 * Cast through the full `env` since the mailer reads bindings (`SHARD`,
 * `SEND_EMAIL`) and vars (`MAIL_FROM`) outside {@link AuthEnv}'s slice.
 *
 * `html` is optional so the `auth-emails` registry item's recipe compiles as
 * documented: `renderEmail(<ResetPasswordEmail … />)` returns `{ html, text }`
 * and both are passed straight through to `@lunora/mail`.
 */
const sendAuthEmail = async (env: AuthEnv, message: { html?: string; subject: string; text: string; to: string }): Promise<void> => {
    const fullEnv = env as unknown as Record<string, unknown>;

    if (typeof fullEnv["MAIL_FROM"] !== "string") {
        if (!isDevEnvironment(fullEnv)) {
            // Production with no mailer configured — never log the link (it's a
            // bearer credential). Fail loudly so the deploy gets mail wired up.
            throw new Error(
                "auth: mail is not configured (`MAIL_FROM` unset) — run `lunora add email` before deploying. Refusing to log auth links in production.",
            );
        }

        // Dev only — surface the link so the flow still works. Run `lunora add email`.
        // eslint-disable-next-line no-console -- dev fallback: surface the auth link when no mailer is set up
        console.log(`[auth] email → ${message.to}: ${message.subject}\n${message.text}`);

        return;
    }

    const cloudflareSend = async (from: string, to: string, raw: string): Promise<void> => {
        const { EmailMessage } = await import("cloudflare:email");
        const binding = fullEnv["SEND_EMAIL"] as { send: (m: InstanceType<typeof EmailMessage>) => Promise<void> } | undefined;

        if (binding === undefined) {
            throw new Error("auth: no SEND_EMAIL binding to deliver mail — run `lunora add email` or set RESEND_API_KEY.");
        }

        await binding.send(new EmailMessage(from, to, raw));
    };

    // Only hand over `cloudflareSend` when the binding exists: `createMailerFromEnv`
    // prefers it over `RESEND_API_KEY` whenever it is supplied, so passing it
    // unconditionally would make a Resend-only deployment (no `SEND_EMAIL`
    // binding) throw inside `cloudflareSend` instead of falling back to Resend.
    await createMailerFromEnv(fullEnv, fullEnv["SEND_EMAIL"] === undefined ? {} : { cloudflareSend }).send(message);
};

/**
 * Per-isolate memoized instance for {@link getAuth}. Cloudflare reuses the same
 * `env` bindings across invocations within an isolate, so building once avoids
 * reconstructing better-auth (and its adapter) on every request.
 */
let cached: LunoraAuth | undefined;

/**
 * Get (or lazily build) this isolate's instance over {@link authOptions}.
 *
 * ponytail: this is a second instance beside the one `.auth()` builds for
 * `/api/auth/*` — same options, same D1, so the only cost is one construction
 * per isolate. Drop it if `.auth()` ever hands its instance to `.extend()`.
 */
export const getAuth = (env: AuthEnv): LunoraAuth => {
    // authOptions is defined below because its hooks reach getAuth; this call runs after the module has evaluated.
    // eslint-disable-next-line @typescript-eslint/no-use-before-define -- authOptions and getAuth are mutually reachable, so one reference must precede its definition
    cached ??= createAuth({ ...authOptions(env), database: lunoraD1Adapter(env.DB as never) });

    return cached;
};

/** The organisation fields every hook carries. */
interface OrganizationRecord {
    id: string;
    name: string;
    slug: string;
}

/** Upper bound on write-then-recount rounds in {@link projectOrganization}. */
const MAX_PROJECTION_ROUNDS = 3;

/**
 * Project one organisation into `saas_organizations` — the `.global()` table the
 * admin screen reads and the billing page takes its seat count from.
 *
 * Through `createShardClient`, the supported way for Worker code (this runs
 * inside better-auth's `/api/auth/*` handler, not a Lunora function) to call an
 * `internal` function. It is a system caller, which is what an internal
 * mutation needs; `saas_organizations` is `.global()`, so the root shard it
 * lands on reaches the same D1 table every other shard does.
 *
 * The member count is re-read rather than kept as a delta, so a missed or
 * repeated hook cannot leave the number permanently off by one. Two hooks can
 * overlap, though, and the one that counted first can write last — so after each
 * write the count is taken again, and written again if it moved. Whichever write
 * lands last was followed by a recount, which converges on the real number; the
 * rounds are capped so a membership storm cannot hold the request open. A
 * failure is logged and swallowed: better-auth has already committed the change,
 * so failing the request would tell the user their organisation was not created
 * when it was. The next event for that organisation re-projects the whole row.
 */
const projectOrganization = async (env: AuthEnv, record: OrganizationRecord, fields: { status?: string } = {}): Promise<void> => {
    try {
        const { adapter } = await getAuth(env).$context;
        const shard = createShardClient(env.SHARD, { shardKey: "__root__" });
        let written: number | undefined;

        for (let round = 0; round < MAX_PROJECTION_ROUNDS; round += 1) {
            // eslint-disable-next-line no-await-in-loop -- each round recounts what the previous write left, so the rounds must run in order
            const seats = await adapter.count({ model: "member", where: [{ field: "organizationId", value: record.id }] });

            if (seats === written) {
                break;
            }

            // eslint-disable-next-line no-await-in-loop -- each write must land before the next recount, so the rounds cannot overlap
            await shard.call(internal.saas.syncOrganization, {
                name: record.name,
                organizationId: record.id,
                seats,
                slug: record.slug,
                ...fields,
            });
            written = seats;
        }

        // The members projection is what a tenant checks an assignee against, so it follows the same hooks.
        const count = written ?? 0;
        const userIds: string[] = [];

        if (count > 0) {
            const rows = await adapter.findMany({ limit: count, model: "member", where: [{ field: "organizationId", value: record.id }] });

            for (const row of rows) {
                if (row instanceof Object && "userId" in row && typeof row.userId === "string") {
                    userIds.push(row.userId);
                }
            }
        }

        await shard.call(internal.saas.syncMembers, { organizationId: record.id, userIds });
    } catch (error) {
        // eslint-disable-next-line no-console -- the admin projection is best-effort; surface the drift in Worker logs
        console.error("[saas] could not project organization", { error, organizationId: record.id });
    }
};

/**
 * The organisation's seat cap. better-auth's `membershipLimit` checks it when a
 * member is added or an invitation is accepted, and {@link holdInvitationSeat}
 * when one is sent. The plan comes from billing on the root shard
 * (`payment:seatAllowance`); an unmetered plan has no cap. A failed lookup
 * throws, so the addition is refused rather than let through unchecked.
 */
const seatLimit = async (env: AuthEnv, organizationId: string): Promise<number> => {
    const allowance = await createShardClient(env.SHARD, { shardKey: "__root__" }).call(internal.payment.seatAllowance, { referenceId: organizationId });

    return allowance ?? Number.POSITIVE_INFINITY;
};

/**
 * Reserve the seat an invitation to `email` would take, or refuse it. better-auth
 * checks `membershipLimit` only when an invitation is accepted, so without this an
 * owner could send invitations every invitee would then fail to accept. The hold
 * is taken in a mutation (`seats:holdInvitationSeat`), which is what keeps two
 * invitations racing for the last seat from both getting it.
 */
const holdInvitationSeat = async (env: AuthEnv, organizationId: string, email: string): Promise<void> => {
    const { adapter } = await getAuth(env).$context;
    const [limit, members] = await Promise.all([
        seatLimit(env, organizationId),
        adapter.count({ model: "member", where: [{ field: "organizationId", value: organizationId }] }),
    ]);
    const root = createShardClient(env.SHARD, { shardKey: "__root__" });

    try {
        const liveAfter = await root.call(internal.seats.holdInvitationSeat, {
            email,
            // The seats mutation takes `null` for an uncapped plan (`v.union(v.number(), v.null())`): a wire value, not a missing one.
            // eslint-disable-next-line unicorn/no-null -- the holdInvitationSeat argument is typed `number | null` on the shard RPC
            limit: Number.isFinite(limit) ? limit : null,
            members,
            organizationId,
        });

        // The count above is read before the serialised mutation, so a member added in between is missed there. Counting
        // again after the hold lands narrows that window; it cannot close it, since a member added after this read
        // is only caught when the invitation is accepted.
        if (liveAfter !== null) {
            const membersNow = await adapter.count({ model: "member", where: [{ field: "organizationId", value: organizationId }] });

            if (membersNow + liveAfter > limit) {
                await root.call(internal.seats.releaseInvitationSeat, { email, organizationId });

                throw new LunoraError("FORBIDDEN", "every seat on this plan is taken or invited — upgrade the plan to invite more");
            }
        }
    } catch (error) {
        // Structural: the shard client rebuilds the refusal from its wire form, not as this module's class.
        if (isLunoraError(error) && error.code === "FORBIDDEN") {
            throw new APIError("FORBIDDEN", { message: error.message });
        }

        throw error;
    }
};

/**
 * The link an invitee follows. It is built from the configured origin, never the request's
 * Host header, because it is a credential-bearing link.
 */
const invitationLink = (env: AuthEnv, invitationId: string): string => {
    if (env.BETTER_AUTH_URL === undefined) {
        throw new Error("auth: BETTER_AUTH_URL is unset, so an invitation link cannot be built.");
    }

    const url = new URL("/accept-invitation", env.BETTER_AUTH_URL);

    url.searchParams.set("id", invitationId);

    return url.toString();
};

/**
 * End a deleted organisation's paid subscriptions. Its admins lose the billing portal with
 * their membership, so nothing in the app can cancel them afterwards. Logged rather than
 * thrown: better-auth has already deleted the organisation, and the log line is what an
 * operator acts on.
 */
const cancelOrganizationSubscriptions = async (env: AuthEnv, organizationId: string): Promise<void> => {
    const root = createShardClient(env.SHARD, { shardKey: "__root__" });

    try {
        // Recorded first, so an attempt that fails stays owed to the hourly sweep.
        await root.call(internal.payment.recordPendingCancel, { referenceId: organizationId });
        await root.call(internal.payment.cancelOrganizationSubscriptions, { referenceId: organizationId });
    } catch (error) {
        // eslint-disable-next-line no-console -- a live subscription with no owner is billing the customer; surface it in Worker logs
        console.error("[payment] could not cancel a deleted organization's subscriptions", { error, organizationId });
    }
};

/**
 * Give back an invitation's seat once it is accepted (the member now counts),
 * rejected or cancelled. Best-effort: better-auth has already committed the
 * change, and a hold that is not released lapses with its invitation.
 */
const releaseInvitationSeat = async (env: AuthEnv, organizationId: string, email: string): Promise<void> => {
    try {
        // The hold is keyed by address, not by invitation: an older invitation to the same address that ends while a
        // newer one is pending must not free the seat that one still holds.
        const { adapter } = await getAuth(env).$context;
        const pending = await adapter.findMany({
            limit: 1,
            model: "invitation",
            where: [
                { field: "organizationId", value: organizationId },
                { field: "email", value: email.trim().toLowerCase() },
                { field: "status", value: "pending" },
            ],
        });

        if (pending.length > 0) {
            return;
        }

        await createShardClient(env.SHARD, { shardKey: "__root__" }).call(internal.seats.releaseInvitationSeat, { email, organizationId });
    } catch (error) {
        // eslint-disable-next-line no-console -- a stuck hold lapses with its invitation; surface it in Worker logs
        console.error("[saas] could not release an invitation's seat", { error, organizationId });
    }
};

/**
 * The better-auth options. Edit freely — add `socialProviders`, `plugins` (from
 * `@lunora/auth/plugins`), or a `session` policy (`sessionPresets` from
 * `@lunora/auth`). The `auth-clerk` / `auth-auth0` registry items scaffold
 * provider snippets you merge into the options here.
 *
 * No `database`: `.auth({ d1, options })` in `lunora/server.ts` supplies it —
 * `lunoraD1Adapter` for requests, raw D1 for the migration sweep — and both are
 * built from THESE options, so whatever plugin you add here gets its tables
 * migrated too.
 *
 * Email/password sign-up enables verification + a forgot-password reset; both
 * deliver through {@link sendAuthEmail} (captured into the studio Mail tab in
 * dev). Edit the subjects/bodies — or swap to a React template via
 * `@lunora/mail`'s `renderEmail` — to taste.
 */
export const authOptions = (env: AuthEnv): LunoraAuthOptions => {
    return {
        // The reset send runs after the response. Handing it to the request's `waitUntil` keeps
        // the Worker from cancelling it when the response returns.
        advanced: {
            backgroundTasks: { handler: (promise) => requestContext.getStore()?.waitUntil?.(promise) },
        },
        baseURL: env.BETTER_AUTH_URL,
        emailAndPassword: {
            enabled: true,
            requireEmailVerification: true,
            // A reset is what a compromised password needs: sessions obtained before it stop working.
            revokeSessionsOnPasswordReset: true,
            sendResetPassword: async ({ url, user }) => {
                await sendAuthEmail(env, { subject: "Reset your password", text: `Reset your password:\n${url}`, to: user.email });
            },
        },
        emailVerification: {
            // Sent when the account is created; without it the first email never goes out.
            sendOnSignUp: true,
            sendVerificationEmail: async ({ url, user }) => {
                await sendAuthEmail(env, { subject: "Verify your email address", text: `Verify your email address:\n${url}`, to: user.email });
            },
        },
        // Publishes which plugins and social providers you enabled at
        // `GET /api/auth/ui-config`, so `lunora add auth-ui`'s screens configure
        // themselves — add a social provider here and its button appears, with
        // no second list to keep in sync client-side. Only facts a sign-in page
        // reveals by existing are exposed; drop the plugin to turn it off.
        plugins: [
            uiConfig(),
            /*
             * The kit's tenancy runs on these two. `organization()` owns the
             * organizations, members and invitations that `saas_organizations`
             * projects, and the `activeOrganizationId` claim every org-scoped
             * function reads comes off the session it manages. `admin()` supplies
             * the platform-wide `user.role` the admin screens check, and the
             * impersonation an admin uses to enter a tenant with that tenant's
             * own authorization applied.
             *
             * Both add fields to the session and user that `createAuth`'s erased
             * `LunoraAuth` return type does not carry — see the narrowing in
             * `resolveIdentity` in `lunora/server.ts`.
             */
            organization({
                // The seat hold an invitation takes (`lunora/seats.ts`) lapses with it, so both come from one constant.
                invitationExpiresIn: INVITATION_EXPIRES_SECONDS,
                membershipLimit: async (_user, record) => seatLimit(env, record.id),
                sendInvitationEmail: async ({ email, id, organization: record }) => {
                    await sendAuthEmail(env, {
                        subject: `You're invited to ${record.name}`,
                        text: `Accept the invitation to ${record.name}:\n${invitationLink(env, id)}`,
                        to: email,
                    });
                },
                // Keep the admin projection in step with the records it mirrors.
                organizationHooks: {
                    beforeCreateInvitation: async ({ invitation, organization: record }) => holdInvitationSeat(env, record.id, invitation.email),
                    afterAcceptInvitation: async ({ invitation, organization: record }) => {
                        await releaseInvitationSeat(env, record.id, invitation.email);
                        await projectOrganization(env, record);
                    },
                    afterCancelInvitation: async ({ invitation, organization: record }) => releaseInvitationSeat(env, record.id, invitation.email),
                    afterRejectInvitation: async ({ invitation, organization: record }) => releaseInvitationSeat(env, record.id, invitation.email),
                    afterAddMember: async ({ organization: record }) => projectOrganization(env, record),
                    afterCreateOrganization: async ({ organization: record }) => projectOrganization(env, record),
                    afterDeleteOrganization: async ({ organization: record }) => {
                        await cancelOrganizationSubscriptions(env, record.id);
                        await projectOrganization(env, record, { status: "deleted" });
                    },
                    afterRemoveMember: async ({ organization: record }) => projectOrganization(env, record),
                    afterUpdateOrganization: async ({ organization: record }) => {
                        if (record) {
                            await projectOrganization(env, record);
                        }
                    },
                },
            }),
            admin(),
            // Second factors: TOTP / email OTP, and WebAuthn passkeys (`localhost` is a valid relying party in dev).
            twoFactor({
                issuer: "Lunora bench",
                otpOptions: {
                    sendOTP: async ({ otp, user }) => {
                        await sendAuthEmail(env, { subject: "Your sign-in code", text: `Your code: ${otp}`, to: user.email });
                    },
                },
            }),
            passkey(),
        ],
        secret: env.BETTER_AUTH_SECRET,
        /*
         * No cookie cache. The tenant claims `resolveIdentity` derives from the
         * `member` row are not part of the session cookie, so a removed or demoted
         * member keeps presenting the same credential. With the cache on, the
         * generated worker memoises the resolved identity per credential for up
         * to 60s, and the old organisation and role would keep passing
         * `authorizeShard` for that long. Off, identity resolves on every request.
         */
        session: { cookieCache: { enabled: false } },
    };
};
