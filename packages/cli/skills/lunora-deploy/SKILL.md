---
name: lunora-deploy
description: Deploys a Lunora app to Cloudflare Workers + Durable Objects and gets wrangler.jsonc, remote resources and secrets to line up. Covers `lunora deploy` (and `--env`, `--dry-run`, `--migrate`), isolated per-PR previews (`lunora preview deploy | list | delete`), the `lunora doctor` / `lunora verify` / `lunora prepare` preflights, Durable Object bindings (SHARD, SHARD_REGISTRY, SCHEDULER), the `DB` D1 binding and its placeholder id, R2 buckets, production secrets (`lunora env push`, `wrangler secret put`) versus `.dev.vars`, the schema-drift gate, the architecture diff, and rollback with `lunora cloudflare deployments`. Use when the user asks to "deploy", "ship to production", "set up a staging environment", wire CI deploys, or when a deploy fails on a binding, a placeholder `database_id`, an unexported Durable Object class, a missing secret, or "schema drift gate blocked deploy".
---

# Lunora Deploy

Deploying a Lunora app means making `wrangler.jsonc`, the remote Cloudflare
resources (D1, R2, secrets) and the worker's exports agree. `lunora deploy`
automates most of that and refuses to ship when they don't.

Local development is `lunora dev` (see `lunora-quickstart`). If the deploy is
blocked by a breaking schema change, stage it with `lunora-migration-helper`
first.

First deploy to a new Cloudflare account: check the prerequisites first
(workers.dev subdomain, R2 enabled, token rights, sending domain) at
https://lunora.sh/docs/deployment#first-deploy-to-a-new-account. A missing
workers.dev subdomain stops `lunora deploy` (dry runs too) and fails `lunora doctor`,
even with `workers_dev` off; the accounts of deployed services are checked too. A dry run
checks none of the other prerequisites and logs which ones it skipped. The registered
name is public: ask the user for it, never derive it from the account name or an email
address.

## What `lunora deploy` does

In order, stopping at the first failure:

1. **Codegen** — regenerates `lunora/_generated/`. ERROR-level codegen
   advisories fail the deploy in CI (`--strict-advisories` forces this locally,
   `--no-strict-advisories` turns it off). Nothing here runs `tsc` and wrangler
   strips types, so a project with a type error deploys — gate CI on
   `lunora verify`, which does type-check.
2. **Schema-drift gate** — compares the schema with the committed baseline
   `lunora/.lunora-schema.json` (details below).
3. **Architecture diff** — prints modules and edges (calls, table reads/writes,
   enqueues) added or removed since the last successful deploy. Informational
   only; the manifest is recorded in `.lunora/architecture[.<env>].json` after
   wrangler succeeds.
4. **Binding reconcile** — writes the bindings the code implies into
   `wrangler.jsonc`: Durable Object bindings plus their `new_sqlite_classes`
   migration, the `DB` D1 binding for `.global()` tables, crons, and the
   compatibility date. R2 buckets are not auto-written (the bucket name is
   yours to choose); you get a warning instead.
5. **Read-only checks** — blocks on a D1 `database_id` still set to
   `<replace-with-d1-create-id>` (unless `LUNORA_D1_ID_<BINDING>` supplies it, see
   Common pitfalls), on a loopback URL (`localhost`, `127.x`,
   `::1`) in `vars`, on a missing container Dockerfile, or on no Docker engine
   when a container builds locally.
6. **Validate `wrangler.jsonc`** — the `SHARD` binding to `ShardDO` (or
   `LunoraDO` for apps that merge their DOs), a minimum `compatibility_date`,
   DO classes registered in `migrations`, and the shape of every binding.
   `compatibility_flags` are not checked; templates ship `nodejs_compat` for
   dependencies that import `node:` builtins.
7. **Secrets gate** — lists the secrets the app's packages need and checks
   which are set on the worker. A missing one aborts the deploy, from a
   terminal and in CI alike. When all the missing ones are generatable
   (`BETTER_AUTH_SECRET`, `LUNORA_ADMIN_TOKEN`, …), a terminal run first offers
   to mint and push them. `--dry-run` checks too, without asking or pushing,
   and fails where the real deploy would; on celld, where the values reach
   `vars` at deploy time, it only warns. Without credentials, or before the
   first deploy, it warns `required secrets not checked` and passes. Skipped
   for `lunora build` and `lunora preview` (it uploads its own secrets).
8. **Services, then `wrangler deploy`** — services declared in
   `lunora.config` deploy first (`--skip-services` to skip), then the app.
9. **After a successful deploy** — records the URL as the project link
   (`lunora link`) and re-blesses the schema baseline, then runs `--health-check`,
   then `--migrate`. A failed health check exits 8 with the new version live: probe
   again with `lunora verify --health-url <url>` instead of redeploying. With
   `--migrate` the baseline waits for the migrations, so a failed health check leaves
   both undone: once the worker answers, run `lunora deploy --migrate` again.

`lunora prepare` runs steps 1–6 without deploying (useful in CI), but it takes
no `--env`, so it validates the top-level config only. `lunora verify` runs
validation, a codegen dry run and `tsc --noEmit` without writing files, and does
take `--env`.

Flags worth knowing:

| Flag                         | Effect                                                                          |
| ---------------------------- | ------------------------------------------------------------------------------- |
| `--env <name>`               | Deploy a wrangler environment; checks read that env's (non-inherited) bindings. |
| `--dry-run`                  | Run every gate and bundle without publishing; `wrangler.jsonc` edits roll back. |
| `--health-check`             | Probe `/_lunora/health/ready` on the new version; fail if it never answers.     |
| `--health-check-timeout <s>` | How long that probe waits (default 10s; 120s for a custom domain).              |
| `--prebuilt`                 | Skip codegen and the drift gate when `lunora prepare` already ran in this job.  |
| `--migrate`                  | Run every declared data migration (`up` is idempotent) against the live worker. |
| `--allow-schema-drift`       | Deploy despite blocked drift; checks nothing, the baseline is not advanced.     |

`--migrate` is checked before wrangler runs, so a missing requirement aborts the
whole deploy:

- `--migrate-yes` — confirms running production data migrations.
- `--migrate-url <https://…>` — required unless this checkout is linked for the
  same `--env` (a previous successful deploy links it automatically).
- An admin token — `--migrate-token` or `LUNORA_ADMIN_TOKEN`.

`--migrate-yes` is the user's confirmation, not yours: get their explicit approval
before passing it against a live worker.

```bash
lunora deploy --migrate --migrate-yes --migrate-url https://app.example.com
```

## Per-PR previews

`lunora deploy --preview` is refused: a Worker version shares production's
Durable Objects, D1 and R2, and gets no preview URL. Use `lunora preview`:

```bash
lunora preview deploy 123 --seed      # own Worker + DO namespace + D1/KV/R2, migrated, seeded
lunora preview deploy 123 --dry-run   # the plan and env block, no API call
lunora preview list
lunora preview delete 123             # Worker + every resource on its record
```

- Records are keyed by `lunora.appId` in `package.json` (the first local
  `lunora preview deploy` writes it; commit it, CI cannot mint one), so a Worker rename does not
  lose a preview. Old Worker-name keys are re-keyed on the next deploy/delete.
- `--env <name>` plans from that Wrangler environment (top level plus `env.<name>`)
  for an app whose bindings live only there; recorded, so `delete` needs no flag for the
  resources. If that environment names a different `account_id`, pass the same `--env` to
  `list`/`delete` (or set `CLOUDFLARE_ACCOUNT_ID`); they refuse rather than guess.
  Without it, env-only bindings are refused. CI leaves it unset.
- Resources are named `<worker>-preview-<name>-<binding>` and recorded in the
  account's `lunora-preview-registry` KV namespace; `delete` only removes what a
  record lists, and refuses anything production's config names.
- Mintable secrets are minted per deploy, or derived from
  `LUNORA_PREVIEW_SECRET_SEED` when set (stable across deploys); a provider key
  reaches the preview only via `--secret KEY` (value from the environment).
- Production `vars` are copied; override one with `--var KEY=VALUE` (e.g. an
  auth base URL pointing at the preview's workers.dev URL).
- Refused (with the list) when the app binds Hyperdrive, services, queues,
  workflows, Vectorize or another binding a preview cannot isolate yet.
- Token needs Workers Scripts, D1, Workers KV Storage and Workers R2 Storage:
  Edit. Cloudflare only; celld and Node refuse.
- `lunora init --ci github|gitlab` scaffolds the deploy-on-PR and
  delete-on-close jobs.

## Alchemy instead of wrangler

`lunora cloud eject` writes an Alchemy 2 program generated from `wrangler.jsonc`
(`wranglerToAlchemy`, `@lunora/config/cloudflare`), but only for a managed deployment; a
self-hosted project generates it with the script on the docs page. Install the versions its header
names (`alchemy` and `@alchemy.run/cloudflare` at `2.0.0-beta.88`, `effect@4.2.1`); it
has been typechecked against them, not deployed. It runs none of the steps above: run
`lunora prepare` first and build the framework client yourself. For an app with a
client, the program also declares the Worker, so `alchemy deploy` deploys it too. To keep
`lunora deploy` for the Worker, delete the `Worker` block and the queue consumers from the
generated file first, and change its final `return { url: worker.url }`, so Alchemy provisions
only the declared resources (D1, R2, KV, queues, Vectorize; delete any you want to leave to
wrangler, before the first deploy: once Alchemy has created a resource, deleting its declaration plans
its deletion, so add `.pipe(RemovalPolicy.retain())` and deploy that first, then read the next plan before approving).
It does not deploy or bind sibling Workers (`services`). It reads the top level of `wrangler.jsonc` only, so resources under
`env.<name>` are not translated, so a program for a named environment is not supported. Never use it for a preview
stage (it adopts production's resources by name). It does not create Vectorize metadata
indexes (`lunora doctor` lists the commands) or run `lunora deploy --migrate`'s SQL and
data migrations.
Read its `unsupported` list. The docs page "Deploying with Alchemy" (`/docs/concepts/deploying-with-alchemy`) covers the
resources-only shape, the D1 id handoff, and the full-deploy limits; read it before generating a program.

## Preflight

```bash
lunora doctor                 # read-only; exits 1 on any FAIL, WARN/INFO don't block
lunora doctor --format json   # each finding carries a stable `code` for CI/agents
lunora verify --env production
```

`lunora doctor` fails on a missing or invalid `wrangler.jsonc`, a missing
`SHARD` binding, a placeholder D1 id (`d1-placeholder-id`), and a binding whose
class the worker doesn't export (`wrangler-class-unexported`), and an Artifacts
namespace in the wrong jurisdiction. It warns on unfilled `.dev.vars` secrets,
placeholder `send_email` destinations, an account near its Durable Object class
cap, and a `cloudflare.config.ts` (`cf-config-present`).

## `wrangler.jsonc`

Templates ship this shape. The `d1_databases` and `r2_buckets` entries are
only needed when the app uses `.global()` tables or auth (D1) and storage (R2):

```jsonc
{
    "name": "my-app",
    "main": "src/server.ts",
    "compatibility_date": "2026-10-01",
    "compatibility_flags": ["nodejs_compat"],
    "durable_objects": {
        "bindings": [
            { "name": "SHARD", "class_name": "ShardDO" },
            { "name": "SHARD_REGISTRY", "class_name": "ShardRegistryDO" },
        ],
    },
    "migrations": [{ "tag": "v1", "new_sqlite_classes": ["ShardDO", "ShardRegistryDO"] }],
    "limits": { "cpu_ms": 30000 },
    "d1_databases": [{ "binding": "DB", "database_name": "my-app", "database_id": "<replace-with-d1-create-id>" }],
    "r2_buckets": [{ "binding": "UPLOADS", "bucket_name": "my-app-uploads" }],
}
```

Reconcile adds `SCHEDULER` → `SchedulerDO` when the app schedules work, and
bindings for generated containers, workflows and agents. Every `class_name`
must be exported by the worker entry or wrangler rejects the deploy.

Lunora writes the bindings but cannot create the remote resources:

```bash
wrangler d1 create my-app              # then LUNORA_D1_ID_DB=<returned id> lunora deploy, or paste it into wrangler.jsonc
wrangler r2 bucket create my-app-uploads
```

When using `--env`, remember that `vars`, `d1_databases`, `durable_objects` and
`containers` do not inherit in wrangler. Each environment needs its own entries,
including its own D1 database.

## Secrets

`.dev.vars` is for development only: it is git-ignored and `wrangler deploy`
never uploads it. Production secrets live in Cloudflare:

```bash
lunora env diff --env production        # keys local-only vs set remotely
lunora env push --env production --yes  # uploads .dev.vars values; refuses placeholders, skips development-only keys
wrangler secret put RESEND_API_KEY --env production   # set a prod-only value by hand
```

`lunora env push` uploads the values from `.dev.vars`, except development-only keys
(such as the dev payment provider's signing secret), which
`deploy` never requires either. If production needs
different values than dev (it usually does for provider keys), set those with
`wrangler secret put` instead.

Declare the secrets your own code reads so the gate and `env diff` know them:

```jsonc
// wrangler.jsonc
{ "secrets": { "required": ["STRIPE_SECRET_KEY", "WEBHOOK_SECRET"] } }
```

`lunora deploy` refuses a target that lacks a `secrets.required` name of the `--env` it deploys, and
`lunora env diff` lists it as `required, missing on the target`. Wrangler does not inherit `secrets` into an
`env.<name>` block, so each environment you deploy needs its own list. Once the list exists, `wrangler dev` loads only the listed keys from `.dev.vars`, so list every secret the app reads, including the ones Lunora derives from its packages (`AUTH_SECRET`): `lunora prepare` warns about a missing one. Wrangler allows nothing but `required`
under `secrets`, so the rest is declared in `.dev.vars.example`, with a comment above the key:

```bash
# Rotation key, empty by design.
# lunora:optional
SOMETHING_PREVIOUS=

# Any random 32-byte hex is a valid value.
# lunora:generate
WEBHOOK_SECRET=replace-with-openssl-rand-hex-32
```

`lunora:optional` means `lunora doctor` and the gate do not call an empty value unfilled. It also drops a package's key your app does not need. When the app passes `secret: env.BETTER_AUTH_SECRET` to `@lunora/auth`, Lunora asks for that key instead of `AUTH_SECRET` without any marker. That detection reads the `createAuth` call from the syntax tree, so an aliased import, `auth.createAuth(...)`, `env["NAME"]` and a `const` bound from `env` all resolve; only files under `lunora/` and `src/` are read. It backs off whenever it cannot be sure (a computed or defaulted value, two names, a name that is not a plain variable name, options built by a call or spread it cannot read (a helper's return value, a `const` options object that is exported or that something else writes to), a `createAuth` loaded or re-exported at run time, shadowed or aliased by a local name, a local object, `let`, an `env` imported from anywhere but `cloudflare:workers` or reassigned, an `env` or a context whose `env` is written (assigned, or handed to an `Object` or `Reflect` function that may change it), an `env` read off a global other than the runtime's `process` or `env`, a `this.env` outside a class that extends `DurableObject`, `WorkerEntrypoint` or `WorkflowEntrypoint` without its own `env`, or `AUTH_SECRET` mentioned in code or a string anywhere in the source): then the gate asks for `AUTH_SECRET`, so mark `AUTH_SECRET` `lunora:optional` (and take it out of `secrets.required` if it is listed there: a name wrangler requires is never optional) and list the key the app reads in `secrets.required`. Mail and payments follow the configuration too: `RESEND_API_KEY` is not asked for when the deployed environment has a `send_email` binding and every mailer is a `createMailerFromEnv(env, …)` call that passes `cloudflareSend` (outright, or when `env.SEND_EMAIL` exists on the `env` imported from `cloudflare:workers`; a helper's `env` parameter does not count), and a payment adapter whose named imports are never used asks for no keys (a namespace import, `import * as`, always keeps them). Both keep every key when a module imports another workspace package, an installed package that depends on `@lunora/mail` or `@lunora/payment`, or a name that does not resolve (an alias missing from `tsconfig.json`). An adapter built on a runtime condition still does: mark its keys `lunora:optional` while billing is off. `lunora:generate`
means `lunora dev`, `env generate` and the deploy may mint a value. The marker is the whole comment line, names
and commas only: put an explanation on its own comment line.

`env: { optional: ["SOMETHING_PREVIOUS"] }` in `lunora.config.ts` is the same as `# lunora:optional`. A value
that is a placeholder (`changeme`) still counts as unfilled on an optional key.

Give a CI job a named admin token, not the root `LUNORA_ADMIN_TOKEN`. Ask the user
before you create or rotate one. Write it with `--output` to a file outside the
repository, so the secret never reaches your context, a log or a commit. Do not read
the file: tell the user where it is, and to delete it once the CI secret is set.
Creating, rotating and revoking need the root token. `rotate` requires `--output`;
the old token stops after `--grace-minutes` (default 60, 0 revokes it at once), so
tell the user the time it prints.

```bash
lunora admin-token create ci-deploy --expires-days 90 --output ~/ci-deploy.token --prod --url https://app.example.com
lunora admin-token rotate ci-deploy --output ~/ci-deploy-2.token --prod --url https://app.example.com
```

To host the Studio for a team, put it behind Cloudflare Access with the proxy
Worker from the docs page "Host the Studio in production". Never build the admin
token into the page.

## Schema-drift gate

The gate blocks when the schema changed in a breaking way since
`lunora/.lunora-schema.json` and no new `defineMigration` on the affected table
covers it. The block message lists each change and a paste-ready
`lunora migrate create … --table …` command. Commit the baseline file so CI
and every machine gate against the same shape. It is advanced only after a
successful deploy, so a failed deploy never moves it past a change that didn't
ship.

When the stored rows already fit a tightening, `lunora deploy` notices on its own:
it reads the affected tables from the deployed worker (`--migrate-url` or the
project link, plus `LUNORA_ADMIN_TOKEN`) and lets the change through, naming any
row that does not fit otherwise. A linked URL is read only under `--migrate-yes`;
without it, pass the worker as `--migrate-url`. A new unique index is checked the same way, for repeated values.
`--allow-schema-drift` skips the gate for one run without checking. Otherwise
stage the change with `lunora-migration-helper`.

## `.global()` table DDL

The runtime provisions `.global()` tables itself on first use
(`CREATE TABLE IF NOT EXISTS` plus additive `ADD COLUMN` / indexes), so additive
changes need no step. `lunora migrate generate` writes a reviewable SQL file for
D1-backed global tables. `lunora deploy --migrate` and `lunora migrate apply`
send those files to the worker, which records each one it has run. A file that
drops, renames, truncates or replaces data also needs `--migrate-allow-destructive`
(deploy) or `--allow-destructive` (apply). A migrations-scoped token may run only
`CREATE TABLE`, a `CREATE INDEX` that is not `UNIQUE`, and `ADD COLUMN`; any other
statement, including a `UNIQUE` index, a `DROP` or a row write, needs the root
admin token, even with the destructive flag. On a database where no file has been recorded yet, the worker refuses any pending file that drops, replaces or writes rows, whatever the token or flag: it may already have run by hand. Record the files that already ran with `--baseline-through` first, then apply the new ones. Those flags are the only confirmation for remote and
destructive SQL: show the user the files and the target and get their explicit
approval first, and never add them on your own initiative. To run a file yourself instead:

Before running a file by hand, confirm with the user that `wrangler d1 execute DB` (the `DB` binding in `wrangler.jsonc`, plus `--env` if one is used) targets the same database as the worker at `--url`: otherwise the file runs on one database and the baseline marks it applied on the other.

```bash
wrangler d1 execute DB --remote --file=lunora/migrations/<file>.sql
```

Running SQL by hand on a remote database needs the same explicit approval from
the user, and so does the follow-up below: never run `wrangler d1 execute --remote`
or pass `--yes` on your own initiative. A file run this way is not recorded on the
worker, so a later `migrate apply` or `deploy --migrate` would send it again. Record
it with `lunora migrate apply --baseline-through <file> --url <url> --yes` (baselining
always needs the root admin token, even for an additive file), but only
once `lunora migrate status --sql --url <url>` shows every earlier file as run:
baselining marks every pending file up to and including that one as applied, so an
earlier pending file would never run.

See `lunora-migration-helper` for the full flow.

## Rollback

```bash
lunora cloudflare deployments list
lunora cloudflare deployments status             # which versions carry traffic, and how much
lunora cloudflare deployments rollback --yes              # previous version
lunora cloudflare deployments promote <version-id> --yes  # send 100% of traffic to a version
```

A partial rollout (`--percent N --from <live-version-id> --confirm-shared-state`) runs two versions against one Durable Object database. Nothing in `promote` compares the two versions' schemas, so confirm them yourself before using it. Two facts bound the risk: `lunora deploy --preview` is refused, so a version that never carried traffic was uploaded outside Lunora with `wrangler versions upload`, which never ran the schema-drift gate, while a superseded version that `lunora deploy` once shipped passed it against the schema of its own time, unless that deploy used `--prebuilt` or `--allow-schema-drift`, which skip or override the gate; and `wrangler versions upload` refuses a version with a pending Durable Object migration, so that migration reaches traffic only through `deploy`, at 100%. A split whose live version predates a migration the target relies on is not detected by either check.

Rolling back code does not roll back data migrations or D1 DDL.

## Common pitfalls

1. **Placeholder `database_id`.** Reconcile writes
   `<replace-with-d1-create-id>`; deploy refuses it. Run `wrangler d1 create`
   and paste the id, or set `LUNORA_D1_ID_<BINDING>` (`DB` → `LUNORA_D1_ID_DB`) to
   the id when another tool (Alchemy, Terraform) created the database: `lunora
deploy` and `lunora prepare` write it into the config, and the supplied id wins
   over a different one already there. Not used by `lunora preview` or celld.
2. **DO class not exported.** Export `ShardDO` (and any generated container /
   workflow class) from the worker entry; `lunora doctor` names the gap.
3. **Secrets only in `.dev.vars`.** They never reach production. Push or
   `wrangler secret put` them before the first request.
4. **Dev and prod sharing resources.** Give each environment its own D1
   database, R2 buckets and secrets; never point a dev worker at prod data.
5. **Uncommitted schema baseline.** Commit `lunora/.lunora-schema.json` (and
   `lunora/migrations/.snapshot.json` if you use `migrate generate`).
   `lunora/_generated/` is regenerated by deploy; templates git-ignore it.
6. **Using `cf dev` / `cf build` / `cf deploy`.** They read
   `cloudflare.config.ts`, which Lunora never updates
   ([#964](https://github.com/anolilab/lunora/issues/964)). Use `lunora dev` /
   `lunora deploy`; `cf` resource commands (zones, DNS, KV) are fine.

## Checklist

- [ ] `lunora doctor` has no FAIL; `lunora verify --env <name>` passes in CI.
- [ ] D1 / R2 resources created per environment; real ids in `wrangler.jsonc`.
- [ ] Every DO / container / workflow `class_name` is exported by the worker entry.
- [ ] Production secrets set (`lunora env diff --env <name>` shows nothing local-only that prod needs).
- [ ] Breaking schema changes staged with a migration; drift gate green.
- [ ] `lunora deploy --env <name> --health-check` succeeded; `--migrate --migrate-yes` run if backfills were pending.
