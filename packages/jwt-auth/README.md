# @lunora/jwt-auth

Bring your own auth to Lunora. Verifies a JWT from an external identity
provider against the provider's JWKS and maps it onto Lunora's identity. The
result feeds `ctx.auth`, RLS, `serverDefault` columns and live subscriptions
through the runtime's `resolveIdentity` hook.

Presets cover Clerk, WorkOS AuthKit, Auth0 and Supabase Auth. `jwtIdentityResolver`
handles any other OIDC/JWT issuer.

```sh
pnpm add @lunora/jwt-auth
```

```ts
import { clerk } from "@lunora/jwt-auth";

import { defineApp } from "./_generated/app";

export default defineApp<Env>()
    .shard((env) => env.SHARD)
    .extend((env) => ({
        resolveIdentity: clerk({ publishableKey: env.CLERK_PUBLISHABLE_KEY, authorizedParties: env.CLERK_AUTHORIZED_PARTIES }),
    }))
    .build();
```

`.extend()` is the escape hatch for any `WorkerOptions` field; with `createWorker`
directly, pass the same value as `resolveIdentity`.

```ts
import { jwtIdentityResolver } from "@lunora/jwt-auth";

// Any OIDC issuer: the JWKS is discovered from <issuer>/.well-known/openid-configuration.
const resolveIdentity = jwtIdentityResolver({ issuer: "https://auth.example.com/", audience: "https://api.example.com" });
```

Defaults fail closed:

- A missing, invalid or foreign token resolves anonymous.
- `jwtIdentityResolver` refuses to start without an `audience`; pass
  `audience: false` only for a provider that issues no `aud`.
- A Supabase anonymous sign-in (`is_anonymous: true`) resolves anonymous
  unless you pass `allowAnonymousUsers: true`.
- An Auth0 machine-to-machine or agent token resolves anonymous unless you
  pass `allowClientCredentials: true`.
- A WorkOS token that is not a user access token (an agent or widget token)
  resolves anonymous.
- Clerk v2 organization permissions are decoded from their `fea`/`o.fpm`
  bitmasks. A malformed encoding forwards no permissions.
- Organization roles never become the app-wide `roles` or `role` claims; they
  arrive as `orgRole` / `orgRoles`, so check them with `orgId`.

See the [package docs](./docs/index.mdx) and the
[external auth guide](https://lunora.sh/docs/concepts/external-auth) for client
token wiring, WebSockets and RLS.

## License

Apache-2.0
