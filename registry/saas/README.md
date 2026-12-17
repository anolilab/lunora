# SaaS kit — tenancy, activity, admin projection

The framework-independent backend of the Lunora SaaS kit. It is the half of the
kit that does not care what renders it: `lunora/` is identical across every
template, so this one item serves the React, Vue, Svelte, Solid, Angular and
React Native shells alike.

```bash
lunora registry add saas
```

## What it installs

| File                    | What it is                                                                    |
| ----------------------- | ----------------------------------------------------------------------------- |
| `lunora/identity.ts`    | The `defineIdentity` claim contract — `userId`, `activeOrganizationId`, roles |
| `lunora/saas/schema.ts` | The schema extension — `saas_projects`, `saas_activity`, `saas_organizations` |
| `lunora/saas/index.ts`  | The dashboard and admin functions                                             |

Every file is yours to edit; upgrades are three-way merged.

## A tenant is a shard

`projects` and `activity` are `.shardBy("organizationId")`, so one organisation's
data lives in one Durable Object. Isolation, per-tenant OCC and per-tenant
reactive fan-out follow from that rather than from discipline — there is no
`WHERE organizationId = ?` to forget, because the shard key _is_ the tenant.

The cost is explicit: a query runs inside one shard, so nothing can list across
organisations. That is what `saas_organizations` is for — a `.global()` (D1)
projection serving the two reads a shard cannot:

1. the admin's cross-organisation lists, which would otherwise fan out over every
   shard on every page view;
2. resolving an organisation _before_ you know its shard — slug lookups, the org
   switcher, seat counts on a billing page.

It is a projection, never a source of truth. Users, organisations, members and
invitations live in better-auth's D1 tables, which are not Lunora tables and
cannot be read through `ctx.db`. `internal.saas.syncOrganization` keeps the two
in step; when they disagree, better-auth wins.

A `.global()` table needs a writer, and nothing infers one — chain it onto
`defineApp()` beside `.shard(...)`:

```ts
const app = defineApp<Env>()
    .shard((env) => env.SHARD)
    .global({ d1: (env) => env.DB })
    // …
    .build();
```

`DB` is the binding the `auth` item this one requires already declares. Without
the chain the shard has no global backend, so every admin list and every slug
lookup throws `INTERNAL` ("requires a globalDb writer") at runtime — after
compiling cleanly.

## The tenant comes from the identity, never from an argument

No function here takes an `organizationId`. They read the
`activeOrganizationId` claim through `ctx.auth.getIdentity()`; it is declared in
`lunora/identity.ts` and validated at the runtime trust boundary before it
becomes `ctx.auth`. A client-supplied tenant id is a tenant-escape bug with a
type annotation on it.

The client still names the shard — that is how a request reaches a Durable
Object — so org-scoped calls pass `{ shardKey: organizationId }`, read from
`saas.me` (which runs on the root shard). Your Worker's `authorizeShard` is what
makes that safe: it admits a caller to their active organisation's shard and the
root, nothing else. Leave the `shardKey` off and every tenant lands in `__root__`
together.

That is also why the contract sets `onInvalid: "reject"`: a malformed claim set
fails closed with a 401 instead of silently downgrading to anonymous, which in a
multi-tenant app would turn "your credential is broken" into "you have no
organisation" — a bug that reads as data loss.

## Row-level security

Every procedure carries `.use(rls(...))`, so the item works on a `.rls("required")` schema (the
mode `lunora init --here` scaffolds) as well as without one. `saasPolicies` in
`lunora/saas/index.ts` scopes the per-tenant tables to the caller's `activeOrganizationId` claim
(owners and admins write projects; activity is recorded under the caller's own id) and lets a
platform admin read the whole `saas_organizations` projection while a member reads only their own
organisation's row. The internal `syncOrganization` / `syncOrganizationPlan` get a separate grant
on the projection, because the auth hooks and the billing webhook call them for no user. The
rate-limited mutations stack `rls(ratelimitPolicies)` from the `ratelimit` item ahead of the
limiter. Change a rule in the policies and in the handler check beside it together.

## Wiring

1. **Re-export the functions** from your `lunora/` entry so codegen emits
   `api.saas.*`.
2. **Resolve the identity** in your Worker — on a `defineApp()` worker, in
   `.extend((env) => ({ resolveIdentity }))` after `.auth(...)`. The snippet is
   in `lunora/identity.ts`; without it, every org-scoped function fails closed
   with `UNPROCESSABLE`.
3. **Gate the shards** with `authorizeShard`: a caller may enter
   `identity.activeOrganizationId`'s shard and `__root__`, nothing else.
4. **Enable better-auth's `organization()` and `admin()` plugins** in
   `lunora/auth/index.ts` — they own the records this item projects — in the
   options both the request and the migration instance are built from. Add
   `defaultActiveOrganization()` from `@lunora/auth/plugins` beside them: a new
   session otherwise starts with no active organization, so a returning member
   signs in to an empty dashboard.
5. **Call `internal.saas.syncOrganization`** from the organization plugin's
   `organizationHooks` (create, update, delete, member added/removed) so the
   admin projection stays current. From Worker code, that is
   `createShardClient(env.SHARD).call(internal.saas.syncOrganization, …)`.

## Functions

| Function                         | Kind               | Scope                                                  |
| -------------------------------- | ------------------ | ------------------------------------------------------ |
| `saas.me`                        | `query` (live)     | The caller's user id, active organisation, role, seats |
| `saas.overview`                  | `query` (live)     | The tenant's projects + activity tail                  |
| `saas.createProject`             | `mutation`         | Writer roles (`admin`, `owner`)                        |
| `saas.archiveProject`            | `mutation`         | Writer roles                                           |
| `saas.listOrganizations`         | `query` (live)     | Platform admins — one page of the projection           |
| `saas.organizationTotals`        | `query` (live)     | Platform admins — count and seats of the same filter   |
| `internal.saas.syncOrganization` | `internalMutation` | Server only                                            |

Run `saas.me` on the root shard and everything else in the table with
`{ shardKey: organizationId }` — except the three admin reads, which read the
`.global()` projection and work from either.

`listOrganizations` is paged for `usePaginatedQuery` (`paginationOpts`, at most
100 rows a page), newest first, and takes the admin table's `search` (at most
100 characters) and `plan`. They run in D1: the search is a substring match on
the name or slug that folds ASCII case only, and deleted organisations never
appear. `organizationTotals` takes the same filter, so the header counts the
whole filtered set rather than the pages loaded; without a search it reads the
`countByStatusPlan` / `seatsByStatusPlan` aggregate indexes instead of the rows.
`syncOrganizationPlan` records an organisation's plan when billing changes it
(the saas template calls it from its payment webhook), which the plan filter and
column read.

Every query is a subscription: create a project in one tab and the other tabs'
project lists and activity feeds update without a reload. That is the part no
other SaaS starter kit ships.

`projects` is a placeholder for whatever your product actually is. It exists so
the kit ships a working CRUD surface — table, form, optimistic write, live
update — rather than an empty shell.
