# Plan 691 — Codegen: stop the quadratic export scan and the per-save re-read and re-resolve

**Baseline:** `origin/alpha` at `83a99449e` (2026-11-28). **Status:** TODO
**Priority / effort / risk:** P1 / S / LOW. **Category:** performance. **Depends on:** none.
**Source:** performance audit 2026-11-28, see [`audit-2026-11-28-perf-findings.md`](./audit-2026-11-28-perf-findings.md).

> Executor: this file is self-contained. Read it end to end, run the drift check, then work the steps in
> order. If the cited code differs so much that a step no longer applies, or a STOP condition is met,
> stop and report; do not improvise. Repository rules are in `CLAUDE.md` at the repo root.

## 0. Headline finding

Two costs paid on every codegen run in watch mode, measured on a copy of `apps/cloud` (126 `lunora/`
files) with the built `@lunora/codegen`:

- The re-export check calls `getExportedDeclarations()` once per export name, so a barrel is scanned
  quadratically. On a 277-export barrel (the registry auth UI copy-in) that is 246 ms per run against
  0.87 ms for one call. A no-op save is about 750 ms in total.
- Each refresh reads and SHA-256 hashes every tsconfig source (686 files, 7.8 MB: 27.8 ms, against 1.5 ms
  with an mtime+size key) and resolves every import again without a resolution cache (647 resolutions:
  26 ms, against 0.9 ms with one). Together about 50 ms of a 210 ms refresh.

## 1. Current state

- `packages/codegen/src/discover/unregistered-procedures.ts`:

```ts
const localValueSites = (source: SourceFile, exportName: string): boolean[] =>
    (source.getExportedDeclarations().get(exportName) ?? [])
        .filter(
            (declaration) => declaration.getSourceFile() === source && !Node.isInterfaceDeclaration(declaration) && !Node.isTypeAliasDeclaration(declaration),
        )
        .map(() => false);
```

and, in `isTypeOnlyExport`, per `export *` statement:
`target.getExportedDeclarations().has(exportName)`. `reExportFindings` loops
`for (const [exportName, declarations] of source.getExportedDeclarations())` and calls
`isTypeOnlyExport` for re-exported names, so every name recomputes the whole map.

- `packages/codegen/src/codegen-project.ts`, `analyzeSource(path, text, forceModules)`: the cache key is
  `${forceModules ? "force" : "auto"}:${createHash("sha256").update(text).digest("hex")}`, so the caller
  must read every file to learn that nothing changed.
- Same file, `reachedFiles(project, roots)`: `const resolvedImports = new Map(...)` is created per call
  and each miss runs `ts.resolveModuleName(fileName, filePath, options, ts.sys)` with no
  `ModuleResolutionCache`.

Drift check: `git grep -n "getExportedDeclarations()" packages/codegen/src/discover/unregistered-procedures.ts`
shows at least three call sites; `git grep -n "createHash(\"sha256\").update(text)" packages/codegen/src/codegen-project.ts`
finds one line; `git grep -n "ts.resolveModuleName" packages/codegen/src/codegen-project.ts` finds call sites
without a cache argument.

## 2. Steps (one commit each)

1. **Memoize exported declarations per source file for one discovery run.** In
   `unregistered-procedures.ts`, compute `getExportedDeclarations()` once per `SourceFile` and pass the
   memo (a `Map<SourceFile, ReadonlyMap<string, ExportedDeclarations[]>>` created by the function that
   starts the walk, or a `WeakMap` keyed by `compilerNode` the way `descendantsOfKind` in
   `packages/codegen/src/discover/ast.ts` does) into `localValueSites` and `isTypeOnlyExport`. The memo
   must not outlive one `runCodegen` call, because the project is refreshed between runs. Do not edit
   `discover/ast.ts` (another open pull request, #1752, edits it); read it only as the pattern.
2. **Key the source analysis on stat first.** In `codegen-project.ts`, find where `analyzeSource` is
   called during a refresh and avoid the read: keep `{ mtimeMs, size }` per path beside the cached
   analysis, and only read and hash when the stat differs. Keep the content hash as the tiebreak after a
   stat change (so a touched but unchanged file still hits the cache). Never trust stat alone to declare a
   file unchanged if the previous stat was taken within the same millisecond tick as a write the process
   itself made; if you cannot rule that out, hash when `Date.now() - mtimeMs` is under 2 s.
3. **One module-resolution cache per project.** Create a `ts.createModuleResolutionCache(cwd, (f) => f, options)`
   per `Project` (a module-level `WeakMap<Project, ...>`), pass it as the fifth argument to every
   `ts.resolveModuleName` in this file, and drop it when the tsconfig or compiler options change (find
   where the project is rebuilt or its options replaced). Keep the per-call `resolvedImports` map.

## 3. Tests

- `packages/codegen/__tests__/discover/unregistered-procedures.test.ts`: a barrel with many exports
  (generate 200 in the test) where `getExportedDeclarations` is spied on the barrel's `SourceFile`
  prototype or counted through a wrapper: called a bounded number of times (not once per name). Results
  for the existing cases must not change.
- `packages/codegen/__tests__/reused-project-refresh.test.ts` (follow its fixture): (a) a refresh with
  nothing changed reads no tsconfig source file (spy on the fs read the code uses); (b) an edit that
  changes a file's content is picked up; (c) an edit that keeps size and changes content is picked up
  (write, then set mtime forward with `utimes`; and the same-tick case from step 2); (d) adding a new
  module that an existing import now resolves to is picked up after the resolution cache exists (create
  `./x/index.ts` for an import of `./x` that previously failed to resolve).
- Each new test must fail without its fix.

## Verification (all must pass)

- `pnpm install --frozen-lockfile`; `pnpm --filter "@lunora/codegen..." run build`
- `pnpm --filter "@lunora/codegen" run test`: all pass (the suite is large; run it once at the end, and
  the touched test files alone while iterating)
- `pnpm --filter "@lunora/codegen" run lint:types`; ESLint and Prettier clean on touched files
- Golden fixtures and `examples/*/lunora/_generated` must not change: `git status --short` shows only the
  files you edited
- Report `getExportedDeclarations` call counts and refresh timings before and after from your tests

## Out of scope

- `packages/codegen/src/discover/ast.ts`, anything under `packages/config`, `packages/cli/src/commands/dev`:
  edited by the open pull request #1752.
- The fixpoint's extra inference passes (`run-codegen.ts`): plan-worthy on its own, not here.
- Vite and Rspack plugins.

## STOP conditions

- A stale resolution survives a file being added or removed in a test you cannot fix by invalidating the
  cache on refresh: drop step 3, keep steps 1 and 2, and report.
- Generated output changes for any fixture.

## Maintenance note

A cache that survives across refreshes is a correctness risk in a watcher: any new input that changes
resolution (tsconfig paths, package.json exports, a new file) must invalidate it. Reviewers should look
for that first.
