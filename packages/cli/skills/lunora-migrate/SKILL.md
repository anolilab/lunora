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

- **Work on a new branch.** Check `git status` first. With uncommitted changes,
  stop and ask the user to commit or set them aside; do not stash for them. Then
  `git switch -c lunora-migration` (or a name the user picks).
- **Ask before changing code.** Steps 1 to 3 only read. Nothing is written
  until the user has approved the plan.
- **One slice at a time.** Each slice ends green (`lunora verify`) before the
  next one starts. A half-ported app that compiles beats a fully-ported one
  that does not.
- **Keep the old backend running.** Delete the source code (`convex/`, Firebase
  Functions, Supabase migrations) only in the last slice, and only when the user
  asks. Until then, both stacks live side by side.
- **Data moves last, and locally first.** `lunora import` against production
  needs `--prod --url … --yes`. Those flags are the user's decision, never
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

1. Scaffold: `lunora init --here` (see `lunora-quickstart`), schema only,
   `lunora codegen` green.
2. Read paths for one feature: its queries plus the client screen that shows
   them.
3. Write paths for the same feature: its mutations.
4. Access rules for what is ported so far (RLS, `ctx.auth` checks).
5. Auth (`lunora-setup-auth`).
6. Storage (`lunora-setup-storage`).
7. Scheduled work (`lunora-setup-scheduler`).
8. Remaining features, one per slice.
9. Data import, local first.
10. Remove the old backend, when the user asks.

Size slices to the app: a feature with two queries and a mutation is one slice;
a feature with twenty is several. Show the plan and **wait for the user's
answer**. They may reorder it, drop slices, or stop after the estimate.

## Step 4: Port one slice

For the slice the user approved:

1. Translate following the guide's mapping for this part. The authoring rules
   are in `lunora-functions`; client wiring is in `lunora-realtime`.
2. Regenerate and check:

    ```bash
    lunora codegen
    lunora verify
    ```

3. Fix every error `lunora verify` reports before going on. If an error code
   is unfamiliar, look it up with the MCP `lunora_explain_error` tool or at
   https://lunora.sh/docs/errors.
4. Where it helps, exercise the slice against `lunora dev` with
   `lunora run <module>:<fn> --args '{…}'`.
5. Summarise what changed, what still points at the old backend, and offer a
   commit for the slice. Commit only when the user agrees.

Then return to the plan and ask before starting the next slice.

## Step 5: Move the data

Once the schema has settled, follow the guide's import section. `lunora import`
auto-detects a Convex export and reads Supabase CSV or Firestore JSON with
`--from supabase|firebase`. Run with `--dry-run` first, import into
`lunora dev`, then `--verify` for row parity. A `.global()` table needs its
schema step before rows can land; the guide says which.

## Checklist

- [ ] Working on a new branch; the user's uncommitted work was left alone.
- [ ] Source stack detected; the matching guide read.
- [ ] Inventory shown; caveats flagged.
- [ ] Staged plan approved by the user before any code changed.
- [ ] Every finished slice passes `lunora verify`.
- [ ] Data imported locally with `--verify`; production import only on the user's say-so.
- [ ] Old backend removed only when the user asked.
