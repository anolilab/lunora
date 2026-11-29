# Plan 697 — A codegen error in watch mode no longer makes the fixing save a cold start

**Baseline:** `origin/alpha` at `d4e57ad5d` (2026-11-29). **Status:** TODO
**Priority / effort / risk:** P2 / S–M / MED. **Category:** performance. **Depends on:** none.
**Source:** performance audit 2026-11-28, see [`audit-2026-11-28-perf-findings.md`](./audit-2026-11-28-perf-findings.md).

> Executor: this file is self-contained. Read it end to end, run the drift check, then work the steps in
> order. If the cited code differs so much that a step no longer applies, or a STOP condition is met,
> stop and report; do not improvise. Repository rules are in `CLAUDE.md` at the repo root.

## 0. Headline finding

The Vite and Rspack plugins keep one ts-morph `Project` across saves so a save re-reads only what
changed. When a codegen run throws (a half-typed schema, a duplicate table name, any discovery error)
both plugins drop the Project, so the save that FIXES the error rebuilds the whole TypeScript program.
Measured on a 126-file app: 7–8 s for the fixing save against 2–3 s for a normal save. Errors while
typing are the common case in a dev session.

## 1. Current state

`packages/vite/src/codegen-plugin.ts`, `runWatchCodegen`:

```ts
if (cachedProject === undefined) {
    cachedProject = createCodegenProject(absoluteSchemaDirectory);
} else {
    refreshCodegenProject(cachedProject, absoluteSchemaDirectory);
}
…
const { outputDirectory } = runCodegenSafely(options, serverLogger, overlay, cachedProject);

if (outputDirectory === undefined) {
    // Codegen was skipped or threw — drop the (possibly partially
    // mutated) cache so the next run rebuilds from scratch rather
    // than risk emitting wrong code off a corrupted Project.
    cachedProject = undefined;

    return false;
}
```

`runCodegenSafely` returns `{}` when `schema.ts` is missing and `{ failure }` when `runCodegen` throws.

`packages/rspack/src/plugin.ts`, the `catch` of the codegen pass:

```ts
// … The Project is dropped because a run that threw may have left it
// partially mutated, and the fingerprint stays unset so the next
// compilation retries rather than replaying this finding forever.
this.#project.drop();
this.#lastFingerprint = undefined;
```

(A second `this.#project.drop()` earlier in the file reacts to a changed `tsconfig.json` or
`lunora.config.*`; that one is correct and stays.) `createReusableProject` in
`packages/rspack/src/codegen.ts` creates on first `get()` and calls `refreshCodegenProject` after.

What codegen does to the Project (`packages/codegen/src`): discovery only reads it, adding a source
file it needs with `project.getSourceFile(p) ?? project.addSourceFileAtPath(p)`. The only writes are in
`run-codegen-files.ts`, `syncProjectFile`, which points the Project's copy of a generated file at new
content (`createSourceFile` or `existing.replaceWithText(content)`) so later inference passes see it; the
same content is written to disk with `writeIfChanged`. `refreshCodegenProject`
(`codegen-project.ts`) re-reads from disk every source file the Project holds
(`sourceFile.refreshFromFileSystemSync()` for each non-`node_modules` file, removing files that are
gone), which is why a successful warm run can trust the Project.

So after a throw the Project can differ from a fresh one in exactly one way: a generated file whose
in-Project text is ahead of the disk. The next `refreshCodegenProject` resets it from disk.

## 2. Target design

Keep the Project after a run that threw; let the next run's `refreshCodegenProject` re-sync it. Drop it
only when it cannot be trusted:

- `refreshCodegenProject` itself threw (the Project may be half-synced);
- (Rspack) the tsconfig or config change that already drops it.

Vite: `runWatchCodegen` must tell "refresh threw" from "codegen threw". Wrap only the refresh call so a
refresh failure drops the Project and is reported through the same logger/overlay path as a codegen
failure; a `{ failure }` or `{}` result from `runCodegenSafely` keeps `cachedProject`. Rspack: the same
split around `this.#project.get()` and the pass. Rewrite both comments to state the invariant: the
Project is kept because refresh re-reads every file from disk, and dropped when refresh fails.

Do not add an option. Do not change `@lunora/codegen`'s public API.

## 3. Steps

1. Drift check: confirm the excerpts. Then VERIFY the claim in §1 by reading
   `refreshCodegenProject` end to end: every source file the Project holds that is not in
   `node_modules` is either refreshed from disk or removed, including files under `_generated/`. Also
   read `runCodegen` (`run-codegen.ts`) for any other state kept per Project in module-level
   `WeakMap`s (`rg -n "new WeakMap" packages/codegen/src`) and confirm each is either reset by
   `refreshCodegenProject` or valid after a throw. If a generated file can stay ahead of disk after a
   refresh, or a per-Project cache can hold a half-built value after a throw, STOP and report which.
2. Write the equivalence test (§4) in `packages/codegen/__tests__/` first; it should already pass or
   fail on the codegen side alone, independent of the plugins. If it fails, STOP: the premise is wrong.
3. Change the Vite plugin, then the Rspack plugin, with their tests.
4. Run §5.

## 4. Tests

- **Equivalence (codegen package, new file `__tests__/codegen-project-after-throw.test.ts`).** In a
  temp copy of a fixture app (follow `__tests__/run-codegen-stable-union-order.test.ts` for how a
  fixture is copied and run): create a Project, run codegen (ok); break a source file so `runCodegen`
  throws (use a real discovery error, for example two tables with the same name, and separately a file
  with a syntax error if that throws); run on the same Project and assert it throws; fix the file;
  `refreshCodegenProject`; run again on the SAME Project. Assert every file under `_generated/` is
  byte-identical to what a FRESH Project produces for the fixed sources. Add one case where the throw
  happens after generated content was synced into the Project but before it reached disk: make the
  output directory's write fail for one file (for example by replacing a generated file with a
  directory of the same name), then remove the obstacle, refresh and compare again.
- **Vite (`packages/vite/__tests__`, find the existing test that covers `runWatchCodegen`/the watch
  regenerate path with `rg -n "createCodegenProject|refreshCodegenProject" packages/vite/__tests__`).**
  Count `createCodegenProject` calls (spy on the module export): a throwing save followed by a fixing
  save creates the Project once in total, and the fixing save emits. A refresh that throws drops it
  (the next save creates a new one).
- **Rspack (`packages/rspack/__tests__`).** Same count through `createReusableProject`.
- Each count test must go red when the old drop is put back; say that you watched it.

## 5. Verification

## Commands you will need

Run everything from the repo (worktree) root. `dist/` is not committed, so build the package and its workspace dependencies once before testing or type-checking.

| Purpose                       | Command                                                                                         | Expected on success |
| ----------------------------- | ----------------------------------------------------------------------------------------------- | ------------------- |
| Install (fresh worktree only) | `pnpm install --frozen-lockfile`                                                                | exit 0              |
| Build package + its deps      | `pnpm --filter "@lunora/codegen..." run build`                                                  | exit 0              |
| One test file                 | `pnpm --filter "@lunora/codegen" exec vitest run __tests__/codegen-project-after-throw.test.ts` | all pass            |
| Package tests                 | `pnpm --filter "@lunora/codegen" run test`                                                      | all pass            |
| Types                         | `pnpm --filter "@lunora/codegen" run lint:types`                                                | exit 0              |
| ESLint                        | `pnpm --filter "@lunora/codegen" run lint:eslint`                                               | exit 0, 0 warnings  |

The same build/test/types/ESLint commands for `@lunora/vite` and `@lunora/rspack` (build with
`pnpm --filter "@lunora/vite..." run build` and `pnpm --filter "@lunora/rspack..." run build`), and
`pnpm exec prettier --check` on changed files.

Done when: the three test groups pass; the three packages' suites, types and ESLint are clean;
`rg -n "cachedProject = undefined" packages/vite/src/codegen-plugin.ts` shows the drop only on the
refresh-failure path (and any pre-existing restart/close path you did not add).

## 6. Scope

In scope: `packages/vite/src/codegen-plugin.ts`, `packages/rspack/src/plugin.ts`,
`packages/rspack/src/codegen.ts` if the split needs it, tests in the three packages.

Out of scope: `packages/codegen/src` (read only; if the fix seems to need a change there, STOP), the
CLI's `lunora dev`/`codegen` commands, generated fixtures, `api-snapshots/`.

## 7. STOP conditions

Those in step 1 and step 2; and any existing watch-mode test that asserts a fresh Project after a
failure for a reason other than the comment quoted in §1.

## 8. Commit

`perf(vite): keep the codegen project after a failed run` (one commit; mention Rspack in the body).

## 9. Maintenance note

If codegen ever mutates the Project beyond generated files, or keeps per-Project state that a throw can
leave half-built, the equivalence test is where that shows; extend it rather than restoring the drop.
