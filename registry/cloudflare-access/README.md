# cloudflare-access

Cloudflare Zero Trust identity for Lunora — feeds the Cloudflare Access identity into `ctx.auth` via a `resolveIdentity` adapter, in either of the two shapes Access comes in: a policy attached to the **Worker** (identity arrives on the execution context, nothing to verify) or a hostname-scoped Access **application** (the `Cf-Access-Jwt-Assertion` header is verified against your team's JWKS). Ships with an admin gate for the Studio.

Built on [`@lunora/cloudflare-access`](../../packages/cloudflare-access) — the Cloudflare Access JWT verification and identity resolution library.

## Install

```bash
lunora registry add cloudflare-access
```

This:

1. Adds `@lunora/cloudflare-access` and `@lunora/server` to your `package.json` (run `pnpm install` afterwards).
2. Copies `lunora/access/index.ts` (the `resolveIdentity` resolver) into your project — this is **yours** to edit.
3. Scaffolds `CF_ACCESS_TEAM_DOMAIN` into `.dev.vars`. Both env vars belong to the **hostname-scoped** form only — the worker-policy form the file ships with reads neither, so leave them unset (or delete them) if that is the form you keep.

Then regenerate types — and, if you keep the hostname-scoped form, set its secret:

```bash
echo "CF_ACCESS_AUD=your-aud-tag" | wrangler secret put CF_ACCESS_AUD
lunora codegen
```

## How it works

`lunora/access/index.ts` exports a `resolveIdentity` function built with `createAccessResolver` from `@lunora/cloudflare-access`. The file ships **both** forms — pick the one that matches your Access setup and delete the other.

**Access policy attached to the Worker** (the form the file is shipped in — it covers the Worker's custom domains, routes, `workers.dev` and preview URLs at once). The identity arrives on the execution context, so there is nothing to configure and no JWT to verify:

```ts
export const resolveIdentity = createAccessResolver();
```

**Hostname-scoped Access application.** Pass `teamDomain` + `aud` and the resolver verifies the `Cf-Access-Jwt-Assertion` header against your team's JWKS. Both are required — `createAccessResolver()` with no options does **not** read the header, so leaving this form commented out while setting the env vars authenticates nobody:

```ts
import { env } from "cloudflare:workers";

export const resolveIdentity = createAccessResolver({
    teamDomain: env.CF_ACCESS_TEAM_DOMAIN as string,
    aud: env.CF_ACCESS_AUD as string,
});
```

- **`teamDomain`** — your Cloudflare Access team domain, e.g. `"acme"` (which resolves to `acme.cloudflareaccess.com`). This is used to fetch the JWKS public key for JWT verification.
- **`aud`** — the Access Application AUD (audience) tag from the Zero Trust dashboard. This must match the `aud` claim in the JWT.
  There is no `isAdmin` option here: `createAccessResolver` resolves identity, it does not authorize the admin plane. That is a separate gate — see [Admin gate](#admin-gate) below.

Wire it into your Worker entry:

```ts
import { createWorker } from "lunorash/runtime";
import { resolveIdentity } from "./lunora/access/index.js";

export default createWorker({
    resolveIdentity,
    // ...
});
```

### Signed-in visitors in the browser

With the builder, `.access()` answers the browser's `get-session` probe, so `useAuth()` sees the visitor. A hand-wired `createWorker` needs the wrapper in the [package docs](../../packages/cloudflare-access/docs/index.mdx#the-browsers-signed-in-user).

### One identity system per host

Use one identity system for each host. A public host runs `.auth()` alone, and a staff host runs `.access()` alone behind a hostname-scoped Access application. Deploy them as separate Workers. The [package docs](../../packages/cloudflare-access/docs/index.mdx#one-identity-system-per-host) show both builders and the consequences.

### Visitors table

`accessVisitors` from `@lunora/cloudflare-access/visitors` defines an `access_users` table, one row per visitor. Wire it into your schema with `.extend`:

```ts
// lunora/schema.ts
import accessVisitors from "@lunora/cloudflare-access/visitors";

export default defineSchema({
    // ...your tables
}).extend(accessVisitors.extension);
```

Run `lunora codegen` again after adding the extension, so the generated schema includes `access_users`.

`lunora/access/users.ts` adds `ensureUser`, a mutation that records the signed-in visitor. Call it from the page once the visitor is signed in. It takes no arguments and reads the caller from `ctx.auth`, so a client cannot record someone else. `ensureUser` attaches row-level policies from `lunora/access/policies.ts`, so a visitor only writes their own row on a `.rls("required")` schema. A visitor who never loads the page gets no row.

### Linking to password and social accounts

By default an Access visitor and a Better Auth account with the same email are two identities. To make them one, pass `linkUserId`. It receives the email Access verified and returns the account's id, or `undefined` to keep the Access id. Close over `env` from the builder's selector:

```ts
import { defineApp } from "./_generated/app";

export default defineApp<Env>()
    .shard((env) => env.SHARD)
    .access((env) => ({
        teamDomain: env.CF_ACCESS_TEAM_DOMAIN,
        aud: env.CF_ACCESS_AUD,
        linkUserId: async (email) => {
            // Only accounts that proved the address. Adjust the table and column names to your auth store.
            const row = await env.DB.prepare('select id from "user" where lower(email) = ? and "emailVerified" = 1')
                .bind(email.toLowerCase())
                .first<{ id: string }>();

            return row?.id;
        },
    }))
    .build();
```

The lookup runs on every resolution, so the builder memoises the resolver per request. Wrap it the same way if you call `createAccessResolver` directly.

Linking never signs anyone in and never changes or deletes an account. It only decides which `ctx.auth.userId` the Access visitor gets. A password account whose email is unverified is not linked.

### The JWT verification flow

This is what the **hostname-scoped** form does; the worker-policy form skips all of it and reads the identity off the execution context.

1. Every request to your Worker includes a `Cf-Access-Jwt-Assertion` header (set by Cloudflare Access).
2. On each request, the resolver:
    - Fetches your team's JWKS from `https://<teamDomain>.cloudflareaccess.com/cdn-cgi/access/certs`.
    - Verifies the JWT signature, expiry, and `aud` claim.
    - Returns the verified identity (`{ userId, email, name, groups, ... }`).
3. Lunora feeds this into `ctx.auth` — available in every query, mutation, and action.

### Admin gate

Gating the Studio is a **separate, opt-in** wiring — this item does not scaffold it, so out of the box the admin bearer (`LUNORA_ADMIN_TOKEN`) remains the only way in. Build the gate with `accessAdminGate` from the `/admin` subpath and pass it as the worker's `adminGate`:

```ts
import { accessAdminGate } from "@lunora/cloudflare-access/admin";

export default createWorker({
    resolveIdentity,
    adminGate: accessAdminGate({
        teamDomain: env.CF_ACCESS_TEAM_DOMAIN as string,
        aud: env.CF_ACCESS_ADMIN_AUD as string, // a dedicated Access app over /_lunora/admin
        isAdmin: (claims) => claims.groups?.includes("lunora-admins") ?? false,
    }),
    // ...
});
```

`isAdmin` is required — it is the entire boundary, so there is no implicit grant, and omitting it throws at wiring time. A member of the `lunora-admins` Access group can then reach the Studio's admin **HTTP** routes (`/_lunora/admin/*`, `/_lunora/migrate`) without the shared bearer. The Studio's live WebSocket views still need `LUNORA_ADMIN_TOKEN` configured: the gate does not cover `/_lunora/ws`, and the short-lived WS sub-token is signed with the admin token, so minting refuses without one.

## Environment variables

| Variable                | Secret | Description                                                   |
| ----------------------- | ------ | ------------------------------------------------------------- |
| `CF_ACCESS_TEAM_DOMAIN` | No     | Your Cloudflare Access team domain (e.g. `acme`).             |
| `CF_ACCESS_AUD`         | Yes    | The Access application AUD tag from the Zero Trust dashboard. |

`CF_ACCESS_TEAM_DOMAIN` is safe to put in `.dev.vars`. `CF_ACCESS_AUD` is sensitive (it's a proof of your application's identity) — set it via `wrangler secret put CF_ACCESS_AUD`.

## What you own

`lunora/access/index.ts` is copied into your repo — change the team domain, aud, admin logic, or add custom claim processing however you like. `@lunora/cloudflare-access` provides the JWT verification machinery; this component is the idiomatic Lunora glue that integrates it with `ctx.auth`.
