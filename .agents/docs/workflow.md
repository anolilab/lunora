# Repo workflow

Git hooks, the release pipeline, and the internal scaffolding generators.
Read it when you are adding a package/function/table, debugging a hook, or
touching release config — not for ordinary code changes.

## Pre-commit Hooks

Git hooks are **vis-native** (no husky). Committed scripts live in `.vis/hooks/`, run via a generated dispatcher at `.vis/hooks/_/` (gitignored); the root `prepare` script (`vis hook install`) wires `core.hooksPath` on every `pnpm install`. The pre-commit stage runs (via `vis.config.ts`, `set -e`):

- `vis secrets --staged` — gitleaks-compatible scan over staged files (aborts before linting on detection).
- `vis staged` — per-glob commands from the top-level `staged` block: oxfmt on code, Prettier on Markdown, and for `packages/*` files ESLint per package, with `dependsOn: ["^build"]` building the staged packages' workspace dependencies first. The build must run first: type-aware rules read dependency types from `dist/`, and unbuilt they collapse to `any`, which gives false errors and wrong `--fix` rewrites.

If hooks aren't firing, run `pnpm exec vis hook install` (or `vis hook validate` to diagnose).

**Order matters when fixing by hand: Prettier first, then ESLint.** `prettier --write` followed by `eslint --fix`. The reverse order lets Prettier reformat lines ESLint just fixed and reintroduce the violations.

## Release

Independent per-package versioning via `vis release` — the `release` block in `vis.config.ts` is the whole configuration; there is no per-package release file. Conventional Commits drive bumps; `.github/workflows/semantic-release.yml` publishes on push to `alpha` / `main` / `next` / `beta`. Do not author `release` commits manually.

The workflow keeps its filename because npm's trusted publishers are registered against `semantic-release.yml` for every package — renaming it breaks publishing until all 57 entries are updated.

### What the release does on a push

1. The job checks out the branch tip and `scripts/release-baseline.mjs` resolves the baseline: this channel's last release tag, or the `base` dispatch input. Not `github.event.before`: a burst of merges during a release cancels every queued run but the last. A channel with no tag yet fails on purpose; see [Cutting a release line](#cutting-a-release-line).
2. `vis release ci release --auto-publish --generate --generate-from <baseline>` writes one change file per package, versions, pushes ONE `chore(release)` commit (rebased and retried up to `pushRetries` when the branch moved), then publishes and pushes the tags. Tags point at the planned commit (`tagTarget: "source"`), so a rebased release commit never strands them. Versions an earlier run left unpublished are published first (`--publish-missing`, on by default). One branch push and one tag push per run. One concurrency group per release branch: runs on the same branch never overlap, while runs on different branches can overlap and are guarded by vis's remote tag-collision check and its rebase-and-retry.
3. Released PRs and issues get a comment and the `released` label (`successWalk`).

Locally: `vis release status --channel alpha` prints the pending plan, `vis release publish --dry-run` the dist-tag and versions it would publish, and `vis release doctor` checks the setup.

### Cutting a release line

`beta`, `next` and `main` are opened from `alpha`, not merged into. The branch ruleset allows only squash merges, so a promotion PR would collapse the history into one commit and leave the release tags unreachable. An admin (the ruleset's bypass role) pushes the commit instead.

1. Pick a green `alpha` commit and push it: `git push origin <sha>:refs/heads/next` (or `beta`). Its first push run fails with "No release baseline"; nothing is published.
2. Run the Release workflow on that branch from the Actions tab with `first_release` checked. It bumps every published package once, so the whole set exists on the new dist-tag (`1.0.0-next.0`). Every later push releases normally.
3. On `alpha`, run `node scripts/start-release-line.mjs major`, commit as `feat: start the next release line`, and merge it. `alpha` moves to `2.0.0-alpha.*`, and the experimental tier to `0.2.0-alpha.*`. Use `minor` (`1.1.0-alpha.*`) only if `alpha` stops taking breaking changes: on a minor line the first one stops the release with `DEPENDENCY_RANGE_EXCEEDED`. Until then `alpha` refuses to release: `1.0.0-next.0` outranks every `1.0.0-alpha.N` inside the same sibling ranges, so an `alpha` install would never see another alpha fix.
4. Fixes for the line go to its branch by PR, and to `alpha` as a separate PR.
5. To go stable, fast-forward `main`: `git push origin origin/next:refs/heads/main`, then run the workflow on `main` with `first_release` checked. A push to `main` that touches packages also deploys Lunora Cloud staging.

`main` is an ancestor of `alpha` only until its first release. A later line needs a merge that keeps the incoming side's manifests and changelogs, pushed by an admin, because `main` then has release commits of its own.

After a release to `latest`:

- `npm dist-tag ls lunorash` shows `latest: 1.0.0` and an unchanged `alpha`; spot-check one experimental package for `0.x`.
- `npx lunorash@latest init smoke`, then install, `lunora codegen` and a type check. No workflow installs published packages yet (plan 552).

npm versions are immutable. Fix a bad release forward with a patch, plus `npm deprecate <pkg>@<version>` if it must not be used; never point `latest` back at a prerelease and never delete a published tag, since the next baseline is read from it. If a run fails partway, re-run it: versions left unpublished are published first. If a first release fails after its version commit was pushed and before any tag, re-run with `base` set to that commit instead of `first_release`, which would bump everything again.

### Experimental packages

`TIER_3` packages are `0.x` on every channel, checked by `scripts/check-roadmap-tiers.js`. `bumpMinorPreMajor` turns their breaking changes into a minor. They cannot be left out of a stable release, because `cli`, `codegen`, `config` and `testing` depend on `agent` and `container`.

To graduate one, move it to `TIER_2` and set its `version` by hand to an unused `1.x` prerelease. Most already published `1.0.0-alpha.N` under the old scheme, so continue above the highest tag (`git tag --list '@lunora/agent@1.*'`), and raise the sibling ranges that name it.

A new package starts at the `0.0.0` of its template. That is right for `TIER_3`; in another tier, set `1.0.0-alpha.0`.

Land any hand-made version change as `feat` or `fix`. A `chore` publishes nothing, and the next release then stops, because vis refuses to publish a package whose sibling range names a version npm does not have.

### Rules the release depends on

- **`currentVersionResolver: "disk"`.** The next version comes from `package.json`. `git-tag` takes the highest tag, which for most experimental packages is an old `1.0.0-alpha.N`.
- **`internalDependencyRanges: "preserve-satisfying"`.** Without it vis rewrites `>=1.0.0-alpha.76 <2.0.0-0` to `>=<new version>` (no ceiling). `scripts/check-sibling-peer-ranges.js` fails the install on a sibling peer range without an upper bound, and if `updateInternalDependencies: "out-of-range"` disappears.
- **`ignoreCommitPattern` limits releases to feat / fix / perf / revert / breaking**, as before. vis maps every other conventional type to a patch; breaking commits bypass the pattern.
- **`release.changelog` uses vis's `default` formatter, with the heading template set in `vis.config.ts`.** Entries are a flat `- type(scope): text` list with no `###` sections. `apps/docs`' changelog feed (`apps/docs/src/lib/changelog-source.ts`) reads both shapes: the commit type names the section, and a release with no substantive entries (dependency-only) is not written, so it does not appear in the feed.

## Internal scaffolding (`vis generate`)

Adding a query/mutation/action/table/cron to `lunora/`, or a fresh `@lunora/<name>` package, is done with `vis generate` (templates at `.vis/templates/lunora-*.ts`). There is no `lunora new` subcommand.

```bash
vis generate lunora-query --name=listMessages              # → lunora/listMessages.ts
vis generate lunora-mutation --name=sendMessage
vis generate lunora-action --name=syncWithStripe
vis generate lunora-http-route --name=stripeWebhook        # → lunora/stripeWebhook.ts (HTTP route)
vis generate lunora-table --name=invoices                  # AST-merges into lunora/schema.ts
vis generate lunora-cron --name='clear presence'           # AST-appends to lunora/crons.ts
vis generate lunora-container --name=transcoder            # → lunora/containers.ts + Dockerfile, wires worker entry
vis generate lunora-workflow --name=orderPipeline          # appends to lunora/workflows.ts, wires worker entry
vis generate lunora-queue --name=emailQueue                # producer + queue() consumer
vis generate lunora-step --name=chargeOrder                # reusable defineStep, run via ctx.runStep
vis generate lunora-agent --name=support                   # defineAgent, appends to lunora/agents.ts (@lunora/agent)
vis generate lunora-flags                                  # → lunora/flags.ts singleton (@lunora/flags); refuses if it exists
vis generate lunora-auth-do                                # → lunora/auth-do.ts singleton (DO-backed auth mode); refuses if it exists
vis generate lunora-collections                            # → lunora/collections.ts (@lunora/db)
vis generate lunora-package --name=foo --description='…'   # → packages/foo/
vis generate --list                                         # list all generators
```

**`--name` flag:** vis parses space-separated `--name listMessages` as `--name=true` + a stray positional. **Always use `--name=value`** (same for any string option on `vis generate`).

End-user scaffolding (`lunora init`) is unaffected — it fetches whole-project templates remotely via `giget` from `gh:anolilab/lunora/templates/<type>#alpha`.

