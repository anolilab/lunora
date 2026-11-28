# Plan 690 — Stop probing for package managers on every CLI run

**Baseline:** `origin/alpha` at `83a99449e` (2026-11-28). **Status:** TODO
**Priority / effort / risk:** P1 / S / LOW. **Category:** performance. **Depends on:** none.
**Source:** performance audit 2026-11-28, see [`audit-2026-11-28-perf-findings.md`](./audit-2026-11-28-perf-findings.md).

> Executor: this file is self-contained. Read it end to end, run the drift check, then work the steps in
> order. If the cited code differs so much that a step no longer applies, or a STOP condition is met,
> stop and report; do not improvise. Repository rules are in `CLAUDE.md` at the repo root.

## 0. Headline finding

In a directory with no lock file and no `packageManager` field, when the CLI was not started through a
package manager (a global install, `node_modules/.bin/lunora`, a project not installed yet), every
`lunora` command spawns `pnpm --version`, `bun --version`, `yarn --version` and `npm --version` one after
another. Measured on the built CLI: `lunora --help` takes 925 ms instead of 234 ms; a `lunora dev` start
profile shows 1,549 ms in the probes (once while planning, once on exit, so Ctrl-C also waits).

## 1. Current state

- `packages/cli/src/cli.ts`, end of `runCli`, after the command has already run:

```ts
let manager: ReturnType<typeof detectPackageManager> | undefined;

try {
    manager = detectPackageManager(process.cwd());
} catch {
    // best-effort — leave `manager` undefined
}

await maybeNotifyUpdate({ current: VERSION, logger: createLogger(), manager });
```

`maybeNotifyUpdate` does nothing for version `0.0.0`, in CI, when stdout is not a TTY, or when the
user opted out, but the detection above runs before it can decide that.

- `packages/config/src/package-manager.ts`: `detectPackageManager(startDirectory)` tries the lock file /
  `packageManager` field (`findPackageManagerSync`), then `npm_config_user_agent`
  (`identifyInitiatingPackageManager`), then `detectInstalledManagers()`, which is
  `INSTALL_PREFERENCE.filter((manager) => probe(manager))`: it probes all four managers even though
  `detectPackageManager` only uses the first hit. The probe is
  `spawnSync(manager, ["--version"], { shell: process.platform === "win32", stdio: "ignore", timeout: 5000 })`.
  Nothing is cached; about 30 call sites call `detectPackageManager` (for example
  `packages/cli/src/commands/dev/plan.ts`, `planDevCommand`).

Drift check: `git grep -n "detectPackageManager(process.cwd())" packages/cli/src/cli.ts` finds one line,
and `git grep -n "INSTALL_PREFERENCE.filter" packages/config/src/package-manager.ts` finds one line.

## 2. Steps

1. **Decide before detecting.** In `packages/cli/src/cli.ts`, make the update notice resolve the manager
   only when it is going to print. Read `maybeNotifyUpdate` (find it with
   `git grep -n "maybeNotifyUpdate" packages/cli/src`) and change its `manager` input to a lazy
   `() => PackageManager | undefined` that it calls only after all of its own skip checks passed and an
   update is actually available. Keep the try/catch semantics (an undetectable manager means the notice
   names no install command). Do not export a second, eager variant.
2. **First hit wins.** In `packages/config/src/package-manager.ts`, `detectPackageManager` must stop at
   the first installed manager instead of probing all four: add a small internal helper that walks
   `INSTALL_PREFERENCE` and returns the first manager the probe accepts. `detectInstalledManagers` keeps
   returning the full list for the install prompt (`init`); do not change its result.
3. **Memoize per process.** Cache the result of `detectPackageManager` by resolved `startDirectory` in a
   module-level `Map` for the life of the process (a thrown "none found" is not cached). The injectable
   probe used by tests must bypass or key the cache so existing tests stay independent; read
   `packages/config/__tests__/package-manager.test.ts` and `package-manager-probe.test.ts` first and
   follow how they inject.

## 3. Tests

- `packages/config/__tests__/package-manager.test.ts` (follow the existing cases): with a probe spy and no
  lock file / user agent, `detectPackageManager` calls the probe once when the first manager is
  installed (it was four); a second call for the same directory calls the probe zero more times; a
  different directory is detected separately.
- `packages/cli/__tests__`: a test beside the existing update-notice tests (find them with
  `git grep -ln "maybeNotifyUpdate" packages/cli/__tests__`) proving the manager resolver is not called
  when the notice is skipped (non-TTY or CI), and is called when a notice is printed.
- Each new test must fail without its fix: revert the fix, watch it go red, restore.

## Verification (all must pass)

- `pnpm install --frozen-lockfile`; `pnpm --filter "@lunora/cli..." run build`
- `pnpm --filter "@lunora/config" run test` and `pnpm --filter "@lunora/cli" run test`: all pass
- `pnpm --filter "@lunora/config" run lint:types` and `pnpm --filter "@lunora/cli" run lint:types`: no errors
- ESLint and Prettier clean on touched files
- `pnpm run api:check` only if an exported signature changed; if it reports drift for `config` or `cli`,
  run `pnpm run api:update` after a fresh build and commit the snapshot
- Measurement, reported in the final report: in an empty temp directory outside any repo, with
  `npm_config_user_agent` unset, time `node <worktree>/packages/cli/dist/bin.mjs --help` five times before
  and after (use `git stash`-free comparison: measure on a build of the base commit first)

## Out of scope

- `packages/cli/src/commands/dev/handler.ts`, `packages/config/src/index.ts`, `infer-bindings.ts`,
  `replica-export-graph.ts`: another open pull request (#1752) edits them; do not touch them.
- Replacing `spawnSync` with a PATH lookup: a behaviour change on Windows shims; not in this plan.
- The other call sites of `detectPackageManager`: the memo covers them, do not edit them.

## STOP conditions

- `maybeNotifyUpdate` needs the manager before it can decide whether to print: report, do not restructure it.
- A test relies on `detectPackageManager` re-probing within one process: report which.

## Maintenance note

The memo is per process and per directory; a command that installs a package manager mid-run would
see the old answer. No command does today.
