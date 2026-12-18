<!-- START_PACKAGE_OG_IMAGE_PLACEHOLDER -->

<a href="https://www.anolilab.com/open-source" align="center">

  <img src="__assets__/package-og.svg" alt="auth" />

</a>

<h3 align="center">Auth for Lunora — a thin better-auth wrapper: email/password, OAuth, plugins, D1-backed</h3>

<!-- END_PACKAGE_OG_IMAGE_PLACEHOLDER -->

<br />

<div align="center">

[![typescript-image][typescript-badge]][typescript-url]
[![Apache-2.0 licence][license-badge]][license]
[![npm version][npm-version-badge]][npm-version]
[![npm downloads][npm-downloads-badge]][npm-downloads]
[![PRs Welcome][prs-welcome-badge]][prs-welcome]

</div>

---

<div align="center">
    <p>
        <sup>
            Daniel Bannert's open source work is supported by the community on <a href="https://github.com/sponsors/prisis">GitHub Sponsors</a>
        </sup>
    </p>
</div>

---

Authentication for Lunora, built as a thin wrapper around [better-auth](https://better-auth.com). `createAuth` is `betterAuth` with a few Cloudflare-friendly defaults; the package backs the user/session store on D1, re-exports the better-auth plugins under `@lunora/auth/plugins`, and adds a `ctx.authApi` middleware plus standalone Turnstile helpers. It runs on your own Cloudflare account — there is no external auth service.

Part of the [Lunora](https://github.com/anolilab/lunora) framework — a type-safe, real-time backend on Cloudflare Workers + Durable Objects with a Vite-first DX.

## Install

```sh
npm install @lunora/auth better-auth @better-auth/core
```

```sh
yarn add @lunora/auth better-auth @better-auth/core
```

```sh
pnpm add @lunora/auth better-auth @better-auth/core
```

`better-auth` and `@better-auth/core` are peer dependencies (`>=1.7.16 <2.0.0-0`): your app picks the version, and the floor is the 1.7.16 security release. The `@better-auth/*` plugin packages are optional peers too, so install only the ones whose subpath you import, **at the same version as `better-auth`**. Mixing versions fails at import, for example `No matching export in "@better-auth/core" for import "redactSecondaryStorageErrors"` when a newer plugin sits beside an older core.

| Import                                                                | Also install                                       |
| --------------------------------------------------------------------- | -------------------------------------------------- |
| `@lunora/auth`, `@lunora/auth/plugins`, `@lunora/auth/plugins/client` | nothing                                            |
| `@lunora/auth/plugins/api-key` and `.../client`                       | `@better-auth/api-key`                             |
| `@lunora/auth/plugins/cimd`, `@lunora/auth/cimd/node`                 | `@better-auth/cimd`, `@better-auth/oauth-provider` |
| `@lunora/auth/plugins/mcp`                                            | `@better-auth/mcp`, `@better-auth/oauth-provider`  |
| `@lunora/auth/plugins/oauth-provider` and `.../client`                | `@better-auth/oauth-provider`                      |
| `@lunora/auth/plugins/passkey` and `.../client`                       | `@better-auth/passkey`                             |
| `@lunora/auth/plugins/scim`                                           | `@better-auth/scim`                                |
| `@lunora/auth/plugins/enterprise` and `.../client`                    | `@better-auth/sso`                                 |

Install each at your `better-auth` version, for example
`pnpm add @better-auth/passkey@<your better-auth version>`: a plugin built for a newer
core fails to link against an older one.

## Usage

```ts
import { createAuth, handleAuthRequest, lunoraD1Adapter } from "@lunora/auth";
import { createMigrationAuth, ensureMigrated } from "@lunora/auth/migrate";

const options = { secret: env.AUTH_SECRET, emailAndPassword: { enabled: true } };

// Prefer lunoraD1Adapter over passing raw env.DB — the raw binding makes
// better-auth resolve its Kysely adapter via a dynamic import that hangs
// under @cloudflare/vite-plugin's dev runner.
const auth = createAuth({ ...options, database: lunoraD1Adapter(env.DB) });

// A SECOND instance, over the RAW binding, only for migrating: better-auth
// migrates through its Kysely adapter alone and throws on lunoraD1Adapter. Build
// it once and keep it — `ensureMigrated` remembers a finished run per options
// object, so a `createAuth({...})` built inside `fetch` is a fresh key every
// request and the schema check re-runs on each one.
const migrationAuth = createMigrationAuth({ ...options, database: env.DB });

// In your Worker's fetch handler, route /api/auth/* to better-auth and fall
// through to the Lunora worker for everything else:
export default {
    async fetch(request, env, ctx) {
        await ensureMigrated(migrationAuth); // idempotent schema sync; dev/small deploys

        const authResponse = await handleAuthRequest(auth, request);
        if (authResponse) return authResponse;

        // … hand off to your Lunora worker
    },
};
```

`defineApp().auth({ options })` picks the path for you (`d1` can be left out when `.global({ d1 })` is declared, and an explicit `d1` must resolve to the same database object as `.global()` for the schema to own the auth tables): when the schema declares every table and column the resolved options need as a D1 `.global()` table it provisions them, runs the data steps and builds the instance (no better-auth migrator, `backfills: { canonicalEmail, invitationEmail }` skips a backfill you run yourself); when it declares none it runs the migrator; when it declares some it runs the migrator and logs the missing tables. `options` may return a promise, and `await app.getAuth(env)` returns the instance the builder built. The calls below are for an app that mounts auth by hand. Such an app also passes `authAdmin: createAuthAdmin(auth)`, `authAuditReader: createAuthAuditReader(d1Executor(env.DB))` and `authAuditWriter: createAuthAuditWriter(d1Executor(env.DB), auth)` to `createWorker`; without them `/_lunora/admin/auth/*`, `ensureAuthUser` and `lunora auth seed` answer `AUTH_NOT_CONFIGURED` (`.auth()` wires them for you).

If the auth tables are declared in your Lunora schema instead (`authTables(resolveAuthOptions(options))` as `.global()` tables), better-auth's migrator does not apply. Call `createSchemaOwnedAuth(env.DB, options, { provision, schema })` once per isolate (remember only the finished instance at module scope: `owned ??= await createSchemaOwnedAuth(…)`; do not hold the in-flight promise there, because a request cancelled mid cold start would leave it unsettled and fail every later request in the isolate), with `provision: (exec) => runD1GlobalTableMigrationsOnce(env.DB, exec, schema)` (from `@lunora/d1`, scoped to the binding so it runs once per isolate) and `backfills: { canonicalEmail: true, invitationEmail: true }` (each defaults to `true`; `false` skips one). It checks that the schema declares every table and column the resolved options need, then provisions the tables, runs the data steps `ensureMigrated` would have run (the `account.issuer` cleanup, the canonical-email backfills, the ISO-date conversion) and returns the instance over `lunoraD1Adapter`. It returns `null` when the schema does not declare them all (it logs what is missing), and you fall back to better-auth's migrator: build the request instance over `lunoraD1Adapter(env.DB)` and `await ensureMigrated(createMigrationAuth({ ...options, database: env.DB }), { backfills, schema })`. `backfills` skips those backfills for an app that runs its own; `prepareAuthData(d1Executor(env.DB), options, { provision, schema, canonicalEmailBackfill, invitationEmailBackfill })` (with the same `provision`) runs the data steps alone. `authBackfillStatus(d1Executor(env.DB), options)` reports the canonical-email backfill's state: unfilled rows, the ones another account blocks (`{ id, heldBy }`), and whether a pass is part-way.

The runtime resolves the inbound session and stamps `ctx.auth` on every `query` / `mutation` / `action`: `ctx.auth.userId` is the signed-in user's id (or `null` when anonymous), and `ctx.auth.getIdentity()` resolves the claims: `email`, `name`, `role`, `expiresAtMs`, and, with the `organization()` plugin, `orgId` / `teamId` for the session's active organization and team.

### Plugins & CAPTCHA

better-auth's plugin factories are re-exported from `@lunora/auth/plugins` (so you don't need better-auth's deep import paths): `admin`, `anonymous`, `bearer`, `captcha`, `createAccessControl`, `createInsufficientScopeError`, `customSession`, `deviceAuthorization`, `emailOTP`, `genericOAuth`, `haveIBeenPwned`, `jwt`, `lastLoginMethod`, `magicLink`, `multiSession`, `oAuthProxy`, `oneTap`, `oneTimeToken`, `organization`, `phoneNumber`, `siwe`, `twoFactor`, and `username`, next to Lunora's own `inviteOnly`, `defaultActiveOrganization` and `uiConfig`. The plugins that come from their own `@better-auth/*` package have a subpath each (see the install table): `apiKey`, `cimd`, `mcp` (with `createMcpProtectedRequestHandler` and `requireMcpAuth`), `oauthProvider` (with `oauthDeviceAuthorization`), `passkey` and `scim`. Enterprise SSO ships separately as `sso` from `@lunora/auth/plugins/enterprise` (an optional peer — see the docs).

For Cloudflare Turnstile on the **auth flow**, use the `captcha` plugin (`captcha({ provider: "cloudflare-turnstile", secretKey: env.TURNSTILE_SECRET_KEY })`); it reads the token from the `x-captcha-response` header. For **non-auth** procedures, the package root also exports standalone helpers — `verifyTurnstile` (pure `siteverify`) and `verifyTurnstileMiddleware` (a `.use()` middleware that takes the token from the function args).

### Disposable / free-email gating

Reject throwaway/disposable signups (and branch on free-vs-business email) by reusing the visulima email lists — pure-data and **edge-safe on the default path** (no DNS). Wire it into better-auth with `withEmailGate` (or `emailGateDatabaseHooks`). The gate runs on sign-up and on address changes (`/change-email`, the email-OTP change, admin updates); `onClassify` fires only at sign-up:

```ts
import { createAuth, withEmailGate, lunoraD1Adapter } from "@lunora/auth";

const auth = createAuth(
    withEmailGate(
        { secret: env.AUTH_SECRET, database: lunoraD1Adapter(env.DB), emailAndPassword: { enabled: true } },
        {
            blockDisposable: true, // default — reject disposable domains with `EMAIL_DOMAIN_BLOCKED`
            allowDomains: ["your-company.com"], // never blocked; always classified `business`
            denyDomains: [], // extra domains to treat as disposable
            // mx: true,       // OPT-IN deliverability check — needs DNS (node:dns), so keep it OFF on the edge path
            onClassify: (c, user) => console.log(`signup ${user.email as string}: ${c.emailClass}`),
        },
    ),
);
```

A blocked signup fails with the coded error `EMAIL_DOMAIN_BLOCKED` (HTTP 400); a business/free email passes and its `emailClass` (`disposable | free | business`) is surfaced via `onClassify`. Everything is config-gated and defaults sensibly.

- **Programmatic / non-auth use:** `classifyEmail(email, config)` (sync, pure-data) and `assertEmailAllowed(email, config)` (async; throws the coded error) come from `@lunora/auth/email-guard`, plus `emailGateMiddleware({ email: (ctx) => ctx.args.email })` for a `.use()` gate on your own signup mutations.
- **Edge-safety:** on workerd, `await loadEmailDomainLists()` once at worker init (the gate helpers do this for you). The optional `mx: true` deliverability check is loaded via a dynamic import so `node:dns` never enters the default bundle — enable it only with `nodejs_compat` (or a DNS-over-HTTPS shim).

### Invite-only sign-up

Close self-serve registration: `inviteOnly()` creates an account only for an address an administrator invited. It hooks `user.create.before`, so it gates every path that mints a user — password sign-up, an OAuth callback creating a new account, magic link, `admin.createUser`, and Lunora's own `AuthAdmin.createUser` — and declares the `signUpInvitation` table it reads, so migrations pick it up on their own.

```ts
import { createAuth, createSignUpInvitation } from "@lunora/auth";
import { inviteOnly } from "@lunora/auth/plugins";

const auth = createAuth({
    secret: env.AUTH_SECRET,
    database: lunoraD1Adapter(env.DB),
    emailAndPassword: { enabled: true, requireEmailVerification: true },
    plugins: [inviteOnly()],
});

// …from your own admin-authorized code:
const invite = await createSignUpInvitation(auth, { email: "ada@example.com" });
const link = `https://app.example/sign-up?email=${encodeURIComponent(invite.email)}&invite=${invite.token}`;
```

An uninvited signup fails with the coded error `SIGN_UP_INVITE_REQUIRED` (HTTP **400** — a 403 from a create hook is swallowed by better-auth's sign-up route and answered with a fabricated success). Leave `emailAndPassword.disableSignUp` **off** — the invitee still uses the ordinary sign-up form, which `@lunora/auth-ui` prefills from `?email=`. `listSignUpInvitations` and `revokeSignUpInvitation` complete the set; all three are trusted server-side calls with no authorization of their own, so gate them like any other admin action.

- **An invitation carries a secret token** — 256 CSPRNG bits, returned in the clear exactly once and stored only as a SHA-256. It is checked on `/sign-up/email` and nowhere else. Other account-minting paths admit an invitation only when the new account's email is verified: magic link and email OTP are, and an OAuth or SSO account is only when its provider reports the address verified (SSO reports unverified unless `trustEmailVerified` is set, and SCIM provisioning cannot take an invitation). See [`docs/plugins.mdx`](docs/plugins.mdx). So there are two layers: the database gate requires an unspent invitation whatever created the row, and the route hook additionally requires the token. Missing token, wrong token, expired invitation and never-invited address all answer with one message, so the form is not a directory oracle.
- **The link is a bearer credential.** Whoever holds it takes the seat — send it to the invitee, not a shared inbox, and reissue rather than resend if unsure. `requireEmailVerification` still matters: the user row is written before the verification mail goes out, so verification is what keeps a spent invitation from becoming a usable session. The plugin warns on startup when password sign-up runs without it.
- **Plugins that synthesize an address are refused, not admitted.** `anonymous` (`temp-<id>@…`), `siwe` (`<wallet>@<domain>`), and `phoneNumber`'s sign-up-on-verification all create users with a generated email that matches no invitation, so those flows are rejected — but only once a user exists. Under `allowFirstUser: true` the bootstrap runs before the address is compared, so the first anonymous session or wallet sign-in is what claims it. Don't combine them with this.
- **Nobody signs up before the first invitation exists, including you.** Seed it with `createSignUpInvitation` at worker init or from a one-off internal mutation. `inviteOnly({ allowFirstUser: true })` instead admits the first account uninvited — convenient, but the "is the user table empty" check is racy and open to whoever finds the URL first.
- **Seeding accounts under `inviteOnly()`:** `AuthAdmin.ensureUser` (and `lunora auth seed <file>`) mints the invitation for a missing user itself, so a test account needs no hand-written find-then-create. It never re-invites an existing user.
- **The studio's Users page grows a Sign-up invitations section** when the plugin is installed — invite, see pending/accepted/expired, revoke. The same three ops are on `AuthAdmin` and the client (`listAuthSignUpInvitations`, `createAuthSignUpInvitation`, `revokeAuthSignUpInvitation`), with `useSignUpInvitations()` in `@lunora/react`. Nothing prunes the table; `pruneSignUpInvitations(auth)` deletes the invitations that expired unused and returns the count.
- **Revocation is not retroactive, and not atomic against a sign-up in flight.** better-auth does not wrap the `before` hook and the user insert in one transaction, and the adapter contract offers no conditional consume, so a revoke landing between the two lets that one account through. `AuthAdmin.removeUser` is how you undo one that already happened.

### Start sessions in an organization

`defaultActiveOrganization()` fills a new session's `activeOrganizationId`, which better-auth's organization plugin otherwise leaves empty until the user picks one, so an app whose functions read the tenant from that claim opens on an organization after every sign-in. It needs `organization()` in the same options and refuses to start without it.

```ts
import { defaultActiveOrganization, organization } from "@lunora/auth/plugins";

const auth = createAuth({
    // …
    plugins: [organization(), defaultActiveOrganization()],
});
```

The choice, among organizations the user still belongs to: the only one; else that of the session the request comes from (a password change that revokes the others); else that of their most recently active other session; else the last organization they used, remembered in a nullable `user.lastActiveOrganizationId` column the plugin adds (so it survives a sign-out on every device; apply your next migration to get the column); else the first they joined. A session created with an organization already set (an invitation, an admin) keeps it, and a user with no membership starts with none.

### Security / audit trail

Record authentication & security events (sign-in, sign-up, password change, MFA enable/disable, token refresh, session revoke, …) to a durable, queryable audit trail. Install the better-auth `hooks.after` recorder `authAuditHook` with its `hooks.before` companion `authAuditBeforeHook` (or compose both onto existing hooks via `withAuthAudit`), backed by the same D1 database as the auth tables:

```ts
import { authAuditBeforeHook, authAuditHook, createAuth, d1Executor, lunoraD1Adapter, readAuthAuditLog } from "@lunora/auth";

const executor = d1Executor(env.DB);

const auth = createAuth({
    secret: env.AUTH_SECRET,
    database: lunoraD1Adapter(env.DB),
    hooks: {
        // reads the owner of a session an admin revokes, which the revoke itself deletes
        before: authAuditBeforeHook(),
        after: authAuditHook({
            executor,
            // retention is CONFIGURABLE and NOT capped — omit it for an unbounded, compliance-grade trail
            retention: 100_000,
            // optional export tap for SIEM forwarding (receives each redacted entry)
            onRecord: (entry) => forwardToSiem(entry),
        }),
    },
});

// Query the trail (RLS/admin-gate this in your own read):
const recent = await readAuthAuditLog(executor, { event: "sign-in", limit: 100 });
```

Already have your own `hooks.after`? Wrap the options with `withAuthAudit(options, { executor, retention, onRecord })` instead of setting the audit hook by hand: it runs your hook, then records the row, and keeps the audit settings visible to admin-plane rows. If you wrap the hook by hand instead, pass your wrapper to `registerAuthAuditHook(wrapper, config)` so admin-plane rows get the same settings from their first write.

The built-in hook records only the request path in `detail`; it is free-form for entries you append yourself. Either way the payload is scrubbed with `@visulima/redact` before it is persisted, so a token/password that leaks into one never reaches the durable table. Retention defaults to unbounded (set `retention` to bound it). The store lives in the reserved `__lunora_auth_audit__` table (auto-hidden from the data browser).

> This README covers the basics. For the full API, options, and guides, see the **[documentation](https://lunora.sh/docs/packages/auth)**.

## Related

- [`@lunora/server`](https://www.npmjs.com/package/@lunora/server) — define the queries and mutations that read `ctx.auth`.
- [`@lunora/studio`](https://www.npmjs.com/package/@lunora/studio) — admin user dashboard, wired with `createAuthAdmin(auth)`.
- [`@lunora/mail`](https://www.npmjs.com/package/@lunora/mail) — send better-auth's verification / reset / magic-link emails.

## Supported Node.js Versions

Libraries in this ecosystem make the best effort to track [Node.js' release schedule](https://github.com/nodejs/release#release-schedule).
Here's [a post on why we think this is important](https://medium.com/the-node-js-collection/maintainers-should-consider-following-node-js-release-schedule-ab08ed4de71a).

## Contributing

If you would like to help take a look at the [list of issues](https://github.com/anolilab/lunora/issues) and check our [Contributing](https://github.com/anolilab/lunora/blob/alpha/.github/CONTRIBUTING.md) guidelines.

> **Note:** please note that this project is released with a Contributor Code of Conduct. By participating in this project you agree to abide by its terms.

## Credits

- [Daniel Bannert](https://github.com/prisis)
- [All Contributors](https://github.com/anolilab/lunora/graphs/contributors)

## Made with ❤️ at Anolilab

This is an open source project and will always remain free to use. If you think it's cool, please star it 🌟. [Anolilab](https://www.anolilab.com/open-source) is a Development and AI Studio. Contact us at [hello@anolilab.com](mailto:hello@anolilab.com) if you need any help with these technologies or just want to say hi!

## License

The Lunora auth package is open-sourced software licensed under the [Apache-2.0][license].

<!-- badges -->

[license-badge]: https://img.shields.io/badge/license-Apache--2.0-blue.svg?style=for-the-badge
[license]: https://github.com/anolilab/lunora/blob/alpha/LICENSE.md
[npm-version-badge]: https://img.shields.io/npm/v/@lunora/auth?style=for-the-badge
[npm-version]: https://www.npmjs.com/package/@lunora/auth
[npm-downloads-badge]: https://img.shields.io/npm/dm/@lunora/auth?style=for-the-badge
[npm-downloads]: https://www.npmjs.com/package/@lunora/auth
[prs-welcome-badge]: https://img.shields.io/badge/PRs-welcome-brightgreen.svg?style=for-the-badge
[prs-welcome]: https://github.com/anolilab/lunora/blob/alpha/.github/CONTRIBUTING.md
[typescript-badge]: https://img.shields.io/badge/Typescript-294E80.svg?style=for-the-badge&logo=typescript
[typescript-url]: https://www.typescriptlang.org/
