# @lunora/errors

The unified error layer for Lunora: one `LunoraError` base and a central catalog of error
**codes**, transport **statuses**, and actionable **hints**, surfaced consistently across the CLI,
the Vite overlay, the Studio UI, and the client SDK.

## Why

One `LunoraError` class and one catalog replace per-package `Error` subclasses and
`name === "…"` string-matching across the wire. A code maps to its transport status and title, and to a
"here's how to fix it" hint, wherever the error is rendered.

## Usage

```ts
import { LunoraError, isLunoraError, resolveHint } from "@lunora/errors";

// Code fills in status/title from the catalog; resolveHint(error) adds the fix.
throw new LunoraError("NOT_FOUND", `no message with id ${id}`);

// Attach structured data and an explicit actionable hint (otherwise resolveHint falls back to the catalog).
throw new LunoraError("TOO_MANY_REQUESTS", "slow down", { data: { retryAfterMs: 1_000 }, hint: "Retry after the delay in `data.retryAfterMs`." });

// Realm-safe structural guard (works on wire-decoded errors too; requires the
// `VisulimaError` brand, so a foreign error with code+status is not matched).
if (isLunoraError(error)) {
    console.log(error.code, error.status, error.hint);
}
```

Invariants participate too:

```ts
import { invariant, unreachable } from "@lunora/errors";

invariant(table !== undefined, `unknown table: ${name}`); // throws an INTERNAL LunoraError
```

`raise(code, message?, options?)` throws from expression position, where `throw` cannot go, and
narrows the value that flows through it:

```ts
import { raise } from "@lunora/errors";

const thread = (await ctx.db.get("threads", id)) ?? raise("NOT_FOUND", `thread ${id}`);
```

### Rendering

`LunoraError` mirrors `@visulima/error`'s error model (`type: "VisulimaError"` + `hint`/`title`/`loc`),
so `@visulima/error`'s `renderError` renders it — hint and all — directly. The CLI does this in
`@lunora/cli`'s `renderLunoraError` util; `@lunora/errors` itself stays free of the Node-only renderer.

## Exports

- `@lunora/errors` — `LunoraError`, `ERROR_CATALOG`, `isLunoraError`, `resolveHint`,
  `findSolutionByMessage`, `toErrorBody`, `invariant`, `raise`, `unreachable`, and the supporting types.
  **Zero-dependency; browser/workerd/Node-safe.**

See the [package docs](./docs/index.mdx) for the full list.
