---
name: lunora-migrate
description: Ports an existing app from Convex, Firebase or Supabase to Lunora on a new branch, one slice at a time. Detects the source stack, inventories its schema, functions, auth, storage, scheduled jobs and realtime listeners, proposes a staged plan and waits for approval, then ports one slice, runs `lunora codegen` and `lunora verify`, and repeats. Follows the published migration guides (lunora.sh/docs/migrating/*) and ends with `lunora import` for the data. Use when the user says "migrate/port/move this app from Convex (or Firebase, Supabase) to Lunora", "replace Firestore/Supabase with Lunora", or asks how much work a switch would be. Not for changing a schema or backfilling rows inside an app that already runs on Lunora; that is `lunora-migration-helper`.
---

# Lunora Migrate

Moves an app that runs on another backend onto Lunora. The per-platform mapping
(which API becomes which, the caveats, the data dump format) lives in the guides,
and this skill does not restate it. Read the matching guide before planning:

| Source                          | Guide                                                  |
| ------------------------------- | ------------------------------------------------------ |
| Convex                          | https://lunora.sh/docs/migrating/from-convex           |
| Convex + a Drizzle/tRPC toolkit | https://lunora.sh/docs/migrating/from-a-convex-toolkit |
| Firebase (Firestore, Functions) | https://lunora.sh/docs/migrating/from-firebase         |
| Supabase (Postgres, Edge Fns)   | https://lunora.sh/docs/migrating/from-supabase         |

With the docs MCP server installed (`lunora mcp install`), fetch the guide
through it rather than from memory: the guides change as the importers gain
features. A source with no guide has no supported path
yet. Say so, and do not improvise a mapping.

This skill is about moving **to** Lunora. Widening a field, backfilling rows or
re-keying a table in an app that is already on Lunora is
`lunora-migration-helper`.

## Rules for the whole run

- **Ask before changing anything.** Steps 1 to 3 only read, on whatever branch
  the user is on. Nothing is written, and no branch is created, until the user
  has approved the plan.
- **No live credentials near project tooling.** Switching branches and
  committing (git hooks), `lunora init`, installing, `lunora codegen`, `lunora verify` and
  the dev server run code the checkout chooses (hooks, a pinned
  package-manager binary and its plugins, lifecycle and codegen scripts, the
  type checker), and no flag rules all of it out. That code reads your
  environment and what is saved where tooling looks: registry tokens in
  `~/.npmrc` or `~/.yarnrc.yml`, `.env` and `.dev.vars` files, a
  `wrangler login`. With the plan's approval, and before the first of these
  commands, have the user confirm that none of them holds live credentials
  (production database URLs, cloud or registry tokens, service keys), or ask
  them to run each such command and report its result.
- **Then work on a new branch.** After approval, check `git status`. With
  uncommitted changes, stop and ask the user to commit or set them aside; do not
  stash for them. Then `git switch -c lunora-migration` (or a name the user
  picks) before the first edit.
- **One slice at a time.** Each slice ends green (`lunora verify`) before the
  next one starts. A half-ported app that compiles beats a fully-ported one
  that does not.
- **Keep the old backend running.** Delete the source code (`convex/`, Firebase
  Functions, Supabase migrations) only in the last slice, and only when the user
  asks. Until then, both stacks live side by side.
- **Talk to the local dev server only.** Every `lunora run` and `lunora import`
  gets an explicit `--url` naming the server `lunora dev` started: without it,
  a checkout linked to a deployment can resolve to that deployment. Do not start
  `lunora dev` with `--remote` or `LUNORA_REMOTE=1` for this work; those proxy
  D1, KV and R2 to the deployed resources.
- **Data moves last, and locally first.** Run `lunora import` only against
  the local server, with `--url` naming it. Given a remote `--url`, the CLI
  writes there once `--yes` is passed, with or without `--prod`, so leaving
  `--prod` off is no safety check; `--prod` without `--url` writes to the
  linked production deployment. An import into production is the user's to run, never
  yours.

## Step 1: Detect the source stack

| Signal                                                                | Source         |
| --------------------------------------------------------------------- | -------------- |
| `convex/` directory, `convex` dependency, `convex/schema.ts`          | Convex         |
| `convex-ents`, `convex-helpers` zod/trpc wrappers on top of the above | Convex toolkit |
| `firebase.json`, `firestore.rules`, `firebase` / `firebase-admin`     | Firebase       |
| `supabase/` directory, `@supabase/supabase-js`, `supabase/migrations` | Supabase       |

A project can mix them (Supabase for data, Firebase for auth). Name each part
and its source; the inventory below is per part, not per project.

If the project already has a `lunora/` directory, a previous run got partway.
Read what is there and pick up from the first slice that is not done.

## Step 2: Inventory

Read the source and list, with file paths and counts:

- **Schema.** Tables or collections, their fields and indexes, and any
  sub-collections or foreign keys. Note which ones are per-tenant (a
  `.shardBy()` candidate) and which are read everywhere (a `.global()`
  candidate). The guide's "Schema" section says how each type maps.
- **Functions.** Queries, mutations and actions (Convex), Cloud Functions and
  triggers (Firebase), Edge Functions and RPCs (Supabase). Mark each one that
  calls a third-party API: it becomes an `action`.
- **Access rules.** Firestore rules, Postgres RLS policies, auth checks inside
  handlers.
- **Auth.** Provider, sign-in methods, where the session lives, whether the
  user wants to keep an external IdP.
- **Storage.** Buckets, how files are referenced from rows, upload paths.
- **Scheduled work.** Crons, delayed jobs, queue consumers.
- **Realtime.** Every client listener (`useQuery`, `onSnapshot`,
  `postgres_changes`) and the screen that uses it.
- **Data.** Rough row counts and whether a dump exists. The guide's
  "Importing your data" section names the dump format `lunora import` reads.

Show the inventory as a table. Flag anything the guide lists under "Caveats"
that this app relies on; those need a decision, not a translation.

## Step 3: Propose a staged plan, then stop

Propose slices that each end in a working, verifiable state. A typical order:

1. Scaffold: `lunora init --here` (see `lunora-quickstart`), then the schema,
   `lunora codegen` green. Name in the plan what `init --here` adds besides
   the schema: the Vite config it patches (for SvelteKit, Nuxt and Astro it
   leaves the config alone, and the framework's Lunora integration and server
   entry are wired by hand, as `lunora-quickstart` describes), the sample function it
   writes into an empty `lunora/` directory, and the packages it prints. It
   does not install them. Show the user the install command it prints; under
   the credentials rule above, they run it, or you do once they have confirmed
   the environment. Install before `codegen`.
2. Auth (`lunora-setup-auth`), so identity exists before any protected
   function does.
3. One feature: its queries and mutations together with the access rules that
   guarded them on the source (RLS, Firestore rules, handler checks), then the
   client screen. A function the source protected is never callable without
   its check, even in an intermediate slice.
4. Storage (`lunora-setup-storage`).
5. Scheduled work (`lunora-setup-scheduler`).
6. Remaining features, one per slice, each with its access rules.
7. Data import, local first.
8. Remove the old backend, when the user asks.

Size slices to the app: a feature with two queries and a mutation is one slice;
a feature with twenty is several. Show the plan and **wait for the user's
answer**. They may reorder it, drop slices, or stop after the estimate.

## Step 4: Port one slice

For the slice the user approved:

1. Translate following the guide's mapping for this part. The authoring rules
   are in `lunora-functions`; client wiring is in `lunora-realtime`.
2. Regenerate and check:

    ```bash
    lunora codegen --strict-advisories && lunora verify --strict-advisories
    ```

3. Fix every error either command reports before going on (with
   `--strict-advisories` an ERROR advisory fails them here as it does in CI): `verify` checks
   without writing, so it can pass against stale generated files after a
   failed `codegen`. If an error code
   is unfamiliar, look it up with the MCP `lunora_explain_error` tool or at
   https://lunora.sh/docs/errors.
4. Where it helps, exercise the slice against the local server. Before
   starting it (dev runs codegen hooks such as `postcodegen` first), list every
   place the project can reach real data and confirm each one is local or
   sandbox:
   the `postcodegen` script and whatever it calls, which run with your shell's
   environment before the worker starts,
   `remote` in `lunora.config` and `LUNORA_REMOTE` (a Vite dev server ignores
   `--local`), any binding marked `remote: true` in the Wrangler config,
   Hyperdrive or other database connection strings, storage URLs and signing
   keys, and the scheduled jobs (crons) with the keys they call out with: a
   `--target node` dev server arms declared crons as it starts, while the
   default dev server runs one only when it is triggered, so on the default
   target check a cron's keys before you trigger it. If any of them names a live
   resource, or you cannot tell,
   stop and ask the user. Then start it with the project's own backend dev script
   when it has one that runs locally (it may set an inspector port or a longer
   readiness wait the workspace needs), else `lunora dev --background --local`,
   which returns once the server is ready and prints its URL. When `dev` also starts a worker sidecar (`wrangler dev`, as in a Nuxt app), that
   URL serves the frontend: take the sidecar's own URL from its `Ready on` line
   in `lunora dev logs` for `lunora run`, `lunora import` and other direct worker
   calls, and stop and ask if it prints none. An Rsbuild app
   writes no record for `--background` to wait on; start its dev script as a
   background task instead, take the URL from its output, and stop the task
   when done. Stop a server this run started with `lunora dev stop` from the
   app directory (a project script that writes no dev record, such as one that
   runs `wrangler dev` directly, runs as a background task: stop that task) once the rehearsal ends, the user stops, or a step fails;
   leave a server it reused running. Read the Rsbuild script and config first: the checks above
   cover the worker the `/_lunora` proxy forwards to, and a remote or
   unknown target, or `worker: false` with a worker started elsewhere, is a
   stop-and-ask. If it reports reusing a server that was already
   running, ask the user whether that one is local before calling it. Before
   starting or reusing the app's frontend, check where its client sends calls:
   the framework's URL variable (`VITE_LUNORA_URL`, `PUBLIC_LUNORA_URL`,
   `NEXT_PUBLIC_LUNORA_URL`, `EXPO_PUBLIC_LUNORA_URL`) in the shell and the
   `.env*` files wins over the page's origin and is read when the frontend
   starts. If it names a deployment, set it to the local server's URL for this
   run rather than unsetting it (an app may require it), and start or restart
   the frontend so it reads the new value; a frontend already running with the
   deployed URL keeps sending the page's reads and writes there. If you cannot
   tell, stop and ask. Then run
   `lunora run <module>:<fn> --url <that URL> --args '{…}'` (an apostrophe in
   a value is written `'\''` inside the single quotes), adding
   `--shard <key>` for a function on a `.shardBy` table: the worker does not
   take the key from `--args`, so without it the call hits the default shard.
   An anonymous call to a shard the authorization gate guards is refused
   (`FORBIDDEN_SHARD`) before the handler runs, so use it to check the
   refusal and check the allowed path through the app's own sign-in.
   For a protected
   function, check that a call without the right identity is refused too.
   `--as` forges an identity through an admin call: it carries no session row
   and skips the shard authorization gate, so a handler that reads the caller's
   session, or a shard-protected function, can answer differently than for that
   user in the app. Check those through the app's own sign-in.
   Before running an action, read which outbound services it calls and which
   keys the dev worker loads; use sandbox keys or stubs, never live ones.
5. Summarise what changed, what still points at the old backend, and offer a
   commit for the slice. Commit only when the user agrees.

Then return to the plan and ask before starting the next slice.

## Step 5: Move the data

Once the schema has settled, follow the guide's import section. `lunora import`
auto-detects a Convex export; a Supabase CSV or Firestore JSON dump needs
`--from supabase` or `--from firebase` on both commands below. Add
`--with-storage` when the app has stored files (a Convex export made with file
storage, or `storageColumns` in the mapping): `--verify` refuses those without
it. A Firebase bucket needs `--storage-dir` with a local copy (`gcloud
storage cp -r`). A Supabase one can come the same way, from a download of only
the app's buckets: that keeps the service-role key out of the run, but a local
copy stores every file without its content type, so browsers download images
instead of showing them (a Firebase copy has the same limit). Otherwise the
importer reads the source project with `SUPABASE_URL` and
`SUPABASE_SERVICE_ROLE_KEY` in the environment, a key with full read/write
access, and copies every object in that project, not only the app's buckets.
Ask the user which route to take. Files already moved are checkpointed in
`lunora/.import-storage-<provider>.ndjson` and skipped on a retry, even if the
source file changed since; emptying the database leaves that file, so if the
source changed, ask the user before deleting it, and without their OK do not
retry against the changed source: `--verify` counts rows and does not compare
a checkpointed file with the source's current bytes. The dry run moves no blobs,
but it does check the storage flags (a Firebase `--with-storage` without
`--storage-dir` is refused) and reads a Convex export's storage metadata;
an unreadable Firebase copy or missing Supabase keys show only in the real run. If the app is leaving Firebase or Supabase Auth, put the user export in the
dump and name it in the mapping's `auth` block before the first real run
(the dump is read in `--from`'s format, so this works only when the users
come from the same provider as the data; for a mix such as Supabase data with
Firebase Auth, ask the user how to move the users);
`require-empty` refuses a second run once the tables hold rows. Against the
local server's URL, run it twice, repeating the step 4 check just before each
run (a reload can pick up changed bindings, and the dry run downloads target
rows for its preview): `require-empty` checks the tables, not where they are,
and large files upload to whatever signed URL the worker returns. Keep the
local server free of other writers from the first run through `--verify`: no
client open against it, no cron triggered, crons removed or paused on a
`--target node` dev server (it fires them on schedule), and no queued job
left to run, since a row written after the emptiness check is counted as
imported.

1. `lunora import <dump> --url <dev URL> [flags] --mode require-empty --verify --dry-run`
   to see what it would write, with the same refusals the real run applies,
   including the `--verify` checks made before writing: a Convex export taken
   without `--include-file-storage` is refused under `--verify` even when the
   app has no files, so re-export with that flag. The blob upload and
   row-parity checks of `--verify` run only in the real import, and so do the
   rows of a `.global()` table whose importer cannot check without writing: the
   dry run skips those, so a refusal there shows only in the real run, after
   the other tables' rows are written.
2. `lunora import <dump> --url <dev URL> [flags] --mode require-empty --verify`, which
   imports once and checks row parity in the same run. `--verify` is a flag of
   the import, not a separate read-only check, so do not run the import again
   to verify it.

`require-empty` refuses a target that already holds rows; the default
`append` skips existing ids, so a retry would count stale rows as imported.
If a table is not empty, ask the user how to reconcile it rather than picking
`upsert` or `replace` yourself. A `.global()` table needs its schema step
before rows can land; the guide says which.

`--verify` counts rows, not references. Read the import's storage warnings
(ambiguous or unmigrated file references) and show them to the user: each names
a column that may still point at an old file ID. If `--verify` fails or a
warning needs a mapping fix, empty the rehearsal's database with the user's OK,
fix the mapping and redo the import, before anyone removes the old backend.
`lunora reset` deletes the app's whole `.wrangler/state` (every local D1,
KV, R2 and Durable Object), not only the imported rows: run it only when the
user agrees to lose all of that, and never on a server this run reused. For a
`--target node` dev server or a sandbox database, ask the user for a fresh one.

## Checklist

- [ ] Source stack detected; the matching guide read.
- [ ] Inventory shown; caveats flagged.
- [ ] Staged plan approved by the user before any branch or code changed.
- [ ] Working on a new branch; the user's uncommitted work was left alone.
- [ ] Every ported function carries its source access rules.
- [ ] Every finished slice passes `lunora verify`.
- [ ] Data imported locally with `--verify`; storage warnings resolved; production import only
      on the user's say-so.
- [ ] Old backend removed only when the user asked.
