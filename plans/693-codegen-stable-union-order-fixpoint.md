# Plan 693 — Codegen: render union types in a stable order so the fixpoint converges on the first pass

**Baseline:** `origin/alpha` at `83a99449e` (2026-11-28). **Status:** TODO
**Priority / effort / risk:** P1 / M / MED. **Category:** performance. **Depends on:** none.
**Source:** performance audit 2026-11-28, see [`audit-2026-11-28-perf-findings.md`](./audit-2026-11-28-perf-findings.md).

> Executor: this file is self-contained. Read it end to end, run the drift check, then work the steps in
> order. If the cited code differs so much that a step no longer applies, or a STOP condition is met,
> stop and report; do not improvise. Repository rules are in `CLAUDE.md` at the repo root.

## 0. Headline finding

Every codegen run that follows an edit, and every cold run, does two inference passes more than it
needs. Measured with the built `@lunora/codegen` on a copy of `apps/cloud` (126 `lunora/` files): 5 of 5
comment-only edits and 3 of 3 cold runs with an unchanged `_generated/` ran two extra passes, 0.9–1.4 s
of a 2.1–2.7 s run. It hits the Vite and Rspack watchers, `lunora dev`, `lunora codegen` and Studio edits.

Cause: the fixpoint stops only when the rendered `api.ts`, `internal.ts` and `functions.ts` equal the
in-memory copies byte for byte, and return types are rendered with `Type.getText`. TypeScript orders
union members by internal type id, which depends on the order a checker happened to create them, and
every edit or sync builds a new checker. Captured: `kind: "logs" | "metric" | "stat" | "traces"` became
`kind: "stat" | "metric" | "traces" | "logs"`, then flipped back on the next pass: render A, B, A, stop.

## 1. Current state

- `packages/codegen/src/run-codegen.ts`, inside `inferToFixpoint`:

```ts
if (pass >= MAX_INFERENCE_PASSES || rendered.every(([path, content]) => projectFileMatches(project, path, content))) {
    return { apiContent, erased, functions, functionModulesContent, functionsContent, httpRoutes, internalContent, mutators };
}

for (const [path, content] of rendered) {
    syncProjectFile(project, path, content);
}
```

and above it: `const MAX_INFERENCE_PASSES = 8;` with the comment "Cold trees were measured converging
on the fourth pass", which is probably this oscillation.

- `packages/codegen/src/discover/functions/unwrap-handler-return.ts`, `renderReturnType`:
  `const rendered = returnType.getText(handler);`
- Other places that turn a `Type` into text for generated output (find all with
  `git grep -n "\.getText(" packages/codegen/src/discover/functions`):
  `internal/type-expansion.ts` (`return type.getText(node);`), `internal/published-function.ts`
  (`const tsType = type.getText(at);` and a literal branch), `resolve-standard-schema-type.ts`
  (`const rendered = outputType.getText(node);`), `internal/name-rendering.ts` (`printed ??= type.getText(node);`).
  The auditor's trial that sorted only string-literal unions inside one of these still left a second
  difference from another render path, so all of them matter.

Drift check: `git grep -n "projectFileMatches(project, path, content)" packages/codegen/src/run-codegen.ts`
finds the convergence line; `git grep -n "returnType.getText(handler)" packages/codegen/src` finds one line.

## 2. Steps

1. **Reproduce first, as a test.** In `packages/codegen/__tests__` (follow `run-codegen.test.ts` and
   `run-codegen-cold-start.test.ts` for fixtures; the fixture needs a tsconfig and a resolvable
   `@lunora/server`, see how those tests set one up), build a small app whose handlers return object
   types with string-literal unions declared in more than one module and used in different orders, run
   codegen once, then make a comment-only edit, refresh and run again while counting inference passes
   (count calls of the `discover` callback or expose the pass count on the result for tests only if there
   is no seam; prefer an existing seam). The test asserts one pass after a comment-only edit and that two
   consecutive runs produce byte-identical output. It must be red on the current code. If you cannot make
   it red after a serious attempt (several union shapes, an edit that forces a new checker), STOP and
   report what you tried: the fix must not go in unproven.
2. **Canonicalise rendered type text in one place.** Add one helper (in `packages/codegen/src/discover/functions/internal/`)
   that takes rendered type text and returns it with every union's members in a canonical order: parse
   the text as a type (`ts.createSourceFile` on `type T = <text>;`), visit every `UnionTypeNode` at any
   depth, sort its members by their own canonical text with a plain code-unit comparison (not
   `localeCompare`), and print the result so that text without unions comes back unchanged byte for byte
   (if the printer reformats, splice sorted member texts back into the original string by position
   instead of re-printing the whole type). Do not reorder intersections, tuples, overloads, object
   members, or function parameters. `undefined` and `null` members sort like any other member.
   If the text does not parse as a type, return it unchanged.
3. **Apply it at every render site** listed in section 1 and any other site in `packages/codegen/src`
   whose text reaches `api.ts`, `internal.ts`, `functions.ts` or the lazy function modules. Sites that
   only compare or test text (`argument-taint.ts`) do not need it.
4. **Regenerate what changes once.** Sorted unions change generated text one time. Regenerate golden
   fixtures and every `examples/*/lunora/_generated`, `apps/*/lunora/_generated` and template copy with
   the repo's own generators (read `.agents/docs/workflow.md` and `.agents/docs/testing.md` for the
   commands; never hand-edit generated files). List every regenerated file in the report and confirm each
   diff is only a reordering of union members.
5. **Correct the comment** on `MAX_INFERENCE_PASSES` if your measurements show cold trees now converge
   earlier; say what you measured. Do not change the constant.

## 3. Tests

- The step 1 test, red before, green after.
- Unit tests for the helper: nested unions inside object, array, tuple, generic argument, function return
  and template literal positions; a union containing object literal types; string literals containing
  `|`, quotes and `}`; text without unions returned unchanged; unparsable text returned unchanged;
  idempotence (`f(f(x)) === f(x)`).

## Verification (all must pass)

- `pnpm install --frozen-lockfile`; `pnpm --filter "@lunora/codegen..." run build`
- `pnpm --filter "@lunora/codegen" run test`: all pass
- `pnpm --filter "@lunora/codegen" run lint:types`; ESLint and Prettier clean on touched files
- Every regenerated file's diff is union reordering only (`git diff --stat` plus a spot read of each)
- Typecheck two examples whose `_generated` changed (their own `lint:types` or `tsc --noEmit` script)
- Report pass counts and timings before and after for the step 1 fixture, cold and after an edit
- Do not run `build:packages`, `test:workerd` or the full `pnpm run test`

## Out of scope

- `packages/codegen/src/discover/ast.ts`, `packages/codegen/src/codegen-project.ts`,
  `packages/codegen/src/discover/unregistered-procedures.ts`: edited by open pull requests (#1752, #1754).
- Changing the convergence check to compare a canonical form instead: only if step 2 cannot be made
  byte-stable; then STOP and report first.
- The 8 non-JS SDK generators, unless a generated SDK fixture embeds the reordered text (then regenerate
  it with `bash sdks/generated-check.sh`'s generator and say so).

## STOP conditions

- Step 1 cannot be made red.
- After the fix a run still takes more than one pass on the fixture: report which file's text still
  differs between passes and the differing fragment; do not add a second mechanism.
- A regenerated file changes in any way other than union member order.

## Maintenance note

Any new code path that renders a TypeScript type into generated output must go through the helper, or
the oscillation returns silently; the step 1 test is the guard. Sorting is by code unit so output does
not depend on the machine's locale.
