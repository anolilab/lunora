# auth

Cookie-session authentication for Lunora — email/password sign-up and sign-in on top of [`@lunora/auth`](../../packages/auth), a thin wrapper over [better-auth](https://www.better-auth.com). `createAuth(options)` is `betterAuth(options)` with a clearer error when `secret` is missing; every better-auth option (`socialProviders`, `plugins`, `session`, …) passes straight through.

This is the base item. The [`auth-clerk`](../auth-clerk) and [`auth-auth0`](../auth-auth0) items build on it (`requires: ["auth"]`) to wire those identity providers.

## Install

```bash
lunora registry add auth
```

This:

1. Adds `@lunora/auth`, `@lunora/mail`, and `@lunora/server` to your `package.json` (run `pnpm install` afterwards).
2. Copies `lunora/auth/index.ts` — the auth instance (`buildAuth` / `getAuth`) and the `/api/auth/*` request handler (`mountAuth`) — into your project. It's **yours** to edit.
3. Adds a D1 `DB` binding to your `wrangler.jsonc` (better-auth persists users/sessions there — run `wrangler d1 create <name>` and put the id in the binding).
4. Scaffolds `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, and `MAIL_FROM` into your `.dev.vars`.

## Verification & password-reset email

The scaffold wires better-auth's `sendVerificationEmail` and `sendResetPassword` through [`@lunora/mail`](../mail) (`createMailerFromEnv`). In dev these are **captured into the studio's Mail tab** — you can build and test the forgot-password flow with zero email setup. For real delivery in production, run [`lunora add email`](../mail) (adds the `SEND_EMAIL` Cloudflare binding) or set `RESEND_API_KEY`. Until mail is configured (no `MAIL_FROM`), the link is logged to the console so dev flows still work. The mails come from `@lunora/mail`'s `createAuthEmails()` in English and German, in the language of the request's `Accept-Language` (falling back `de-AT` → `de` → English); pass `localizations` to reword them or add a language, or swap in the `auth-emails` item's `createStyledAuthEmails()` for HTML mail — in `lunora/auth/index.ts`.

## Configure env vars

| Var                  | Secret | Notes                                                                                   |
| -------------------- | ------ | --------------------------------------------------------------------------------------- |
| `BETTER_AUTH_SECRET` | yes    | Encryption secret, min 32 chars. Generate with `openssl rand -base64 32`.               |
| `BETTER_AUTH_URL`    | no     | Public base URL, e.g. `http://localhost:8787` in dev, your domain in prod.              |
| `MAIL_FROM`          | no     | Sender for verification / reset mail. Captured in dev; needs a verified domain in prod. |

In dev these live in `.dev.vars`. For production set the secret with Wrangler:

```bash
wrangler secret put BETTER_AUTH_SECRET
```

`buildAuth` also reads a `DB` binding — your D1 database, declared in `wrangler.jsonc`. better-auth persists `user` / `session` / `account` / `verification` rows there.

## Wire it up

Mount the auth routes **first** in your Worker's `fetch`, before your app dispatch:

```ts
// src/server/index.ts
import { mountAuth } from "../../lunora/auth/index.js";

export default {
    async fetch(request: Request, env: Env, ctx: ExecutionContext) {
        const authResponse = await mountAuth(env, request);
        if (authResponse) return authResponse;

        // …your existing Lunora worker dispatch…
    },
};
```

To resolve the signed-in user inside Lunora procedures, pass `resolveIdentity` to `createWorker` and call the auth API there:

```ts
import { getAuth } from "../../lunora/auth/index.js";

createWorker({
    resolveIdentity: async (request) => {
        const session = await getAuth(env).api.getSession({ headers: request.headers });
        return session?.user ? { userId: session.user.id } : null;
    },
    // …
});
```

## Apply the database schema

better-auth needs its tables (`user`, `session`, `account`, `verification`) in your D1 database.

**Dev** — `mountAuth` auto-migrates on the first `/api/auth/*` request **in development only** (`WORKER_ENV=development`), diffing the live schema and applying only the missing DDL (idempotent, single-flight). Non-auth routes never trigger it, and it never runs in production. Nothing else to do in dev.

**Production** — the auto-migrate is disabled, so you pre-apply the schema at deploy time rather than diffing on a request path. Compile the SQL and pipe it to Wrangler. better-auth's migration runner needs the **raw** D1 database (it resolves Kysely itself), so build a raw-D1 auth instance here rather than the adapter-backed runtime one:

```ts
// scripts/auth-migrate.ts
import { compileMigrationsSql, createMigrationAuth } from "@lunora/auth/migrate";

const sql = await compileMigrationsSql(
    createMigrationAuth({
        database: (process.env as never).DB,
        emailAndPassword: { enabled: true },
        secret: process.env.BETTER_AUTH_SECRET,
    }).options,
);
process.stdout.write(sql);
```

```bash
tsx scripts/auth-migrate.ts | wrangler d1 execute <DB_NAME> --remote --file -
```

Production needs no further change — `mountAuth` already skips the migrate outside development.

> Re-run the migration whenever you add a better-auth plugin that contributes new tables (e.g. `organization`, `twoFactor`) — `ensureMigrated` / `compileMigrationsSql` pick the new DDL up automatically.

## Use it from the client

better-auth ships framework clients. For React:

```ts
import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient({ baseURL: import.meta.env.VITE_BETTER_AUTH_URL });

// authClient.signUp.email(...), authClient.signIn.email(...), authClient.useSession(), …
```

## Add OAuth / social providers

`createAuth` forwards `socialProviders` and `plugins` to better-auth. For first-class providers (Google, GitHub, …) add a `socialProviders` block in `buildAuth`. For Clerk / Auth0 (OIDC), add the dedicated registry items:

```bash
lunora registry add auth-clerk
lunora registry add auth-auth0
```

## What you own

Everything under `lunora/auth/` is copied into your repo — change the providers, session policy, plugins, or the handler wiring however you like. `@lunora/auth` provides the wrapper + helpers; this item is the idiomatic Lunora glue around them.
