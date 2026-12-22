## @lunora/errors [1.0.0-alpha.117](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.116...@lunora/errors@1.0.0-alpha.117) (2026-12-22)

- release every package

## @lunora/errors [1.0.0-alpha.116](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.115...@lunora/errors@1.0.0-alpha.116) (2026-12-22)

- feat(server): let a global table live in a named D1 database (#2066)

## @lunora/errors [1.0.0-alpha.115](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.114...@lunora/errors@1.0.0-alpha.115) (2026-12-22)

- feat(server): let a service call prove which app is calling (#2063)

## @lunora/errors [1.0.0-alpha.114](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.113...@lunora/errors@1.0.0-alpha.114) (2026-12-21)

- fix(do)!: give a refused socket frame its own TOO_MANY_FRAMES code (#2044)

## @lunora/errors [1.0.0-alpha.113](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.112...@lunora/errors@1.0.0-alpha.113) (2026-12-21)

- fix(codegen, server)!: refuse an rls policy for an undeclared table (#2036)

## @lunora/errors [1.0.0-alpha.112](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.111...@lunora/errors@1.0.0-alpha.112) (2026-12-20)

- refactor(do)!: take a topic's retention from the worker's subscribe call (#2000)

## @lunora/errors [1.0.0-alpha.111](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.110...@lunora/errors@1.0.0-alpha.111) (2026-12-20)

- feat(client): encrypt the persisted offline outbox and read cache at rest (#1991)

## @lunora/errors [1.0.0-alpha.110](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.109...@lunora/errors@1.0.0-alpha.110) (2026-12-20)

- feat(live): keep recent messages on opt-in topics (#1988)

## @lunora/errors [1.0.0-alpha.109](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.108...@lunora/errors@1.0.0-alpha.109) (2026-12-20)

- fix(client): tell the app when offline writes are dropped for a stale version (#1987)

## @lunora/errors [1.0.0-alpha.108](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.107...@lunora/errors@1.0.0-alpha.108) (2026-12-19)

- feat(privacy): add a c15t-compatible consent API (#1768)

## @lunora/errors [1.0.0-alpha.107](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.106...@lunora/errors@1.0.0-alpha.107) (2026-12-19)

- feat(live)!: add ctx.live.revoke to end a user's open subscriptions (#1968)

## @lunora/errors [1.0.0-alpha.106](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.105...@lunora/errors@1.0.0-alpha.106) (2026-12-18)

- fix(errors): warn on a custom code with no status (#1947)

## @lunora/errors [1.0.0-alpha.105](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.104...@lunora/errors@1.0.0-alpha.105) (2026-12-18)

- fix(shard-engine)!: replay soft-delete stamps as the mirror stored them (#1941)

## @lunora/errors [1.0.0-alpha.104](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.103...@lunora/errors@1.0.0-alpha.104) (2026-12-18)

- fix(shard-engine): replay remote-write updates as the rows the mirror stored (#1939)

## @lunora/errors [1.0.0-alpha.103](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.102...@lunora/errors@1.0.0-alpha.103) (2026-12-17)

- feat(cli): commit lunora dev mutations to deployed shards under --allow-remote-writes (#1930)

## @lunora/errors [1.0.0-alpha.102](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.101...@lunora/errors@1.0.0-alpha.102) (2026-12-17)

- feat(cli): follow deployed shard data live under lunora dev --remote-data (#1927)

## @lunora/errors [1.0.0-alpha.101](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.100...@lunora/errors@1.0.0-alpha.101) (2026-12-16)

- feat(server): add typed application events (#1898)

## @lunora/errors [1.0.0-alpha.100](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.99...@lunora/errors@1.0.0-alpha.100) (2026-12-15)

- fix(runtime): skip jurisdiction pin in local dev (#1889)

## @lunora/errors [1.0.0-alpha.99](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.98...@lunora/errors@1.0.0-alpha.99) (2026-12-10)

- feat!: add migrate and report-bug skills, default error docsUrl (#1869)

## @lunora/errors [1.0.0-alpha.98](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.97...@lunora/errors@1.0.0-alpha.98) (2026-12-05)

- fix(errors)!: use TOO_MANY_REQUESTS as the only 429 code (#1847)

## @lunora/errors [1.0.0-alpha.97](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.96...@lunora/errors@1.0.0-alpha.97) (2026-12-04)

- fix(auth): install only the better-auth plugins an app imports (#1827)

## @lunora/errors [1.0.0-alpha.96](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.95...@lunora/errors@1.0.0-alpha.96) (2026-12-01)

- deps(test)!: update vitest to 5 and CodSpeed to 6 (#1804)

## @lunora/errors [1.0.0-alpha.95](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.94...@lunora/errors@1.0.0-alpha.95) (2026-11-29)

- feat(server): add typed routes for the HTTP QUERY method (#1748)

## @lunora/errors [1.0.0-alpha.94](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.93...@lunora/errors@1.0.0-alpha.94) (2026-11-26)

- fix(auth)!: never drop an account column the app's schema declares (#1714)

## @lunora/errors [1.0.0-alpha.93](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.92...@lunora/errors@1.0.0-alpha.93) (2026-11-26)

- feat(auth): run the data steps and provision tables without the migrator (#1712)

## @lunora/errors [1.0.0-alpha.92](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.91...@lunora/errors@1.0.0-alpha.92) (2026-11-20)

- feat(cloud)!: lunora cloud control plane on workers for platforms (#85)

## @lunora/errors [1.0.0-alpha.91](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.90...@lunora/errors@1.0.0-alpha.91) (2026-11-14)

- security(scheduler): sign the timestamp and forwarded identity on dispatch (#1541)

## @lunora/errors [1.0.0-alpha.90](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.89...@lunora/errors@1.0.0-alpha.90) (2026-11-09)

- feat(cli): apply generated SQL migrations per stage (#1516)

## @lunora/errors [1.0.0-alpha.89](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.88...@lunora/errors@1.0.0-alpha.89) (2026-11-05)

- feat(d1): refuse unconfirmed destructive migration sql; fix the add-column race (#1489)

## @lunora/errors [1.0.0-alpha.88](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.87...@lunora/errors@1.0.0-alpha.88) (2026-11-05)

- feat(codegen): validate lunora.config; Access-aware health probe; env queue warning (#1492)

## @lunora/errors [1.0.0-alpha.87](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.86...@lunora/errors@1.0.0-alpha.87) (2026-11-05)

- fix(client): restart a paginated feed when the server refuses its cursor (#1496)

## @lunora/errors [1.0.0-alpha.86](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.85...@lunora/errors@1.0.0-alpha.86) (2026-11-05)

- fix(errors): keep the internal SQL_UNAVAILABLE code out of a published hint (#1495)

## @lunora/errors [1.0.0-alpha.85](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.84...@lunora/errors@1.0.0-alpha.85) (2026-11-02)

### Features

* **runtime:** named, revocable admin tokens ([#1402](https://github.com/anolilab/lunora/issues/1402)) ([6efd702](https://github.com/anolilab/lunora/commit/6efd70285fcfe0dd5525b298494bca771c3f6a8c))

## @lunora/errors [1.0.0-alpha.84](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.83...@lunora/errors@1.0.0-alpha.84) (2026-11-02)

### ⚠ BREAKING CHANGES

* `createBrowser`'s `launch`, `connect` and `sessions` options are removed;
pass `playwright: () => import("@cloudflare/playwright")` instead. `PlaywrightModuleLike` is
the loaded module's type.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* perf(payment): load provider SDKs on first use

Every provider adapter took a constructed client, so an app built it at the top of its Worker
entry (`import Stripe from "stripe"`). That put the SDK in the startup graph of every isolate,
eager and lazy builds alike: `stripe` alone is 197 modules / ~1 MiB.

`client` is now a loader, `() => Client | Promise<Client>`, awaited by the first provider call
and reused for the adapter's life (`shared/lazy-value.ts`), so the app `import()`s the SDK
inside it. `identifier` and `capabilities` stay static: the facade reads them synchronously.
A rejected load reaches that call unchanged and the next call retries. Applies to all five
adapters (Stripe, Polar, Autumn, Creem, Dodo Payments); `createAutumnFeatures` is unchanged.
* `create{Stripe,Polar,Autumn,Creem,DodoPayments}Adapter({ client })` takes a
loader, e.g. `client: async () => new (await import("stripe")).default(key, opts)`, not a
client instance.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* perf(hyperdrive): build the SQL driver on the first query

`fromPostgresJs` / `fromNodePg` / `fromMysql2` wrapped a driver instance, so the `.hyperdrive()`
thunk had to `import postgres from "postgres"` at the top of the Worker entry and every isolate
evaluated the driver at startup.

They now take a loader returning the driver, run on the first query and reused
(`shared/lazy-value.ts`); the app `import()`s the driver inside it, and a `pg` loader can
`await client.connect()` first. A rejected load fails that query unchanged and the next one
retries. `buildPgExec(fromPostgresJs(...))` for `.hyperdriveGlobal` takes the same form.
`buildMysqlExec` still takes the raw mysql2 connection: it checks the connection's flags
synchronously.
* `fromPostgresJs`, `fromNodePg` and `fromMysql2` take a loader
(`() => driver | Promise<driver>`), not a driver.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* perf(mcp): load the MCP SDK per request in the HTTP handlers

`createMcpFetchHandler` and `createAuthedMcpFetchHandler` imported `createLunoraMcpServer`, and
`serveStateless` the Streamable-HTTP transport, at module scope. A Worker that mounted an MCP
endpoint from `@lunora/mcp/worker` therefore evaluated `@modelcontextprotocol/sdk` (203
modules / ~1 MiB with its validators) at startup.

The handlers now `import()` the server module per request and `serveStateless` loads the
transport per call; the module cache makes every load after the first free. Option validation
and the admin client move to `server-options.ts`, which does not touch the SDK, so a
misconfigured handler still throws when it is built. All of this runs on the Worker, not in a
Durable Object.

`createToolServer`, `createPaidMcpServer` and `createFunctionMcpServer` still build a `Server`
synchronously and keep the SDK eager for apps that use them.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(codegen): point the browser and sql diagnostics at the loaders

The `.browser()` doc and the `ctx.browser` / `ctx.sql` missing-thunk messages, the
`.hyperdriveGlobal()` builder doc and its `wrangler-project` diagnostic named the removed
`createBrowser({ launch })` option and a driver built at module scope. They now show the loader
forms (`playwright: () => import("@cloudflare/playwright")`,
`fromPostgresJs(async () => (await import("postgres")).default(...))`), so the fix a diagnostic
suggests compiles and keeps the SDK out of the startup graph.

The codegen API snapshot also picks up `lazyFunctions` and the `lazy` option of `emitAgents` /
`emitWorkflows`, which the phase-2 commits on this branch added without re-snapshotting.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* test(startup): keep integration SDKs out of the startup graph

The startup gate's fixture now also wires `.browser()`, `.payment()` with Stripe,
`.hyperdrive()` with postgres.js and an `@lunora/mcp/worker` handler, each through its
documented loader. The gate also fails, in eager and lazy runs alike, when any of
`@cloudflare/playwright`, `stripe`, `postgres` or `@modelcontextprotocol/sdk` is statically
reachable from the entry, and prints the import chain that reached it.

That check follows only modules that put bytes in the bundle, plus pure re-export barrels.
The metafile keeps a barrel's edge to a module esbuild dropped: `@lunora/mcp/worker`
re-exports `createToolServer`, whose `Server` import is never evaluated by an app that mounts
only `createMcpFetchHandler`. The module/byte count is unchanged in method, so it still
includes those dropped modules (~198 MCP modules).

Same fixture, local `build:prod` (static graph, modules / KiB):

  eager build: static SDK imports 1,709 / 11,456 -> loaders 1,223 / 7,213
  lazy build:  static SDK imports 1,299 /  9,100 -> loaders   808 / 4,801

The lazy "before" ran on the old package builds; the eager "before" ran the old wiring against
the new builds, so its MCP share is about 5 modules low. Lazy-build attribution before:
`@cloudflare/playwright` 278 / 3,167, `stripe` 197 / 999, MCP SDK via `@lunora/mcp`
203 / 992, `postgres` 11 / 76. The old wiring, or reverting the `createMcpFetchHandler`
deferral, fails the gate. Baseline moves from 995 / 6,104 KiB (fixture without integrations)
to 1,223 / 7,213 KiB (`worker-startup.json`). Plan 490 records phase 3, the input-gate
reasoning (incl. `.hyperdriveGlobal` on mutation paths) and what stays eager.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* refactor(payment): restore adapter notes and check the secret first

Put back the merchant-of-record notes on cancelPayment that the loader change dropped, check
the Stripe webhook secret before loading the client as the eager version did, and rewrap the
doc comments the loader edits left overlong.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* perf(mcp): build every MCP server with the SDK loaded on first use

`createToolServer`, `createFunctionMcpServer` and `createPaidMcpServer` imported
`@modelcontextprotocol/sdk` at module scope, and `@lunora/mcp/worker` re-exports them, so a Worker
using any of them evaluated the SDK (~200 modules / ~1 MiB) at startup.

The builders now load `Server` and the request schemas through one `import()` (`src/sdk.ts`):
`createToolServer`, `createFunctionMcpServer`, `createDocsMcpServer` and `createLocalMcpServer`
are async. `createPaidMcpServer` keeps its synchronous API, since apps create it and register
tools at module scope: registration no longer compiles the input schema, the first request
compiles it (the validator is part of the SDK) and builds the server. The function server still
checks the OpenRPC document before it loads the SDK. A new test fails if the worker entry
statically imports the SDK again.
* `createToolServer`, `createFunctionMcpServer`, `createDocsMcpServer` and
`createLocalMcpServer` return `Promise<Server>`; await them. A malformed OpenRPC document now
rejects the `createFunctionMcpServer` promise instead of throwing.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* perf(hyperdrive): load mysql2 for .hyperdriveGlobal on the first statement

`buildMysqlExec` took a built `mysql2/promise` connection because it checked the connection's
`CLIENT_FOUND_ROWS` flag synchronously, so a MySQL `.hyperdriveGlobal` app imported `mysql2` at the
top of its entry and every isolate evaluated it at startup.

`buildMysqlExec` and `createMysqlGlobalCtxDb` now take a loader, like `fromMysql2`. It runs on the
first statement and is reused; the flag check runs when it resolves, before any statement. A
connection without the flag fails that statement and is not kept, so every later statement fails
the same way rather than running unguarded. Nothing is loaded when the exec is built: the shard
builds it with the ctx, possibly before the mutation's input-gated span, and the import has to start
inside that span, as with `buildPgExec(fromPostgresJs(load))`.
* `buildMysqlExec` and `createMysqlGlobalCtxDb` take a loader
(`() => connection | Promise<connection>`), not a connection, and report a missing
`CLIENT_FOUND_ROWS` flag by failing the first statement instead of throwing at construction.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* perf(payment): take the Autumn features client as a loader

`createAutumnFeatures` only imports `autumn-js` as a type, but it took a built client, so an app
that created the facade at module scope had to construct the `Autumn` client there and evaluated
the SDK at startup; the docs told apps to build it inside each handler instead.

It now takes the same loader as `createAutumnAdapter`, run on the first call and reused, with a
failed load retried on the next call. One loader can feed both.
* `createAutumnFeatures({ client })` takes a loader
(`() => client | Promise<client>`), not a client.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* feat(cli): smoke-load the integration SDKs an app loads with import()

The integration loaders (`playwright: () => import("@cloudflare/playwright")`, a payment `client`
or Hyperdrive driver that imports `stripe`, `postgres` or `mysql2/promise` inside it) move an SDK's
module evaluation to its first use, in eager builds too. An SDK that throws while evaluating in
workerd would fail its first request instead of the deploy, and the smoke check could not see it:
the loaders are app-supplied closures that generated code never names.

`collectIntegrationModules` walks the Worker's own files (the entry, what it imports, and the
schema directory without `_generated`) and returns the package specifiers of their literal
`import()` calls that are installed in the project. The smoke entry gives each one a literal
`import()` and reports the ones that fail, next to the lazy function modules. The check now runs
when either exists, so an eager app with integration loaders is checked before `build`, `deploy`
and `prepare`; an eager app without them still is not.

Not covered: an SDK a package loads for itself (the MCP SDK inside `@lunora/mcp`), and projects
the check already skips (containers, a Hyperdrive binding with no local database).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* test(startup): cover every MCP server builder and mysql2 in the gate

The reference app now also wires `.hyperdriveGlobal` on MySQL (a table with
`.global({ backend: "hyperdrive" })`, `buildMysqlExec` with a `mysql2/promise` loader) and every
`@lunora/mcp/worker` server: `createToolServer` and `createFunctionMcpServer` awaited in `fetch`,
and a `createPaidMcpServer` given a tool at module scope. `mysql2` joins the forbidden SDKs. The
fixture has to call each builder, since esbuild drops one it never calls and a static SDK import
in it would go unseen.

Restoring the synchronous `createToolServer` (1,377 modules) or `createPaidMcpServer` (1,387), or a
static `mysql2` import in the entry, fails the gate. The baseline moves to 1,239 modules /
7,080 KiB (from 1,223 / 7,213): the `.hyperdriveGlobal` store adds modules, and the
`@lunora/mcp/worker` barrel no longer carries static SDK edges.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* docs(plans): record the remaining integration deferrals in plan 490

The MCP server builders, `.hyperdriveGlobal` on MySQL and `createAutumnFeatures` now load their SDK
on first use, the smoke-load evaluates the packages an app loads with `import()`, and the gate
fixture covers them. §3.2 replaces its "remaining eager" list with that, the new gate numbers, and
the input-gate reasoning for `buildMysqlExec`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(mcp): compile a paid tool's schema on its own first call

Deferring the schema compiler to the first request compiled every registered tool's `inputSchema`
there, so one schema the validator could not compile failed every request, `tools/list`
included, where it used to throw at `tool()`. Each tool's schema now compiles on that tool's first
call and is kept per tool, so a bad schema fails only its own calls.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(cli): smoke-load only the import()s of files the Worker loads

The integration-module scan took every source file under the schema directory as a root, so a
colocated test or a seed script's Node-only `import()` would be evaluated in workerd and could
block a deploy. It now walks from the entry along relative imports only, passing through
`_generated` (which is how the entry reaches the function modules) without collecting from it.

Checked against a real `wrangler dev`: `lunora prepare` on examples/payment-demo evaluates
`stripe` cleanly, and blocks naming `import("boom")` for a package that throws at evaluation.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* style(hyperdrive): reflow the buildMysqlExec doc comment

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(cli): smoke-load a vite-built worker and name a hung step

On a project built by the Cloudflare Vite plugin (the saas template) the smoke check hung for
120s and blamed a module that never settles. Nothing was evaluated: the build leaves
.wrangler/deploy/config.json, which sends `wrangler dev` to the built, no_bundle
dist/server/wrangler.json, where the TypeScript smoke entry does not parse; with the source config
* global writes over a postgres.js client without
`begin()` or a single mysql2 connection are refused instead of being
written non-atomically. Pass a mysql2 pool or a client with `begin()`.
The upgrade guide and the hyperdrive docs record the change.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* test(hyperdrive): run the MySQL integration suite on a pool

The harness handed one mysql2 connection to the global exec, which the
transaction guard now refuses. It builds the exec from a pool, so the
atomic path (including the lease CAS and the uncommitted-seq read) runs
over real transactions, and a new test shows a single connection is
refused with GLOBAL_TRANSACTION_UNSUPPORTED. Also records the new error
code in the errors API snapshot.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(cli): resolve every * in an import target, escape spliced literals

- A subpath import target substitutes every `*`, as Node does, not only
  the first.
- The smoke Worker entry quotes specifiers and paths through the shared
  literal helper, which also escapes `<`, `>`, `/`, U+2028 and U+2029.
- The startup gate checks a barrel one statement at a time. The single
  anchored regex backtracked exponentially: 3.4 s at 14 repeated
  `export*` tokens, 66 s at 18. The sticky matcher gives the same answers
  in under a millisecond.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(cli): scan SDK loaders the way the bundler resolves them

The integration-module walk picked a different file than the Worker loads in several cases, so an
SDK loader could go unchecked, or an unused one could block a deploy.

- a subpath import whose captured text held `$&` or `$$` was expanded by replaceAll; a replacer
  function inserts it as written
- an exact `imports` key now wins over a pattern declared before it, as in Node
- a `types` condition is skipped when choosing the runtime target of an `imports` entry
- `import { type X }` and `export { type X } from` are erased unless verbatimModuleSyntax is set
- the smoke entry stubs the classes of the config deploy runs against, not the default config
- class names with Unicode letters are accepted as identifiers
- the functions answer must carry this run's id, like every other step
- integration failures are capped at ten in the error, with a count of the rest

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(mcp): return a schema the validator cannot run as a tool error

A paid server compiled and ran a tool's inputSchema outside the try that turns failures into
isError results, so a schema the validator rejects surfaced as a JSON-RPC protocol error. It is now
answered as a tool result like any other handler failure.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(payment): reject a Dodo partial refund before loading the client

refundPayment awaited the client loader before rejecting an amount-based refund, so a failing or
hanging loader masked the unsupported-partial-refund error. The check now runs first.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* docs(hyperdrive): say a global write without a transaction fails

The skill and two doc comments still said a single mysql2 connection, or a postgres.js client
without begin(), commits companions one statement at a time. Those writes now reject with
GLOBAL_TRANSACTION_UNSUPPORTED before writing anything.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(scripts): do not link an SDK the startup fixture already has

The fixture linked each integration SDK after the host's @cloudflare packages, so a host that
carries @cloudflare/playwright made the second symlink throw EEXIST before the check ran.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* docs(errors): regenerate the error reference for the new catalog code

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

### Performance Improvements

* load integration SDKs on first use instead of at worker startup ([#1423](https://github.com/anolilab/lunora/issues/1423)) ([d3bd332](https://github.com/anolilab/lunora/commit/d3bd3321039db1e8f51f26ad0a35ca72f71d885c)), closes [#tanstack-router-entry](https://github.com/anolilab/lunora/issues/tanstack-router-entry) [#-imports](https://github.com/anolilab/lunora/issues/-imports)

## @lunora/errors [1.0.0-alpha.83](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.82...@lunora/errors@1.0.0-alpha.83) (2026-11-02)

### Features

* **shard-engine,do:** read-byte cap, near-limit and unawaited-work warnings, scheduler lag ([#1398](https://github.com/anolilab/lunora/issues/1398)) ([19a42b8](https://github.com/anolilab/lunora/commit/19a42b8c9adf9ecf99b85eab27ceb954a2310687))

## @lunora/errors [1.0.0-alpha.82](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.81...@lunora/errors@1.0.0-alpha.82) (2026-11-02)

### ⚠ BREAKING CHANGES

* `rls()` and `mask()` return `PolicyMiddleware` instead of
`Middleware<Context, Context>`.
* `RegisteredQuery`/`RegisteredMutation`/`RegisteredAction`
now mean public functions; `internal*` builders return the new
`RegisteredInternal*` types.
* a function re-exported from a published package and typed
as a bare `RegisteredFunction` now fails codegen, since its visibility is
unknown.
* `PresenceComponent.extension` is required.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix: keep published functions paid, sensitive and policy-checked

- Load every module re-exporting a function from a published package
  eagerly under lazy functions. A declaration-file type cannot say whether
  the function is paid, what its `.meta()` is, or which args are
  `v.sensitive`, so an unloaded stub let a paid call dispatch free and
  reported no meta.
- Mark those functions' client references sensitive, since `v.sensitive`
  leaves no trace in the type and guessing otherwise could persist a secret
  in the offline queue.
- Keep the policy's required context in `PolicyMiddleware`, so attaching
  `rls()` / `mask()` to a procedure context lacking a field the policies
  read is a type error again. `RlsContextIn` is exported so such a policy
  context can be written.
- Match a package factory by symbol, not by name.
- Treat a `__proto__` key as non-literal; it sets a prototype instead.
- Encode each function's meta separately in the admin listing and flag an
  unencodable one (`metaUnencodable`) instead of failing the whole response.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(codegen): gate factory calls and tighten published-function discovery

- Call a package factory during extension resolution only when its declared
  return type carries a schema extension (`extension` with `tables`), so a
  side-effecting package export the source happens to call is never run.
- Map `Id<"table">` arguments of published functions to the `id` kind, so
  OpenAPI and the SDKs keep their string schema.
- Count `const { functions } = x` and `x["functions"]` as reading a
  component's functions, and warn about an unwired component once per
  codegen run instead of once per inference pass.
- Declare `sensitiveArgs` on the generated registry type whenever the shard
  masks sensitive arguments, including for type-derived functions, so the
  generated shard typechecks.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(codegen): resolve default and namespace factories, freeze stub meta

- Resolve `.extend(component.extension)` when the factory behind the
  component is a default import (`import defineX from "pkg"`) or is called
  through a namespace import (`pkg.defineX(...)`), not only a named import.
- Emit a lazy stub's `.meta()` deep-frozen, matching the builder's copy on
  the loaded function, so a reader cannot mutate it before the module loads.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(codegen): keep package tables' ttl, geo indexes and global backend

A schema extension read from an installed package lost three table
declarations without a warning: its `.ttl(...)` policy (no expiry sweep was
generated), its geo indexes (absent from metadata and types), and a
Hyperdrive global backend (wired as D1). The runtime builder exposes all
three in the IR's own shape, so they are now carried over; a global table
without a backend normalises to D1, as on the AST path.

Lazy-stub `.meta()` also keeps `Infinity`, `NaN` and `-0`, which
`JSON.stringify` rewrote, and an overflowing numeric literal (`1e999`) now
reads as `Infinity` rather than `NaN`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix: discover published streams, keep memory tables, align test harness

- Discover a `.stream()` function re-exported from a published package,
  with its chunk type from the handler's `AsyncIterable<R>`.
  `RegisteredStream` gains the same visibility type parameter as the other
  registration types, so an internal stream is typed as one.
- Stop marking an argument-free published function sensitive: with nothing
  to leak it may queue offline. Discovery now refuses a published function
  whose args type does not list its keys (`any`, an index signature), so an
  empty args map is proven empty.
- Carry a package table's `.memory()` flag through runtime introspection,
  so its rows are still cleared on wake.
- Type the test harness's top-level `query`/`mutation`/`action`/`subscribe`
  as public-only again: they reject internal functions at runtime, as
  production does, and now reject them at compile time too.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(codegen): carry every package table flag the IR models

Runtime introspection of a package schema extension still dropped table
declarations that have an IR field:

- `.softDelete()`: the TTL sweep could not skip tombstones, so expired
  deleted rows kept the alarm rescheduling.
- `.public()`: under `.rls("required")` the table would be refused at
  runtime.
- `.commitOrdered()` and a declared aggregate index.

They are now mapped like the AST path maps them. An external source has no
introspectable IR, so it joins the dropped-feature warning instead of
vanishing.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix: route published lifecycle hooks and keep package source tables

- `onConnect`, `onDisconnect` and `onShardInit` now return their moment in
  the type (`RegisteredLifecycleHook & { readonly lifecycle: "connect" }`),
  so a hook a published component ships through them can be routed. A hook
  whose declared type hides its moment fails codegen with advice that fits
  a hook, instead of the visibility message meant for procedures.
- Carry a package table's `.source(...)` definition through runtime
  introspection (binding, columns, mode, query and the reconcile, soft
  delete and tenant markers the lints read), so the shard still polls and
  bootstraps it. It previously only warned.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(codegen): type published byte arguments as bytes, not objects

A published function's `v.bytes()` argument parses to `ArrayBuffer`, a lib
interface the type mapper read as an object of its methods, so the client
api, OpenAPI, MCP schemas and SDKs described a plain JSON object the runtime
validator rejects. `ArrayBuffer` now maps to the `bytes` kind, and any other
object type with methods (`Date`) is carried as its TS text instead of a
bogus object shape.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* feat(codegen): convert package tables' relations, rank and vector indexes

A schema extension read from an installed package had its tables'
`.relations(...)`, `.rankIndex(...)` and inline `.vectorize(...)` replaced
with empty lists, with a warning, so the generated data model lacked the
relation helpers and index names. The runtime builder exposes all three in
the IR's own shapes, so they are converted like every other table
declaration; relation targets and the vector index owner stay bare and are
retargeted by the same namespacing the AST path uses. The dropped-feature
warning is gone, since nothing it covered is dropped any more.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(codegen): unwrap a published handler's direct Promise result

The published-function result type unwrapped `Promise<T>` only as a member
of a `Promise<T> | T` union, so a handler declared to return `Promise<T>`
directly gave its client reference a `Promise<T>` result, though dispatch
awaits the handler and returns `T`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix: keep dropped lifecycle hooks reported, refuse published rooms clearly

- `RegisteredLifecycleHook` is generic over its moment
  (`RegisteredLifecycleHook<"connect">`), and `onConnect`, `onDisconnect`
  and `onShardInit` return it. The previous anonymous intersection carried no
  type name, so the dropped-registration check no longer reported a hook
  exported through a factory, and it silently never fired. Hooks are also
  typed internal, as the runtime stamps them.
- A room re-exported from a published package now fails codegen with advice
  that fits a room (its name is not in the declared type, so it cannot be
  routed), instead of the procedure visibility message.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* refactor(codegen): read the published room channel property once

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix: require the internal marker wherever a type claims internal

Dispatch refuses a client call by the value's own `visibility` marker, but
for a published package codegen can only read the declared type. A type
like `RegisteredStream<A, R, "internal">` has an optional `visibility`, so a
value could omit the marker: codegen kept the function out of the client
api while dispatch still served it.

- `RegisteredInternalQuery`/`Mutation`/`Action` and the new
  `RegisteredInternalStream` require `visibility: "internal"`; internal
  builders return them.
- Codegen accepts a published internal function only when its type makes
  the marker required, and names the `RegisteredInternal*` types otherwise.
- `.extend(x.extension as T)` (or `satisfies`, parentheses) is unwrapped
  before resolution, so a cast no longer drops the extension.
* a published component that declares an internal function as
`RegisteredQuery<A, R, "internal">` (optional `visibility`) now fails
codegen; declare it with `RegisteredInternalQuery` and friends.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(codegen): keep package columns' sensitive marker and bigint literals

- Runtime introspection of a package schema extension dropped a column's
  `v.sensitive` marker, so a `v.sensitive(v.literal(secret))` column wrote
  the secret into every generated schema, which redact only on that flag.
  The marker is now carried, at every depth.
- A published argument typed by a bigint literal (`v.literal(5n)`) now
  keeps its exact-value constraint instead of falling back to an opaque
  type.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(codegen): keep published literal values out of generated schemas

A published function's argument is rebuilt from its declared type, which
cannot show `v.sensitive`. A literal there could be the very secret the
marker guards, and it reached generated OpenAPI/OpenRPC schemas as a
`const`. Type-derived literals are now marked sensitive, so the schemas keep
their type and drop the value; the client types still narrow to it.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(codegen): await every member of a published handler's result type

A handler declared `Promise<A> | B` gave its client reference `A` alone:
the result reader took the promise's type argument and dropped the other
members, though dispatch awaits whatever the handler returns. Each member is
now awaited and rendered through the shared return-type checks, joined
into one union.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix: record package columns' bounds without a false deploy block

Codegen read a package extension's tables at runtime and dropped every
`.min()`/`.max()`, so a bound added to or removed from a package column was
invisible to the deploy gate.

- Runtime introspection now marks such a column refined (and carries a
  string's `maxLength`), the way the AST path does.
- A package table's snapshot carries `refinementsRecorded`. A baseline
  without it never recorded those bounds, so the gate skips the refinement
  comparison for that table once instead of reporting every bound the
  column always had as newly gained; after one re-blessed baseline the check
  is live. An app's own tables are unaffected.
- `migrate generate` no longer reports a bound-only change as a column type
  change to fix with manual SQL: a `.min()` changes no column, and the
  deploy gate already reports what it means for stored values.

The payment-demo and privacy snapshots gain the bounds and the marker; the
gate reports no change between their previous and new snapshots.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(errors): register the published-function and procedure-meta codes

`PUBLISHED_FUNCTION_UNSUPPORTED`, `PUBLISHED_FUNCTION_VISIBILITY_UNKNOWN` and
`PROCEDURE_META_UNLOADED` were minted without a catalog entry, which the
repo-wide catalog registration test rejects. They are now catalogued (the two
codegen codes with the other build-time diagnostics, mapped to exit code 2
like them), and the generated error reference is regenerated.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(codegen): resolve documented component options, keep published kinds

- Fold numeric arithmetic over literal operands (`60 * 60 * 1000`) when
  evaluating a package factory's options, so the documented
  `defineActionCache({ ttlMs: 60 * 60 * 1000 })` and
  `defineDocumentHistory({ retentionMs: … })` wiring resolves its tables
  instead of dropping them. The skipped-extension hint names every
  standalone extension, not only presence's.
- A published function's `v.timestamp()`/`v.date()` argument maps to the
  timestamp kind, `v.object({})` to an empty object, and `v.geoPoint()` to
  geoPoint, read from the validator's own interface or the named value type
  where the parsed value type alone (`number`, `{}`, a plain object) loses
  them.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

### Bug Fixes

* close silent gaps in presence, policy typing and meta ([#1439](https://github.com/anolilab/lunora/issues/1439)) ([053213d](https://github.com/anolilab/lunora/commit/053213d99a83e0e1b88b9a155184993b35473fa4))

## @lunora/errors [1.0.0-alpha.81](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.80...@lunora/errors@1.0.0-alpha.81) (2026-10-31)

### ⚠ BREAKING CHANGES

* **do:** a socket admitted with an admin credential that also carries a user is now
re-authenticated with that credential. The worker's `/_lunora/ws/reauth` accepts the admin
credential (master bearer or the `?token=` ticket) with the same check as the upgrade and
exempts it from the per-shard user gate; the shard keeps such a socket only when its admin
binding still matches the current admin token and the worker verified an admin credential on
the request. Otherwise it closes the socket with 4005 (`IDENTITY_STALE`), and a user that is
gone or changed closes it with `identity_changed`, so the socket reconnects holding only what
the admin credential grants. The client presents a freshly minted ticket on re-auth for a
socket that upgraded with one. An admin client that does not present the credential loses an
admin socket that carries a user at its first window.

Before this, a Studio session on a shard its cookie user was not authorized for was refused
on every re-auth and reconnected every half window.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(do): keep re-auth from closing sockets it should not

- An admin socket is closed by a re-auth only when the request is the socket's owner or the
  worker verified an admin credential on it; any other caller gets the 404 it would for a
  socket it does not own, and cannot close the socket or learn it is an admin socket.
- A re-auth is refused for a passed revalidation window only. A passed credential expiry is
  what a same-user refresh exists to move, so it no longer drops the socket with 4001.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(do): refuse table-only subscribes on a socket that carries claims
* **do:** on a socket that carries a user or claims, a `subscribe` with no
`functionPath` (the legacy raw-delta path) is refused with `SUBSCRIPTION_FUNCTION_REQUIRED`
(400) before anything is stored or sent. Raw table deltas are not claim-scoped and nothing
can seed or reset such a view when the socket's claims change, so a legacy table client
could keep rows read under claims it no longer holds. An anonymous socket keeps accepting
table-only subscribes. `@lunora/client` always names the function and is unaffected.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(client): bound the ticket mint on re-auth and blank follower tabs on a claims change

- A ticketed socket's re-auth stops waiting for a ticket that never mints, within the same
  budget as opening the socket, so the request still goes out.
- When the claims change, the leader tells follower tabs to drop the values it relayed under
  the old claims; a refused re-subscribe relays only an error and would leave them the rows.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(do): decide changed claims before a stale credential on re-auth

A same-user re-auth with changed claims and an earlier or missing expiry was answered
STALE_CREDENTIAL and left the socket open under its old claims. Changed claims are decided
first, so the socket is closed whatever the refresh's age. An admin re-auth with a valid
admin credential now ignores a lapsed session cookie, as the admin upgrade does, instead of
refusing the admin credential.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(shard-engine): drop a lapsed relay seed, and make the lapse check cheap on fan-out

- A relay's shape seed re-checks the socket after the owner round trip and the drain, and
  sends nothing to one that lapsed meanwhile; the conformance suite gains a case where the
  host reports one subscriber lapsed and only the others are poked.
- The lapse check returns at once for a socket with no expiry, no window and no user, and a
  fan-out reads the clock once for all its sockets instead of once per socket. The gate is
  unchanged: no frame goes to a lapsed socket.

On the whisper fan-out bench (best time per call) this takes 128 members from about 0.0100 ms
to 0.0082 ms and 1024 members from about 0.072 ms to 0.058 ms, level with no check at all.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* feat(runtime): a claims fingerprint route, so follower tabs can compare claims

A cross-tab follower has no socket and so no fingerprint of its own, and a same-user tab with
other claims (another scope or tenant) could show data the leader read under its claims.
`POST /_lunora/claims` answers the caller, resolved as a re-auth is, with the fingerprint of
its own claims, from the same function and forwarded headers the shard uses for a socket's
identity frame, and nothing else. A follower fetches it lazily, drops leader data and cached
values stamped with other claims, and shows nothing claims-stamped until it knows its own;
frames with no claims behave as before. A tab with no credential has no claims to differ from.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(do): close the queued-work, table-only and durable-run gaps

- A room join or message that waited in the room queue runs no handler once the socket's
  credential or window has lapsed; a leave still runs so its cleanup is not skipped.
- A table-only subscription persisted before the refusal is not served raw deltas on a socket
  that carries claims, since those deltas are not claim-scoped.
- A durable stream run is keyed by the caller's claims fingerprint as well as its user id, so a
  socket is never attached to a run produced under other claims of the same user.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* docs(protocol): describe the claims fingerprint route; tidy the follower fetch

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* chore(client): re-baseline the client size budget for claims checks

The growth is the follower claims-fingerprint check, an intentional security feature: a tab
fetches its own claims fingerprint and drops leader data read under other claims, on top of
the claims-aware resume, re-auth and cache ordering this PR adds.

react gzip 54,950 -> 56,167 bytes (53.7 -> 54.9 KiB); the other apps grow by 1.1-1.2 KiB.
The allowance stays 1,024 bytes.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* docs(errors): regenerate the error reference after the rebase

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(client): close the follower-tab gaps in the claims checks

- A follower presents the bearer only when the leader's socket does, so the two fingerprints
  describe the same credential; an unchanged token no longer discards the answer it awaits.
- When a follower learns its own claims it also forgets the seeded entries it handed out, the
  durable copy (removed in order behind writes in flight) and waiting writes, and a returned
  seed read under other claims no longer passes the hydrated-cache gate.
- A settled frame read under other claims no longer moves a follower's resume cursor.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(do): recheck lapse after a whisper authorizer, carry a relayed deadline, keep IP queries cold

- A whisper whose authorizer outlasted the sender's window is not relayed.
- A relay forwards the socket's credential and window deadlines with a room event, so the owner
  can refuse one whose credential has since expired.
- A query seen reading ctx.ip is never resumed warm: the fingerprint leaves the address out, so
  that a reconnect from a new network keeps warm resume for every query that does not read it.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* feat(codegen): mark queries that may read ctx.ip, so the shard never resumes them warm

The shard keeps warm resume for a query across a reconnect from a new address, because the
claims fingerprint leaves the address out. It only learned which queries read ctx.ip when one
first ran, so a first resubscribe after an address change could still resume one.

Codegen now decides this from the source and fails closed. A query is marked when it names
`ip` anywhere, destructures a rest, indexes the ctx by a computed key, hands the ctx to another
function or onto another caller (ctx.run*), or is built with a `.use()` middleware that is not
a framework one known not to key on the address. The marked paths are emitted as
LUNORA_IP_READER_PATHS and seeded into the shard's address-keyed set in its constructor; the
runtime-learned set stays as the backstop for what the analysis cannot see.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* chore(codegen): update the api snapshot for the ip-reader marking

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(do): recheck lapse before room and settled sends

A room handler awaits, so the sender's revalidation deadline can pass while it runs; its queued
broadcasts then still reached the other members. The deadline is now rechecked before they are
flushed (a leave still tells the room). The settled frame sent when a refresh is proven unchanged
moves the client's cursor and watermark, so it likewise checks the lapse after the awaited
delivery authorization.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(client): keep follower claims current across a claims change

- A leader frame stamped with a fingerprint other than the follower's known one now makes the
  follower verify its own once per fingerprint, instead of dropping every relayed frame until
  reload after an org switch or role change.
- Resetting the tab's claims takes claims-stamped values off the follower's views and restores
  them if the answer shows the same claims, so a token refresh does not blank the tab.
- A failed claims request is retried with bounded backoff while frames are held; close() cancels it.
- A held settled frame is replayed with its own arguments once the claims are known.
- The leader stamps a subscription error with the claims it ran under, and a follower holding
  other claims ignores it rather than taking it as its own answer.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(client): withhold unstamped rows, and re-auth ticketed sockets with their bearer

- A follower holding a claims fingerprint no longer shows rows from a leader frame with no claims
  stamp: it verifies its own once and drops them. A tab with no fingerprint, and blank reset
  frames, are accepted as before.
- A follower that does not yet know its claims is not seeded from a claims-stamped cache entry.
- A socket admitted by a single-use wsToken is re-authenticated with the bearer it was minted
  from, never as a cookie socket; without a bearer no request is sent and the server closes the
  socket at the end of the window.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(codegen): mark by-reference handlers and bracket .use() as possible ctx.ip readers

A query whose handler is passed by reference has a body the scan never sees, and a middleware
added through `["use"]` was not recognised as a .use() call. Both now count as possible address
readers, so the shard never resumes such a query warm.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(codegen): mark shapes that may read ctx.ip so the shard never resumes them warm

A shape's where() runs under a context the shard cannot learn address reads from, so a shape
checkpoint read at one address could be resumed at another and keep rows only the old address saw.
Shapes are now marked statically, failing closed, by the same rules as queries (a direct read, a
helper handed the context, a where passed by reference or a renamed context that is used). The
marked shape names are emitted in LUNORA_IP_READER_PATHS, which the generated shard seeds its
address-keyed set from, so a marked shape is cold-seeded whatever fingerprint is presented.

ShapeIR gains an optional readsIp; the codegen and client api snapshots are updated (the latter for
the claims stamp on the subscription-error frame).

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* chore(studio): re-baseline the studio first-load size

The first load is 319.8 KiB gzipped against a 319.3 KiB ceiling. Current
alpha already measures 318.0 KiB, so 8.7 KiB of the 10 KiB allowance was
used before this change. This change adds 1.8 KiB for the client's claims
checks and the socket re-authentication.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(client): hold unstamped rows until a follower knows whether it has a fingerprint

A follower whose own claims were still being fetched (first load, after a token change) took
unknown as "no fingerprint" and applied a leader frame carrying rows with no claims stamp. Unknown
is now told apart from known-none: such a frame is held and replayed once the answer arrives, and
is accepted only when the server answered with no fingerprint at all.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

### Bug Fixes

* **do:** revalidate the identity of open subscription sockets ([#1422](https://github.com/anolilab/lunora/issues/1422)) ([c6b947c](https://github.com/anolilab/lunora/commit/c6b947c765bf451abb679cc17bb28f05222bdd9c))

## @lunora/errors [1.0.0-alpha.80](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.79...@lunora/errors@1.0.0-alpha.80) (2026-10-31)

### ⚠ BREAKING CHANGES

* **scheduler,runtime:** Scheduler.get (and @lunora/server's ctx.scheduler.get)
returns a ScheduledJobView with a required state and answers for finished
jobs instead of null. The Node scheduler host keeps succeeded and canceled
rows instead of deleting them.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* feat(scheduler): record cron runs and skip overlapping ticks

Cron fires recorded nothing, and a run that outlasted its interval ran
concurrently with the next tick.

Each cronJobs() job now runs under a per-job lease held in the SchedulerDO
(POST /cron/begin, /cron/end): Cloudflare delivers cron triggers to any
isolate, so module state cannot see a run elsewhere, and the DO's input
gate makes the check-and-set atomic. A tick that finds the lease held is
skipped and recorded; the holding run counts it. A lease older than the
fifteen-minute scheduled() wall clock is treated as lost and recorded as a
failed run. Every fire is kept (start, end, duration, status, error,
skipped count), the newest 50 per job. Studio's "Run now" answers
409 CRON_JOB_IN_FLIGHT while a run is going.

The worker fails open: with no schedulerDO, or one that cannot be reached,
the run goes ahead unguarded and a warning is logged, rather than a
scheduler outage stopping every cron.

Surfaces: GET /cron/runs on the DO, /_lunora/admin/scheduled/cron-runs,
the admin client's listCronRuns, and Studio's Cron triggers view (last run
per job, recent-run history). Cloudflare and celld capability notes state
the lease; Node rates cronTriggers unsupported, so there is no runtime
path to guard there.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* feat(runtime): pause and resume a deployment

There was no way to stop functions, scheduled jobs, crons and queue
consumers during an incident short of a redeploy.

The pause flag is durable in the SchedulerDO (meta:paused, GET/POST
/pause). While it is set the alarm holds every job in place (header,
index and attempts untouched) and deletes its clock rather than spin on
past-due rows; resume re-derives the clock and the held jobs run.
/cron/begin skips and records the tick (reason "paused").

The worker reads the flag per isolate with a 5 s cache (fail open) and:
answers app function calls (rpc, batch, ws, REST, socket and voice routes)
with 503 DEPLOYMENT_PAUSED and Retry-After; lets admin-bearer calls,
the admin plane, health, auth and the scheduler's dispatch callback
through so the operator can inspect and resume; hands queue batches back
with a 300 s retry (each spends a delivery attempt, stated in the docs);
answers Studio's Run now with 503.

Entry points: GET/POST /_lunora/admin/pause (PAUSE_NOT_CONFIGURED without
a schedulerDO, and GET reports supported: false), the admin client's
getDeploymentPause / setDeploymentPause, `lunora pause [status]
[--reason]` and `lunora resume`, and Studio's banner on every page while
paused (with Resume) plus a toggle on the Schedule tab. New error codes
DEPLOYMENT_PAUSED, PAUSE_NOT_CONFIGURED, CRON_JOB_IN_FLIGHT.

Platform: new advisory deploymentPause capability, emulated on Cloudflare
and celld (SchedulerDO-held), unsupported on Node (no SchedulerDO).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* chore(api): record job lifecycle, cron runs and deployment pause

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* test(scheduler): expect the cancel outcome row after a mid-dispatch cancel

The job now keeps a done: record when cancelled; the test still fails if the
failed attempt re-arms the job.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* refactor(runtime): tidy pause and cron-run edits

Scope the cron loop's no-await-in-loop disables to their lines, move the queue
pause check above the comment it had split from its code, drop a redundant
completedAt guard in the Studio job history (formatTimestamp already falls
back), and undo stray blank-line churn in PlatformCapabilities.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(playground): read job-status from the scheduler's lifecycle state

get() now keeps succeeded, failed and canceled jobs for the retention window, so a non-null
record no longer means the job is still pending. Branch on state instead.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(runtime): let adminGate operators through a deployment pause

The pause refused a function call before any adminGate grant was recorded, so an Access-only
operator (no bearer) was locked out of RPC while paused. Read the flag first and evaluate the
gate only when paused, so ordinary traffic still never pays for it.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(runtime): hold raw crons and tenant queue batches while paused

The pause only gated cronJobs() and the native queue() entry. A raw crons handler still ran on
every tick, and a Workers-for-Platforms tenant's forwarded batches (POST /_lunora/queue) were
consumed. Skip the raw handler and answer a forwarded batch with every id in retry. The built-in
backup keeps running: it executes no app code.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(scheduler): stop a running drain from dispatching after a pause

alarm() read the pause flag once, so records queued behind in-flight dispatches still started
after a pause landed. Re-check the flag before each claim and leave the due-time index in place,
and keep rescheduleAlarm() from arming a past alarm while paused.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(scheduler): keep a job that ran from reading as canceled

A cancel landing mid-dispatch wrote canceled even when the kick then went through, and a cancel
on a header left behind by a failed post-dispatch cleanup overwrote the succeeded row. Rewrite
the outcome to succeeded when the raced kick succeeds (only while the row is still this record's
and the id is not reused), and treat a header beside an outcome row as residue to clean up.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(scheduler): clear a stale failed outcome when a dead job is retried

A dead-letter purge writes its failed outcome before dropping the dead row. If that drop failed
and the job was then retried, /get read the leftover failed row ahead of the new pending header.
/dead/retry now deletes the outcome row first.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(scheduler): keep real cron runs in history through skipped ticks

Cron history was keyed by start time, so a run that held its lease through 50 skipped ticks
was trimmed the moment it was recorded, and a long pause evicted every earlier run. Key rows by
end time and fold consecutive same-reason skips into one row whose skipped count is the streak.
/cron/runs also reconciles a lapsed lease into a failed run instead of showing it in flight
until another tick arrives.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(scheduler): let the outcome sweep keep up with load and cancels

One 64-row batch per alarm that found due jobs could fall behind a 100-job drain, and a
cancel-only workload never swept at all. Sweep up to four batches, on every alarm and after
each cancel and dead-letter purge.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(client): page scheduled-job history by cursor

listScheduledHistory dropped the scheduler's continuation cursor, so outcomes past the first 100
within the retention window were unreachable. It now takes { cursor } and returns
{ records, cursor? }, and Studio's History view loads older pages on demand.
* **scheduler,runtime:** LunoraAdminClient.listScheduledHistory returns a ScheduledHistoryPage instead
of an array.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(studio): keep the pause banner through a failed status poll

Every rejected pause read fell back to not-paused, so one network blip or 5xx during a pause
hid the banner until the next good poll. Only an older worker's 404 means unsupported now;
other errors rethrow and the query keeps its last state.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* chore(api): record the paged scheduled-history client surface

listScheduledHistory now takes a cursor and returns ScheduledHistoryPage.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* docs(cli): note what else a pause holds and lets through

Raw crons handlers and forwarded tenant queue batches are now held; the scheduled backup and
adminGate-authorized operators are not.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* test(scheduler): await the dispatch-entered milestone, not a timer turn

The cron-overlap and lifecycle tests waited a zero-delay timer before asserting on an in-flight
dispatch. They now await a promise the blocking double resolves when that dispatch begins. Also
separate a run's end from the last skipped tick in the cron-history test, whose shared end
time made the row order depend on the random run id.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(scheduler): keep the pause flag until resume has re-armed the clock

Resume deleted the flag before re-arming the alarm, so a failed arm returned an error with
the deployment unpaused and held jobs left without a clock. Arm first, then clear the flag.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* perf(runtime): share one in-flight pause read per isolate

Calls that found the pause cache stale each started their own SchedulerDO read. Concurrent
callers now await the read already in flight.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* refactor(studio): drop the finally from the history pager

React Compiler cannot memoize a component holding a try/finally, so the Load more handler
catches inline instead.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(platform-node): record a job cancelled mid-dispatch as succeeded when it ran

Match SchedulerDO: a cancel landing while the handler runs keeps the claim, so a successful
attempt still settles the row as succeeded. Retry re-arm and dead-letter parking now require a
pending row, so a failed attempt leaves the job canceled rather than parking or re-arming it.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* docs(platform): say a parked job reads failed until requeued or purged

Both hosts keep a dead-lettered job until an operator requeues or purges it, so the get()
contract no longer implies it ages out. Scheduler get() fixtures now carry a lifecycle state.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(cli): refuse stray arguments to pause and resume

lunora resume ignored its positional arguments and lunora pause checked only the first, so a
typo could still flip a deployment. Both now exit with a usage error.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(scheduler): never lose a cron run or a skip decision to a write error

/cron/end released the lease before recording the run, so a failed write lost the run with
nothing left to reconcile. Record first, then release. A failed skip-history write in
/cron/begin no longer errors the request, which the worker read as an outage and ran the job
unguarded.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(runtime): keep the operator's pause reason out of the public 503

The DEPLOYMENT_PAUSED body echoed the free-text --reason to every caller, which leaks internal
incident notes. Callers now get a fixed message; the reason stays on the admin pause route.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(scheduler): list dead-lettered jobs in history when they are parked

A parked job had no completion time and no dt: entry, so it was missing from /history and
Studio until purged, and get() gave no failure time. Parking now records completedAt and
indexes it; a purge keeps that time, and a requeue drops it.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* refactor(studio): clear the history pager's loading flag on both paths

The reset sat after the await, which reads as success-only. The try and the catch now each
clear it, still without a finally.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(scheduler): record a lapsed cron lease before releasing it

/cron/runs deleted an expired lease before writing its failed-run row, so a failed write lost
the run. Record first, as /cron/end does.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* style(studio): mark the deliberate react-doctor findings in the scheduler views

The table scaffolding repeats by design and the pager's loading flag is cleared on both paths;
line-scoped disables with reasons stop the PR scan from re-posting them.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(scheduler): reject cron names the overlap lease cannot hold

cronJobs() accepted names of any length while /cron/begin refuses names over 256 characters,
which the worker reads as an outage and runs the job unguarded. Reject them at definition.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(scheduler): report a cancel as done once the job is removed

A failed outcome write after the rows were removed errored the request, so a retry answered
cancelled: false for a job that was gone. The outcome row is now best-effort.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* docs(runtime): note what a pause leaves serving and what a skip means

Custom routes handlers are not gated by a pause, like httpRouter. CronRunStatus skipped also
covers a paused deployment.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(scheduler): keep cron history whole across partial write failures

A lease left by a failed release after /cron/end was later recorded again as a lost run, and
folding a skip deleted the old row before writing its replacement. Skip a lost run already on
record, and write the folded row before dropping the old one. Also fix a misplaced doc comment.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* perf(platform-node): index scheduler rows by state and completion

Finished rows now stay for seven days, and the sweep after each delivery plus the pending scans
read the whole table. A (state, completed_at) index keeps them bounded.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(studio): keep the job history contiguous after Load more

Polling refreshed only the first page, so new outcomes pushed rows into the gap before the
loaded older pages, where they were never shown. Polling stops once older pages are loaded.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* docs(errors): regenerate error reference after rebase

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(runtime): keep a fresh pause toggle over an older read

A read of the pause flag that started before an admin POST could resolve
after it and overwrite the cache the POST had just filled, so the isolate
that set the flag kept serving (or refusing) calls for another cache window.
Writes now bump a generation; a read only fills the cache when no write
began or finished since it started.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(scheduler): drop the history entry of a requeued dead job

Requeueing a dead-lettered job removed its dead row but left the dt: index
entry parkDead wrote, which took a /history page slot until the retention
sweep reclaimed it. The entry is now deleted with the dead row.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(testing): report the dead-letter reason on a failed fake job

The fake scheduler exposed the handler's thrown message as a failed job's
error, while SchedulerDO records why the job was dead-lettered. Tests reading
get(id).error now see the same value production callers do.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(testing): match the stored dead-letter error text

SchedulerDO stores the reason as "dead-lettered after N attempts"; the fake
reported only "after N attempts".

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* style(studio): sort the cron panel imports after the rebase

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(queue): hold paused messages with a fresh retry budget

A paused deployment handed each queue batch back with a delayed retry, which
spends one delivery attempt per hold. A pause longer than max_retries times
the delay dead-lettered work that never ran.

The runtime now tells the consumer to hold instead (holdSeconds on the
trigger, forwarded by the generated queue entry). The consumer re-enqueues
each message as a fresh, authenticated copy that keeps the original id and
body, and acks the original only once the copy was sent. A message that cannot
be copied falls back to the delayed retry and logs why. A job that genuinely
throws after the pause lifts still fails on its normal budget.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(scheduler): restore the outcome of a job whose history write failed

When a dispatched job's terminal row could not be written, its pending rows
were still cleared, so neither get() nor /history had any record that it ran.

The failed write now leaves a repair marker holding the row and marks the
instance dirty, so its successor runs the orphan walk. The walk writes the row
back with its original completion time and drops the marker and any header
the job left behind, so the job is neither lost from history nor run again.
Scheduling a caller-chosen id again clears a stale marker.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(scheduler): renew a running cron job's lease

A cron lease was declared lost fifteen minutes after it began, on the premise
that every holder is a scheduled() invocation torn down at that age. A manual
run from a fetch handler, or a host that does not enforce the bound, can run
longer: the next tick then started a second copy beside it, and the first
run's real outcome was dropped.

The worker now renews the lease every five minutes while the run is alive
(POST /cron/renew), and the lease lapses fifteen minutes after its last sign
of life instead of after its start. A renewal only extends a lease the caller
still owns and that has not lapsed, so a stale worker cannot revive a lease
another run took over. A renewal that fails is logged and the run goes on.
* **scheduler,runtime:** CronRunInFlight gains an optional renewedAt field, in
@lunora/scheduler and in its mirror in @lunora/client; the scheduler gains the
internal /cron/renew route.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* chore(api): snapshot the queue hold field on TriggerTrace

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(studio): show a failed cron history read and the pause banner in a bare studio

A failed cron history request was mapped to an empty result, so an auth, server
or network error read as no runs and replaced the last runs shown. Only a
worker without a scheduler now maps to empty; any other failure is shown and
the last runs are kept.

The pause banner was gated on the app chrome's token, so a studio composed
around an injected client never showed it. It now shows when there is no chrome
or the chrome holds a token.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(runtime): stop waiting on a pause read that never settles

The flag read is shared by every caller in an isolate but belongs to the
request that started it. If that request is cancelled the read may never
settle and every caller hangs. Callers now stop waiting after three seconds,
fail open on the last state the isolate trusted, and the next caller reads
afresh.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(platform-node): reclaim expired cancelled jobs on cancel

Finished rows were swept only on a completion or a restart, so a host that
only cancels kept expired cancelled rows indefinitely.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(scheduler): commit paired history writes together and skip stale entries

Four pairs of writes were awaited one after the other, so a failure between
them left a half state: a reused id lost its old outcome without the new job
persisting, a requeued job kept a dead row that /get answered failed for, a
corrected outcome lost its history entry, and a folded skip streak counted
twice toward the history limit and evicted a real run. Each pair is now issued
in one synchronous run, which Durable Object storage commits as one.

/history also counted stale index entries toward its page, so a page of them
answered no records with a cursor. It now reads on until a record shows or the
index ends, within a bound.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* docs(cli): correct how a pause holds queue messages

Held messages are re-sent as delayed copies with their attempt budgets intact;
only a message that cannot be copied falls back to a delayed retry.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* chore(api): snapshot the queue hold option on DispatchOptions

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* feat(scheduler): pause and resume reach every named scheduler instance

A pause held jobs only on the scheduler instance the admin route addresses, so
jobs on a tenant scheduler or a workpool with its own instanceName kept running
while Studio and the CLI reported the deployment as paused.

A named instance now registers durably with the main one (its SchedulerDO
storage) the first time it is addressed, and is brought to the current pause
state by the registration itself, so one created during a pause starts paused.
The admin route applies each pause or resume to the main instance first and
then to every registered instance. An instance that cannot be reached is
reported (PAUSE_INSTANCES_FAILED, naming it) and repeating the command
converges. The registry lives in the same storage as the flag, so it needs no
new host contract; the capability notes say so for both hosts.

A custom schedulerInstanceName must also be passed to createScheduler and
createWorkpool as the new optional primaryInstanceName.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* chore(api): regenerate the studio snapshot for the pause banner text

Generated by api:update from the built package; the banner string changed with
the fan-out wording.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(runtime): keep a ticket to its upgrade and a newer pause read

A Studio socket ticket lifted the pause on any request that carried it in the
query. It is now accepted only on a WebSocket upgrade.

A flag read abandoned at its deadline could still answer later and overwrite the
newer read that replaced it. Abandoning a read now invalidates it.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(scheduler): batch cron history deletes, move a streak atomically, guard repair

A cron history far past its limit passed more than 128 keys to one delete, which
the host rejects and which failed /cron/begin. Stale rows are now deleted in
batches of 128.

A folded skip streak is written and its old key deleted in one synchronous run,
which storage commits together, so a failed delete cannot leave two copies.

Restoring a lost outcome now leaves a header that belongs to a later job of the
same id alone and drops only the stale marker.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(platform,testing): report when a parked job failed and age out fake outcomes

The reference host's get() omitted completedAt for a dead-lettered job, which the
contract requires for every terminal state; the suite now asserts it.

The fake scheduler kept finished outcomes for the harness lifetime; get() now
forgets them after the seven-day retention window the scheduler applies.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

### Features

* **scheduler,runtime:** job outcomes, cron run history, deployment pause ([#1397](https://github.com/anolilab/lunora/issues/1397)) ([4d648d3](https://github.com/anolilab/lunora/commit/4d648d35b7aa5861415d59930c4223e2645223c8))

## @lunora/errors [1.0.0-alpha.79](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.78...@lunora/errors@1.0.0-alpha.79) (2026-10-30)

### Bug Fixes

* **sql-store:** require the table for global by-id calls ([#1428](https://github.com/anolilab/lunora/issues/1428)) ([5680500](https://github.com/anolilab/lunora/commit/56805003af8612bd8f437cefb9a5cce882e4e008))

## @lunora/errors [1.0.0-alpha.78](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.77...@lunora/errors@1.0.0-alpha.78) (2026-10-30)

### ⚠ BREAKING CHANGES

* **studio:** the aiChat admin RPC no longer serves a loadKnowledge
tool; callers pass documentation excerpts in `knowledge`.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* security(runtime): turn the assistant off for a level that is not a level

LUNORA_AI_OPT_IN values that are not on the ladder, such as off, false or Disabled, fell back to
the default level. An operator who wrote one to switch the assistant off kept sending schema names
to the inference provider from the chat and every one-shot op, with nothing to say so. A set value
that is not a level now disables the assistant; an unset or empty var still takes the default, and
the Studio's readout shows disabled so the mistake is visible.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(studio): keep a failed chat turn's error in its own chat

The chat status is held per hook, so a failure in one conversation showed in the next one the
operator opened before they had asked it anything. Record which session sent the turn and show
the reason only there; a reason that latches (ai-disabled, no-ai-binding) is about the deployment
and still shows everywhere.

Also sort the docs digest's source files in code-unit order instead of localeCompare, whose
collation follows the host locale and could reorder the committed digest between machines.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* test(studio): match the excerpt's page by its whole parenthesised url

The assertions checked that an excerpt contained the docs URL as a substring, which reads like
URL sanitising to static analysis. An excerpt names its page as `Title (url): ...`, so match the
whole parenthesised URL instead; it states exactly which page is meant.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(client): stop a cancelled stream call between buffered frames

streamRpc handed the SSE pump a fresh AbortController unrelated to the caller's signal and never
checked that signal while dispatching frames. One read can carry a narration frame and the
terminal frame together, so a cancel that landed between them still delivered the next frame and
resolved the call with the answer. Tie the pump to the caller's signal, deliver nothing once it is
aborted, and reject with the signal's reason.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* security(runtime): refuse reserved shard keys on the chat RPC

The chat op is served ahead of the worker's shard gate and forwarded every tool read to any
non-empty shard key the caller named. The gate refuses keys carrying ::relay:: or ::replica::
for everyone, admins included, because only the runtime mints those names and a Durable Object
reads its own name to learn its role. Apply the same rule on the chat path.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* perf(runtime): read only the transcript turns the cap can keep

budgetTranscript parsed every entry of the caller-sent transcript before keeping the newest twelve,
so one oversized admin request made the worker validate entries it could never use. Walk
newest-first and stop once the cap is full; invalid entries are still skipped, so the same turns
are kept and the truncated flag is unchanged.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* feat(runtime): sign assistant approval tickets with a deployment secret

Approval tickets were signed with a random key each isolate made for itself, so an operator's
approval that reached a different isolate could not be verified and the card came back instead
of the read running. A deployment can now set LUNORA_AI_APPROVAL_SECRET (32+ characters); the
worker reads it off its env, never the request, and tickets then verify on any isolate. Without
it, or with a shorter value, the per-isolate key stays, which still fails safe.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(studio): keep the selected shard when asking the assistant

An advisor finding or error callout shown for a non-root shard opened a chat with no shard, so
the assistant's tool reads hit the root shard instead of the one that produced it. AdvisorView
and ErrorAlert take the shard and pass it in the seed; every panel with a shard selector
supplies its own.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(runtime): cancel an in-flight shard read when a chat turn is aborted

generateChat checked the abort signal before a tool call but never handed it to the runner, so
a cancelled turn kept a shard read running and the worker waited on it. The signal now flows
runTool -> chatToolRunner -> forwardRpcToShard -> the shard request, and the turn stops once
the read is cancelled. Other forwardRpcToShard callers are unaffected (the parameter is
optional).

Also rewrites the ai-chat module header to state what the module owns and who consumes it.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

### Features

* **studio:** a conversational assistant, served off the DO admin dispatch ([#429](https://github.com/anolilab/lunora/issues/429)) ([ccba48d](https://github.com/anolilab/lunora/commit/ccba48d4f14748105e33ab33f39383cd84880604))

## @lunora/errors [1.0.0-alpha.76](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.75...@lunora/errors@1.0.0-alpha.76) (2026-10-29)

### Features

* **do,client,runtime:** batch a write's frames and re-auth open sockets ([#1396](https://github.com/anolilab/lunora/issues/1396)) ([dd260ba](https://github.com/anolilab/lunora/commit/dd260baa8cfa1aba3c86ef98206d156f1e49976b))

## @lunora/errors [1.0.0-alpha.75](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.74...@lunora/errors@1.0.0-alpha.75) (2026-10-28)

### ⚠ BREAKING CHANGES

* **errors:** `new LunoraError(code)` no longer copies the catalog
`hint` onto `error.hint`; call `resolveHint(error)` (as toErrorBody and
renderLunoraError do). ErrorCatalogEntry drops `hint` and `docsUrl` (no
entry set a docsUrl). Hint text lives in the new `ERROR_HINTS` /
`getCatalogHint` exports.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(errors): move the nested-index-path hint into ERROR_HINTS

INDEX_FIELD_NESTED_PATH landed on alpha with its hint on the catalog entry,
where resolveHint and the docs generator no longer look, so the hint dropped
out of errors.mdx. A catalog-integrity test now rejects any hint left on a
catalog entry.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* chore(errors): update the API snapshot for the moved nested-path hint

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(errors): keep hints on the errors the client raises itself

Moving hints out of the catalog meant `new LunoraError(code)` no longer set
`error.hint`, so OFFLINE_NOT_QUEUED and HTTP_STREAM_NO_BODY, which the browser
client builds without a server envelope, reached apps with no hint. Their text
moves to a small client-hints module that the client attaches when it raises
them and ERROR_HINTS reuses, so the bundle gains two strings, not the table.

hints.ts also drops its file-level eslint-disable: its exports are now
gathered at the end of the module, which satisfies import/exports-last.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(errors): keep hints.ts loadable by the docs generator

The docs generator imports hints.ts straight from source under Node's type
stripping, which cannot resolve an extensionless relative import, so the
client-hints import broke it. hints.ts keeps its own copy of the two
client-raised hints again, and a catalog-integrity test holds the copies equal.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(errors): carry hints on streaming and subscription error frames

Error hints now live in ERROR_HINTS rather than on the catalog entry, so
a frame built from toErrorBody has to forward the resolved hint itself.
The SSE error frame, the WS stream error frame, subscription errors and
shape seed failures now include `hint` next to `why` when the error is
not redacted; a redacted body carries neither. The client rebuilds the
hint onto the LunoraError / SubscriptionError it raises from a frame
without importing the hints table.

SubscriptionError gains an optional `hint`. The protocol doc lists the
new frame fields. The errors README/docs examples import resolveHint,
and the docs generator docblock describes the catalog/hints split.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(do): send the resolved hint when a refresh ends a subscription

The terminal refresh branch (a result that grew past the cap, or a guarded
persist failure) sent only `why`, while the neighbouring subscription error
paths send the full toErrorBody details, hint included.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

### Performance Improvements

* **errors:** keep catalog hints out of browser bundles ([#1366](https://github.com/anolilab/lunora/issues/1366)) ([7d1953f](https://github.com/anolilab/lunora/commit/7d1953f35ae8c04fd471913fa48467ce928fb493))

## @lunora/errors [1.0.0-alpha.74](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.73...@lunora/errors@1.0.0-alpha.74) (2026-10-28)

### ⚠ BREAKING CHANGES

* **do:** codegen rejects an exported defineWorkflowEvent anywhere in lunora/ whose type
is not a string literal (WORKFLOW_EVENT_NOT_LITERAL) or that shares its type with another export
(WORKFLOW_EVENT_DUPLICATE).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(studio): keep a failed status refresh apart from a failed event send

Discovery of workflow events now also reads definitions called through a namespace import of
@lunora/workflow and definitions followed by a non-null assertion. In the Send event form, a
failed instance refresh after a delivered event is reported as such instead of as a send
failure, so the operator is not nudged into sending the event twice. readInstance no longer
uses a catch-less try.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* feat(cli): add workflow create and send-event commands

`lunora workflow create <exportName>` starts an instance (`--id`, `--params`) and
`lunora workflow send-event <exportName> <instanceId> <eventType>` delivers an event
(`--payload`). Both decode their arguments and dispatch the same admin ops the Studio
Workflows panel calls through the `lunora run` RPC path, so target resolution, the admin
bearer and HTTP-status exit codes are shared and the worker stays the only validator.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* docs(do): correct the send-event parser comment on payload validation

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* chore(cli): update api snapshot for the workflow command

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(workflows): unwrap CLI json output, trim create ids, keep send result on audit failure

- lunora workflow --format json returned the admin RPC { result } envelope, so the instance id
  sat at data.result.id; it is now data.id.
- createWorkflowInstance trims an explicit id like getWorkflowInstanceStatus and
  sendWorkflowEvent do, so the id a create returns is the one later lookups address.
- sendWorkflowEvent logs a failed audit write instead of turning an already delivered event
  into an error response that invites a duplicate send.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* refactor(studio): reset the send-event busy flag in one finally

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* refactor(studio): clear the send-event busy flag with promise finally

React Compiler cannot lower a try statement without a catch clause, so the
try/finally left the send form without automatic memoization. The send and
refresh now run in their own function, and the caller clears the flag with
.finally(), as the export/import panel already does.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(studio): reset the send-event form when the selected workflow changes

The form kept its instance id across workflow selections, so an id typed for
one workflow could send the event to a same-id instance of the next one. The
form is now keyed by the selected workflow, which starts it fresh.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(studio): send workflow events through the studio admin client

Alpha moved Studio's admin calls from useLunora to useStudioClient and
dropped the useLunora import from the workflows panel, so the send-event
form threw a ReferenceError after rebasing.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

### Features

* **do:** send events to workflow instances from admin ([#1359](https://github.com/anolilab/lunora/issues/1359)) ([d833e43](https://github.com/anolilab/lunora/commit/d833e43bbb5fe3e97e71b86d7c4c8c488d82ce4f)), closes [#1274](https://github.com/anolilab/lunora/issues/1274)

## @lunora/errors [1.0.0-alpha.73](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.72...@lunora/errors@1.0.0-alpha.73) (2026-10-27)

### Bug Fixes

* **server:** reject nested-path index fields with a coded error ([#1364](https://github.com/anolilab/lunora/issues/1364)) ([b2c3be9](https://github.com/anolilab/lunora/commit/b2c3be9f456208e1aa514bff1d1baf38f2371e54))

## @lunora/errors [1.0.0-alpha.72](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.71...@lunora/errors@1.0.0-alpha.72) (2026-10-26)

### Bug Fixes

* **errors:** register SHARD_DRY_RUN_UNSUPPORTED in the catalog ([#1348](https://github.com/anolilab/lunora/issues/1348)) ([df9fb5b](https://github.com/anolilab/lunora/commit/df9fb5ba45a32fb178fc8fbc74604090c030c5f6))

## @lunora/errors [1.0.0-alpha.71](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.70...@lunora/errors@1.0.0-alpha.71) (2026-10-26)

### Features

* **studio:** import a CSV file into a table ([#1321](https://github.com/anolilab/lunora/issues/1321)) ([360930a](https://github.com/anolilab/lunora/commit/360930a9edc00a56f90c5cdf6a9d3218e428aeea))

## @lunora/errors [1.0.0-alpha.70](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.69...@lunora/errors@1.0.0-alpha.70) (2026-10-25)

### Bug Fixes

* bug, security and perf fixes from the 2026-10-19 audit ([#1272](https://github.com/anolilab/lunora/issues/1272)) ([7f9d455](https://github.com/anolilab/lunora/commit/7f9d455405fc23686ee253a404b7e231dc5bb702))

## @lunora/errors [1.0.0-alpha.69](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.68...@lunora/errors@1.0.0-alpha.69) (2026-10-24)

### Features

* **mcp:** serve each app function as an MCP tool, with progress for streams ([#1315](https://github.com/anolilab/lunora/issues/1315)) ([5202bfb](https://github.com/anolilab/lunora/commit/5202bfb2f4508d7e03f64cd96e0edd20aa58dab5))

## @lunora/errors [1.0.0-alpha.68](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.67...@lunora/errors@1.0.0-alpha.68) (2026-10-20)

### Bug Fixes

* **client:** read body-less SSE stream responses via text() ([#1285](https://github.com/anolilab/lunora/issues/1285)) ([dc4979b](https://github.com/anolilab/lunora/commit/dc4979b52d3ea0290618955b2562b88ec81a5609))

## @lunora/errors [1.0.0-alpha.67](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.66...@lunora/errors@1.0.0-alpha.67) (2026-10-20)

### Features

* **agent:** human-supplied secrets, sensitive-argument masking and usage metering ([#1251](https://github.com/anolilab/lunora/issues/1251)) ([85cb84b](https://github.com/anolilab/lunora/commit/85cb84b8afb23d7c3654d640eb2a5cd2492074df))

## @lunora/errors [1.0.0-alpha.66](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.65...@lunora/errors@1.0.0-alpha.66) (2026-10-20)

### Bug Fixes

* **client:** bound transport waits and keep offline writes durable ([#1263](https://github.com/anolilab/lunora/issues/1263)) ([5d96e85](https://github.com/anolilab/lunora/commit/5d96e85219342f400a6c11b3d3195f418588278d))

## @lunora/errors [1.0.0-alpha.65](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.64...@lunora/errors@1.0.0-alpha.65) (2026-10-19)

### Features

* **errors:** add operator-only internal context and client-visible why ([#1260](https://github.com/anolilab/lunora/issues/1260)) ([0b5a07b](https://github.com/anolilab/lunora/commit/0b5a07b31729b5063ccabdc1e81efbbbab13be13))

## @lunora/errors [1.0.0-alpha.64](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.63...@lunora/errors@1.0.0-alpha.64) (2026-10-19)

### Bug Fixes

* **do:** bound subscription work and apply replica pages atomically ([#1265](https://github.com/anolilab/lunora/issues/1265)) ([d3b5c5c](https://github.com/anolilab/lunora/commit/d3b5c5ccc5c1c7ca72636cd4b2d8232143f79547))

## @lunora/errors [1.0.0-alpha.63](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.62...@lunora/errors@1.0.0-alpha.63) (2026-10-19)

### Features

* **live:** typed live topics with declared names, keys and payloads ([#1267](https://github.com/anolilab/lunora/issues/1267)) ([507658e](https://github.com/anolilab/lunora/commit/507658e10fe346d9f213c61e01450e6ca75b92ef))

## @lunora/errors [1.0.0-alpha.62](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.61...@lunora/errors@1.0.0-alpha.62) (2026-10-18)

### ⚠ BREAKING CHANGES

* **server:** SocketHost requires newPair and upgradeResponse.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(do): keep a route's queued frames when it fails after commit

A route handler whose writes committed and then failed in a deferred step lost
every frame it had queued, though the writes stayed durable. The route path now
absorbs a committed failure the way a room event does: it is logged and the
queued send and broadcast frames still go out. A failure before the commit still
drops them.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(platform-node): find the upgrade marker by a header token

The worker rebuilds every response that is not a 101, so a marker looked up by
object identity was never found, and every Node upgrade through createWorker was
answered with a 200 and closed. The marker now carries a one-time token header,
which the rebuild keeps. An unclaimed marker expires after 30 s and abandons its
pair, so the shard hears the close.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(platform-node): log a synchronous webSocketMessage throw

A message hook that threw synchronously escaped the socket listener before the
rejection handler existed, so the failure was never logged. The hook now runs
inside an async function, so a synchronous throw and a rejection take the same
log path.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* fix(do): drop a route frame that arrives after its close

A frame delivered after a socket's close had been delivered was still dispatched to
the route handler, which then ran after teardown had cleared the socket's identity,
so it saw an empty connection id and anonymous identity. Such a frame is now
refused. The identity a queued event runs under is read when the event is queued,
so a later attachment change cannot reach a handler already in the chain.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* fix(do): refuse route sockets under delivery authorization

A defineWebSocket route upgrade was accepted under delivery authorization, and its
mutations ran per frame, while the broadcasts those mutations produce were
dropped. The upgrade is now refused with 501 NOT_IMPLEMENTED, as the other unsupported
delivery modes are, and the frame dispatch refuses any route socket that predates
the mode, close included.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* fix(codegen): emit defineWebSocket routes statically in lazy mode

With lazyFunctions on, LUNORA_FUNCTIONS holds only stubs, so the LUNORA_SOCKETS map built
by walking it was empty and every defineWebSocket route was ignored. Discovery now records
each route's literal path and auth on its FunctionIR, and lazy mode emits the map
from those values, as the room registry does. A path that is not a string literal, an
auth that is not a literal boolean, or two routes on one path is a codegen error.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* fix(codegen): refuse defineWebSocket routes with delivery authorization

The shard refuses a route upgrade under delivery authorization, so an app that declares
both could never serve the route. Codegen now reports that combination as a build-time
error on every target, as it already does for defineLiveStream.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* docs(errors): regenerate the error code reference

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* docs(platform-node): match the typed websockets capability note

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(do): refuse anonymous frames on auth routes

The upgrade checks a route's auth requirement once, when the socket is
accepted. A socket opened on a public route keeps an anonymous attachment
after the route is changed to require a session, and its inbound frames
still reached the route's mutation. Check the requirement again per frame,
so such a socket is refused every frame, as its broadcasts already are.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(do): forward a live control call to relays once

A merge left the relay forwarding block in handleLiveSocketControl twice.
When no relay held the connection, the first fan-out found nothing and the
identical second one asked every relay again, so a subscribe could run on a
second round trip the caller never made. Keep one forwarding attempt.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(do): bind route sockets to their accepting handler

A route socket recorded only its URL path, and both its frames and its
close resolved that path against the current registrations. After a
deployment reassigned the path, an open socket dispatched its messages and
its onClose to a handler that never accepted it. Record the accepting
function on the attachment, resolve a route socket only through that
function, and fail closed for a socket that predates the record.

The same change fixes the expired-credential drop, which closes a socket
without delivering the close back to webSocketClose. A route's onClose now
runs when the drop starts, and a close the host later delivers does not run
it again.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(runtime): keep route upgrades on the owner shard

With a promoted shard, the worker spread every new WebSocket upgrade across
the shard's relays. A defineWebSocket route's handler runs on the Durable
Object that accepted the socket, so a relay ran the route's mutation
against its own storage instead of the owner's. Route upgrades now stay on
the owner. The shared subscription socket still spreads to relays, and a
route upgrade still carries the shard binding the owner's relay hub uses.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(codegen): carry socket paths into lazy builds

Three gaps made defineWebSocket routes unreachable or unbuildable in lazy
mode. The worker's route set is read off the function stubs, and the lazy
stubs carried a route's lifecycle but not its path, so no upgrade was
forwarded to the shard. Stubs now carry socketPath and auth.

Discovery accepted any string-literal path, including ones the worker could
never match or that sit under the framework prefix. It now applies the
defineWebSocket path rule and refuses others with SOCKET_PATH_INVALID.

The lazy LUNORA_SOCKETS emitter treated two export names of one
defineWebSocket call as two routes and refused the build. Each route now
records the call it came from, so aliases of one call collapse to one entry
while distinct calls on one path still fail.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(client): keep route sockets on relative urls and bounced sockets quiet

Three socket URL and credential fixes in the client.

A relative socket url (a same-origin wsUrl) threw on connect, because the
URL builders parsed it as absolute. They now parse against a placeholder
base and serialise back in the form given.

Credential rotation closed the old socket but left it as the connection's
current socket, so its late frames still reached the route's handler. The
bounce now detaches the socket first and arms the reconnect itself, so a
bounced socket delivers nothing under the old credential.

The scheduled-jobs admin socket goes back to the shard origin, as before,
instead of following a custom wsUrl's path and query.

The connectWebSocket docs no longer describe wsToken as a user credential
for route sockets; a private route needs the session cookie.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(platform-node): survive a reset and a shutdown during an upgrade

An upgrade waits on the worker's fetch, which can run a route's onOpen. In
that window the raw socket had no 'error' listener, so a client reset (or a
write to a socket it had already reset) was an unhandled error that ended
the process. The socket now has an error listener that destroys it; the
close that follows aborts the fetch and abandons the pair.

close() terminated only upgraded clients. A raw socket still awaiting its
fetch was in neither set, so a fetch that never settled held the server
open. Pending upgrade sockets are now tracked and destroyed on close.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* chore(api): record the route socket fields in the api snapshots

The route-binding and path-validation fixes add an internal socket function
field to the shard attachment, an origin to the codegen function IR, and the
SOCKET_PATH_INVALID error code. Snapshot regenerated with api:update.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(do): correct the socket test fixture and discovered route type

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(client): keep the host of a protocol-relative socket url

A `wsUrl` such as `//edge.example/_lunora/ws` was serialised as a bare path, so custom route
sockets opened against the page's origin instead of the configured host.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(client): guard a route's onMessage like its other callbacks

A throwing `onMessage`, or a frame `decodeWire` rejects, now goes through the same guard as
`onOpen`/`onClose` and is logged as a route handler failure. Before, it surfaced only as a
generic frame handler error one layer down.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(platform-node): let socket close handlers finish before disposal

`NodeHttpServer.close()` resolved once the HTTP server closed, without waiting for the terminated
WebSockets to fire their close events, so a registry closed right after it could dispose a shard's
database while a route's close handler was still writing. `close()` now waits for those events. The
socket host tracks close handlers still running (`drain()`), and the registry disposes a shard only
once they settle.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(client): clear the connect timer of a bounced socket

A credential rotation that bounced a socket still connecting left that attempt's connect timeout
armed. When it fired, it cleared the replacement attempt's timer handle, so the replacement's own
timeout later force-closed a socket that had already opened.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(platform-node): cancel a refusal body once its client has gone

A refused upgrade's response body was read to the end with `arrayBuffer()`, so a streaming refusal
kept being consumed after the client disconnected. The body is now read through a reader that the
socket's close cancels.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(do): match a mixed-case Upgrade under delivery authorization

The delivery-authorization branch of `fetch()` compared `Upgrade` to `websocket` exactly, so an
upgrade sending `WebSocket` fell through to a 501. A route socket that sends a frame that is not
valid JSON is now logged before the frame is dropped.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(platform-node): contain a synchronous throw from a socket handler

A close or message handler registered on `inbound` directly could throw inside a `ws` event or the
upgrade marker timer, where nothing caught it. A close throw is now treated as a rejection, so the
socket is still released, and a message throw is logged.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* docs(server): drop the re-export step from the defineWebSocket example

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* perf(do): decide the route topic check once per whisper fan-out

The local whisper fan-out called the route-topic check for every member, though only a route topic
needs it. The prefix test now runs once per fan-out, so an ordinary whisper adds no call per socket.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(do): encode a route frame when socket.send is called

Queued route frames held a structured clone of the payload, which turned a class instance into a
plain object, so the wire encoder never refused it and the client got a lossy copy. The frame is
now encoded at the call: it carries the payload as it was then, and an unencodable value throws
inside the handler, as a room broadcast would.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(platform-node): cap the body relayed for a refused upgrade

A refused upgrade read the response body whole before writing it, so a large or endless body was
buffered per pending connection. At most 64 KiB is relayed now; past that the body is cancelled.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(client): reset a route socket backoff only once it is stable

An accepted route upgrade reset the reconnect backoff at once, but the shard can drop the socket
right after (an expired identity), so such a socket reconnected at the initial delay forever. The
backoff now resets after the socket stays open for the stability window, as the main connection
does. Closing a route socket that throws no longer stops the other teardowns or the reconnect.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

### Features

* **server:** typed custom WebSocket routes (defineWebSocket) ([#1219](https://github.com/anolilab/lunora/issues/1219)) ([47705c1](https://github.com/anolilab/lunora/commit/47705c19e8bd9600d133ad6b9874e9ef61fcd685))

## @lunora/errors [1.0.0-alpha.61](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.60...@lunora/errors@1.0.0-alpha.61) (2026-10-18)

### Bug Fixes

* harden live stream delivery on the server and node host ([#1247](https://github.com/anolilab/lunora/issues/1247)) ([0074c55](https://github.com/anolilab/lunora/commit/0074c55e1a7910f89b6d4b2b4275b4dbe8113edf))

## @lunora/errors [1.0.0-alpha.60](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.59...@lunora/errors@1.0.0-alpha.60) (2026-10-18)

### ⚠ BREAKING CHANGES

* **server:** createNodeHttpServer rejects a non-loopback host without an
origin option, and no longer caps request bodies at 1 MiB.

Co-authored-by: Claude Opus 5.5 <noreply@anthropic.com>

### Features

* **server:** live topic streams over one SSE connection ([#1218](https://github.com/anolilab/lunora/issues/1218)) ([59056ea](https://github.com/anolilab/lunora/commit/59056ea6c5d23de1bd5633a7da3ac680eb622344))

## @lunora/errors [1.0.0-alpha.59](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.58...@lunora/errors@1.0.0-alpha.59) (2026-10-18)

### Features

* **do:** authorize RPC and subscription delivery with durable fences ([#1235](https://github.com/anolilab/lunora/issues/1235)) ([c1e354b](https://github.com/anolilab/lunora/commit/c1e354b7f392399da898bb19c444051412c9ac05))

## @lunora/errors [1.0.0-alpha.58](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.57...@lunora/errors@1.0.0-alpha.58) (2026-10-17)

### Bug Fixes

* **errors:** register the stream and room codes in the error catalog ([#1231](https://github.com/anolilab/lunora/issues/1231)) ([00c51eb](https://github.com/anolilab/lunora/commit/00c51eb7dda307cfd07ec7b8cc3313113a105b2f))

## @lunora/errors [1.0.0-alpha.57](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.56...@lunora/errors@1.0.0-alpha.57) (2026-10-16)

### Features

* **ai:** toMarkdown and image generation ([#1215](https://github.com/anolilab/lunora/issues/1215)) ([d75e414](https://github.com/anolilab/lunora/commit/d75e4147c1b4bf5ce605f367bda8b4c31576fbd8))

## @lunora/errors [1.0.0-alpha.56](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.55...@lunora/errors@1.0.0-alpha.56) (2026-10-15)

### Performance Improvements

* **wire:** publish the wire codec once instead of inlining it into every package ([#1198](https://github.com/anolilab/lunora/issues/1198)) ([7020e2c](https://github.com/anolilab/lunora/commit/7020e2cec53c3e5c0f28ab8e569b33ee0ae3a55b))

## @lunora/errors [1.0.0-alpha.55](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.54...@lunora/errors@1.0.0-alpha.55) (2026-10-15)

### ⚠ BREAKING CHANGES

* **auth:** createAuth throws unless `database` is an adapter factory. ensureMigrated and
compileMigrationsSql are no longer exported from @lunora/auth; import them, and build the raw-D1
migration instance with createMigrationAuth, from @lunora/auth/migrate.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* test(startup): re-baseline the worker startup gate after the auth split

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>

* ci(codspeed): accept an empty benchmark run

On a pull request the job runs vis affected test:bench, which legitimately executes nothing when
no affected package declares a bench. The action then fails the check on the empty upload, so
PRs touching bench-less packages go red for no reason.

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>

* perf(codegen): load the auth migrator on first use

The generated app imported @lunora/auth/migrate statically, so every app using .auth() put kysely
and better-auth's migrator (~550 KiB) into the worker startup closure. Load it with a dynamic
import() inside the lazy auth initialiser instead; ensureMigrated still runs once, single-flighted,
with errors surfacing as before.

The earlier report that a dynamic import of the migration path hangs under the Cloudflare vite
plugin does not reproduce: the initialiser runs from the Worker-level fetch before any Durable
Object is touched, and sign-up, sign-in and the migration all complete in the dev server.

Also map @lunora/auth/migrate in registry/tsconfig.json so the registry typecheck resolves it.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

### Performance Improvements

* **auth:** init through better-auth/minimal and move the migrator to a migrate entry ([#1199](https://github.com/anolilab/lunora/issues/1199)) ([4b05283](https://github.com/anolilab/lunora/commit/4b0528357d04519e1fbee6b814bb7feef56e51a1))

## @lunora/errors [1.0.0-alpha.54](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.53...@lunora/errors@1.0.0-alpha.54) (2026-10-14)

### ⚠ BREAKING CHANGES

* **server:** RelationDefinition, RelationDefinitionLike, RelationIR and AdvisorRelation are
now unions of the single-key relation and a through relation, which has no field, references or
onDelete. Code reading relation.field must narrow on relation.through first.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* docs(server): document many-to-many relations through a join table

Add a Many-to-many section to the relations page: the through declaration, the unique-index rule
checked at schema load, reads and predicates, delete behaviour inherited from the join table's own
foreign keys, and the connect/disconnect/set writes with their refusals. List the new advisor lint
and note the union types in the alpha upgrade guide.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* docs(plans): record the many-to-many relation execution

Mark plan 489 done, record the owner's decision and the answers to its open questions, and list
the gates, the bench and what is left open.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* test(d1): run the many-to-many cases on a real D1 binding

Run the shared through-relation conformance cases, including the 150-id wide ones, against a real D1
binding on workerd, and cover the masked join-key refusal. Refresh the API snapshots for the
relation unions, and record the final gates and what is left open in plan 489.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* test(server): pin read and write policies on a many-to-many join table

A read policy on the join table or the target hides a link from with, some and _count, and a write
policy on the join table refuses the insert a connect makes and the delete a disconnect makes, each
checked against the same call with no policy. Also cover the live-shape guard for a sharded or
memory join table, and refresh the plan's measured gates.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(server): close review findings on many-to-many relations

Bugs and security
- connect and set no longer fail with a unique conflict (or leak that a hidden link exists) when the
  join table's read policy hides the existing link; the insert treats the conflict as already linked
- disconnect needs a readable target, and set only releases links to targets the caller can read,
  matching a one-to-many
- the transaction gate fails closed: a writer that does not report an open transaction is refused,
  and the in-process runtime now reports its BEGIN/COMMIT span
- a join column the server stamps (serverDefault) no longer makes the join table unwritable
- from and to naming the same column is rejected at schema load and at codegen
- connect and disconnect of the same id in one write are rejected as ambiguous
- unindexed_relation_target also checks the join table's to column

Structure
- relation write info is a discriminated union (keyed or through) in the engine and the server
  mirror, which removes the throughOf cast and the scattered optional checks
- one replace diff, one attach step for loaders, one unique-pair predicate shared by the schema
  check and the advisor, and a non-escalating key reader instead of casts
- join-table schema rules move out of schema.ts; the schema snapshot's through variant drops its
  invented field

The plan is complete, so plans/489 is deleted and its README row moves to Shipped.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(shard-engine): bound the many-to-many reads and validate plugin joins

Reads
- the join-row hop of a many-to-many with/_count is bounded and fails closed past 10 000 rows for a
  page, instead of reading every link
- both hops of a some/every/none predicate read at most one row past maxRelationKeys, so a join
  table with many rows per key cannot be materialised before the cap is checked
- _count counts readable targets with one grouped count when the target shares the parent's store
  and only reads the rows for a cross-backend target

Schema
- a through relation declared by a plugin extension now merges: the join table's bare v.id targets
  resolve to their prefixed names, while a join that points at the wrong table is still rejected

Tests
- the through conformance cases move to shared/ so no package imports another package's tests
- cover the bounds with a stubbed store, the plugin merge, a namespaced extension through codegen,
  and the 100/101 bound-parameter cap on a real D1 binding

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(shard-engine): refuse relation predicates in shard-local shapes

A shard-local live shape cannot filter by a relation. Its seed and its per-flush membership probe
compile the predicate straight to SQL over the shape's own table, so the relation key matched
nothing and the shape seeded empty without an error; and a write that touched only the related
table (a join row, a child) produced no changed key on the shape's table, so it never re-probed.
The same-DO and .global() target cases were documented as allowed but never worked.

assertShapeShardable now refuses such a shape with SHAPE_RELATION_PREDICATE and the remedies
(denormalize, make the table .global(), or use a live query). A .global() shape is read through
the store's findMany, which resolves relations, and is unaffected.
* **server:** a shape whose predicate contains a relation operator (is, isNot, some, every,
none) on a non-global table is now rejected at subscribe with SHAPE_RELATION_PREDICATE instead of
silently replicating nothing.

Also namespace the v.id foreign keys of a plugin extension that name a sibling extension table,
at runtime and in codegen's IR, so the relation graph keeps their edges and generated ids point
at the prefixed tables.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(server): keep non-pair conflicts and nested ids in the review follow-ups

- connect and set treat a unique conflict on a join insert as "already linked" only when the
  (from, to) pair is the join table's sole uniqueness rule; with another unique index or column the
  conflict may be a different constraint, so it surfaces instead of reporting an unwritten link
- the plugin extension id retarget follows an id through object fields, record values and union
  members as well as optional and array, so no stale bare table name is left in the merged schema

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

### Features

* **server:** declare many-to-many relations through a join table ([#1146](https://github.com/anolilab/lunora/issues/1146)) ([585aa4a](https://github.com/anolilab/lunora/commit/585aa4a1645814e7fa851251a67785d8db25b9fd))

## @lunora/errors [1.0.0-alpha.53](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.52...@lunora/errors@1.0.0-alpha.53) (2026-10-12)

### Features

* **privacy:** add the @lunora/privacy data-rights package ([#1127](https://github.com/anolilab/lunora/issues/1127)) ([01ad496](https://github.com/anolilab/lunora/commit/01ad496fad562fbeddf3052e71ac6a3abeb38d0a))

## @lunora/errors [1.0.0-alpha.52](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.51...@lunora/errors@1.0.0-alpha.52) (2026-10-08)

### Bug Fixes

* **notify:** errors range, per-message urgency, channel secrets, SW hang ([#1043](https://github.com/anolilab/lunora/issues/1043)) ([f0e6b1c](https://github.com/anolilab/lunora/commit/f0e6b1cea73d9f5f05b793a1ebf79306e159c148))

## @lunora/errors [1.0.0-alpha.51](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.50...@lunora/errors@1.0.0-alpha.51) (2026-10-07)

### ⚠ BREAKING CHANGES

* **x402:** @lunora/x402/pay no longer exports createPayFetch,
registerWallet, resolveEvmAccount, resolveSvmSigner, buildSpendPolicy,
buildPaymentGuard, releaseSpendOnFailure, assertBoundedPolicy,
createSpendState, SpendState or WalletDeps; @lunora/x402/charge no longer
exports createFacilitatorClient or toReceipt. Use createX402Pay / lazyX402Pay
and createChargeMiddleware. SpendPolicy.decimals (already throwing) is removed.
X402PayDeps declares getSecret itself. Network and recipient misconfiguration
throws LunoraError ENV_INVALID instead of Error.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_019eqAUAYWECEXnGUUr8A1Fr

* feat(browser): verify on workerd and settle the surface

Add a LUNORA_WORKERD_TESTS-gated workerd project for plan 463 (B3). It runs
createBrowser with the real @cloudflare/playwright launch / connect / sessions
against a fake Browser Run behind a real service binding (an entrypoint of the
test worker). It asserts what reaches the binding: keep_alive in milliseconds,
allowedHosts as normalized guardrails, the session id on connect, the session
list, and quickAction arguments across the RPC boundary. It also covers the
operation deadline, the DoH re-check and its timeout, and /crawl errors on
workerd's timers and fetch. The fake refuses the DevTools upgrade, since no
Chrome runs locally, so a live page stays covered only by the Node doubles.

Keep all 25 exports, drop their @experimental tags, and export the four types
the surface already referenced (BrowserSession, BrowserConnectLike,
BrowserSessionsLike, RouteLike). Node tests cover a failing close(). Docs gain a
platform-support table and the error reference. The workerd CI matrices gain
browser (15 packages).

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_019eqAUAYWECEXnGUUr8A1Fr

* chore(api): graduate x402 and browser to stable adapter

Move both from TIER_3 to TIER_2 (plan 463, B3), which puts their snapshots in
FULLY_TRACKED_SNAPSHOTS: every export signature is now gated by api:check.
Regenerate both snapshots, and update the ROADMAP tier lists and table, the
versioning page, the package index and plan 463.

Bar item 5 (used in anger outside this repo) is not something this change can
show; it is left to maintainer sign-off.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_019eqAUAYWECEXnGUUr8A1Fr

* fix(notify): refuse a host whose DoH answer has no address

shared/ssrf-resolve classified a DoH answer with no A/AAAA record (an empty
answer, SERVFAIL, NXDOMAIN) as "public". A name's nameserver can fail the check
and answer the connecting resolver a moment later, so that passed a rebinding
attack. It is now a separate "unresolved" verdict, which callers refuse; a
lookup that could not complete at all still falls back to the string guard.

@lunora/notify refuses an unresolved web-push host at send time and does not
cache the verdict, since a SERVFAIL can be transient. A broadcast test that had
been resolving push.example over the real network now stubs DoH.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_019eqAUAYWECEXnGUUr8A1Fr

* fix(browser): check redirect hops and guard every handed-out browser

Playwright calls a route handler only for the first request of a redirect
chain, so the page.route guard never saw a 3xx hop: a public URL could 302 the
browser to 10.0.0.5 or the metadata endpoint unchecked. The guard now sits on
the context, fetches each navigation itself with route.fetch({ maxRedirects: 0
}), and checks a redirect's Location before anything requests it. A refused
target fails the call with FORBIDDEN; an allowed one becomes a fresh, checked
navigation (withPage follows main-frame hops itself, up to 20; past that,
BROWSER_TOO_MANY_REDIRECTS). Fulfilling the 3xx instead would not work: the
hop it triggers is auto-continued by Playwright and never reaches the handler.

The browsers launch() and connect() hand to caller code carry the same guard on
every context, including the contexts already open in a re-attached session.
Browser Run cannot tag a session with an owner, so the docs now state that a
session id is a bearer secret.

Also: a keepAlive session is closed when its callback throws; allowedHosts
entries are compared in punycode; a DoH answer with no address is refused.

The Node doubles now model Playwright's rule that a redirect hop never reaches
the interceptor (__tests__/_helpers/fake-launch.ts), with a regression test for
a public URL 302ing to 10.0.0.5. The workerd suite's DoH and /crawl paths run on
workerd's own fetch against a fake internet (miniflare outboundService) instead
of a stubbed global, and drops two input-guard tests the Node suite covers.
* **x402:** BrowserContextLike requires route; PageLike drops route and
gains an optional mainFrame; RouteLike gains fetch and fulfill and is generic
over the response type. Test doubles passed as launch/connect need a context
with route; the real @cloudflare/playwright exports are unaffected.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_019eqAUAYWECEXnGUUr8A1Fr

* fix(x402): map facilitator failures to 502 and stop a pre-paid leak

@x402/core rethrows a FacilitatorResponseError (malformed or timed-out
/verify or /settle answer) out of processHTTPRequest / processSettlement, so it
reached the host as an anonymous 500. The charge middleware now throws
LunoraError X402_FACILITATOR_ERROR (502) with the handler not run; on
settle-after the resource is withheld. Initialisation maps an unreachable
facilitator to the same code and a facilitator that does not settle the network
(RouteConfigurationError) to ENV_INVALID.

A request that already carries PAYMENT-SIGNATURE / X-PAYMENT is now sent as-is.
@x402/fetch answered its 402 by reserving against maxPerRun, signing, then
throwing "Payment already attempted" with the reservation held for the rest of
the run.

maxPerRun's docstring said "wallet lifetime"; it is one rail, which for
ctx.x402 is one function invocation. WalletDeps and GetSecret are gone: wallet.ts
reads getSecret off X402PayDeps.

Tests: facilitator failures at verify, settle and init; ENV_INVALID asserted on
network and recipient errors; the always-passing stray-decimals test dropped;
a workerd case for the pre-paid request. The workerd suites share one facilitator
double (_facilitator.ts) and the Solana challenge moved to the smoke suite.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_019eqAUAYWECEXnGUUr8A1Fr

* fix(codegen): gate ctx.x402 on the secrets capability

ctx.x402 was classified credential-based (x402: null) and emitted on every
target, but the generated rail reads its wallet key through ctx.secrets, which
node and celld rate unsupported: raw-key and CDP custody failed on the first
payment with no build-time signal. It now maps to the secrets feature, so those
targets withhold ctx.x402 with platform_unsupported_feature. Signer custody
still works there through createX402Pay called directly.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_019eqAUAYWECEXnGUUr8A1Fr

* docs(x402,browser): correct the guard, error and platform claims

browser: the README and docs no longer say the guard re-checks every redirect
hop through page.route; they describe the fetch-and-check navigation guard, its
cost (documents are fetched by the Worker), the sub-resource redirects it cannot
see, session ids as bearer secrets, ports not being restricted by allowedHosts,
and DoH answers with no address being refused.

x402: the errors section no longer claims every error is a LunoraError or that
every payment failure is a 402; it lists X402_FACILITATOR_ERROR and what passes
through from @x402/fetch. The platform table follows the codegen secrets gate.
maxPerRun is documented as per invocation, with a durable counter checked in
onPaymentRequired as the way to a cross-run budget.

Also: the from-alpha migration notes cover both packages' breaks, ROADMAP's
experimental-heavy example no longer names browser, and plan 463 marks B3 done
for code, pending maintainer sign-off on bar item 5.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_019eqAUAYWECEXnGUUr8A1Fr

* fix(notify): refuse a send when the DoH re-check cannot complete

shared/ssrf-resolve returned the same "unknown" verdict for an IP-literal host
and for a lookup that failed (timeout, network error, non-200, bad body), and
callers passed both on the string guard. The name's own nameserver can stall the
check on purpose, so that let a rebinding host through. The verdict is now
"skipped" for an IP literal and "failed" for a lookup that could not complete;
one failed address family is enough, since a stalled A lookup next to a public
AAAA answer says nothing about the address the connection will use.

@lunora/notify refuses "failed" like "unresolved" (fail closed) and caches
neither, so the next send after an outage re-checks. The cost is that a DoH
outage stops web-push sends to hosts without allowedPushOrigins; the
allowlist, which skips the re-check, remains the way to avoid it.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_019eqAUAYWECEXnGUUr8A1Fr

* fix(browser): check sub-resource redirects and lock the handed-out guard

Three SSRF gaps from the security review.

DNS fail-open: a DoH lookup that failed or timed out fell back to the string
guard. It now refuses with FORBIDDEN ("DNS ... could not be verified").
Verdicts are cached per hostname for 30s within one guarded context (failed
ones evicted), so a page's hundred assets from one CDN cost one lookup.

Sub-resource redirects: a non-navigation request got a string check and
route.continue(), so <img src> on a public page could 302 to the metadata
endpoint and render into a screenshot. Without allowedHosts, sub-resources now
get every guard (DNS included) and are fetched by the guard with
route.fetch({ maxRedirects: 0 }); each Location is checked and followed with
route.fetch({ url, maxRedirects: 0 }) up to 20 hops, a protocol change is
refused (route.fetch cannot follow it), and the final response is fulfilled.
WebSockets, which never reach a route handler, are checked through
routeWebSocket before they connect. With allowedHosts, Browser Run's session
guardrails enforce the list on every request and hop, so requests are checked
and left in the browser; this also restores the Tunnel config (an internal
host on the allowlist), which Worker-side fetching broke.

Guard lifetime: the browser from launch()/connect() is locked by pinning
members on the live objects (same instance however reached: page.context(),
browser.contexts(), popups via the context's page event). unrouteAll(),
unroute() without a handler, routeFromHAR(), routeWebSocket(), newCDPSession()
and newBrowserCDPSession() throw FORBIDDEN; caller route handlers keep working
but their continue() falls through to the guard and route.fetch() is refused.
Found while doing this and fixed: a caller route registered after the guard ran
first and could continue() past it. A context another connection opens is
withheld from contexts() until its guard lands. This holds against the public
Playwright API, not code reaching its private channels; allowedHosts is the
hard guarantee, as the docs say.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_019eqAUAYWECEXnGUUr8A1Fr

* fix(browser): follow redirect hops like a browser and block workers

Three findings from the security review of aaf603cd6.

Credential leak on redirect: route.fetch({ url }) reuses the original
request's method, headers and body, so a sub-resource hop to another origin
carried Authorization (and any page-set credential header) there, and a POST
answered with 302/303 was re-posted. Each hop is now built by browser rules: a
303 of anything but GET/HEAD and a 301/302 of a POST become a body-less GET; a
cross-origin hop drops Authorization, Proxy-Authorization and Cookie (the
request client re-derives cookies from the jar for the new URL), sends an
opaque Origin and cuts Referer back to its origin.

Authorization state drift: Playwright's request client already stores every
hop's Set-Cookie in the context's jar (context.addCookies) when it fetches.
Fulfilling the final response with its Set-Cookie made Chromium store a second
copy under its own parsing, so a session cookie could exist twice with
diverging attributes. Fulfilled Worker-fetched responses now drop Set-Cookie.

Guard bypass: Playwright's route handlers never see a request a service worker
handles, so a page's worker could fetch a private host and hand the body back
to be rendered. Every context the factory opens, and every one opened from a
guarded launch()/connect() browser, is created with serviceWorkers: "block".
Other candidates (relative and credentialed Location, data:/blob:, srcdoc and
about:blank frames, meta refresh, cache keying, allowPrivateTargets with
allowedHosts) checked out as covered.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_019eqAUAYWECEXnGUUr8A1Fr

* chore(api): keep browser experimental pending a live Browser Run check

Maintainer decision on plan 463 B3: graduate x402 only. browser moves back to
TIER_3 and the experimental lists (ROADMAP, versioning page, README banner)
until the live smoke test passes against a real Browser Run binding: the guard
now rests on route.fetch inside a real session, and the service-worker,
prerender and WebRTC paths are unverified on the real service.

Its exports stay untagged and its snapshot joins container's in
FULLY_TRACKED_SNAPSHOTS, so a tag cannot creep back while it waits. It keeps
its workerd CI leg. The ROADMAP row marks bar item 2 as partial, and plan 463
lists browser as pending live Browser Run verification.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_019eqAUAYWECEXnGUUr8A1Fr

* feat(browser): warn once when a factory runs without allowedHosts

allowedHosts, which Browser Run enforces on the session itself, is now the
documented production configuration. Without it the SSRF guard is a
best-effort check in the Worker, with known limits: speculation-rules
prerenders and WebRTC are not routed, the scope of Domain-less cookies stored
by the request client is unverified, the handed-out lock holds against the
public Playwright API only, and every page asset costs a Worker subrequest.

createBrowser() built without allowedHosts (and without allowPrivateTargets,
which opts out on purpose) warns once per isolate, pointing at allowedHosts,
the same way @lunora/notify warns about a missing allowedPushOrigins. The docs
and README gain a "Production posture" section listing those limits.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_019eqAUAYWECEXnGUUr8A1Fr

* fix(advisor): only allowedHosts contains an arg-derived browser URL

browser_user_url_without_allowlist (WARN) suppressed its findings when the
app's createBrowser pinned resolveDns: true. The DoH re-check is on by default
anyway, and without allowedHosts the whole guard is a best-effort Worker-side
check, so an args-derived URL reaching ctx.browser under it is exactly what the
lint should keep visible. Only allowedHosts, which Browser Run enforces on the
session, suppresses it now.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_019eqAUAYWECEXnGUUr8A1Fr

* test(browser): add a live Browser Run smoke Worker, ready to run

packages/browser/smoke is a Worker that drives the SSRF guard against a real
Browser Run binding, serving its own attacker-like fixtures so nothing
third-party is needed. GET /report answers a JSON pass/fail report:

- default mode: a guarded screenshot (route.fetch/fulfill inside a real
  session), an <img> that 302s to 169.254.169.254 failing with
  BLOCKED_BY_CLIENT, a main-frame redirect to 10.0.0.1 refused, service-worker
  registration blocked, and a cross-origin hop (to this version's preview URL)
  arriving without Authorization;
- allowedHosts mode: an allowed host loads, an off-list host is refused.

scripts/browser-smoke.sh deploys it with wrangler, curls /report and exits
non-zero on any failure. It was not run: it needs a Workers Paid account with
Browser Run. A wrangler --dry-run bundle succeeds. The smoke source is
typechecked and linted with the package (tsconfig include) but is not
published (files: dist) or built (packem bundles src/index.ts only). Teardown:
wrangler delete --config smoke/wrangler.jsonc.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_019eqAUAYWECEXnGUUr8A1Fr

* fix(errors): register the x402 facilitator and browser redirect codes

`X402_FACILITATOR_ERROR` (internal, 502) and `BROWSER_TOO_MANY_REDIRECTS` (502) were minted
without catalog entries, which the catalog-registration test rejects. Also drops a leftover diff3
marker from the rebase in the upgrade guide.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_019eqAUAYWECEXnGUUr8A1Fr

### Features

* **x402:** graduate to stable adapter; harden browser, keep it experimental (plan 463 B3) ([#1031](https://github.com/anolilab/lunora/issues/1031)) ([0b854d3](https://github.com/anolilab/lunora/commit/0b854d311aa54fe4bd78054aff800cd296b1f140))

## @lunora/errors [1.0.0-alpha.50](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.49...@lunora/errors@1.0.0-alpha.50) (2026-10-03)

### ⚠ BREAKING CHANGES

* `@lunora/bindings/analytics` no longer exports `createAnalyticsSqlClient`,
`AnalyticsSqlError` or the `AnalyticsSqlClient`, `AnalyticsSqlConfig`, `AnalyticsSqlResult` and
`AnalyticsSqlColumnMeta` types, and the `ANALYTICS_SQL_ERROR` code is gone. Query with
`ctx.analyticsSql` or `createAnalyticsSql({ binding: createAnalyticsSqlRest(...) })` in the
Analytics SQL dialect; failures are `AnalyticsSqlQueryError` (`ANALYTICS_SQL_QUERY_ERROR`).

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* refactor(advisor): read ae metrics in the analytics sql dialect only

The quarantined Analytics Engine feeder speaks only the Analytics SQL dialect, the one
`ctx.analyticsSql` runs: `events.analyticsEngine."<dataset>"`, the SQL API's sample-weighted
`COUNT(*)`, and every value bound as a parameter - `$since`, `$event`, and `$group` when a group
is given. The `AnalyticsMetricsDialect` union, `dialectParts`, the `sqlString` literal escaper
and the hidden "were params passed" dialect switch are gone; the dataset, which names the table
and so cannot be a parameter, keeps its identifier guard.
* `AnalyticsMetricsOptions` requires `since` (an ISO-8601 lower `timestamp`
bound) and has no `dialect`; `AnalyticsMetricsSource.query` always receives `params`; the
`AnalyticsMetricsDialect` type is removed. Pass `ctx.analyticsSql` as the source.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* fix(studio): ask the host for usage panels by key, never with sql

The Analytics tab has one runner, `analyticsSqlQuery(panel)`, which receives a panel key
(`"volume"`, `"latency"`, `"hotShards"`) and resolves the rows. The host answers through an
admin-gated action that builds the statement server-side with `functionUsageQuery(panel)` and
runs it on `ctx.analyticsSql`. The old shape handed the host a SQL string to execute, which
invited an action that runs caller-supplied SQL against the whole account. The prop docs and the
not-wired message now say the action must be admin-only and take the key.

The panel drops the second (token-dialect) runner, the precedence between the two, the dataset
prop (now the server's choice) and `toPanelResult`: columns are `string[]`, read off the first
row's keys in SELECT order.
* `StudioProps.analyticsQuery` is removed and `analyticsSqlQuery` now has the
signature `(panel: FunctionUsagePanel) => Promise<AnalyticsSqlQueryResult>`.
`AnalyticsPanelProps` loses `dataset` and `runAnalyticsSql`, and its `runQuery` takes a panel
key.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* fix(config): report artifacts as unsupported in the alchemy translation

The Alchemy translator emits only D1, R2, KV and Queue resources, but an
artifacts[] binding was neither emitted nor listed in unsupported, so a
config using ctx.artifacts produced a Worker without env.ARTIFACTS and no
diagnostic. Raised by review on #941.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* docs(bindings): list the analytics-sql subpath in the readme table

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

### Features

* cloudflare analytics sql binding as ctx.analyticsSql ([#946](https://github.com/anolilab/lunora/issues/946)) ([9c931dd](https://github.com/anolilab/lunora/commit/9c931dd11bc3f6770dd893d5792b3b31627c0f7b))

## @lunora/errors [1.0.0-alpha.49](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.48...@lunora/errors@1.0.0-alpha.49) (2026-10-02)

### Features

* cloudflare changelog 2026-10-01/02 parity ([#923](https://github.com/anolilab/lunora/issues/923)) ([23287d9](https://github.com/anolilab/lunora/commit/23287d97c0e041e35d7a000b5b0fbce79fbbb732))

## @lunora/errors [1.0.0-alpha.48](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.47...@lunora/errors@1.0.0-alpha.48) (2026-09-30)

### Features

* cloudflare parity 1/3 — workflows, containers, browser run, tracing, ai, bindings ([#914](https://github.com/anolilab/lunora/issues/914)) ([e5297a9](https://github.com/anolilab/lunora/commit/e5297a97527f0863457e234e739a554b466750d1))

## @lunora/errors [1.0.0-alpha.47](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.46...@lunora/errors@1.0.0-alpha.47) (2026-09-28)

### Bug Fixes

* **db:** re-send writes refused under an expired cookie session ([#895](https://github.com/anolilab/lunora/issues/895)) ([f63c57a](https://github.com/anolilab/lunora/commit/f63c57a7a7f1462cfbd9b04d33ba056055f83597))

## @lunora/errors [1.0.0-alpha.46](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.45...@lunora/errors@1.0.0-alpha.46) (2026-09-27)

### Bug Fixes

* **sql-store:** make .global() values and D1 migrations behave alike on every engine ([#879](https://github.com/anolilab/lunora/issues/879)) ([119c979](https://github.com/anolilab/lunora/commit/119c9792baec2b2772d971d219d65c7e699d04b9))

## @lunora/errors [1.0.0-alpha.45](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.44...@lunora/errors@1.0.0-alpha.45) (2026-09-27)

### ⚠ BREAKING CHANGES

* **runtime:** an HTTP call whose resolved identity carries a past exp or
expiresAtMs now fails with 401 TOKEN_EXPIRED instead of running as that user.
createAccessResolver returns an expired-but-genuine Access JWT's identity
(with its past exp) instead of null; mapClaims now also sees those claims.


Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

Co-authored-by: Claude Opus 5.5 <noreply@anthropic.com>

### Bug Fixes

* **runtime:** answer a lapsed credential with TOKEN_EXPIRED over HTTP ([#859](https://github.com/anolilab/lunora/issues/859)) ([5b50ddd](https://github.com/anolilab/lunora/commit/5b50dddc74f70f4a7ffe23bb29efe1090a41dd37))

## @lunora/errors [1.0.0-alpha.44](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.43...@lunora/errors@1.0.0-alpha.44) (2026-09-26)

### ⚠ BREAKING CHANGES

* **auth:** the per-table copy report replaces `skipped` with `unchanged`,
`updated`, `deleted` and `conflicts`.

Tests (workerd, each failing on the previous implementation and against a
sabotaged variant): copy order; a resume refused after a mid-copy sign-up; a
colliding row failing its page; purge refused after a reused rowid, an update
and a delete, each then carried by the next copy; the rollback, password reset,
session revoke and re-pin sequence ending in a verified purge; the per-call
fetch budget; missing indexes; the step, table and cause on failure; the source
serving requests again after a purge.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* docs(auth): say the auth copy is a snapshot reconciled by fingerprint

The "Pinning auth and voice" steps claimed the copy could not miss a write
and that `skipped` was 0 unless forced; neither held. The page now says:

- the copy captures a snapshot, and updates or deletes made on the un-pinned
  object afterwards are reconciled only through the fingerprint check
- the un-pinned object can still take writes during a gradual rollout or after
  a rollback
- both refusals run on every call, including collisions with plugin state the
  pinned object created on its own
- one call copies at most 16 pages and `done: true` means every table matches
- the report fields, and the purge refusals: incomplete copy vs source changed

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(codegen): gate only DO-backed auth on a jurisdiction move

Codegen refused a voice-only app that declared `.jurisdiction()` until it
added `{ pinAuthAndVoice: true }`, although nothing is at risk there. A
VoiceSessionDO keeps no storage: it holds the live socket and the utterance in
progress, and every transcript turn is an agent-thread row in the shards, which
the jurisdiction already pins. Pinning voice only drops the sessions live at the
deploy.

The JURISDICTION_MOVE gate now fires only for DO-backed auth, whose pinned
object does start empty until its rows are copied. A voice-only app passes
codegen and its voice namespaces are pinned through the worker's jurisdiction,
as they already were at runtime.

The acknowledgement is renamed `pinAuthAndVoice` -> `pinAuth` (and the IR field
`jurisdictionPinsAuthAndVoice` -> `jurisdictionPinsAuth`). It no longer
governs voice, and a name that says it does would tell a voice-only app it
needs it. On the pre-release branch that is a straight rename: the schema
option, the codegen discovery, the IR and emit option, the error hints, the
runtime message, the capability note and the docs all change here, with no
alias.

The JURISDICTION_MOVE hint and the "Pinning auth and voice" docs now describe
voice as pinned automatically and the acknowledgement as auth-only; the errors
reference is regenerated.
* **auth:** `.jurisdiction(j, { pinAuthAndVoice: true })` is now
`.jurisdiction(j, { pinAuth: true })`. The codegen IR field and `emitApp`
option `jurisdictionPinsAuthAndVoice` are now `jurisdictionPinsAuth`.

Tests (failing on the previous code first): a voice-only app with a
jurisdiction passes codegen and its generated worker carries the jurisdiction
and the voice agents; DO-backed auth is still refused without the
acknowledgement, and accepted with it.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* perf(auth): fingerprint the auth copy once per pass and stream it

The change check scanned the copied prefix of every table on every copy
call: the source digested each table up to its cursor, the target read its
whole record back, and the user check loaded every copied and every pinned
user key into memory. One call moves at most 1,600 rows, so a large table
needed many calls, each scanning a prefix that grew toward the whole table:
quadratic, and holding full tables in isolate memory.

- Fingerprints now run once per pass: only on the call that reaches the end of
  every table (and in purge). A table found changed there is marked for a
  re-scan (`rescan` op), and the next call reconciles it. Resuming a partial
  pass no longer re-reads what was already copied; a re-run after a finished
  copy still checks, since it reaches the end at once.
- Fingerprints stream from the SQL cursor, one row in memory at a time.
- The user check looks only at user rows above a stored `rowid` watermark
  and matches keys in SQL (`json_array`), so each call checks the sign-ups
  since the last one instead of the whole table.
- `status` computes the target's fingerprints only when asked.

A node:sqlite suite covers the move on the default run as well, which the
auth package's coverage floor needs now that the module is larger.

Test (workerd): a copy over several calls fingerprints on one call only; it
fails with a fingerprint added to every call.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* chore(api): regenerate the auth and errors snapshots after merging alpha

The merge kept this branch's side of `api-snapshots/auth.api.md` and
`errors.api.md` whole and dropped the entries alpha added (the session-sync
client plugin and IDENTITY_MISMATCH). Regenerated from a fresh build so both
sides are present; `api:check` passes.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(auth): refuse to copy from an un-pinned auth object after its purge

After a purge the un-pinned object materialises its schema again on its next
request, so a rollback to a build without the pin re-creates its tables empty.
A copy from it then read every table as fully deleted: the fingerprint check
marked them changed, the re-scan swept every row the pinned object still held
unchanged from the copy, and those users were deleted with no source left to
restore them from.

The purge now writes a tombstone (`__lunora_auth_purged__`) in the same
transaction as the drop. Every source-side step (manifest, page, fingerprints,
purge) refuses with the new AUTH_MOVE_SOURCE_PURGED (409) while it exists, and
the tombstone is excluded from the tables a copy or purge sees.

The purge also left the audit table's single-flight "already created" cache
pointing at the dropped table, so the first audit read after a purge failed
with "no such table". The object takes a fresh audit executor on purge.

Test (workerd, failing without the tombstone): copy, purge, the un-pinned object
serves again and takes a sign-up; copy and purge both refuse, and the pinned
object keeps every copied user and account.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

### Features

* **auth:** copy DO-backed auth into its jurisdiction-pinned object ([#841](https://github.com/anolilab/lunora/issues/841)) ([ea1a3d4](https://github.com/anolilab/lunora/commit/ea1a3d40ff7fc084d3340d2d75c2bfb2f2bb1300))

## @lunora/errors [1.0.0-alpha.43](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.42...@lunora/errors@1.0.0-alpha.43) (2026-09-26)

### ⚠ BREAKING CHANGES

* **client:** `LunoraClient.getCurrentUser()` answering "no session" under a
cookie session now signs the client out (`onIdentityChange` fires if a user was
known), and `ServerMessage` gains `ServerIdentityMessage`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(client): adopt a 401 sign-out and keep the auth gate recoverable

- `getCurrentUser()` treated a `401`/`403` from `/get-session` as "no session"
  but did not adopt it, so a cookie sign-out answered that way left the
  identity on the previous user. It is now adopted like a `200 null`; a bearer
  session still ignores a null user, and a 5xx or 404 is still no verdict.
- The identity store's recovery from `unreachable` on reconnect now always
  asks. After an earlier answer, a cookie session's refresh otherwise short-
  circuited to `unauthenticated` off its absent token.
- A probe that gets no answer no longer blocks the next probe for the same
  subject. Only an answer that contradicts the socket does, which is what
  keeps a disagreeing resolver from looping.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(runtime): add custom CORS headers to the client's own, not replace them

`security.cors.allowedHeaders` replaced the default allowlist. A cross-origin
app whose list predated a header `@lunora/client` sends on its own failed that
request's preflight. The client can only read that as a network error, so a
replayed offline write carrying `x-lunora-expect-subject` was retried as
transient forever and never landed.

An app's list is now added to the defaults, which are exactly the headers the
client sends unprompted.
* **client:** `security.cors.allowedHeaders` can no longer remove a default
header from the preflight allowlist.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* security(client): name the queuing user on every cookie-session replay

A replay carried `x-lunora-expect-subject` only when the app called
`getCurrentUser()` or used the identity store. A socket's `identity` frame
labels queued writes `subj:A` in every app, though. So an app that reads its
session through better-auth alone replayed A's write without the header. If the
cookie changed hands while offline (another tab) and the flush ran before the new
socket's frame, the write committed as B. Every replay without a bearer token
now carries the header. An app without auth stamps `null` and resolves to nobody,
so the header always passes there.

Also:
- `setAuthToken` re-flushes the queue only when a replay verdict input changed.
  A write the worker refused triggered a probe, and the probe's unchanged answer
  re-flushed the write into the same refusal. That hot loop is gone.
- A refusal followed by a probe that names the same user logs one warning:
  `resolveIdentity` and `/get-session` resolve different ids, or RPC requests
  carry no cookie.
- A `403` from `/get-session` is no longer a sign-out. A WAF or bot challenge on
  that route wiped the screen and the durable read cache of a signed-in user.
  Only `401` or an empty session is.
- In a browser, each client listens for a page-wide session-change signal
  (`shared/session-change.ts`) and re-resolves the session when it fires.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* feat(auth): tell the Lunora client about every cookie sign-in and sign-out

Under a cookie session a sign-in or sign-out in place changed nothing the
Lunora client could see. Its socket kept serving the previous user's rows until
it dropped, unless the app remembered to call `client.getCurrentUser()`
afterwards. Neither auth-ui nor a direct better-auth setup did.

- `lunoraSessionSync()` in `@lunora/auth/plugins/client` is a better-auth client
  plugin. After every successful non-GET auth request it signals every
  `LunoraClient` in the page to re-resolve the session.
  `createLunoraAuthClient` always installs it, so the scaffolded auth-ui client
  has it too. `notifyLunoraSessionChange()` reports a change made any other way.
- `@lunora/auth-ui` signals on every session change (sign-in, sign-out, 2FA,
  account switch) from the shared `resolveContext`, so all six ports and the
  registry copies do it whatever client the app built. The app's own
  `onSessionChange` runs after.
- The playground now relies on this alone. It installs `lunoraSessionSync()`,
  reads its session through better-auth, and makes no manual calls.
  `?authstore=1` also mounts `useAuth` for the variant that probes. The
  account cards stay in the page on sign-out, as under an SPA router.

The authentication docs describe the automatic path and the id-equality
requirement between `resolveIdentity` and better-auth's `user.id`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(errors): register IDENTITY_MISMATCH in the error catalog

The worker's refusal of a replayed write whose cookie changed hands mints
`IDENTITY_MISMATCH`. It was missing from `ERROR_CATALOG`, which the catalog
registration test requires of every minted code. It is registered as a 409 with
a hint that names the one misconfiguration causing it for a signed-in user: a
`resolveIdentity` whose `userId` differs from better-auth's `user.id`. The
message carries no backend detail, so the code is not `internal`. The errors
reference is regenerated.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* test(solid): give the Solid 2 auth fake an onIdentityChange

The identity store now subscribes to `LunoraClient.onIdentityChange` so a
retired cookie session updates the gate. The Solid 2 adapter's `createAuth`
tests build their own client double without it. Every test in the file then
died in the store's constructor, which halted Solid 2's reactive system. The
double gets the method, as the other adapters' fakes already have.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(auth-ui): run onSessionChange once the Lunora clients know the new session

auth-ui signalled the session change and then called the app's `onSessionChange`
straight away, while each Lunora client's `/get-session` probe was still in
flight. A handler that read `client.currentIdentity()` right after an account
switch saw the previous user, contrary to the docs.

The session-change signal now returns a promise that settles once every
listener's work has settled. For a `LunoraClient`, that work is its re-resolve.
`notifyLunoraSessionChange()` returns it too, so other callers can await it.
auth-ui runs the app's handler after it, capped at 5s so a probe that never
answers cannot hold the handler, often the app's own session refresh, back
forever. The better-auth plugin still fires and forgets.
* **client:** `AuthUIConfig.onSessionChange` now runs after the Lunora clients
re-resolve the session, asynchronously, rather than synchronously inside the flow.
`notifyLunoraSessionChange()` returns `Promise<void>`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* test(auth): await notifyLunoraSessionChange in its listener test

`notifyLunoraSessionChange()` returns a promise since it waits for every Lunora
client to re-resolve the session. The listener test left it floating, which
`@typescript-eslint/no-floating-promises` rejects. Awaiting it also makes the
assertion wait for the listeners rather than rely on them being synchronous.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

### security

* **client:** retire a cookie session when the server says it changed ([#842](https://github.com/anolilab/lunora/issues/842)) ([301f24c](https://github.com/anolilab/lunora/commit/301f24c44f55655bb8d84fe4ecc8e50508c81796))

## @lunora/errors [1.0.0-alpha.42](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.41...@lunora/errors@1.0.0-alpha.42) (2026-09-26)

### ⚠ BREAKING CHANGES

* **runtime:** an app declaring `.jurisdiction(...)` with voice agents or DO-backed auth now
resolves those objects inside the jurisdiction. The same name maps to a different object per
jurisdiction, so existing voice sessions and DO-backed auth data stay in the unrestricted
objects and are not carried over.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(codegen): refuse pinning auth and voice until the move is acknowledged

The previous commit pins voice sessions and DO-backed auth to the schema's
jurisdiction. For an app that already declared `.jurisdiction()`, that
pinning is a region move: a Durable Object name maps to a different id per
jurisdiction, so every user, account, session and credential, and every
voice transcript, resolves to a new, empty object. The upgrade changes
nothing in the schema, so the drift gate never fired and the first deploy
would silently lock every user out.

- `.jurisdiction(j, { pinAuthAndVoice: true })` is the explicit
  acknowledgement. Codegen reads it off the schema chain.
- Without it, codegen refuses a project that has a voice-enabled agent or an
  `.auth({ namespace })` call (DO-backed auth), with a diagnostic located at
  the `.auth()` call when there is one. An `.auth(...)` whose options it
  cannot read counts as DO-backed: the acknowledgement is a no-op for
  D1-mode auth, while a miss would start the auth object out empty.
- The generated worker pins DO-backed auth only when acknowledged; before
  that it stays on the un-pinned object, where its data is.
- The data-residency docs gain "Pinning auth and voice": what moves, that
  `lunora export` does not read the auth object, and how to move its rows by
  hand from the still-reachable un-pinned object. No copy path ships: the
  auth tables are better-auth's own and a generic copier is not cheap to
  get right; voice transcripts left in the old objects are stranded.

Tests (fail without the change): runCodegen refuses voice, then DO-backed
auth located at src/index.ts, and accepts both once acknowledged; the
generated DO-auth wiring is not pinned until acknowledged. Plus the
acknowledgement parse and the `.auth()` detection (quoted `namespace`,
spread, non-literal options, D1 mode).
* **runtime:** a project declaring `.jurisdiction(...)` together with a
voice-enabled agent or DO-backed auth fails codegen until the schema says
`.jurisdiction("…", { pinAuthAndVoice: true })`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(errors): register the JURISDICTION_MOVE codegen error code

The codegen check that refuses an unacknowledged move of voice sessions
and DO-backed auth into a jurisdiction mints `JURISDICTION_MOVE`, which was
not an `ERROR_CATALOG` key, so the repo-wide catalog-registration test
failed. Registered as 422 "Unacknowledged jurisdiction move"; build-time
only, never on the RPC wire, so not `internal`. Also Prettier-formats the
jurisdiction-move test.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* docs(errors): add JURISDICTION_MOVE to the error reference

Registering `JURISDICTION_MOVE` left the generated error reference
(`apps/docs/src/content/docs/errors.mdx`) one code short, which failed
`Lint (generated files)` and both `error-reference.test.ts` checks.

The catalog entry gains a hint: what triggers the error (a jurisdiction
plus voice or DO-backed auth), that pinning starts those objects empty,
and the `{ pinAuthAndVoice: true }` acknowledgement, linking the
data-residency section. The page is regenerated from it.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(codegen): close two ways around the jurisdiction-move check

The check that refuses to pin voice sessions / DO-backed auth without
`{ pinAuthAndVoice: true }` could be skipped twice over:

- A computed key: `.auth({ ["namespace"]: … })` read as not naming
  `namespace`. A string-literal computed key now resolves to its value, and
  any other computed key (`[key]`) counts as possibly `namespace` — the same
  fail-closed call a spread already gets.
- `lunora.config.*`: `@lunora/vite` imports the root config into the worker
  and runs its `app` hook over the `defineApp()` builder, so an
  `.auth({ namespace })` there wires the deployed worker, but the security
  scan only covered `lunora/`, `src/server/**`, `src/index.ts` and
  `src/worker.ts`. `listSecurityScanFiles` now adds the project config file.

That scan also feeds the auth-config lints, the config-call and export-sink
lints, and the worker-entry cron discovery; each looks for calls that the
`app` hook can make just as well as the entry can (`.auth()`, `.extend()`,
the worker-entry factories), so the wider file set is right for them too.

The config filename list and `findProjectConfigFile` move to a leaf module,
`project-config-path.ts`, so discovery can use them without importing
`project-config-file` (which imports discovery helpers);
`project-config-file` re-exports both.

Tests (fail without the change): a computed `["namespace"]` key and a
computed `[key]` are found while `["d1"]` is not; auth declared only in the
root `lunora.config.ts` is found.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

### security

* **runtime:** pin voice-session and DO-backed auth objects to the jurisdiction ([#834](https://github.com/anolilab/lunora/issues/834)) ([abc781f](https://github.com/anolilab/lunora/commit/abc781f7c9cb9071a511e7e9f77905d088184d5f))

## @lunora/errors [1.0.0-alpha.41](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.40...@lunora/errors@1.0.0-alpha.41) (2026-09-24)

### Bug Fixes

* **do:** decline a dispatch whose idempotency id is still running ([#812](https://github.com/anolilab/lunora/issues/812)) ([f45963f](https://github.com/anolilab/lunora/commit/f45963f3f41f11afc70ecb96f2906be2c9908b0c))

## @lunora/errors [1.0.0-alpha.40](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.39...@lunora/errors@1.0.0-alpha.40) (2026-09-24)

### ⚠ BREAKING CHANGES

* **codegen:** a schema with a table named after a `ctx.db` writer method (`aggregate`,
`count`, `findMany`, `rank`, `restore`, …) is now rejected at discovery. Such a schema was
already broken at runtime; rename the table.

### Bug Fixes

* **codegen:** reserve every ctx.db writer method as a table name ([#807](https://github.com/anolilab/lunora/issues/807)) ([e344e62](https://github.com/anolilab/lunora/commit/e344e62f7a64252e8103d336d063c08a16de982b)), closes [#805](https://github.com/anolilab/lunora/issues/805)

## @lunora/errors [1.0.0-alpha.39](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.38...@lunora/errors@1.0.0-alpha.39) (2026-09-13)

### ⚠ BREAKING CHANGES

* **cdc:** `cdcSync` now throws `CDC_TIMELINE_FORKED` for a `sinceSeq` above the shard's
changelog high-watermark instead of echoing the cursor back with an empty page.


Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

Co-authored-by: Claude Opus 5 <noreply@anthropic.com>

### Bug Fixes

* **cdc:** detect a changelog that rolled back ([#752](https://github.com/anolilab/lunora/issues/752)) ([b468b96](https://github.com/anolilab/lunora/commit/b468b9680cb6666a5686c9ea675449d161a6013d))

## @lunora/errors [1.0.0-alpha.38](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.37...@lunora/errors@1.0.0-alpha.38) (2026-09-13)

### ⚠ BREAKING CHANGES

* **auth:** `AuthDoOptions.basePath`, `DoAuthWiringOptions.basePath` and
`PluginFlags.apiKey` are removed. `sinceSeq` reads now return oldest-first.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

* fix(auth): audit the SAML assertion consumer service

`/sso/saml2/sp/acs/:providerId` is where a SAML sign-in completes —
`processSAMLResponse` validates the assertion, resolves the user and calls
`setSessionCookie` — but it carries no `/callback/` segment and matched no
other branch, so it classified as `undefined`. The one endpoint that issues
every SAML session left no audit row at all, the same hole as the SSO dispatch
next to it.

Also regenerates the six `registry/auth-ui-*` copies of `core/config.ts` and
`core/flow-gate.ts`, which `scripts/sync-auth-ui-registry.mjs` mirrors verbatim
from `packages/auth-ui/src` and `lint:registry:sync` guards. Dropping the inert
`apiKey` flow flag changed both files; the registry copies had gone stale.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

* fix(auth): audit the two SAML logout endpoints

Neither ends in `/sign-out`, so both went unrecorded while the SAML sign-in next
to them is now recorded — a trail that shows a session opening and never closing
cannot tell "still signed in" from "we stopped watching".

Both terminate the local session before redirecting, so both are `sign-out`
rather than an initiated event:

- `/sso/saml2/logout/:providerId` is SP-initiated. It deletes the SAML session
  keys, calls `deleteSession` on the current session token and
  `deleteSessionCookie`, then redirects to the IdP's logout URL.
- `/sso/saml2/sp/slo/:providerId` is the SP's single-logout receiver, serving
  the IdP-initiated direction and the response leg of an SP-initiated one.
  `handleLogoutRequest` and `handleLogoutResponse` both call `deleteSession`
  and `deleteSessionCookie`.

The test pins `/sso/providers` and `/sso/saml2/sp/metadata` as still unaudited,
so neither substring can widen into a provider-config read.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

### Bug Fixes

* **auth:** close six defects on the auth surface ([#747](https://github.com/anolilab/lunora/issues/747)) ([974a1a4](https://github.com/anolilab/lunora/commit/974a1a4072ad63ffbd07d53d5899c2a83b9ddf49))

## @lunora/errors [1.0.0-alpha.37](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.36...@lunora/errors@1.0.0-alpha.37) (2026-09-12)

### Bug Fixes

* **errors:** register the two export/import codes ([#749](https://github.com/anolilab/lunora/issues/749)) ([d864462](https://github.com/anolilab/lunora/commit/d8644629043cd635752207c68a320c73576c033c))

## @lunora/errors [1.0.0-alpha.36](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.35...@lunora/errors@1.0.0-alpha.36) (2026-09-12)

### ⚠ BREAKING CHANGES

* `lunora_run_mutation` and `lunora_run_action` no longer execute on a
single call. Callers must perform the two-step handshake; the one-shot path is gone.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* docs(errors): generate the reference from the catalog

apps/docs/src/content/docs/errors.mdx was hand-written and listed 36 of
ERROR_CATALOG's 154 codes. The other 118 were on no page at all, so llms.txt,
llms-full.txt and the docs MCP server at /mcp — the three ways an agent
retrieves an explanation — had nothing to return for them.

A new apps/docs/scripts/generate-error-reference.js writes the block between two
MDX markers from packages/errors/src/catalog.ts: one section per published code,
with its transport status, title and hint. All 141 non-internal codes now have a
heading and therefore an anchor. The 13 internal codes stay out — their message
is redacted on the wire, so there is nothing for an app author to branch on.

The hand-written prose above the markers (the intro, the isLunoraError example,
the build-time solutions table, "Throwing your own") is untouched by every run.
The per-code tables it duplicated are gone.

It imports catalog.ts through Node's type stripping rather than the built
package, so it needs no build step in front of `pnpm dev`, and adds no
dependency to the zero-dependency @lunora/errors.

Wired into apps/docs's build and dev scripts next to the sibling generators, and
into scripts/check-generated-files.mjs so `pnpm run lint:generated` re-runs it in
CI and fails on a stale committed page. errors.mdx joins the generated_files
path filter so a hand edit to the output cannot skip that job.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* feat(mcp): add the lunora_explain_error tool

An agent that hits a Lunora error over MCP had nowhere to look it up: the tool
surface exposed the deployment, never the error catalog that already drives the
CLI renderer, the Vite overlay, Studio and the client SDK.

lunora_explain_error takes a code, a raw message, or both, and returns the
catalog entry (status, title, hint), any solution the message-matching tables
recognise, and a link to the published reference — anchored on that code's
section, or the bare page for an internal code, which has none.

It lives in the always-exposed tier, behind neither the write nor the
observability gate: everything it returns is static data compiled into
@lunora/errors, so it reveals no user data and needs no admin bearer. It is the
only tool here that touches no deployment, so ./local answers it directly rather
than refusing it when no dev server is running — explaining the error is exactly
what you want when nothing is up.

Matching is not re-implemented: resolveHint and findIssueSolution are the same
seams every other error surface resolves through. @lunora/errors now exports
getCatalogEntry, the guarded Object.hasOwn seam for reading the catalog by an
arbitrary string, so the tool does not reach into ERROR_CATALOG by bracket.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* feat(cli): add a stable exit-code taxonomy

An agent or a CI step had three codes to work with — 0, 1 and 130 — so telling
"not logged in" from "wrangler is missing" from "that name is already taken"
meant parsing English prose out of stderr.

The CLI now terminates with a documented code: 0 success, 1 failure, 2 usage,
3 auth, 4 permission denied, 5 not found, 6 conflict, 7 rate limited,
8 unavailable, 9 missing local dependency, 130 cancelled.

The classification is derived, not invented. ERROR_CATALOG already assigns every
code a transport status, so util/exit-code.ts maps status -> exit code once and
every catalogued code inherits its bucket. Only two kinds of code are overridden
by name: the build-time codegen diagnostics (catalogued 500 for a wire they
never cross, while what they report is the developer's own source being wrong,
so exit 2), and LOCAL_DEPENDENCY_MISSING, for which no HTTP status exists.

That new catalog code is minted by defaultSpawner, the single chokepoint every
shell-out goes through: a command that is not on PATH raises ENOENT with no PID,
which now becomes a coded error and exit 9 instead of a bare exit 1.

command.ts and cli.ts resolve their exit through the taxonomy, and both now
render a coded error through renderLunoraError, so the hint block reaches the
terminal from a command body too. The rendered block also names the code and the
exit code it carries, so the number a script branches on and the text a human
reads agree.
* PROMPT_CANCEL_EXIT_CODE is gone — use EXIT_CODE.CANCELLED.
PromptCancelledError is now util/prompt-cancelled's default export (it is that
module's only export). An unknown command exits 2 rather than 1, and any command
throwing a LunoraError exits with its mapped code rather than 1.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* feat(cli): normalize machine-readable output on --format

The flag was inconsistent and partial: nine commands took `--format json`, six
took a `--json` boolean instead, and nine agent-heavy ones had neither. An agent
had to memorize which spelling each command wanted.

`--format pretty|json` is now the one result-document flag, on 23 commands.
Converted from `--json`: info, insights, analyze, registry, deployments.
Newly covered: migrate, introspect, env, seed, run, import, export, backup,
containers. All of them go through output-format.ts, so the stdout/stderr
contract is identical everywhere — in json mode stdout carries exactly one JSON
document and every human/progress line moves to stderr.

Each document is the command's own structured result, not a stringified
rendering: env answers per-subcommand (list keys, the diff's three-way split,
doctor's missing/placeholder/extra), migrate hands back the orchestrator's
per-shard roll-up, import the batcher's summary, seed the generated rows,
introspect the dialect + tables + files written, backup the manifest entries or
the PITR receipt, run the RPC's own return value.

Three carry a documented restriction rather than a fabricated shape, and refuse
with a usage error: `export --format json` requires `--out <file>`, because with
`--out -` the NDJSON stream already owns stdout; `deployments --format json` is
`list` only; `containers --format json` is list | info | images list. In those
last two wrangler writes the document itself, so the flag is forwarded rather
than wrapped — the same thing `deployments list` already did.

RULING on `lunora dev --json`: it stays as-is, deliberately. It selects a
streaming JSON LOG-LINE format for a long-running process, where `--format json`
promises exactly one document on stdout — folding it in would give one flag two
incompatible meanings, which is the ambiguity this change exists to remove.
`dev status` / `dev stop` do print a single document under that same flag, but
they share dev's option table, and two format flags on one command is worse for
a caller than one flag whose meaning is stated. Its description now says so, and
a test pins `dev` as the only command declaring a bare `--json`.

Also refactored four functions that went over the cognitive-complexity budget as
the branches were added (export's output preflight and finish, import's report,
seed's dry run, migrate's subcommand dispatch).
* the `--json` boolean is removed from info, insights, analyze,
registry and deployments — pass `--format json`. The `json` option on their
`run*Command` library entry points is likewise replaced by `format`.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* feat(shard-engine): add relation-graph traversal

Every `v.id("target")` column already declares a foreign-key edge, and nothing read it. This
compiles those columns into a directed edge set and walks it.

`ctx.db.related(start, options)` is a bounded breadth-first traversal from a loaded document or
`{ table, id }`. It takes `edges` (an allow-list of `"<table>.<column>"` edge names), `direction`
(`"out" | "in" | "both"`), `depth` (1..4), `limit` (default 50, max 200) and a `cursor`, and returns
the `ctx.db` page envelope with each node's `document`, `depth`, `path` (edge names walked),
`pathIds` and a depth-decaying `score` (`0.5 ** (depth - 1)`). Depth and limit out of range are
refused rather than clamped; a `visited` set makes a cyclic schema terminate.

The traversal emits no SQL: every hop is one batched `findMany` back through the caller's own
writer, so read-dependency stamping, soft-delete scoping, `.global()` routing, RLS and column
masking all apply per hop. An array foreign key is followed outward only — `where` has no
array-containment operator and the alternative is an unbounded scan.

- `@lunora/shard-engine`: `deriveRelationEdges` / `findRelated`, `related` on `DatabaseWriterLike`,
  and a new `"rebound"` gating kind in `rls-guard` that re-binds `related` over the GUARDED writer
  so every hop is table-gated. `ValidatorLike._meta` now declares `inner` / `tableName`.
- `@lunora/server`: `DatabaseReader.related` plus its public option/result types, and `related`
  overrides in the RLS and mask middlewares so a traversal cannot read around either policy.
- `@lunora/codegen`: IR-side `deriveRelationEdges` feeding a new `relationGraph` `PlatformSignals`
  entry, and a `runShardFindRelated` override in the emitted shard.
- `@lunora/platform`: `relationGraph` rated `emulated` on Cloudflare and Node — the walk is Lunora's
  own expansion over reads each host already serves, carried by `ShardHost` and nothing more.
- `@lunora/ai`: `hybridRank` takes a third (graph) leg whose RRF term is scaled by each hit's depth
  decay, wired through a new `RagConfig.graphStore`.
- `@lunora/do` / `@lunora/mcp`: a read-only `__lunora_admin__:findRelated` op and the
  `lunora_find_related` MCP tool over it.

The `sql-store` / `d1` edits are a consequence, not drive-by: declaring `_meta.inner` on
`ValidatorLike` made their hand-written casts around it unnecessary.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* chore(examples): regenerate the expo shard codegen

Lane A regenerated 11 of the 12 examples' `lunora/_generated` trees; expo was
missed, so its committed `shard.ts` lacked the `runShardFindRelated` override
the merged codegen now emits. `lint:generated` caught it on the integration
branch.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* fix(mcp): bind the whole proposal into the write digest

`canonicalize` hand-listed the six `ProposedWrite` fields and `actionRequired`
listed them a third time, so the module built to stop an unreviewed write failed
OPEN: a field added to `ProposedWrite` later would be shown to the human in the
`action_required` proposal and NOT be covered by the digest, letting a
confirmation for the action a human saw also confirm one with that field
changed.

Sign the proposal whole (`stableStringify(proposal)`) and hand the same object
back as `proposedAction`, so what the human reviews and what the digest binds
cannot drift apart, and a new field is covered the moment it exists.

The new test is the gate: it pins the field set the proposal exposes and tampers
with each caller-settable one under the approved digest. Verified it fails —
rather than silently passing — by adding a seventh field and watching two
assertions go red.

Found by a thermo-nuclear code-quality review of the integration branch.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* fix(shard-engine): derive the rebound gate set

`WRITER_METHOD_GATING` is the guard's exhaustiveness control, and
`LOOP_GATED_METHODS` is derived from it so the two can never drift. The
`"rebound"` mode had no derived counterpart — `installGuardedRelated` hard-coded
`related` — so classifying a second method as `"rebound"` compiled, fell out of
the loop-gated filter, got no gate installed, and reached the guarded writer
UNGATED through the `...raw` spread. That is exactly the bypass the spread's own
comments warn about in three places. Latent rather than live, since `related` is
the only rebound method today.

Derive `REBOUND_METHODS` the way `LOOP_GATED_METHODS` is derived, and index it
against a `Record<ReboundMethod, Rebinder>`. A new `"rebound"` entry now widens
`ReboundMethod` and fails to compile until it has a rebinder. Confirmed by
classifying `count` as rebound and getting TS2741 rather than a silent hole.

The old test restated the gating map literal and would have stayed green through
all of the above. It now walks the classification and checks that no rebound
method reaches the caller as the raw one.

Found by a thermo-nuclear code-quality review of the integration branch.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* fix(cli): exit with the usage code on a bad --format

The taxonomy documented `USAGE` (2) as "the invocation itself is wrong", and
`cli.ts` already exits 2 for an unknown command — but all 22 `--format` guards
returned 1, so the CLI contradicted itself: a misspelled command exited 2 and a
misspelled flag VALUE exited 1. An agent branching on the exit code got the
wrong bucket for the most obviously-bad invocation there is.

Every `--format` refusal now resolves through the taxonomy. Two handlers needed
a channel for it: `codegen` and `advisor` classify their outcome at the
`execute` boundary from `error`/`failedAdvisories`, which cannot tell a bad flag
value from a failed run after the fact, so their result carries an optional
`code` that only a usage refusal sets. `deploy` overrides the code on its
shared `abortResult` rather than reclassifying every pre-wrangler abort.

The two sibling refusals — `deployments` and `containers` rejecting `--format
json` on a subcommand wrangler cannot render — move with them, since asking for
a flag value a subcommand cannot honour is the same class of mistake.

Scope, deliberately: this fixes the `--format` contradiction, not the wider
reclassification. 165 `code: 1` returns remain across the command tree, and each
needs its own judgement about which bucket it belongs in.

Found by a thermo-nuclear code-quality review of the integration branch.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* security(mcp): gate the relation traversal behind the observability tier

`lunora_find_related` sat in the always-exposed tier, gated by nothing. Its
server side is the shard's `__lunora_admin__:findRelated` op, whose writer comes
from the generated `adminWriter()` — built by `createShardCtxDb` WITHOUT
`enforceRls`, so `ctx-db.ts` never wraps it in `guardWriter`. No
`relationBaseWhere` or `relationMask` are passed either.

So any MCP server holding an admin bearer let a model read arbitrary rows of
arbitrary tables by `{table, id}`, plus everything reachable within four hops,
with RLS policies and column masks bypassed — by default, with no opt-in.

That is the argument the observability tools already make for log lines and
grouped errors, only sharper: these are the rows themselves. The traversal now
sits in its own tier gated by `allowObservability`, omitted from the advertised
list AND refused at dispatch, and its description and the package docs say
plainly that it reads past RLS. It was also absent from the package's tool
table entirely; that row is added.

Holding the admin bearer already confers this authority. What must not be
implied is handing it to a model.

Found by a thermo-nuclear security review of the integration branch.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* security(shard-engine): bound the traversal cursor offset

`decodeRelatedCursor` accepted any non-negative integer offset. The offset is
not a skip — `wanted = offset + limit + 1` flows straight into each hop's
`findMany({ limit })`, and `ctx-db` emits that as a bare SQL LIMIT with no
ceiling. Cursors are unsigned base64 JSON, so a forged offset made a shard
materialise every row of up to four tables inside one request, and the refusal
`readBoundedInteger` enforces on `limit` was bypassable simply by moving the
number into the cursor.

Cap the offset at 10 000 — 50 pages at the maximum `limit`, ~10 200 rows per
hop — and refuse rather than clamp, like every other bound in this module.

The docs claimed the re-walk was "bounded by the same depth and limit caps as
the first page". That was never true: even organic deep paging grows the
per-hop read window linearly with the offset. Corrected to state what the
offset actually costs.

Found by a thermo-nuclear security review of the integration branch, which
demonstrated a hand-built cursor driving a single hop to limit 1000000051.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* fix(server): refuse ctx.db.related under a required-RLS schema

Under `.rls("required")` the traversal was unusable, and failed confusingly.
`related` was the one read in the RLS wrapper that did not call `route()`: it
used `base` unconditionally, which is the GUARDED writer there, and whose
`related` is re-bound over that same guarded writer. So every hop ran
`guarded.findMany` and `guardTable` denied any non-public table EVEN WHEN a
policy covered it — a handler with correct policies got `RLS_REQUIRED` from a
table it had declared.

`related` cannot call `route()` because a traversal discovers its tables as it
walks, so there is no table name at that call site. Routing it properly means
handing the walk a reader that resolves per table, which needs `findRelated` and
the schema's edge set inside this middleware; neither is reachable from
`@lunora/server` today. The shortcuts — a reader override, or letting a supplied
filter earn guard passage — each turn an engine-internal seam from one that only
NARROWS into one that widens, which is worse than the bug.

So it refuses up front with a message naming the limitation, instead of
surfacing as a denied table mid-walk. Non-required schemas are unaffected
(`base === raw`), which is where the feature already worked.

Adds the first test of `related` through the RLS middleware; that path had none,
which is how this shipped. Verified it fails when the refusal is removed.

Follow-up: per-hop routing, which makes a policy-covered table reachable and
keeps an uncovered one denied.

Found by a thermo-nuclear security review of the integration branch.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* security(mcp): give the relation traversal its own gate

Folding it into `allowObservability` made one opt-in grant two different data
classes. An operator enabling log reading to debug a deployment would also, and
silently, hand the model every row of every table with RLS policies and column
masks bypassed. Those are not the same decision.

`lunora_find_related` now has `allowDataReads` / `LUNORA_MCP_ALLOW_DATA_READS`,
omitted from the advertised list and refused at dispatch exactly as the other
tiers are, and the docs say which gate covers what and why they are separate.

Also hardens the write-confirmation digest key. `client.getAuthToken() ?? ""`
silently degraded the key to a public constant for a tokenless client — every
input then knowable, so anyone could mint a digest that verifies while the
handshake still LOOKED like it was working. It now refuses. A tokenless server
cannot run a write anyway, so this costs nothing real. (The guard as first
written compared against `undefined`; ESLint caught that the real return type is
`string | null`, so half of it was dead.)

Not changed, deliberately: the server side keeps using `adminWriter()`. An
RLS-enforcing `findRelated` has no identity to evaluate policies under — the
admin bearer is not a principal and MCP carries no end-user session — so it
would deny nearly everything and look broken rather than be safe. Every sibling
admin RPC uses the same unguarded writer for the same reason. The defect was the
tier, not the RPC.

Found by a thermo-nuclear security review of the integration branch.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* refactor(cli): import data-transfer entry points directly

`backup` and `migrate` reached `runExportCommand` / `runImportCommand` through
the `../data-transfer` barrel. Pre-existing (both trace to `786b5735d`); they
surfaced now only because this branch touched those files and the review bot
reads changed hunks.

Kept out of the feature commits, per the house rule that pre-existing lint debt
travels separately.

Note for whoever reads the bot comment: its stated rationale — "ships extra code
to your users & slows page load" — is a browser-bundle concern and does not
apply to a Node CLI handler. Direct imports are still the clearer spelling, so
this follows the advice without adopting the reasoning.

Four other call sites still use the barrel (`export`, `import`, `seed`); left
alone because nothing flagged them and widening this commit would bury the two
that were.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* test(cli): cover migrate --format json, and exit USAGE on a bad subcommand

`migrate` was the branch's largest single refactor — an if-chain became a switch
over four `dispatch*` shells, each owning its own JSON document — and it landed
with no `--format` coverage at all. Two independent signals said so: the
code-quality review ranked it merge-blocking, and Codecov reported 54% patch
coverage on this file with 25 lines missing.

Pins the `generate` and `create` documents, that stdout carries exactly one
document with the prose on stderr, and that a bad `--format` is refused before
anything dispatches.

Writing them surfaced an inconsistency the taxonomy work had missed: an unknown
SUBCOMMAND returned 1 while `cli.ts` already exits USAGE for an unknown
top-level command. Same class of mistake, so it now exits USAGE too.

Not changed: `migrate up` with no migration id still exits 1. It is a known
subcommand missing a required argument, which belongs with the wider
reclassification of the remaining `code: 1` returns rather than here.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* security(mcp): bound the write-confirmation digest

An `actionDigest` was eternal: keyed by the deployment URL plus the admin bearer
and nothing else, so one human-approved `payments:refund` stayed confirmable for
the life of both, in every later session. Bind a deadline into the digest itself
and refuse a digest past it.

The digest is now `<expiresAt>.<signature>`, the signature covering the canonical
proposal AND that deadline. A stateless server has nowhere to record "issued at
T", so the deadline travels in the clear for the verifying instance to read —
signed alongside the proposal, so moving it breaks the signature. Ten minutes:
long enough for a human reading a proposal in a chat client, short enough that
the window is a real bound. An expired digest is refused rather than re-proposed,
because handing a fresh digest back to a call that said `confirmed: true` reads
to a model like the confirmation was accepted.

`action_required` now also reports `expiresAt` as an ISO stamp, so what a client
shows a human is the same number the verify enforces.

This does NOT make the handshake a human gate, and the module doc, the README and
the package docs now say so instead of implying otherwise. A verified digest
proves the call about to run is the call that was proposed, on this deployment,
inside its window — it cannot prove a person saw it. An MCP server has no channel
to one: no session, no end-user identity, no UI, and MCP puts the
human-in-the-loop at the host. A client that asks nobody can send back the digest
it was just handed. Enabling writes is the operator asserting that the client on
the other end does the asking; the digest is a client-UI affordance and an audit
record past that gate.

Also documented as a scope limit rather than left to be discovered: the digest is
deployment-wide, not principal-bound. On an OAuth-fronted server every principal
shares the admin bearer that keys it, so inside the window any principal holding
write scope can confirm another's identical proposal.
* `actionDigest` carries an expiry and two proposals of the same
write no longer produce the same digest string. A digest minted before this
change no longer verifies. The `idempotencyKey` guarantee is restated: the digest
already in hand keeps confirming inside its window, rather than the string being
byte-identical across proposals.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>

* security(ai): propagate the rag filter into the graph leg

`retrieve()` built `effectiveFilter` — the caller's `filter` with `rlsFilter`
merged over it — and handed it to the vector store and the lexical store. It
handed the graph store nothing. A traversal seeded from a document the caller may
see therefore returned that document's neighbours whether or not they were inside
the filter, and `hydrateFusionLeg` only hydrates, so nothing downstream narrowed
them either. A filter two legs honour and the third ignores is not a filter: an
app scoping retrieval by `orgId` leaked the neighbouring tenant's chunks the
moment it attached a `graphStore`.

`RagGraphStore.related` now receives `options.filter`, and the store must declare
whether it applies it. `enforcesFilter` is required rather than optional because
the answer is not derivable — `related` is somebody else's traversal and nothing
in `defineRag` can see whether it narrows — and a store answering `false` is
SKIPPED whenever a filter is in play rather than trusted. Retrieval then loses its
third signal and keeps its isolation, which is the right way round: a missing
signal is recoverable, a leaked tenant is not. An empty filter is not a filter, so
an `rlsFilter` returning `{}` for an admin does not cost a non-enforcing store its
leg.
* `RagGraphStore` gains a required `enforcesFilter: boolean`, and
`related`'s options carry `filter`. Every implementation must state whether it
enforces the filter it is given; `false` is the safe answer and disables the graph
leg for filtered retrievals only.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>

* security(cli): stop env --set printing the secrets it wrote

`env generate --set` writes minted secrets into `.dev.vars` and the pretty path
then names the keys and prints nothing else. The `--format json` document carried
`secrets: [{ key, value }]`, so the same invocation that discloses nothing on a
terminal put a freshly-minted `LUNORA_ADMIN_TOKEN` and every signing secret on
stdout — into CI logs, shell history, and whatever consumed the pipe. `--format`
must not be more disclosing than the default.

The `--set` document is now a separate shape carrying only `written`, the key
names. Two union members rather than an optional `value`, so that document cannot
carry a value by construction. `generate` WITHOUT `--set` is unchanged and still
returns the values: that mode exists to hand them over, and the pretty path prints
the same `KEY=value` lines to stdout.

Also applies the exit-code taxonomy to this handler's own argument validation,
which had `--format` at exit 2 and everything else at a generic 1: an invalid key,
a value `.dev.vars` cannot represent, a missing key or value, a missing `--yes` on
`push`, and an unknown subcommand are all the invocation being wrong, so they are
exit 2 too.
* `lunora env generate --set --format json` no longer includes the
minted values. Read `written` for the key names; drop `--set` if you need the
values.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>

* security(do): reject malformed findRelated options

`parseFindRelatedArgs` dropped each traversal option that had the wrong type and
fell back to its default — and every default this op has is its WIDEST setting, so
a malformed narrowing option ran a BIGGER traversal than the caller asked for:

- `direction: "sideways"` became `"both"`, walking both directions.
- `edges: "orders.customerId"` (a string, not an array) became EVERY edge.
- `limit: "1"` and `depth: "1"` became the default page and the default depth.
- a non-string entry inside `edges` was filtered out, so two of three named edges
  silently became one.

The caller is an AI agent composing JSON for `@lunora/mcp`'s
`lunora_find_related` — the caller most likely to send `"1"` for a number — and
the traversal reads through the ADMIN writer with RLS policies and column masks
bypassed. Widening its blast radius on malformed input is the wrong direction to
fail, so each option is now either absent or the right shape, and anything else is
a 400 naming the field. Ranges stay the writer's to enforce, so an out-of-range
`depth`/`limit` still fails with the message that names the cap.

`cursor: null` remains the wire's "first page" rather than a malformed cursor.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>

* fix(mcp): advertise the error tool with no deployment

`lunora_explain_error` answers from the compiled-in `ERROR_CATALOG` and needs no
deployment at all, but it reached the tool list through `toolDefinitions` inside
`lazyDeploymentTools` — which `localTools` only builds when `options.deployment`
is set. So `createLocalMcpServer()` on its own never advertised it, and "what does
SHARD_TIMEOUT mean" is precisely the question you ask when nothing is running.

Registered unconditionally now, via its own `staticErrorTools`, and filtered out
of the deployment-bound list rather than left to `createToolServer`'s
first-registration-wins rule — so the advertised list has one entry per name and
nothing depends on registration order. The dispatch-side special case inside
`lazyDeploymentTools` goes with it.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>

* fix(cli): stop telling automation to retry a ceiling

`507 -> UNAVAILABLE` gave `BACKUP_TOO_LARGE` an exit code whose documented
contract is "retryable", so a CI step or agent reading it retries a backup that
will fail identically every time. The catalog entry's own hint says so:
"backing up more often does not help — every run is a full snapshot."

Both catalogued 507s are deterministic ceilings, not transients —
`BACKUP_TOO_LARGE` (the snapshot exceeds what a Worker isolate will assemble; the
fix is `backupTables` or `--bucket`) and `STREAM_TOO_LONG` (a durable stream past
its chunk ceiling). So the status maps to `USAGE`, which covers both and any
future 507 this system raises for the same reason; a genuinely transient 507 added
later belongs in `EXIT_CODE_BY_CODE`.

Audited the rest of the table for the same shape. 421 (`REPLICA_NOT_READY`,
`REPLICA_READ_ONLY`), 429, 503 (`SEARCH_INDEX_BUILDING`) and 504 all resolve on a
later attempt and stay retryable; tests now pin that too, so the fix cannot creep.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>

* fix(cli): refuse containers --format json before probing docker

`containers build --format json` is an unsatisfiable flag combination on every
machine, but the Docker preflight ran first — so the SAME invocation answered
exit 2 on a laptop with Docker up and "start Docker or Colima" in a CI runner
without it. Automation could not tell "fix the flag" from "provision the runner".

Invocation-shaped refusals now go ahead of environment probes. While there, the
unknown-subcommand guard exits `USAGE` rather than a generic 1, and the Docker
refusal exits `MISSING_DEPENDENCY` — the bucket whose docstring names docker
explicitly, and the one that tells a pipeline to install rather than retry.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>

* fix(cli): apply the usage taxonomy past the --format guard

Several handlers had adopted `EXIT_CODE.USAGE` for an invalid `--format` and left
every other argument validation at a generic 1, so automation reading the new
contract could not tell a mistyped flag from a command that ran and failed:

- `advisor`: an out-of-range or valueless `--min-score`.
- `codegen` and `verify`: a `--target` naming no registered driver.
- `migrate create`: a name with no alphanumerics, and a table that is not a bare
  identifier.
- `seed`: a `--table` the schema does not define.
- `backup` and `deployments`: an unknown subcommand.

Scoped to handlers that already apply the taxonomy for `--format` — the commands
that have not adopted it at all (`logs`, `link`, `rules`, `registry`, `mcp`,
`init`, `dev`) belong to the broader `code: 1` reclassification the PR already
lists as a follow-up, not to a partial pass here.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>

* refactor(mcp): route tool dispatch through a family table

`tools.ts` tested `name` against three name-sets and then a switch, and checked
`OBSERVABILITY_TOOL_NAMES` twice — once inside `refuseGatedTool`, once in `callTool`. Four
dispatch mechanisms in one router is a worse shape than the one big function it was extracted
from.

The surface is four families plus write, and each already had the same three parts: a
`*_TOOL_DEFINITIONS` array, a `*_TOOL_NAMES` set, a `call*` function. `TOOL_FAMILIES` makes that a
table of `{ definitions, names, call, gate? }`; `toolDefinitions` flatMaps the open families and
`callTool` finds the owning family, checks its gate, dispatches. `refuseGatedTool`, the duplicate
observability check and the `no-unnecessary-boolean-literal-compare` disable wrapper all go with
it.

Each gate is declared once and read by `closedGate`, which both halves of the guarantee consume:
`toolDefinitions` omits a closed family, `callTool` refuses its names even when a client names one
it was never shown. Fail-closed is now one `isOptedIn(value) => value === true` over an
`unknown`-typed gate bag, so an env-plumbed `"false"`/`"0"` still cannot opt in — and the
comparison no longer needs a lint disable to survive.

`lunora_find_related`'s input schema and argument coercion move to `src/row-read-tools.ts`,
matching the module-per-family shape the error and observability tiers already had.

A table-driven suite now holds all three gates to the same contract: omitted from the advertised
list, refused at dispatch naming its env var without touching the deployment, and closed for
truthy non-booleans.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* fix(mcp): match findRelated args to the shard's rules

Two parsers, one payload, different rules. `readRelatedArguments` required only a non-EMPTY
`table`/`id` and passed `edges` through on `Array.isArray` alone. `@lunora/do`'s
`parseFindRelatedArgs` — the check the payload actually meets on the shard — requires non-blank
after `.trim()`, rejects an `edges` entry that is not a string, and rejects a malformed
`cursor`/`depth`/`direction`/`limit` rather than falling back to a default, because every default
this op has is its WIDEST setting.

So `{ table: "   " }` and `edges: ["tickets.customerId", 7]` left the MCP server looking
well-formed, and `direction: "sideways"` was forwarded to a parser that 400s it. A pre-check that
disagrees with the real check about which payloads are well-formed is worse than none.

The MCP side now applies the same rules and the same refusal text, so one payload gets one answer
wherever it is caught. Nothing that used to succeed now fails — every newly-refused payload was
already refused one hop later, with a different message.

The duplication survives. `parseFindRelatedArgs` is module-private to `@lunora/do` (its public
entry re-exports no part of `./admin-rpc-args`) and `@lunora/mcp` does not depend on `@lunora/do`;
adding that dependency would pull the Durable Object runtime, `@lunora/platform-cloudflare` and
`drizzle-orm` into a stdio/HTTP server that never runs a DO, and would still not reach a
module-private export. The rules the two share are pinned as a table in the tests instead, so the
next divergence fails here.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* refactor(ai): take fusion legs as a list in hybridRank

`hybridRank(vector, text, graph = [], k = 60)` grew its graph leg as a THIRD POSITIONAL parameter
inserted BEFORE `k`, and the call sites showed why that is a trap: the graph-only caller had to
write `hybridRank(chunks, [], graphLeg)`, passing an empty list for a leg it does not have.

The third parameter was never "a third list" — it is a list with a different scoring rule, scaling
its RRF term by a clamped `chunk.score`, which the other legs do not do. It encoded a leg KIND,
not a leg POSITION, which is exactly why the empty slot read as nonsense.

The signature is now `hybridRank(legs, { k })`, where each leg is
`{ chunks, weight?: "rank" | "proximity" }`. A caller passes the legs it has, in any number, and
declares the graph leg's rule on the leg itself. The three near-identical contribution loops
collapse into one loop over the list, and `NO_GRAPH_RESULTS` ("costs no allocation per call") goes
with them — allocation theatre in a function that immediately builds a Map, three arrays and a
sort.

`vectorRank` becomes `primaryRank`, the tie-break rank in the FIRST leg. Same behaviour for the
existing callers, where leg 0 is the vector leg.

The module moves from a sole default export to named exports, since it now exports the `FusionLeg`
and `HybridRankOptions` types alongside the function — a default plus names in one file is what
the repo forbids.

This is an API break on an alpha package: the old positional form is deleted, not aliased, and all
call sites and tests move with it.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* fix(ai): fuse the retrieval legs once, not one at a time

`retrieve()` folded one leg into the ranking at a time — the multi-query loop, then lexical, then
graph — and every `hybridRank` call both multiplies each chunk's `importance` into the score it
returns AND sorts by that score. So every pass after the first derived its ranks from an ordering
importance had already weighted, and then weighted it again.

Measured on three legs, with a source demoted to `importance: 0.1` sitting at rank 0 of the vector
leg: the sequential shape scored it `(1/63) * 0.1 = 0.00158730`, because pass 1's weighting pushed
it from rank 0 to rank 3 before pass 2 re-derived its RRF term from that demoted rank. One fusion
scores it `(1/60) * 0.1 = 0.00166667`. The gap grows with the number of legs, and it only ever
moves chunks importance had already moved — a full-weight chunk is unaffected either way, which is
why it went unnoticed.

The sequential pattern predates this branch (`alpha` already folds twice: the multi-query loop and
the lexical leg), so this is not the graph leg's bug — the graph leg made it a third pass.

`retrieve()` now collects the legs and calls `hybridRank` once. The graph leg does not need the
fused list: `legs.flatMap(...)` is the same seed set, since fusion returns the legs' union. That
deletes the `chunks = [...]` reassignment chain. A lone leg is still returned as it stands, so a
plain vector retrieval keeps cosine scores on the scale `minScore` is documented against.

`NO_GRAPH_RESULTS` is gone, and `hybridRank`'s docblock now states the once-per-call rule the
caller has to honour.

Two tests pin it: a unit case showing a fused list re-fused is weighted twice, and a three-leg
`retrieve()` case asserting the exact single-multiplication score. Both fail against the
sequential shape.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* chore(ai): accept the hybridRank api snapshot

`FusionLeg`, `FusionWeight` and `HybridRankOptions` are new public types on `@lunora/ai/rag` —
`hybridRank`'s parameter shapes, which have to be nameable now that the legs are a list. Regenerated
with `pnpm run api:update` against a fresh full build.

`hybridRank` itself is tagged `@experimental`, so the snapshot tracks only the new type names and
not the signature change that introduced them.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* docs(docs): teach agent-setup the new agent surfaces

agent-setup.md is the one URL a user pastes at a coding agent, and it knew
* `DatabaseWriterLike` gains `relationEdges`, which a writer
implementing `related` must publish — the RLS wrapper keys the traversal off it
rather than off `related`. `@lunora/server` now depends on
`@lunora/shard-engine`.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* refactor(shard-engine): fold the two edge expansions into one

`expandOutEdge` and `expandInEdge` were ~30 duplicated lines: both built a
`parentOf` map, called `readHop`, then ran an identical dedupe-and-push loop
producing the same `FrontierNode`. They disagreed about four things — the array
short-circuit, which table and `where` to read, whether the parent is recovered
via `_id` or the foreign-key column, and which table labels the reached node.

Three of those collapse into one question: which column on the table being read
carries the key a row was reached under. It is `_id` outward and the foreign-key
column inward, and it is both the batched `where`'s field and the parent lookup.
So `expandEdge(reader, frontier, edge, hop, direction)` takes a four-field
direction descriptor — `keyColumn`, `keysOf`, `skipVisitedKeys`, `table` — and
the array short-circuit becomes the in-direction's `keysOf` yielding nothing.

`skipVisitedKeys` is the one asymmetry worth naming: out-keys are ids of rows
about to be loaded, so dropping a visited one early keeps the `IN (…)` list and
the hop's budget tight; in-keys are ids of the frontier nodes being expanded
from, all of which are visited by definition, so the same filter would drop the
entire hop.

In `expandFrontier`, the two budget guards now read `remaining()` instead of
`hopOf().limit`. `hopOf` is a non-idempotent closure over the mutable `reached`,
and it was allocating a whole `HopContext` twice per edge just to read one number
off it.

No behaviour change; the 21 relation-graph tests cover both directions, array
edges, cycles and budget exhaustion.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* refactor(codegen): keep the relation-graph question, drop the copy

`deriveRelationEdges` was implemented twice — 118 lines here off the static
schema IR, and again in `@lunora/shard-engine` off the live validators. Both
docstrings claimed the two name edges identically and are both pinned by tests,
but the tests built independent fixtures and asserted independently: nothing ever
compared them, so teaching one side to unwrap `v.union` would have desynced the
codegen gate from the runtime with every test green.

The copy also had exactly one consumer — `declaration-surface.ts` doing
`deriveRelationEdges(schema).length > 0` — so 118 lines, a public `RelationEdge`
export and an api-snapshot entry existed to compute one boolean. That is the
abstraction-with-one-implementation the repo rules forbid.

So codegen keeps the QUESTION and drops the duplicate answer:
`schemaDeclaresRelationGraph(schema): boolean`, 30 lines, no exported edge type.
The edge set now has a single derivation, in `@lunora/shard-engine`, which is the
only one whose output anything consumes.

The alternative — emitting the edge set from codegen into `_generated/` — was
rejected: it would make a core `ctx.db` method depend on a generated artifact,
and the runtime must derive from the live validators anyway to stay honest about
what it can actually filter on.

The inputs still differ (static AST IR vs runtime validators), so codegen's test
now cross-pins its boolean against `deriveRelationEdges` over one shared fixture,
each case written once and projected into both worlds. Verified by mutation: an
added `v.union` unwrap on the codegen side fails the cross-pin.
* `@lunora/codegen` no longer exports `deriveRelationEdges` or the
`RelationEdge` type. Derive edges from `@lunora/shard-engine` instead; the
`relationGraph` platform signal is unchanged.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* fix(shard-engine): make RelatedStart actually discriminate

`RelatedStart` was `Record<string, unknown> | RelatedStartReference`, and arm 2
is assignable to arm 1 — so the union collapsed to arm 1 and gave zero
compile-time help. `related({ tabel: "x", id: "y" })` type-checked and failed at
runtime inside `resolveStart`, with a message about the very shape the type was
supposed to be enforcing.

The document arm now requires the `_id` that `resolveStart` reads to recognise
it: `RelatedStartReference | (Record<string, unknown> & { _id: string })`. That
is the documented discrimination, made real. Both mirrors move together
(`@lunora/shard-engine`'s `schema-types.ts` and `@lunora/server`'s `types.ts`),
and the one call site passing an untyped row now names the shape.

`types.test-d.ts` pins all four verdicts — reference accepted, document accepted,
misspelled `tabel` rejected, bare `Record<string, unknown>` rejected. Verified by
mutation: restoring the old union fails two of them at compile time.
* `RelatedStart`'s document arm requires `_id: string`. A caller
handing `ctx.db.related` a value typed only as `Record<string, unknown>` must
narrow it — the runtime already rejected such a value.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* docs: drop the related-under-rls limitation, it is fixed

The docs lane described `ctx.db.related` as unsupported under a
`.rls("required")` schema, which was true when it wrote them. The relation-graph
lane then landed per-hop routing, so every hop now gets exactly the verdict a
direct read of that table would — and the two lanes could not see each other,
both having branched from the same commit.

Removes the stale callout and its maintenance marker from the concept page, and
replaces the one-clause versions in `agent-setup.md` and the `lunora-functions`
skill with the real contract: declare a read policy for every table the walk can
reach, or narrow it with `edges`.

The concept page already carried the correct behaviour a few lines above, from
the relation-graph lane, so it was contradicting itself after the merge.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* refactor(cli): parse --format once in defineHandler

`--format` was re-asked at every layer: 23 option declarations, 22 runtime
re-validations of the raw string, ~40 `isJsonFormat(options.format)` calls and a
`loggerForFormat` re-route in each handler. Every one of them answered the same
question, and each carried a retyped command-name literal that could drift from
the command it names.

`defineHandler` now resolves it once, before the body runs, and hands the body a
narrowed `OutputFormat` plus a logger already routed for it. The 22 guards are
gone, `isJsonFormat` collapses to `format === "json"`, and a bad value exits 2
without the command doing any work.
* every `*CommandOptions.format` is `OutputFormat`
("json" | "pretty") instead of `string`, so a direct caller of `runDeployCommand`
/ `runCodegenCommand` / `runExportCommand` / `runImportCommand` / `runRpcCommand`
passes a checked value and gets no runtime re-validation. `validateOutputFormat`
and `isJsonFormat` are deleted; `loggerForFormat` now takes an `OutputFormat`.
A `run*Command` no longer re-routes the logger it was given — `defineHandler`
did that, and an embedder's own logger was never diverted anyway.

The seven per-command "rejects an unknown --format" tests asserted one fact at
seven boundaries; they are replaced by the gate's own test in
`__tests__/util/command.test.ts` plus one end-to-end proof through `lunora add`.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* feat(cli): give --format json one envelope, failures included

`--format json` answered on success and said nothing at all on failure: a failed
command wrote zero bytes to stdout and left the reason as English prose on
stderr — the exact thing the exit-code taxonomy's own docstring says this feature
replaces. The ~20 documents were also not a family: some were a bare domain
payload, some carried `code`, some `ok`, some a `subcommand` discriminant, and
`export` / `import` shared no key.

One envelope now, written once by `defineHandler` after the body returns:

    { "code": <exit code>, "data": <command payload>, "error": "<why it failed>" }

`code` is always there, `data` is absent when the run produced none, `error` is
present whenever `code` is non-zero and a reason is known — including for a
thrown error, which previously exited in silence. The ~20 per-command
`if (isJsonFormat(...)) printJson(...)` sites are gone, and `ok` / nested `code`
members are dropped from the payloads because the envelope answers that.

A command that forwards `--format json` to a tool which writes the document
itself (`deployments list`, the `containers` read subcommands, `logs`) returns
`delegated: true` and gets no envelope: a second document on that stream would
make neither parseable.

Two commands were splicing a child's output into their own document and are
fixed here: `analyze` left wrangler's bundle report on stdout, and `verify` left
tsc's diagnostics there. `import` printed its summary twice in json mode — once
to stderr, once inside the document.
* every `--format json` document is now the envelope, so a
consumer reads `.data.<field>` where it read `.<field>`. `dev --json` is
unchanged — it is a log-line stream, not a result document.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* fix(cli): map the generic failures onto the taxonomy

The exit-code taxonomy was documented and exported, but the CLI only ever emitted
a few of its buckets from its own code: the rich ones (auth, permission, not
found, conflict, rate limited, unavailable, missing dependency) fired only when a
handler happened to THROW a catalogued error. Every refusal a handler wrote by
hand exited 1, so `migrate up` with no id, an expired credential and a corrupt
snapshot were one number to a caller.

Per-site pass over the ~125 `code: 1` returns. The shape of it:

- a missing positional, a bad flag value, a flag combination a subcommand cannot
  honour, a `--yes` that was not passed → 2
- "admin token required" → 3, everywhere it is raised
- a named schema / key / template / backup / registry root that is not there → 5
- `init` onto a non-empty directory or a symlink, and a migration id that already
  exists → 6
- a detached `dev` that never became ready, and a post-deploy health probe that
  never answered → 8
- `deploy` blocked by a missing container engine → 9, the same bucket
  `containers build` already exits with for the same missing engine
- a declined confirmation prompt → 130, like the Ctrl-C it stands in for
- an HTTP failure where the status is in hand → `exitCodeForStatus(status)`, so a
  403 shard denial and a 429 stop being the same answer

Four preflight resolvers refused with a bare `undefined` over several different
reasons at once — a flag combination (2) and a missing bearer (3) among them — so
the call site had nothing left to classify from. They now return a `Refusal`
carrying the code their reason maps to. `deploy`'s pre-deploy checks did the same
thing across three project-config checks and one machine check.

`doctor`, `verify`, `advisor`, `eval` and `env doctor` keep exiting 1 on a
negative verdict: they ran and the answer is no, which is not the same as
refusing to run. The docs page states that division, and drops the stale `507 →
8` row (the code has mapped 507 to usage since it became a ceiling, not a
transient).
* commands that previously exited 1 now exit 2, 3, 5, 6, 8, 9 or
130 depending on why they failed. A caller branching on `!== 0` is unaffected; one
matching `=== 1` must be updated.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* refactor(cli): split migrate, unwind the complexity band-aids

`migrate/handler.ts` was 999 lines, one from the repo's 1000-line threshold, so
the next subcommand would have tipped it. Its four `dispatch*` shells and the
cerebro `execute` they serve move to `migrate/dispatch.ts` (162 lines), leaving
`handler.ts` (848) the migration operations themselves — which is also the half an
embedder imports, since `runMigrateGenerateCommand` is re-exported from the
package root. The dependency runs one way: dispatch reads handler, and the
command's `loader` resolves `execute` from dispatch.

The dispatch context also drops `format`: nothing downstream reads it now that
`defineHandler` writes the document.

Two extractions made to satisfy `sonarjs/cognitive-complexity` moved complexity
into parameter bags instead of removing it, and both are unwound:

- `finishExport` threaded six fields out of a scope only to reassemble them, call
  a pre-existing helper and log one line. Inlined at its one call site.
- `emitImportReport` copied six fields out of `outcome` into a literal with the
  same six names. Inlined; the assembly happens where the values are.

Inlining `finishExport` put `runExportCommand` one point over the budget, so the
complexity is actually reduced rather than re-hidden: the target-and-credential
preflight becomes `resolveExportRequest`, which is one cohesive step with one
return value — and the shape `import` has always used for the same job.

`api-snapshots/cli.api.md` is regenerated here for the whole branch: the narrowed
`format` type and the `CommandResult` envelope the two earlier commits introduced
both reach the published surface.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* fix(cli): carry the failure reason into the json envelope

The envelope defines `error` for a known nonzero result, and a dozen sites set
the code without it — so `--format json` reported an exit with nothing
explaining it, which is the gap the envelope exists to close.

`import`, `registry build` and `export` now carry the message they already
logged; `add`, `seed` and the four `migrate` adapters forward the nested
failure's reason instead of only its code. Two migrate result contracts gained
`error` to make that possible.

Three real defects alongside it:

- `logs` claimed `delegated: true` on the durable path's early refusals, which
  write nothing — so json mode suppressed the envelope and left stdout empty.
  Delegation is now claimed only once rows were written.
- `prepare` replaced the shared pipeline's own exit code with USAGE, losing
  MISSING_DEPENDENCY when Docker is absent.
- `confirmDepMutation` returned a bare `false` for two different things: a
  non-TTY run with no `--yes` (nobody could be asked — the invocation is wrong)
  and a human declining the prompt (a deliberate abort). It now reports which,
  so they exit USAGE and CANCELLED respectively. Three tests asserted the
  collapsed behaviour and are updated.

Verified against the built binary: `import --format json` and `registry build
--format json` both emit `{code, error}` where they previously emitted a bare
code.

Found by CodeRabbit on the follow-up push.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_014h2dcDevwJvCuZfPsc7eRa

* fix(cli): carry the containers delegated and error markers into the envelope

`lunora containers`'s cerebro adapter returned only the exit code, dropping the
two markers `runContainersCommand` sets. Both matter under `--format json`:

- `delegated` suppresses the envelope for a read forwarded to wrangler with
  `--json`. Dropping it appended a second JSON document after wrangler's own, so
  stdout was two documents concatenated and parsed as neither.
- `error` carries a refusal's reason. Dropping it left `containers build
  --format json` emitting an exit code with nothing saying why.

Every existing test called `runContainersCommand`, which writes nothing, so the
adapter's drop was invisible to all of them; the two new ones drive `execute`,
where the envelope is written, and both fail against the unfixed return.

Also pins the unresolved-`--target` refusal in `codegen` and `verify`: those
return before their reporting tail, and `defineHandler` serializing them is what
keeps that path from going out as an empty stdout.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>

* refactor(cli): import command modules directly rather than through barrels

Five handlers reached their orchestrators through `../registry`,
`../data-transfer` and `./index`. The direct path names the module that actually
owns the function, which is the clearer spelling and stops a handler pulling in
every sibling the barrel re-exports.

The two tests that stubbed those orchestrators mocked the barrel, so they
silently stopped intercepting once the handler no longer went through it — both
retargeted at the module the handler imports.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>

* fix(repo): restore what the rebase dropped from the branch

Two merge drivers and one strategy option each ate content while reporting
success, so the rebased tree was missing changes this branch had already landed:

- `.git/info/attributes` maps `api-snapshots/*.api.md` and `pnpm-lock.yaml` to
  `keepours`, which resolves a conflicting hunk to the upstream side without
  reporting a conflict. Three snapshots came out at their pre-branch content —
  `EXIT_CODE` and the `CommandResult` envelope gone from `cli`,
  `LOCAL_DEPENDENCY_MISSING` gone from `errors`, every `Related*` type gone from
  `lunora`. The generated error reference lost the same entry.
- Replaying 46 commits over 11 flattened lane merges made the lanes conflict
  with each other rather than with upstream, and resolving those toward the
  commit being applied left `packages/mcp/docs/index.mdx` describing a tool
  export it no longer lists, and `packages/server/package.json` carrying two
  dependency pins older than either side.

Upstream turns out to touch only two files this branch also touches, so the
correct tree is recoverable exactly: every file only one side changed must match
that side, and the two shared files are `packages/cli/docs/index.mdx` (both
changes present) and `packages/server/package.json` (upstream's pins plus this
branch's `@lunora/shard-engine` dependency). Verified file-by-file in both
directions.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>

### Features

* make Lunora's agent surface first-class (relation graph, MCP write confirmation, CLI automation contract, error catalog reach) ([#694](https://github.com/anolilab/lunora/issues/694)) ([c03e723](https://github.com/anolilab/lunora/commit/c03e7238365d393a8edd65079e8c1508afef7718))

## @lunora/errors [1.0.0-alpha.35](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.34...@lunora/errors@1.0.0-alpha.35) (2026-09-07)

### Bug Fixes

* **do,shard-engine,runtime,client:** repair four core-path defects ([#649](https://github.com/anolilab/lunora/issues/649)) ([6fb9990](https://github.com/anolilab/lunora/commit/6fb99906617ed2811020d5d2ddeda16b312f8e03))

## @lunora/errors [1.0.0-alpha.34](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.33...@lunora/errors@1.0.0-alpha.34) (2026-09-06)

### ⚠ BREAKING CHANGES

* **scheduler,config:** an entry in `triggers.crons` that Lunora did not generate is no
longer removed, and the first reconcile of an existing config rewrites the file
to add the ownership marker.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(runtime): test the cron surface for emptiness, not presence

`hasLunoraCrons` decides whether Lunora owns `scheduled` or the framework host
keeps its own, and it read `options.crons ?? options.cronJobs ?? options.backupCron`.
`??` stops at the first non-nullish value, and codegen emits `cronJobs:
LUNORA_CRONS` unconditionally — `{}` for an app that declares no cron. So the
predicate was `true` for every app built through
`defineApp().buildFrameworkWorker(host)`, the preservation branch was
unreachable, and the host's own `scheduled` was dropped in all of them.

Counts the keys instead. The regression test is driven by the committed
generated shape (`cronJobs: {}`); the existing coverage passed only because
hand-built option objects omit the key entirely.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(scheduler): name the env var the DO really dispatches from

The SchedulerDO takes its callback origin from `env.LUNORA_ORIGIN_URL` and
deliberately ignores the `originUrl` on the schedule request (a caller-supplied
target is an SSRF vector), but the docs described that ignored option as the live
one and never named the env var. `examples/blog` followed them: it passes
`LUNORA_WORKER_ORIGIN` as `originUrl` and sets no `LUNORA_ORIGIN_URL`, so every
`ctx.scheduler.runAfter` in it is refused with `ORIGIN_NOT_CONFIGURED`.

Docs now name the var and what happens without it; the example sets both (they
are different origins to different readers — the cross-shard relation resolver
reads `LUNORA_WORKER_ORIGIN`).

The dead required `originUrl` on `createScheduler`/`createWorkpool` is left in
place: it is live for the Queues-backed `httpDispatcher`, and removing it from
the shared options type reaches codegen's emitter and committed generated output.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(config): record cron ownership in the manifest

The ownership marker was a `// lunora:crons [...]` comment above `triggers.crons`, written by
structural position and read back by a non-global regex over the whole file. Those are different
locations: a stale duplicate marker higher in the file — a merge that repeated a hunk, a copy-paste —
was read as the record, so the entry it named was cleared. That entry is the hand-written `backupCron`
trigger, which is the one thing the marker exists to protect.

The comment also broke `wrangler.json`, a supported config name. Wrangler routes it through its JSONC
parser and survives, but the project's own `JSON.parse`, its deploy wrapper and its editor's JSON
schema validation do not, and one `lunora deploy` or dev-server schema save was enough.

The record now lives in the project's `package.json` under `lunora.crons`. It is committed, so it
still survives the fresh CI clone that ruled out gitignored `.lunora/` state; it is valid JSON, so a
`.json` config behaves exactly like a `.jsonc` one with no second code path; and it is read and
written at one address, so there is nothing to find in the wrong place. A plain key in the wrangler
config is not an option — wrangler reports unknown fields on every command.

Per-entry tagging (`"0 * * * *", // lunora`) was weighed and rejected: it is still a comment, so it
does not fix the `.json` case, and `modify()` rewrites the array wholesale, so the tags would have to
be hand-serialized with their own indent and line-ending detection.

The wrangler config is now written only when an entry actually moves, so `changed` — which deploy and
the vite plugin print `synced N cron trigger(s)` on — no longer reports a sync that moved nothing.
`ReconcileResult.preserved` names the entries kept but not generated, and both callers print them.
Each file's own indentation and line endings are matched, so a CRLF config no longer grows a bare LF.

`@lunora/vite`'s cron-sync suite is deleted: `cron-sync.ts` is a pure re-export of `@lunora/config`,
and two suites over one implementation only diverge.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(scheduler): refuse an invalid schedule id

`resolveScheduleId` minted a fresh random id whenever the caller's `RunOptions.id` failed
`^\w[\w-]{0,63}$` — including the leading-`-` case. But `id` is documented as NOT an idempotency key:
an id already scheduled is refused with `409 DUPLICATE_SCHEDULE_ID`. Silently swapping an invalid one
meant `runAt(ts, ref, args, { id: "-daily-2026-09-06" })` minted a different id on every call, so
calling it twice scheduled the job twice where it used to 409 — and left the handler holding an id no
record was stored under, so its later `cancel` missed.

An id the caller supplied that is not a safe key segment now throws `INVALID_SCHEDULE_ID`; only an
absent one is minted. `SchedulerDO` answers the coded `400` envelope its client already re-raises,
and `@lunora/server`'s deferred facade throws synchronously from the mutation, like its delay and
instant guards. Id resolution and the duplicate check move behind one `resolveId` on the DO, which is
a branch cheaper in `handleSchedule` than the pair it replaces.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(config): clear only the crons key, not the whole lunora manifest

Clearing dropped the entire `lunora` object whenever it held a single key,
without checking that the key was `crons`. So an app carrying any other Lunora
setting — a `registryUrl`, say — lost it the first time every cron was removed
from `lunora/crons.ts`: the code whose whole purpose is not to delete user-owned
config deleted user-owned config.

Test the keys rather than count them. This branch is also what establishes
`lunora.*` as a namespace worth putting settings in, so the collision was a
matter of time rather than a hypothetical.

Proven both ways: against the unfixed reconciler the new case reports
`expected undefined to be 'https://registry.example.test'`; with the fix the
sibling key survives, `crons` is still cleared, and the user's hand-written
trigger is still left alone. 13 config cron tests pass.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(config): never let a manifest problem cost the cron write

`readManifest` normalises a non-object `lunora` to `undefined`, but the manifest
TEXT still holds it — so `modify(text, ["lunora", "crons"], …)` threw
`Can not add index to parent of type string` on a project whose `package.json`
had `"lunora": "…"` or an array.

The throw was the smaller half. `recordManagedCrons` ran BEFORE the wrangler
write, and both callers swallow a throw into a single `warn` line — so `lunora
deploy` printed one warning among its output and shipped a config whose
`triggers.crons` had never been updated. Every scheduled function silently never
fired, for as long as that key stayed in the manifest.

Two changes. Ownership is now recorded AFTER the config is on disk, so a manifest
failure can never take the write down with it — and recording a set the config
does not yet reflect would let the next pass clear a cron that is still declared.
And a `lunora` value that is not a plain object is left completely alone rather
than replaced: whatever it means it is the app's, and overwriting user config is
the exact failure this ownership record exists to avoid. The cost is that
ownership goes unrecorded for that project, so the reconciler degrades to
add-only until the manifest is repaired — a cron that outlives its declaration,
versus silent data loss.

Proven both ways: against the unfixed reconciler the new case reports
`Error: Can not add index to parent of type string` and the config keeps its old
crons; with the fix the generated cron lands, the hand-written one is preserved,
and the foreign `lunora` value is untouched. 666 config tests pass.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(config): say so when the cron ownership record is unusable

`lunora.crons` is what tells the reconciler which `triggers.crons` entries it
generated and may therefore clear. A merge conflict or a hand-edit that leaves it
a non-array — or an array with non-string entries — degraded silently to "we own
nothing": the generated cron the reconciler itself wrote on the last pass is then
reported back to the user as a hand-written trigger and, by this module's design,
is never cleared again. A permanent orphan, announced as `kept 1 hand-written
cron trigger(s)`.

Degrading is still the right direction — deleting a trigger on a guess is the
worse failure — but it now travels as `ReconcileResult.warnings` for the caller
to print, alongside the existing case where `lunora` itself is a value that
cannot be indexed into. Mirrors `reconcileWranglerBindings`, which already
returns warnings both callers loop over.

Also moves the `kept N hand-written cron trigger(s)` line here as
`describePreservedCrons`: `lunora deploy` and the Vite plugin printed two
byte-identical copies of it.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(vite): print the kept-cron line only when it is news

`reconcileWranglerExtras` logged `kept N hand-written cron trigger(s)` on every
codegen pass — in a dev server, on every schema save — for a set that had not
moved since the last one. A line that repeats is a line the reader learns to
skip, including on the pass where it finally changes. It now prints when the
config was actually written or when the preserved set itself moved, and the
damaged-ownership-record warnings are surfaced next to it.

The two reconcile-plus-log helpers move out of `codegen-plugin.ts` into
`reconcile-wrangler.ts`: neither touches the plugin, and the file had crossed
1000 lines. 1003 → 924. `codegenPlugin` is now its file's sole export, so it
becomes a default one.

`lunora deploy` prints the shared `describePreservedCrons` line and the same
warnings.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* chore(blog): commit the cron ownership record

`lunora/crons.ts` declares one schedule, so the first `lunora dev` or `lunora
deploy` writes `lunora.crons` into this tracked manifest — leaving a permanently
dirty working tree for anyone who runs the example. Committed the same way
`wrangler.jsonc`'s `triggers.crons` already is; a reconcile over it is now a
no-op. It is the only workspace project with a hand-written `lunora/crons.ts`.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(scheduler): drop the originUrl nobody reads

`createScheduler` and `createWorkpool` required an `originUrl`, put it in the
`/schedule` body, and the SchedulerDO declared the field only to ignore it — the
dispatch target comes from `env.LUNORA_ORIGIN_URL` at fire time, deliberately,
because a caller-supplied one would be an SSRF vector. So every schedule
serialised a value so the receiver could pointedly not read it, and the docs had
grown a comment apologising for it in two places.

Removed from `LunoraSchedulerOptions`, `SchedulerHostOptions`,
`ScheduleRequestBody` and the guard in `assertSchedulerOptions`.

`SchedulerDeclaration.origin` goes with it — its only consumer was that argument,
and it gated the whole surface: `.scheduler({ namespace })` without an `origin`
resolved `ctx.scheduler` to `undefined`, silently, for a value the DO was never
going to use. The generated resolver now needs only the namespace.

`HttpDispatcherOptions.originUrl` stays: the Queues-backed dispatcher seeds
`LUNORA_ORIGIN_URL` from it, and that one really is the target.
* **scheduler,config:** `createScheduler`, `createWorkpool` and `createSchedulerHost` no
longer accept `originUrl`, and `.scheduler(...)` no longer accepts `origin`. Set
`LUNORA_ORIGIN_URL` on the SchedulerDO's env instead — it was already the only
thing that worked.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(vite,errors): unbreak the postinstall gate and catalog the new code

Two defects this branch shipped, both caught only by gates a local
`pnpm run <script>` never reaches.

**A raw NUL byte in `reconcile-wrangler.ts`.** The separator in
`preserved.join(...)` was written as a literal 0x00, which makes git classify the
file as binary and trips the root `scripts/no-nul-bytes.mjs` gate. That gate runs
from postinstall, so it fails during `pnpm install --frozen-lockfile` — turning
every CI job red in its setup step, with the cause named in none of them. A local
script run never installs, so this branch's seven green gates could not see it.
Now written as the escape form, which is byte-identical at runtime; the gate
exits 0.

**`INVALID_SCHEDULE_ID` was minted but never catalogued.** `resolveScheduleId`
began throwing it when this branch made an invalid caller-supplied id an error
rather than silently minting a replacement, and `catalog-registration.test.ts`
fails on any code that is not a catalog key: `Found error code(s) minted outside

### Bug Fixes

* **scheduler,config:** stop dead-lettering jobs and deleting crons ([#629](https://github.com/anolilab/lunora/issues/629)) ([1df421d](https://github.com/anolilab/lunora/commit/1df421d771b7dcd9f92952f3438c20959522c3f8)), closes [#621](https://github.com/anolilab/lunora/issues/621)

## @lunora/errors [1.0.0-alpha.33](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.32...@lunora/errors@1.0.0-alpha.33) (2026-09-06)

### ⚠ BREAKING CHANGES

* **errors,values,server:** `ERROR_CATALOG` gains six keys, so `LunoraErrorCode` widens, and a `CONFIG_INVALID`
message is now redacted to "Internal error" on the wire.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(shared): stop refusing SQLite's read-only `replace()` scalar

`FORBIDDEN_KEYWORD` listed `replace` as a bare word, so a plain
`SELECT REPLACE(name, 'a', 'b') FROM users` was rejected as "not read-only" — naming a rule the
operator had not broken. `replace` is a write only in the `REPLACE INTO` statement form; as a scalar
it is a core string function. The docblock's accepted trade covers a keyword inside a string
literal, not a bare function call.

The discrimination is a one-token negative lookahead — the write form is `REPLACE INTO`, never
`REPLACE (`. Deliberately a lookahead rather than matching `replace\s+into`, so an inline block
comment wedged between the two words (whitespace to SQLite's tokenizer, but not to `\s`) still fails
the scan. Every other word on the list has no read-only meaning, so none of them moves.

`VALUES (1)` stays refused, and that is left as-is: the diagnostic states exactly the rule enforced
("only SELECT / WITH / EXPLAIN"), widening the lead set buys nothing, and `INSERT … VALUES` is
already caught by `insert`. Noted in the docblock so it is not re-litigated.

The AI SQL assistant made a false refusal invisible: it retries once and then discards, and the
caller only ever learns `unsafe-response` — which reads the same whether the model wrote a real
`DELETE` or the gate misread a read-only shape. Each discard now warns to the server console with
the gate's rejection code.

Tests: the scalar form is allowed while `REPLACE INTO` — including from inside a CTE, which is why
the keyword scan exists — is still refused; and the assistant logs the rejection code once per
attempt.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(values): make the emitted JSON Schema agree with the runtime parser

Four claims in the schema contradicted what `parse` actually does, so a client generated from the
OpenAPI/OpenRPC spec rejected bodies the server accepts and could not express what the server
requires:

  - `additionalProperties: false` on every object, while `v.object` STRIPS an unknown key rather
    than refusing it (only `.output()`'s `rejectUnknownKeys` refuses one, which is not what these
    schemas describe). Dropped — absent means allowed, which matches the parser.
  - `required` listed every key whose kind was not `optional`, so `v.any()` and a union with an
    optional member were required although `parse {}` succeeds for both. Requiredness is now decided
    by whether the parser accepts the field ABSENT.
  - bigint was described two incompatible ways — `{ format: "int64", type: "integer" }` for the
    scalar, `{ const: "5", type: "string" }` for `v.literal(5n)` — and codegen spelled the literal a
    third way (`{ const: "5n" }`, the IR's source text falling through the numeric branch). One
    lossless carrier for all three: an int64 decimal string. `type: "integer"` advertised the one
    JSON form the parser refuses, and truncated past 2^53 besides; a bigint already rides as its
    decimal string in the wire codec, and this is the treatment `bytes` already gets.
  - `v.record(v.string().pattern(…), …)` emitted no `propertyNames` — the reader read only the value
    child — while the runtime rejects a non-matching key. The reader gains `keyChild`.

Regenerated: both codegen golden fixtures and all 13 examples' committed `_generated` trees.

Also pins the ORDER-DEPENDENT `.check()`/`.nullable()` semantics that round 28 questioned. It holds
as written: `.nullable().check(p)` refines the widened type, so `p` runs on null — and its parameter
is typed `string | null`, so dereferencing it is a compile error, not a runtime surprise.
`.check(p).nullable()` is the other reading and short-circuits. No behaviour change, a test so the
pair is not "fixed" into agreement later.
* **errors,values,server:** `SchemaNodeReader` gains a required `keyChild` member, and generated OpenAPI /
OpenRPC documents change shape (no `additionalProperties: false` on argument objects, a narrower
`required`, `propertyNames` on records, bigint as an int64 string).

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* docs: correct two APIs the snippets taught with a shape they never had

`useMutation` returns `{ data, error, isError, mutate, pending, reset, withOptimisticUpdate }`, but
13 snippets — the flagship realtime-chat tutorial, error handling, the React and reactive-loaders
pages, both migration guides, three blog posts — wrote `const send = useMutation(...)` and then
called `send(...)`. A reader following them gets `TS2349: This expression is not callable`, or
`TypeError: send is not a function`. The React page was half-right, reading `send.pending`, which
does exist on the object. Two prose sentences said "returns a callable with a `.pending` flag".

`ctx.db.findMany("users")` exists on the untyped runtime writer but not on the generated typed
`ctx.db`, so the masking and RLS snippets may run yet never typecheck in a user project. Replaced
with the per-table facade (`ctx.db.users.findMany()`).

`check-doc-imports.mjs` only validated import NAMES, so both classes were invisible to it. It gains
a small deny-table of shapes found wrong in shipped docs, each entry carrying the correct form in
its message, and now walks `content/blog` as well — two of the wrong snippets lived there. Not a
type checker: doing this properly needs the packages installed in apps/docs plus synthesized
`_generated` modules, which is noted in the file.

Only tracked files are touched. `apps/docs/src/content/docs/packages` is gitignored — a local copy
regenerated at build — so nothing there ships.

The round also reported `ctx.db.from("invoices").all()` in the cloudflare-access page. That call
appears nowhere in the repo, tracked or otherwise, so nothing was changed for it.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* security(playground): make the inbound-email sink internal, and stop claiming a DO reset

The worker entry gates `email()` on `verify: authenticatesFrom` and says so at length: Cloudflare
Email Routing authenticates the RECIPIENT domain, never the sender, so without the gate anyone who
can send mail to the routed address reaches the sink with a `from` of their choosing. But the sink
was a plain `mutation`, registered publicly, so the same call was on the client `api` — the gate was
walked around rather than through.

`internalMutation` is the sibling pattern (`cleanup.ts`), and it costs the mail path nothing:
`@lunora/mail`'s shard dispatcher already sends `x-lunora-system: 1`, which is exactly what admits a
server-initiated dispatch to an internal target — the package's own docblock says an inbound target
"should be" internal for this reason. Verified rather than assumed: nothing in the app or the e2e
suite calls it from a client.

`inbound:list` stays public and now says why: it demonstrates that the write lands on the change
feed, and the `inbox` table has no owner column to scope a read by. Called out as the demo's choice,
not the pattern to copy.

Separately, `/test/reset` POSTed `https://do/internal/reset` at a DO named `__e2e_reset__` inside a
swallowing `catch`. `ShardDO.fetch` answers 404 to anything that is not `/rpc` or its WS/relay
routes, and that name is neither `__root__` nor any channel shard, so even a real route would have
reset the wrong DO. Only `clearD1` ever ran. Deleted rather than implemented: shard-local rows are
reachable only through their channel and every spec mints a fresh one, so nothing depends on
clearing them. The e2e fixture's "Clears DO state so tests are order-independent" and the
`workers: 1` rationale now say what actually happens — D1 is truncated, DO state is not, and
order-independence comes from each spec minting its own channel.

Tests: the generated `api` keeps `onEmail` out of `ApiTypes` and in `InternalApiTypes`, and the
worker entry no longer calls the phantom route.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* test(docs): make the doc-snippet deny-table falsifiable on its own

Every `NONEXISTENT_API` entry was added because a shipped doc matched it, and
once that doc is fixed the pattern matches nothing forever. From then on a
narrowed or broken regex reads exactly like a clean repo — the run is green
either way. That is the property the error-catalog scanner grew a self-check
for in this same wave; this file had none.

Add fixture strings per entry, asserting both directions: the pattern still
matches the wrong form, and does not match the correct one. Verified by breaking
it each way — narrowing `(?:const|let|var)` back to `const` reports the missed
`let`, and widening `\w+` to swallow a destructuring pattern reports that it
would now reject valid docs.

Two patterns widened while adding their fixtures: `useMutation` was bound to
`const` and missed `let`/`var`, and `ctx.db.findMany` matched only quote
characters, missing a template literal.

Also demote the payment section header in the error catalog from `/**` to `/*` —
as a docblock it attached itself to nothing, sitting between the previous entry
and `CONFIG_INVALID`'s own docblock.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(docs): stop the useMutation gate rejecting a correct snippet

The pattern matched any `const <name> = useMutation(` binding, so it rejected
the correct non-destructuring form — `const m = useMutation(fn)` then
`await m.mutate(args)` — which keeps the hook's object and calls `mutate` off
it. A CI gate that blocks valid docs is worse than the misuse it catches, and
the self-check added alongside it could not see this because its samples only
covered the destructuring form.

The two forms differ in whether the bound name is later CALLED, and that spans
two lines, so a per-line scan cannot tell them apart. Buffer each fence and
match over its body, with a backreference requiring the binding to be seen
called. Line numbers are recovered from the match offset, so reports still point
at the offending line rather than the fence.

Verified against all four shapes: `const send = useMutation(…)` + `send(args)`
reports at the right line; both correct forms pass; the `ctx.db.findMany` entry
still fires, so the fence-scoped scan did not weaken the line-local pattern.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(payment): mint the arg-shape guard as VALIDATION_ERROR, not CONFIG_INVALID

Cataloguing `CONFIG_INVALID` as `internal: true` is right for what the code was
meant to carry — "webhook secret not configured", a duplicate or absent adapter
— messages that name server wiring and that the caller can do nothing with. But
`check()`'s argument-shape guard minted the same code for "check() requires a
featureId or priceId", which is the caller's own mistake, so marking the code
internal turned actionable guidance into a generic 500.

Move those two sites to `VALIDATION_ERROR`, already in the payment taxonomy at
400 and already catalogued as caller-safe. The `entitlements`-not-configured
sites stay on `CONFIG_INVALID`: those do name server configuration, and the
detail survives in the server-side log.

Record the constraint in the catalog docblock so the next caller-fixable failure
is not added to this code, which would quietly re-widen what the flag redacts.

252 payment tests and 669 errors tests pass.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* docs(values,errors): correct two claims the code does not support

`v.bigint()`'s JSON Schema said it names "the JSON carrier". It does not: every
RPC arg path runs `decodeWire` first (`shard-do.ts` 5528/5588/5647/5925), so a
bigint's actual carrier is the tagged array `["$lunora.wire$","bigint","5"]` and
a bare `"5"` fails the parser exactly as a bare `5` did. The emitted shape is
unchanged and still right by the file's own convention — `bytes` and `date`
describe their decoded payloads the same way, and nothing here consumes a tuple
schema — but the comment claimed a parser agreement this node does not have,
which is the class of thing the surrounding wave exists to remove. State the
convention and the residual gap instead.

The webhook-rejection entry claimed "the messages are fixed and name no internal
state". Five of the six mints are fixed strings; `providers/stripe.ts` forwards
the Stripe SDK's verification message. The non-internal verdict is still right —
those texts describe the request the poster sent — but the justification was
wrong, so it now says which site differs and what keeps it safe.

187 values tests and 669 errors tests pass.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* style(docs): format check-doc-imports

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* style(errors): add the blank line jsdoc/lines-before-block requires

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

### Bug Fixes

* **errors,values,server:** close the gates that were failing open ([#621](https://github.com/anolilab/lunora/issues/621)) ([42879c4](https://github.com/anolilab/lunora/commit/42879c4d43379f6475fb3dc9971e70a856fa796b))

## @lunora/errors [1.0.0-alpha.32](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.31...@lunora/errors@1.0.0-alpha.32) (2026-09-05)

### Bug Fixes

* **auth,sql-store,codegen:** stop the auth migrator killing the isolate, and the global sweep re-running per request ([#613](https://github.com/anolilab/lunora/issues/613)) ([f170c82](https://github.com/anolilab/lunora/commit/f170c82b07857dad3053660d558a513e484309e8)), closes [#599](https://github.com/anolilab/lunora/issues/599) [#601](https://github.com/anolilab/lunora/issues/601) [#600](https://github.com/anolilab/lunora/issues/600) [#601](https://github.com/anolilab/lunora/issues/601)

## @lunora/errors [1.0.0-alpha.31](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.30...@lunora/errors@1.0.0-alpha.31) (2026-09-04)

### ⚠ BREAKING CHANGES

* `MaterializerReducer` returns `S | typeof UNHANDLED` and `Materializer.apply`
returns a boolean. A reducer that signalled "not my event type" by returning the input state must
return `UNHANDLED`; returning the state now means "handled, nothing to do". `EventLogDO`'s
`GET /state` (and `EventLogDOClient.getState`) answers 413 past 1000 entries.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(codegen): withhold the vector wiring from the shard on a host with no vector store

The platform gate's `vectorStore` verdict reached `emitServer` and `emitApp` and not `emitShard`,
which recomputed the flag from `schema.vectorIndexes` instead. Running codegen for a target rating
`vectorStore: "unsupported"` produced a `generated.shard` byte-identical to the Cloudflare one — the
`@lunora/bindings/vectors` imports, the `createVectorSyncHook` write hook and `vectors` on the
runtime ctx all emitted — while the type surface was correctly withheld. `emitShard` now takes
`hasVectors` like its siblings, and the shard-key namespace fragment (with the `ROOT_SHARD_NAME`
import only it reads) is gated with it. `assertRequiredPackages` was a fourth consumer of the raw
count and hard-failed the build unless the app installed `@lunora/bindings` for an import the
emitted code no longer contains; it now takes the same verdict.

The regression test asserted one of the three emitters, which is how this shipped; it now asserts
all three, plus the required-package check and the sharded fragment.

Also closed, all the same class of a check that skips the caller it exists for:

- A `defineSchemaExtension` key was never validated on either path, and the package-runtime path
  validated no table names at all — so `defineSchemaExtension("rate-limit", …)` died in emit with an
  unlocated `INTERNAL` naming `rate-limit_buckets`, a table the user never typed. Both are checked
  now at the single point both paths namespace through, with a `file:line:column` diagnostic.
- `assertNoNamespaceCollisions` was fed functions and mutators only, so two `.stream()` route files
  sanitizing to one namespace emitted a duplicate key into both the `HttpStreamsRef` interface
  (TS2300) and its object literal (TS1117) — the exact failure the assert exists to name. It now
  runs once per emitted namespace space.
- Two `NODE_CAPABILITIES` notes asserted the opposite of the code they describe, in the matrix
  codegen trusts to decide whether an app can target a host: `objectStorage` claimed the bucket
  folds `A`/`a` into one object where the code percent-escapes `A-Z` to prevent exactly that, and
  `workflows` listed "terminate is not a barrier" as a gap where the host has a barrier, a guarded
  store, and a test named for it.
- `createNodePlatform` bound nothing for `globalTables`, the fourth `emulated`, gate-bearing
  capability beside queues / workflows / object storage — so an app with one `.global()` table
  passed codegen green and failed at the first global read with nothing upstream having warned. It
  composes `createNodeGlobalStore` from a `globalTablesPath` now, on the same declare-or-omit rule
  the bucket follows.
- The reference host supplied the one `SchedulerHost.cron` shape the contract forbids (declared and
  silently inert), and the TCK leg that would catch it skipped itself because it also keyed on
  `cronTicks`, which such a host never has.
* the host conformance suite now fails a host that declares `SchedulerHost.cron`
without a `cronTicks` observer instead of skipping the leg; a host with no dynamic cron must omit
the method, as the contract already required. `createReferenceHost` no longer implements `cron`.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(shard-engine): stop silent data loss on CDC replay, relay pokes and durable streams

Three defects on the data plane, each one a place where a write, a delivery or a
transcript went missing with no error anywhere.

CDC replay's `replace` fallback carried no table scope, so it fell back to
`locateRowById(id, undefined)` — a probe over every non-global table that rests
on ids being unique across tables. That premise is false for `.source()` tables:
`liftSourceId` sets `_id` to the upstream natural primary key, so two sourced
tables with `id serial` both own a row whose id is `"1"`, and an orders update
was written into the users row. This is the normal update path, not a corner —
the incremental tick emits `op: "insert"` for a changed existing row, the PK
collision maps to a ConflictError, and the catch takes the unscoped replace. The
delete and insert siblings in the same function already carried the table.

A relay's per-socket cohort memos lived only in an instance WeakMap while
`ShardDO` builds a fresh `RelayMember` on every wake and the hibernatable sockets
survive. One eviction — the steady state, since the keepalive answers pings from
the hibernation auto-response without waking the DO — emptied them, every socket
was skipped, and the relay still answered 204, so the owner advanced the cohort
frontier and no later poke could reopen the range. They are now durable in
`__lunora_relay_memos`, hydrated on a cold miss and dropped through the same
`releaseRelayShapes` hook that retires the owner's proxy registrations, the way
`__shape_poke_cursor` and `__lunora_relay_shapes` already are. Deliveries also
gate on `trySendFrame`'s boolean instead of discarding it: a memo advanced past
frames that never left froze that shape the same way, and over-counted the
fan-out metric.

A durable-stream run whose row a TTL sweep took mid-production orphaned every
chunk it appended afterwards — the sweep's chunk delete is scoped by a subselect
over the run table, so no future sweep could reach them — and because
`appendStreamChunk` is `INSERT OR IGNORE`, the next run under that key silently
inherited them at the colliding seqs. The terminal now reclaims the chunks when
its run row is gone, and a fresh claim clears the key before inserting. Sweeping
on every attach makes the mid-run window easier to hit, not harder.
* a relay DO's `RelayHost.sql()` is now load-bearing rather than
owner-only; the engine conformance suite drives it on the host under test, so a
host whose SQL cannot carry the memos fails the suite instead of silently
freezing its subscribers after the first wake.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(shard-engine)!: report an undelivered relay poke instead of pinning the memo

The relay's delivery gate held a socket's cohort memo back when `trySendFrame`
returned false, and answered 204 regardless. That inverts the repair it was
written for. `buildShapePoke` opens each range where the last one closed, so
consecutive pokes are `(A, B]` then `(B, C]` — a memo held at `A` is BEHIND the
next poke's base, `pokeAppliesToMemo` refuses it, and refuses every poke after
it. That is exactly the permanent silent freeze that rule's own docblock
describes, and the relay cannot self-heal out of it: the owner rewinds only on a
non-ok response, and the control channel returned `noContent()` for every poke.

The memo now advances for every socket the poke was applied to, the fan-out
metric counts only the sockets that took every frame, and a poke where those two
differ answers 503 with the counts — which is the signal `rewindShapeCursor`
already acts on, the same way it does for a POST that never landed. The frame
loop is `.map` before `.every`, matching the owner's local path: a short-circuit
emits a `pokeStart` with no `pokeEnd` and strands the client's buffer.

The durable memos move to `ctx-db-relay-memos.ts`, alongside their two siblings,
and hydrate ONCE PER WAKE into a `connectionId`-keyed map rather than lazily per
socket. The per-socket form issued one `WHERE connection_id = ?` per socket in a
single poke handler, on a tier that exists only past the promotion threshold and
whose evicted wake is the steady state. A targeted poke now filters by
`targetConnectionId` before hydrating anything at all.

`__lunora_relay_memos` rows were reclaimed only through `releaseRelayShapes`,
which runs from `webSocketClose` — never dispatched for a server-initiated close,
so an expired-credential drop leaked every row it held. A relay clears the table
when it loses its last socket, the one moment every remaining row is provably
dead.

Also: `ctx-db-relay-shapes`'s cost docblock claimed the relayed path was strictly
cheaper per subscriber, which stopped being true the moment a per-subscriber memo
row landed beside the cohort row; it now describes what the code does and records
the per-cohort question as open. `durable-stream`'s three copies of the chunk
delete are one `deleteStreamChunks`.
* `RelayLink.onShapePoke` returns `RelayPokeDelivery`
(`{ delivered, matched }`) rather than a bare delivered count, and a relay's
`relay_shape_poke` response is 503 rather than 204 when a matched socket did not
take the poke.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(sql-store)!: decode untyped bigint keys and key mirror rows by content

`sqliteEncode` keys off the runtime JS type, so a bigint written to a `v.any()` /
`v.union()` / `v.from()` column is stored as the same order-preserving key a declared
`v.bigint()` column gets — but `sqliteDecode` returned it verbatim, so the column read back
as 40 characters of padding. The min/max companion inherited that: `mayHoldBigintKey`
matched those kinds and folded them in JS, but the fold coerced the padded string to
`undefined`, so deleting a group's stored extreme left the companion on a stale value. Decode
through `decodeBigintSqlKey` instead, which fixes the round-trip and the fold in one place.

That test is by SHAPE — exactly 40 characters, `"0"` or `"1"` then 39 digits — so a stored
*string* of that shape reads back as a bigint. Preferred to the alternative, which is not "no
ambiguity" but guaranteed corruption of every bigint in every untyped column, on every read.
The unambiguous wire marker cannot carry it instead: `sqliteEncode` returns at its `bigint`
branch first, takes no column kind, and doubles as `serializeColumnValue`, so a second storage
form would never match a WHERE binding built from the first. The collision is pinned by a test.

The JS fold reads every surviving row of a group, and `mayHoldBigintKey` matches columns holding
no bigint at all (`v.union(v.number(), v.null())`), so one extreme-removing write against a
200k-row group put 200k rows in the isolate. It now pages by keyset on `id`, the shape
`ensureRankBackfilled` already uses.
* `deriveInsertId` keys an id-less insert by the row's CONTENT rather than by
the diff that carried it. `subscribeToMirror` re-emits an un-keyed row (an aggregate, or a
projection dropping the pk) on every frame and stamps each frame with `Date.now()`, so the old
digest minted a fresh key per frame: a shard writing once a second grew the mirror by ~86,400
rows a day, nothing ever removed them, and every read returned the whole history. Two id-less
inserts carrying identical data now collapse onto one row — nothing downstream can tell them
apart, so that is the only key that stays stable across replays. Derived ids change value.

Also: `applyDiffInto` accepts a `bigint` primary key, matching the SQLite path that already
did — the two disagreed on where an int64-keyed row lands. And the `unknownEventHandling`
docblock now says it reacts only to a reducer explicitly returning `UNHANDLED`, since one that
returns `state` for an unrecognised type makes `"fail"`/`"warn"` inert.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(codegen): gate the studio's vector page on the platform verdict

`buildStudioFeatures` was fed the raw `.vectorize()` count and the raw
`@lunora/bindings` dependency, so a `target: "node"` build emitted
`studioFeatures.vectors: true` into the generated shard and the studio rendered
its Vector browser nav entry — advertising a binding the same build had just
withheld `ctx.vectors` and the whole Vectorize wiring for. The verdict now AND's
the entire expression, so both arms fall together; it is the one feature a signal
can force off, because failing open against a host with no vector binding points
the nav at what was withheld.

`hasVectors` also meant two different things across the three emitters that take
it: `emitServer` and `emitShard` took the platform verdict and AND'd the schema
count internally, while `emitApp` took the CONJUNCTION under the same prop name,
with optional-vs-required as the only tell. All three now take the raw verdict
and AND internally — `emitApp` gets the declaration as `vectorIndexCount` — so
the "declared but gated" decision is made in one place per emitter instead of
per call site. `platformGate.signals.vectorStore !== false` is named once per
call-site file rather than re-derived four times.

Also in this change:

- The shard emitter's docblock still said the `@lunora/bindings/vectors` import
  hangs on the schema alone; it is conditioned on the platform verdict too.
- `NodePlatform.globalTables` claimed to close the hole where a store nobody
  bound fails at the first global read. It does not: `.global()` reaches its
  backend only through `createShardCtxDb({ globalDb })`, `globalDb` comes only
  from the generated shard's `d1`/`hyperdriveGlobal` thunks, and this
  composition root builds no shard DO. Softened to what it is — a building block
  — with the hop a caller has to make written down. Wiring it end to end was the
  alternative and is out of reach here: nothing in this package constructs a
  generated shard to route a global read through.
- The `objectStorage` capability note claimed a lowercase key maps to a
  byte-identical filename unconditionally; `%`, `:` and a trailing `.`/space are
  escaped too. Corrected in the matrix and its verbatim docs copy.
- `EXTENSION_KEY_IDENTIFIER_RE` was a second copy of `TABLE_NAME_IDENTIFIER_RE`
  in a module that already imports from its home; the constant is exported and
  reused.
- `assertTableNameAllowed` ran twice on the AST path, which throws at the precise
  name node first, so the coarse second gate only ever fired for the
  package-runtime path. Moved to that path, where the check was actually missing.
- `RequiredPackageOptions` was a one-field options object with one caller and no
  importer; it is a positional parameter now.
- Four copies of the same `emulated` ⇒ codegen-emits-the-surface argument in
  `node-platform.ts` are one copy, on the composition comment.
* `EmitAppOptions.hasVectors` is optional and now means the
platform's `vectorStore` verdict, not "emit `.vectors()`" — pass the schema's
index count as the new `vectorIndexCount` alongside it. `assertRequiredPackages`
and `requiredPackagesFor` take the verdict as a positional `hasVectors` argument
and the `RequiredPackageOptions` type is gone.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(payment): stop losing refunds, retried captures and chargeback amounts

Four money-path defects on the webhook ledger, each of which left the store holding a number
that did not match the money the provider had actually moved.

**Creem refunds never reached the ledger.** `refund.created` keyed the session on
`transaction.id`, but every Creem payment row is written under the CHECKOUT id
(`checkout.completed` stores `CheckoutEntity.id`, and `getPaymentStatus` retrieves the same id
via `checkouts.retrieve`). `RefundEntity.transaction` is required while `checkout` is optional,
so the transaction read always won and the checkout fallback was dead code. Every dashboard
refund therefore hit a nonexistent row: orphaned, 500, one retry, then silently unhandled, with
the row left `captured` and `refundedAmount = 0` forever. Creem's `refundPayment` throws, so
this webhook is the only path a Creem refund has. The existing regression test pinned the bug
(it asserted `sessionId === "tx_1"` from a fixture with no `checkout`); it now asserts the
checkout id from a fixture carrying both fields, plus a second test that pins the refund key
against the key `checkout.completed` writes.

**A payment that failed and then succeeded was dropped.** `failed` was modelled as terminal,
but a declined Stripe PaymentIntent returns to `requires_payment_method` and the same `pi_` can
be confirmed again and reach `succeeded` (or `requires_capture` on a manual-capture intent).
The confirming `payment_intent.succeeded` was rejected as `illegal_transition` with a 200, so
Stripe stopped retrying while the money was captured and the row read `failed` with
`capturedAmount = 0`. `failed` now permits exactly the transitions the provider performs —
`capture`, `authorize`, and a `fail` self-loop for a second decline on the same intent — while
refunds stay illegal, since nothing was captured to reverse. `failed` accordingly leaves
`PAYMENT_TERMINAL_STATES`, so a reconcile sweep over non-terminal rows now covers it.

**A lost Dodo chargeback reversed zero.** `GetDispute.amount` is a string, so `readNumber`
yielded `undefined` and a lost dispute recorded `0` while moving the row to
`partially_refunded`. The fixture used a number the real API never sends, so the gate asserted
nothing. A whole-number string is now read as minor units, matching every money field Dodo does
document; a non-integer string is refused rather than scaled, because the dispute amount's unit
is undocumented and choosing between "25.00" meaning 25 and meaning 2500 is a 100x error on a
reversal — the action then carries no amount, which records a full reversal with the money
untouched instead of a guessed figure. No other numeric read in that adapter reads a field the
SDK types as a string.

**Every provider guide taught the webhook wiring the overview forbids.** All five pages wired
the route with `Response.json(await ctx.runAction(...))`, which collapses the deliberate 500 on
an orphaned event to a 200 and makes the whole orphan/one-retry mechanism inert for anyone who
copies a provider page. They now use `webhookResponse`, and a new test asserts no docs page
regresses to the hand-built response.

Also corrects the `paymentsFromContext` comment that claimed `??` normalises an empty-string
identity to `undefined`; it does not, and the invariant rests on the authorizer's `trim()`
clause, which the comment now says so nobody removes it.
* `PAYMENT_TERMINAL_STATES` no longer contains `failed`, and the payment FSM
accepts `capture`, `authorize` and `fail` out of `failed`. A caller sweeping non-terminal rows
will now include failed payments, which is the point: they may have succeeded on a retry.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* test(codegen): stop pinning the heaviest suite below the shared timeout

Every full `vis run test:coverage` sweep reported one or two
`Error: Test timed out in 10000ms` from `codegen:test:coverage` with zero
assertion failures, varying which specs lost the race. Run alone the project
passed 1674/1674. That was written off as sweep contention five sweeps running,
which made a real codegen failure indistinguishable from the noise.

It was not generic contention. `getVitestConfig` stopped keying its timeouts on
`process.env.CI` and settled on a flat 30s, because `vis` fans the suite across
a developer's machine while CI gets a dedicated runner — local is the MORE
contended environment and the ternary gave it the shorter fuse. Two packages
kept hand-rolled copies of the old idiom and were missed. codegen's read
`CI ? 60_000 : 10_000`, so the intent was double headroom but the effect was
that the single heaviest suite in the repo ran at a THIRD of the shared ceiling
— the one project pinned below the default.

Measured, the 10s ceiling was not margin at all. Nearly every codegen spec
builds a fresh ts-morph `Project`; constructing one costs ~1ms, but the first
type-checker query against it builds a TypeScript program and parses
`lib.d.ts` at 390-710ms, paid again per Project because nothing is shared.

    codegen alone, coverage      20 specs >5s, slowest 10,625ms -> FAILED
    sweep-shaped (slots=5+load)  13 specs >5s, slowest  9,459ms -> 5% margin

Both configs now use a flat timeout. The specs cannot be made cheaper by
sharing a Project: they overwrite the same fixture paths and assert on which
declarations are visible, so reuse would leak one case's types into the next.
Concurrency is already handled — codegen inherits the `VIS_TASK_SLOTS` worker
cap from the shared config; only the timeout half of that fix was missing. No
assertion changed.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(advisor): stop the KV IDOR lint failing builds on internal procedures

`kv_unscoped_user_key_idor` is the third arg-derived sink at ERROR, and the only one without the
`internal` downgrade its two siblings carry. ERROR is the build-failing tier (`advisory-gate`
defaults `strictAdvisories` on in CI), so an `internalMutation` doing `ctx.kv.put(args.key, …)`
aborted `lunora codegen` / `lunora deploy` over "any caller can read/overwrite/delete another user's
entry" — false by construction for a procedure no caller can reach. The evidence was missing too:
`run-codegen` handed the resolved function table to the owner-field and storage-key discovers and
not to the KV one, so `AdvisorKvKeyAccess` had no visibility to branch on.
* `AdvisorKvKeyAccess` and `KvKeyAccessIR` gain an optional `visibility`, and
`discoverKvKeyAccesses` takes the function table as a third argument (defaulted, matching its two
siblings). Findings for `internal` procedures now emit at INFO/INTERNAL, and every finding's
metadata carries `visibility`.

Also in the advisor:

- `workflow_unused` guarded on the DECLARATION array and defaulted the usage array, so `workflows`
  without `workflowCalls` reported every declared workflow as never started — a verdict about call
  sites nobody supplied. It now requires both, which is what `geo_index_unused`'s comment already
  claimed it did.
- `parseAdvisorMap` validated every field `compareToBaseline` dereferences except `checks`, which
  `checksWorsened` calls `.map` on. A row of `checks: {}` survives `?? []` and threw a TypeError
  inside the CI gate — the merge-conflicted-artifact case the docblock says it defends against.
- Column masking was documented two opposite ways in one package: the relation-load evidence
  modules said masking does not descend into `with` hops, while the lint implements (and the runtime
  does) the opposite — the loader applies the READING procedure's policy at every depth. Corrected
  in all three places.
- The docs advertised a `Lint.weight` override that no interface declares and nothing reads;
  dropped, along with the `weightOf` seam in `attributeFindings` that existed only for it. The docs
  also claimed `parseAdvisorMap` rejects an older-version baseline, which `baseline.ts` deliberately
  does not.

Four gates asserted nothing for the shape production emits, all now covered:

- `fan_out_breadth` was only ever exercised with a `group` set, yet the runtime's `ShardTrafficEntry`
  has no such field — the ungrouped deployment-wide prose and cacheKey every real run produces were
  asserted nowhere. Same for `hot_shard`'s root-shard label (`shardKey: ""`).
- `relation_references_unknown_field`'s `many`-side column swap — its only non-trivial logic — had
  three fixtures, all `r.one`. Dropping the swap raises a false ERROR on every to-many relation.
- `allow_unauthenticated_shard_access_enabled` had no fixture for the `lunora()` callee, which per
  its own docblock is the only way a default-Vite app can set the flag.
- `circular_fk`'s Johnson unblock cascade had no fixture; without it a real cycle is silently
  dropped while all ten existing tests stay green. The MAX_CYCLES cap was untested too, and the
  rotation the docblock calls load-bearing genuinely is — the search order is locale-collated while
  the rotation compares by codepoint, and they disagree on mixed-case names.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* security(do)!: close the socket-plane gaps in the stream cap, expiry drop and admin gate

Three defects on the WebSocket path, each one a control the code claims to enforce and does not.

`MAX_STREAMS_PER_SOCKET` was defeated by re-sending one stream id. The cap reads `cancellers.size`
and `id` comes straight off the client frame, so N `stream` frames sharing an id all passed the cap
and each started its own pump under a single map entry. The overwritten `AbortController` became
unreachable (neither `unsubscribe` nor `webSocketClose` could abort it) and whichever pump finished
first deleted the entry its siblings were still cancelled through. A duplicate id is now refused
with the new `STREAM_ID_IN_USE` code. The cap itself was asserted by no test at all; it is now
pinned, together with the duplicate-id case.

The credential-expiry drop ran on four of five outbound socket paths. Whisper fan-out skipped it,
and on the canonical whisper workload — presence, cursors, typing indicators — none of the other
four ever fires: no SQLite write means no refresh flush, no shape poke and no global poll, and a
passive receiver sends nothing inbound. A lapsed socket kept receiving every whisper on its joined
topics, including the sender's userId, for its whole life. The same gap existed on three further
outbound paths found by sweeping every send site: the legacy `broadcastDelta` fan-out, and both
stream pumps, where the inbound check ran once on the frame that started a run that can outlive the
credential by hours. All four now drop the socket.

An admin socket was never re-authorized. `refreshSubscriptions` recomputed `isAdmin` from the
function path alone, two lines below an `isPaidFunction` re-check that exists precisely because the
registration-time gate can no longer see a later change. Rotating or clearing `LUNORA_ADMIN_TOKEN`
closed the HTTP admin plane instantly and closed nothing here: the 60-second sub-token bounded only
how long an attacker had to OPEN a socket that then served `runSql`, `readTablePage` and `getLogs`
output indefinitely, and `isSocketExpired` cannot help because an admin socket carries no identity
expiry. The upgrade now stamps an HMAC fingerprint of the authorizing token on the attachment, and
both the subscribe gate and the refresh path re-derive it from `env` and compare exactly, so a
rotation revokes the live socket. Fails closed on an unset token, an unstamped attachment, or a
mismatch.
* `SocketAttachment` gains `adminBinding`, and an admin socket without one is
refused. Attachments minted before this change lose their admin subscriptions at the next flush;
clients reconnect and re-upgrade. `ERROR_CATALOG` gains `STREAM_ID_IN_USE` (409).

Also corrects two comments that asserted properties the adjacent code does not provide:
`withRequestIdentity` claimed a single caller and used that to argue it is race-free, but
`dispatchLifecycle` is a second caller reached from `webSocketClose`; and
`x-lunora-shard-binding` was documented as riding every forwarded request when the owner `/rpc`
path never sends it.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(studio): stop reporting verdicts for checks that never ran

Six defects where a panel answered confidently about work the server never did, plus the two
gates that were sitting on the worst of them.

Permissions playground: the probe dispatched `runAs` with whatever was in "Run as (userId)",
including nothing. The server rejects a blank `userId` with a BAD_REQUEST before dispatching,
and the probe's catch-all painted every throw as a red **Denied** — a security-diagnostic tool
answering DENY for a call that was never made, invited by the field's own "Leave empty to run
as admin" placeholder. The guard now lives in the shared probe (the function runner and the CLI
already had it at their own dispatch sites) and refuses with a neutral "Not run" outcome; the
placeholder says the field is required. The happy-path test clicked Run with the field empty
and passed only because the mock answered `runAs` unconditionally — the mock now models the
server's own argument validation.

Storage integrity check: past 10,000 bucket keys the check deliberately skips the RPC, and the
failure path bails the same way; both set `references = []`, which the panel renders as "No
dangling references. Every record's file reference points at an object that exists in the
bucket." The truncation warning written for exactly that case was nested inside the
`length > 0` branch, so it could never appear there. A check with no verdict now reports none
(`undefined`), the notice renders independently, and the all-clear needs a completed scan. A
bucket of exactly the cap that enumerated to its end is no longer called truncated.

KV browser: clicking Filter cleared the key list but only re-keyed the load effect when the
prefix changed, so a no-op Filter — including the very first click — blanked the list for the
rest of the session. The action bumps the reload nonce.

Studio shell: the login gate opens on the raw token while the client was built from the
debounced one, so every panel's first admin read after a login ran on a credential-less client
for 300 ms. The mirror now snaps on the empty/non-empty transition; editing an existing token
stays debounced.

`useAdminSpec`: the "fetcher must be stable" contract was violated at both call sites, and
because `classify` mints a fresh object every settled fetch re-rendered and refetched. Under
vitest the loop is unbounded (a test asserting one fetch times out); in the build only React
Compiler's silent bail held it. The effect reads both callbacks through effect events, so it is
keyed on `inlineSpec` alone and a caller cannot get it wrong.

Bulk drain: `written` was assigned only from the resolved result, so a failed delete/patch
always reported "at least 0 rows were already deleted" no matter how many batches had committed.
The count is accumulated at the transport, where a batch is on disk the moment its call
resolves.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(client): hold, never destroy, an offline write of unknown identity

The built-in offline queue purged the queuing user's own durable writes on every
reload. `passesReplayIdentityGate` had no branch for "nobody signed in yet": the
constructor hydrates the queue and opens a socket itself, the socket's `open`
flushes with no auth gating, and the app's session resolve lands a tick later —
so a write stamped `subj:u1` met a `null` current identity, was rejected
`OFFLINE_IDENTITY_CHANGED` and unpersisted. Irreversible.

The client already owned the rule: `replayIdentityVerdict` returns `"unknown"`
for exactly that state and its docblock says dropping there destroys the write.
The outbox path honoured it; the queue path — the default for the standalone
client — never did. Both now route through the one verdict, which grew a third
outcome: hold (stay queued and persisted, stamp intact) instead of a boolean.
`rejectQueuedForIdentityChange` gets the same per-item treatment, so signing in
from signed-out no longer drains the signing-in user's own restored writes, and
no longer wipes the whole durable read cache on every cold boot.

The sticky-`subject` machinery that keeps a token refresh from reading as a user
switch was unreachable in production: every shipped adapter calls
`setAuthToken(token)` with no subject, and `useAuth`'s `setToken` gave apps no
way to pass one. `getCurrentUser` now establishes it from the resolved user —
the one call every adapter's identity store already makes — so a refresh keeps
the identity, the queue and the read cache. A subject carried across a token
change is unconfirmed until the next session resolve attributes the NEW
credential, and every replay verdict holds for that window: the client cannot
yet tell a refresh from an account switch, and must not replay one user's writes
under the other's token.

Also: re-stamp `ShardConnection.identity` alongside the queue and watermarks, or
every read cached after a late subject resolve is filed under a fingerprint the
next session's identity gate rejects; bound `clientWatermarks` by identity;
open sockets for queued-write shards when a `crossTabSync` tab self-promotes,
which a write-only shard's restored writes otherwise never got.
* clearing the auth token now clears an established subject. A
credential-less subject would let the next sign-in inherit the previous user's
identity, queue and read cache.

Two tests asserted the destroyed-write behaviour with a signed-out fixture
titled "a different identity"; both are rewritten to hold, with separate cases
for a genuinely different identity that still drops.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* security(server): close the policy gates that failed open on the request edge

`mask()`'s `bypass` was the one policy hook evaluated by TRUTHINESS, and it failed
open: a `bypass` returning a claim rather than a decision (`({ auth }) =>
auth.identity?.role`, the `.can(...)` forgotten) skipped the whole mask for every
caller whose claim was merely present, serving `ssn` / `email` / `hashedPassword`
raw with no error and nothing in the logs. Narrowed to `=== true`, matching every
sibling gate. No test covered it; one now returns a truthy non-boolean and asserts
the column stays masked.

`storageRules()` rebuilt `ctx.storage` as an allowlist literal and dropped
`deleteAfterCommit`, which the generated ctx installs on every dispatch that can
host a mutation handler — so a guarded mutation threw a bare `TypeError` on a
method its own type promises. It is now a guarded method, gated as a `delete` at
ENQUEUE time (the queue replays `delete(key)` after the transaction commits, past
every wrapper, so the enqueue is the only point a rule can see the key).

`ctx.db.system` reached the same R2 adapter `storageRules` fences, ungated: a query
under a `read` prefix rule could still enumerate key/size/sha256 for every object
in the bucket, and fetch any one by key. Bytes were gated; keys and hashes were
not. The middleware now rewrites `ctx.db.system` too — the `_storage` enumeration
is filtered to the objects that clear both `list` and `read`, and the by-key `get`
is refused like `getMetadata`/`head`. `list` rules consequently govern something
real, which their docblock previously admitted they did not.
* `httpRoute(...).output(v)` now binds `.stream()`, so a stream
handler must yield the declared output type and each chunk is parsed through the
validator before its SSE frame is written. `.output()` used to be accepted and
silently discarded on a stream route — SSE was the one result path that skipped
`applyOutput`, whose contract is that every transport routes through it. A chunk
that violates the schema ends the stream with a redacted `event: error` frame.
* `defineListArgs(...).toQueryArgs()` now rejects an over-long
`in`/`notIn` array instead of truncating it, matching what the validated `.input()`
path does with the same value. Truncating `in` merely narrows; truncating `notIn`
DROPPED exclusions and returned rows the caller asked to exclude.

Also in `@lunora/server`:

- `document-history`'s `redact()` now walks `Map` and `Set`. Both round-trip
  through the wire codec and a `Map` holds NAMED keys, so a column holding
  `new Map([["refreshToken", tok]])` was retained verbatim against the module's
  "secret-shaped fields are dropped recursively" claim.
- `listForDocument`'s `limit` is clamped. It was the one preset read with no
  ceiling on `take()`, and it returns full un-RLS'd row snapshots.
- `defineActionCache`'s "What it does not do" now states that the cache is global:
  the key is `(name, args)` with no identity component, so a `compute` closure that
  reads `ctx.auth.userId` serves one caller's result to every other caller.

In `@lunora/runtime`:

- `serverQuery` and an `httpRoute`'s `ctx.run*` skipped `assertDispatchableEnvelope`,
  leaving the RLS-blind `__lunora_relation__:*` read reachable single-shard — and
  the shard applies no gate of its own, citing the worker's refusal as the reason.
  The refusal is now one shared guard applied on every dispatch surface, the
  scheduler/cron root included. `ctx.run*` also stamps `x-lunora-system: "1"`, so
  an unguarded dispatch there read raw rows as a trusted caller.
- The two admin RPCs the worker serves itself at `/_lunora/rpc` never evaluated
  `adminGate` (it is scoped to `/_lunora/admin/*` to stay off the data hot path), so
  an Access-only deployment got 403 on the Studio's auth-audit and
  notification-device reads. The grant is now recorded once the envelope has named
  one of them, leaving ordinary RPC traffic untouched.
- `resolveX402Charge` served every paid procedure FREE when `options.functions` was
  absent, under a docblock promising the paywall is fail-closed by construction. It
  warns once now, like the identical missing-registry condition for `replicaReads`.
- `health-routes` sorted by `localeCompare` under a comment claiming snapshot
  stability; `localeCompare` resolves against the runtime's locale and ICU version,
  which the repo says twice in writing. Now UTF-16 code unit.
- The two scheduler admin routes reading a bare `request.json()` read under the
  shared byte budget like every sibling.

New gate: `admin-route-table.test.ts` walks every `/_lunora/admin/*` path declared
in the source through a credential-less worker and asserts none of them answers.
Nothing previously enumerated the route table, so a newly added admin route that
forgets its gate was caught by no test. Verified by ungating one route and watching
it go red.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* chore(shard-engine): record adminBinding on the socket attachment snapshot

`SocketAttachment` gained `adminBinding` when the socket plane started
re-authorizing admin subscriptions, but the type lives in `shard-engine` while
the change landed in `@lunora/do`, so the per-package `api:check` that ran there
never saw this snapshot.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(advisor,platform-node): validate baseline check entries and unwind a failed compose

`parseAdvisorMap` guarded the `checks` container but not its entries, which left the same
defect one level in: `checksWorsened` keys a Map on `check.name` and compares
`check.occurrences` with `>`, so a `null` entry throws inside the CI gate the same way a
`checks: {}` did, and a non-numeric `occurrences` makes every comparison `false` — a corrupt
baseline then reads as "no regression". Both the procedure rows and the project bucket now
require each entry to carry a string `name` and a finite `occurrences`, the only two fields a
baseline's checks are ever read for; `level` and `weight` stay unchecked because nothing reads
them off a baseline.

`createNodePlatform` built the shard connection, the registry and the scheduler before queues,
object storage and global tables. Several of the later steps throw on bad input — a queue whose
dead-letter target nothing declares, a `globalTablesPath` that cannot be opened — and the throw
escaped before any platform object existed, so the sqlite handle (with its WAL/SHM sidecars),
the registry's live shards and the scheduler's armed timers leaked for the life of the process.
Construction now records each resource's own teardown thunk — they are three different shapes,
a bare `dispose()`, a `close()` method and a `dispose()` method — and unwinds them in reverse
on the way out, swallowing a teardown error so the construction error still reaches the caller.
* `close()` unwinds the same list, so it now runs in reverse construction order
(global store, scheduler, registry, shard) rather than the previous scheduler-shard-registry-
global-store order. Scheduler timers still come before the connection they would fire against.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* security(runtime)!: refuse to build an x402 paywall that cannot see its paid functions

`.x402({ price })` tags are read off the `functions` registry, so a worker configured with an
`x402Charge` gate and no registry paywalled nothing: `resolveX402Charge` returned `undefined` for
every path, and EVERY paid procedure dispatched free — no 402, no settlement, no receipt — under
a docblock promising the paywall is fail-closed by construction. The condition warned once per
worker and served the request, trading an authorization hole for a log line nobody reads.

Move the refusal to worker construction: `createWorker` now throws `MISCONFIGURED` when
`x402Charge` is supplied without `functions`, naming both ways to fix it. A misconfigured paywall
should fail at boot with an actionable message, not serve paid functions free at runtime. Per-RPC
refusal was the wrong lever — it would have taken a free app down over a paid-function config,
which is the objection the warn-instead choice was answering; construction-time refusal answers it
without leaving the gate inert.
* `createWorker({ x402Charge })` without `functions` now throws instead of building
a worker that serves paid procedures free. `defineApp()` always supplies the registry, so only a
hand-rolled `createWorker` can hit this; no example or template passes `x402Charge` today.

The identical missing-registry condition on `replicaReads` is left as a warning. It is a placement
optimization, not a gate: inert means every read is served by the shard owner, which is correct and
merely slower, so refusing to boot over it would trade availability for nothing.

Also enforce the studio orphan check's live-key cap during iteration, not only between pages.
`StorageListFunction` is a caller-supplied seam and the admin route returns its result unchanged,
so nothing enforces `objects.length <= limit`; the walk pushed every object of every page and
only then re-tested the cap. An over-sized cursorless page therefore produced a key list past the
bound while reporting `truncated: false` — a complete verdict over work it did not bound. Take
only what fits and mark the walk truncated when a page's keys were dropped.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(replica): key rows on the wire form and bound the /state body

Three defects around the content-derived row id and the event-log DO's unpaged read.

Derived row ids hashed a JSON encoding of the row AFTER the wire decoder had run, so every
value with no own enumerable key rendered as `{}`. A `Date`, a `URL`, a `Map`, a `Set`, an
`ArrayBuffer` and a literal `{}` therefore shared one digest and one mirror row — the upsert
that content-keying exists to enable was overwriting unrelated rows. `NaN`/`+-Infinity`
collapsed onto `null`, a typed array aliased the plain object with the same indices, and a
`bigint` did not hash at all: `JSON.stringify` threw, and in `applyDiffToDb` that throw is
inside the transaction, discarding every well-keyed row in the batch. Encode with
`stableWireKey` (`encodeWire` + `stableStringify`) instead, which is already what
`subscribeToMirror` keys its `known` map with, so the keyed and un-keyed paths now agree on
what "the same row content" means.
* derived ids change for any row holding a `bigint`/`Date`/`Map`/`Set`/`URL`/
bytes/non-finite number, and an `undefined` array element is now distinct from `null`. Pure-
JSON rows are unchanged. `canonicalizeForHash` is gone (it was exported for the bench and
tests only, never from `src/index.ts`).

`MaterializerRuntime.applyEntries` reported an entry as unknown whenever no reducer that RAN
handled it — but a materializer already past the entry's seq does not run. Replaying an entry
to catch up a lagging materializer, over events a snapshot-recovered sibling had applied, was
therefore classified unknown and `"fail"` aborted on an event that was in fact processed.
Unknown now means no materializer handled it, not that the subset still behind it declined.

`GET /state` checked only the entry COUNT, and parsed every payload before that check, so
exactly 1000 valid-but-large entries built the whole body inside a 128 MB isolate. Both bounds
are now decided on the raw rows before a single payload is parsed, `/since` shortens a page
that would exceed the same budget (reporting it through `truncated`/`cursor`), and `/append`
carries a matching per-event cap in the same units — so an event the log accepts is always
readable, and no read can pull more than the cap times the page size.
* `/append` now rejects an event whose serialized payload exceeds 32768
characters, and one with no `payload` at all (which previously reached the NOT NULL column and
surfaced as a 500).

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

### Bug Fixes

* close 4 audit rounds across the data path, request edge, socket plane and money path ([#590](https://github.com/anolilab/lunora/issues/590)) ([c2a8377](https://github.com/anolilab/lunora/commit/c2a8377e01c6b34926a3fe9810b3a404702ab479))

## @lunora/errors [1.0.0-alpha.30](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.29...@lunora/errors@1.0.0-alpha.30) (2026-09-03)

### ⚠ BREAKING CHANGES

* 34 public API changes across mail, storage, payment, replica,
studio, workflow, agent, codegen, cli and the shard runtime. The full list is in

### Bug Fixes

* audit rounds 7-11 ([#579](https://github.com/anolilab/lunora/issues/579)) ([224a42a](https://github.com/anolilab/lunora/commit/224a42a741f524e0110da55917c79fd08c90a885))

## @lunora/errors [1.0.0-alpha.29](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.28...@lunora/errors@1.0.0-alpha.29) (2026-09-02)

### ⚠ BREAKING CHANGES

* `lunora import` and `lunora backup restore` against a remote
URL now require `--yes`, as does `lunora seed --reset` off a TTY.
`lunora deploy --allow-schema-drift` no longer advances the schema baseline;
use `--update-schema-baseline` for that.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(protocol): close the wire-codec divergences the fixture never asserted

All eight non-JS ports accepted a map entry with MORE than two elements while
the reference rejects it, so `[["k","v","EXTRA"]]` threw in the JS client and the
Durable Object runtime and decoded to `Map{k→v}` everywhere else — two peers of
one deployment reading different values from identical bytes.

The cause is instructive: an earlier fix hardened the reference in both
directions and added only the too-short case to
`protocol/fixtures/wire-codec.json`. Every port was written against the fixture,
not against the reference, so the too-long half was never implemented. The
fixture is the contract, and it was incomplete.

So each divergence here is fixed fixture-first — add the entry, watch all eight
go red, then fix — which is both the repair and the permanent guard. Kotlin
turned out to have no map-entry check at all, and its rejection helper was
catching the resulting `ClassCastException` only by accident.

Also aligned: a typed-array payload whose byte length is not a multiple of its
element size is now rejected rather than handed back as raw bytes for the
consumer to misread; an unknown typed-array constructor name decodes to raw
bytes and drops the name, which is what the protocol README already specified
and only the reference did, and which matters because the name survived into
`stableWireKey` and therefore into subscription dedup; and duplicate map keys
collapse last-wins to match the reference. That last one was measured rather
than assumed — `Map.prototype.set` overwrites at the FIRST occurrence's position
and collapses under SameValueZero, so bigint keys merge while structurally equal
`Date` and bytes keys do not, and a second fixture case pins that half.

Python's decoder leaked `IndexError`, `TypeError` and `ValueError` out of a read
loop whose guard catches only `WireFormatError`, so one malformed frame killed
every subscription on the client — and on the built-in socket path it was
swallowed instead, leaving the query silently stale. Fixed at the source: the
decoder now raises only `WireFormatError`, and `_is_bigint_literal` no longer
uses Unicode-aware `str.isdigit()`, which accepted digits `int()` refuses. A
string `set`/`arr` payload decoded to a set of its characters — inventing data —
where the `map` branch in the same file already had the type guard its siblings
lacked; Ruby raised a `NoMethodError` its own assertion could not accept. Java
and Kotlin charged the WebSocket frame envelope against the value's depth
budget, so a value the reference legitimately encodes at the cap produced a
frame they refused.

Two reference behaviours are tightened rather than reproduced. A payload-less
`date` decoded `undefined` into an Invalid Date and re-encoded it as a NaN
timestamp, and a non-object `error` props slot ran `Object.keys` over a string
and produced `{0:"a",1:"b"}` where every port produced `{}`. Both are JS
accidents rather than contracts, both are shapes `encodeWire` never emits, and
every port already rejected them — so the reference now agrees with the ports
instead of eight languages reproducing the accident.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(sql-store): store a global bigint in an order-preserving key

`v.bigint()` on a `.global()` table was stored as plain decimal text, so every
range filter, `ORDER BY`, page cursor and `MAX` over it compared
lexicographically. `where: { cents: { gt: 9n } }` returned ZERO rows while 10n
and 100n sat in the table, and `max` answered 9 for a set whose maximum was 100.
`=` stayed exact under both encodings, which is why nothing ever surfaced
loudly and five audit rounds went past it.

The shard plane solved this and says so in its own comment: "Plain decimal text
(`"10"`) is exact for `=` but sorts `"9"` after `"10"`, so ranges and `ORDER BY`
would silently return the wrong rows instead." Same schema, `.shardBy()`
correct, `.global()` wrong. That encoder is now exported and imported rather
than restated — a second copy of an order-preserving encoding is the thing that
drifts, and a cross-plane parity test compares the two answers row for row.

A backfill ships with it, because read-tolerance alone would be a NEW silent
break: with the format changed, `eq: 10n` binds the key and stops matching a row
written as `"10"`. The rewrite is keyset-paged and in-place, self-terminating
(its probe matches nothing on a converted table), and the decoder still reads
plain decimal text so no row is garbage mid-conversion. Reductions over a padded
key are refused with a typed error naming the aggregate index that answers them,
where `sum` past 2^53 previously escaped as a raw driver `RangeError`.

MySQL `.global()` tables inherited `utf8mb4_0900_ai_ci`, folding distinct values
together: `count` for tenant "Acme" answered 3 where two rows were "Acme" and
one "acme", `.unique()` rejected `alice@` against `Alice@`, and `rankPage`
partitioned by tenant returned another tenant's row. Every character column now
declares `utf8mb4_0900_bin` — column-level because a column's own collation
beats the connection's on every `column = 'literal'` comparison, and the `0900`
variant because `utf8mb4_bin` is PAD SPACE and would still disagree with SQLite
and Postgres on trailing whitespace. Pre-existing tables keep their collation;
`CREATE TABLE IF NOT EXISTS` cannot reshape one, so that is an operator `ALTER`,
documented in the dialect.

Three more: adding a field to an existing global table provisioned nothing and
every later insert died on `table p has no column named slug` — an untyped
driver message that never mentioned `lunora migrate` — while two siblings in the
same package already ALTER their own tables; `patch`/`replace`/`delete` ran
their compare-and-swap through `all`, which had no `onBookmark`, so D1's session
bookmark never advanced and read-your-writes was lost for exactly the write path
it exists for; and the admin import iterated only declared columns, so a field
renamed since the snapshot was dropped and reported as a clean success, where
the shard twin refuses the identical row.
* `v.bigint()` columns on `.global()` tables are re-encoded once,
automatically and in place, on the next migration. Values past 39 digits are now
refused with a typed `BAD_REQUEST` rather than mis-sorted. Existing MySQL tables
need `ALTER TABLE <t> CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin`
to pick up the collation fix.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(agent): bound what a delegated run, a voice session and a retry can spend

An unauthenticated caller could start a run on another user's owned thread: both
owner guards read `owner !== undefined`, so a named stranger was refused and the
identity-less caller was not. That admits second-order prompt injection — the
injected row persists and is read into the model context on the victim's NEXT
turn, with the victim's tools — plus victim-billed inference and, under
`onConcurrentRun: "replace"`, termination of their in-flight run. The docblock
asserted the opposite ("the owner is immutable"), and the test that covered it
blessed the gap in its comment. The match is exact in both directions now: no
owner is an identity that owns nothing, not a wildcard.

`agent.asTool` had no depth bound. Each child gets a distinct thread key, so the
per-thread run-queue cap never applied across a delegation chain, and a
timed-out parent did not terminate its child — it reported "did not finish"
while the subtree kept growing and billing. Depth rides the run input; the
refusal is returned as the tool's answer rather than thrown, so the parent's
model answers with what it has instead of failing and retrying its durable step.

A voice session had no bound of any kind — no turn cap, no text-frame cap, and
an audio overflow that reset its own counter, so the utterance limit bounded
peak memory rather than throughput and never closed the socket. Voice turns also
ignored the agent's `compaction` config while text turns honoured it, on a
thread the two share, and the greeting was re-synthesised on every reconnect.
Turns, text length and audio are capped; wall-clock is not, deliberately — a
hibernating socket is not billed for time, and every paid action now is.

The scheduler's `recordRetry` wrote the time index while skipping every guard
`handleSchedule` enforces on the same value, two hundred lines below a comment
explaining that anything past 15 digits breaks the index's lexical ordering and
anything at 1e21 "would corrupt the index outright". A raised `maxAttempts`
walked the backoff ladder past both: the job sorted above every alarm bound and
was never dispatched again, then `parseInt` on the exponential form armed the
alarm at epoch millisecond 8 — permanently in the past, so the object re-woke
forever. Over-cap retries dead-letter now rather than firing at the cap, which
would park the job in year 33658 with no `/dead` row and nothing to act on.

A leaked workpool slot had no reset path in any shipped surface: `/status`
diagnosed the wedge perfectly and offered no way out. An admin release route
proxies the DO's existing `/complete`; a lease was the wrong shape, since it
would steal the slot of a job that is legitimately running long.

Also: `/list` and `/dead` are cursored and their clients walk every page, so a
dedupe check past 100 pending jobs stops silently scheduling duplicates and the
dead-letter panel stops hiding the backlog it exists to show; a cron trigger
that matches no registered key warns instead of reporting success; and a queue
message is only recorded as dead-lettered when a dead-letter queue exists.

One bad subscription used to abort an entire client reconnect — nothing
resubscribed, offline mutations never flushed, streams never resumed — while the
status still read `connected`. Args are encoded once at subscribe time, the way
the shape path already did it, and a decode failure reaches the subscription's
`onError` instead of escaping the socket listener. Subscribers are no longer
deduped by callback identity, so two consumers sharing one function reference
get two registrations rather than the first unsubscribe silently killing the
second.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(auth): key the rate limiter on a header the client cannot write

better-auth reads only `x-forwarded-for`, which Cloudflare does not set and any
client can send, and nothing in the repo configured otherwise. Every request
whose XFF was not exactly one bare IP collapsed onto a single shared bucket, so
three clients behind any proxy chain exhausted it and a fourth was denied
sign-in on its first attempt — at 3 requests per 10 seconds, app-wide. The same
package already refuses that header elsewhere as "attacker-chosen" and reads
`cf-connecting-ip` instead; the limiter now expresses that same policy through
better-auth's own configuration rather than a second one beside it.

Reading a header the client cannot write closes both directions of the hazard,
which matters because it was not possible to verify whether the edge appends to
a client-supplied XFF (shared-bucket denial of service) or replaces it (limiter
bypass). When no trustworthy IP resolves at all, a catch-all rule applies a
coarse global flood cap instead — a shared bucket cannot be sized for one
client, and dropping the limit discards the protection entirely.

A `javascript:` OAuth `redirectURI` reached `location.assign` in the auth app's
origin. The surrounding docblock argues correctly that the value is
authorization-server-vetted against registered redirect URIs — a claim about
HOST trust that says nothing about scheme.

A storage-rule table and a shape both gained a registration-time refusal rather
than a silent wrong answer. A `defineShape` over a `.memory()` table seeded once
and then never updated: the poke path replicates from the changelog and a memory
table is deliberately never appended to it, so the diff could not move. Making
memory tables pokeable is not implementable correctly — without the log nothing
records which keys LEFT, so a presence row for a departed user would survive on
the client forever — and the same root cause let the resume path vouch for a
table it has no record of, so a reconnecting client kept its pre-disconnect
state indefinitely. Both refuse now, and the docs page that promised live
queries "work exactly as they do on a durable one" says what is true.

A hard delete followed by a re-insert of the same id in one poke window emitted
no delta, because the changelog reports only the latest op per id and the
diff's never-replicated exemption assumed a sole op.

The remaining half is coverage for controls that had none. Deleting the RLS
filter from the legacy reader, or the masking from `.filter()`/`.first()`, left
the entire server suite green; so did removing the bulk-insert methods from the
writer guard's gated list. Those gaps are closed with tests proven RED by
mutation, and the gated-method list is now a `Record` over the writer interface,
so a new table-first method fails to compile until it is classified. The DO
admin read dispatch table was reachable but never driven by a test, leaving its
prototype-pollution guard with a permanently-dead branch. And the playground's
tests, excluded from CI as a hang, were a 15-second cold codegen against a
10-second local timeout — they run now.
* a `defineShape` over a `.memory()` table is refused at
subscribe with `SHAPE_MEMORY_TABLE`, and a read of a memory table marks its
subscription un-resumable. Both were previously silent wrong answers.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(cli): keep the provisioned config in scope for the artifacts built from it

`lunora build --emit-bindings` handed an IaC deployer a manifest describing the
UN-provisioned config — the exact failure the function's own docblock says it
exists to prevent ("reading it earlier would describe the requirements the
project happened to have written down, not the ones the bundle actually has").
The dry-run rollback added last round restored the file before the artifact
steps ran, so a project with a declared nightly cron emitted `"crons": []` for
Terraform and the deployed worker never fired it. Two fixes in one branch
cancelled out. The rollback now belongs to whoever produces the last artifact,
so the manifest and the wrangler bundle are both built inside the provisioned
window.

`lunora add --from <dir>` skipped the untrusted-source confirmation that
`--source` triggers, and the same predicate was duplicated one file over, so
fixing only the reported site would still have written a files-only item
silently. One shared check covers both.

Registry output stripped C0/C1 controls but not the Unicode bidirectional
overrides that are the actual terminal-spoofing vector, and `JSON.stringify`
carried them through binding and env-var values regardless. There were also two
subtly different strippers in one directory, one citing the other; there is one
now, at the render boundary — deliberately not at parse time, because that
layer's output is WRITTEN to the user's manifests and it validates by rejection
rather than silent mutation.

Also: an export whose atomic rename failed left the complete plaintext dump in
its staging file; the `d1-to-hyperdrive` self-migration guard compared raw URLs,
so a trailing slash walked past it while both legs resolved to one worker; and
`lunora verify --format json` reported only the first platform diagnostic from
the documented CI gate.

A signed image URL decoded to a transform the signer never authorised: values
were not escaped, so a user-influenced `background` spliced new keys under a
valid signature. The sibling builder in the same directory already guarded this.
Escaping the separators fixes it without rejecting the legitimate overlay URLs
that guard would have refused.

Every live studio panel stopped streaming after an admin-token change: the
subscription effect omitted `client` from its deps under a comment claiming it
was provider-stable, while a docblock in the same file said the opposite. And
`vite build` continued after codegen threw, bundling the previous run's
generated output — the plugin failed the build on the softer signal (an ERROR
advisory) while the hard one was log-only.

Also in the studio: "Delete N matching" could send a predicate-free request
during the search debounce, because the button read the raw search box while the
request sent the debounced one — and the server accepted it as a full-table
delete, indistinguishable from `clearTable`. Both halves are closed. The
operation tape now names what a truncate or a restore actually targeted, the
"Apply index" button says Copy because that is what it does, and the flags
documented as making the studio "read-only" now say they hide controls, which is
all they ever did.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* ci: auto-review pull requests stacked on the audit branch

CodeRabbit only auto-reviews a pull request whose base branch is listed in
`reviews.auto_review.base_branches`; every other base gets a "Review skipped"
notice and a manual `@coderabbitai review` runs against an empty file set. The
audit fixes ship as one pull request per subsystem stacked on
`fix/audit-round-5` so each is a bounded, reviewable diff, which means that
branch has to be on the list.

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix: close the review findings on rounds 5-6

Sixteen review threads plus the two the description left open, each with a
regression test verified RED against the unfixed code.

The two open ones:

`.meta()` cleared the unbounded-string lint and enforces nothing. The
predicate matched source TEXT, so `.meta({ schema: { maxLength: 200 } })`
cleared it — and so did the bare substrings `length`/`max` anywhere in the
initializer: a comment, a nested field NAME, a default string. Detection is
now an AST walk over the validator chain, and the 132 call sites across
examples, templates and the registry that believed they were bounded now use
`.max(n)`, which emits the same JSON Schema fragment AND enforces it.
`v.string().max(<literal>)` is modelled in the AOT args compiler rather than
declining the node, so adding the bound the advisor asks for does not cost
the function its fast path; a repeated bound keeps the tighter one.

`describeObject` skipped the truncation every sibling branch applies. A JSON
body carrying its own `constructor` property is a plain object whose OWN
`constructor.name` is whatever was sent, so a client sized the validation
error it got back, and that lands in logs.

Also fixed:

- The staged export wrote at 0666-before-umask and was world-readable for the
  length of the dump.
- The registry display sanitiser passed LF through, so a manifest value could
  forge its own CLI output lines.
- The custom-source confirmation named `--source` when the resolver reads
  `--from`, asking the operator to confirm a place nothing read from.
- A voice control frame was JSON-parsed in full before its size was checked,
  so a 32MiB message was parsed once per frame on the DO's single thread.
- `cf-connecting-ip` was trusted off Cloudflare, where nothing sets it:
  rotate the header, get a fresh rate-limit bucket. Gated on the runtime;
  declared proxies still get `x-forwarded-for`.
- Import validation used `key in shape`, so a snapshot key named
  `constructor` read as declared and reached the writer unvalidated.
- A dead-letter park that got its row durable and then failed to clear the
  pending rows had its time-index claim restored, re-dispatching a job the
  dead-letter says is finished.
- A shape joining a `.memory()` relation target froze the same way a
  memory-backed shape table does; the walk now rejects both.
- A `staged: true` search index over an empty table refused every query
  forever, because nothing ever wrote its progress row.
- The bigint re-encoding pass scanned the whole table on every ctx-db — per
  request on a Hyperdrive binding — because completion was never recorded,
  and its length-only predicate skipped every negative 39-digit value,
  leaving one stored as decimal text that `eq` no longer matches.
- Studio's advisory-index metadata accepted `[null]`/`[42]` as fields, and
  its operation tape threw on a null import row before the RPC could
  validate it.
- Two docblocks in `value-codec.ts` described symbols that had moved out, so
  IDE hover attributed them to `sqliteEncode`.
- The `__agg_` companion is a DOUBLE, so it is exact per contribution, not
  per total; the aggregate refusal said otherwise.
- The CodeQL suppression named `js/unsafe-code-construction`; the alert is
  `js/bad-code-sanitization`.

`__lunora_*` tables are excluded from the studio table browser, and a
pre-existing `lint:types` failure in `@lunora/client`'s test is fixed.
* a `v.string().meta({ schema: { maxLength: n } })` never
bounded anything at runtime and now reads as unbounded to the
`unbounded_string_arg` lint. Replace it with `.max(n)`, which emits the same
schema fragment and enforces the length.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_019dhrsvdiJJuDAMjmiKVrae

* test(client): type the dead-jobs fetch mock's request input

`fetch`'s input is `string | URL | Request`; the mock narrowed only the `URL`
case and called `.includes` on the rest, which fails `tsc` on the `Request`
member. Only a URL string can be substring-matched for the cursor.

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* ci: list every audit chain branch as a CodeRabbit base

Each audit-round group PR is based on the previous group's branch so the
reviewer sees one bounded diff; CodeRabbit auto-reviews only the bases on
this list.

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* ci: run the lint, test and scan workflows for PRs based on fix branches

The audit fixes ship as a chain of pull requests, each based on the previous
`fix/*` branch so a reviewer sees one bounded diff. The lint, test, CodeQL and
dependency-review workflows only triggered for pull requests targeting the
release branches, so every PR in the chain was green with nothing but the
metadata checks. A `fix/**` base pattern runs the real gates for them.

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* ci: run an app's codegen before its tests

The vis `test` and `test:coverage` targets depended only on upstream builds,
while the lint targets also depend on the app's own `codegen`. The playground's
`lunora/_generated` is gitignored, so a fresh CI checkout had none of it and
its tests failed on a missing module while passing locally, where the directory
already existed.

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* ci: match any audit-chain branch as a CodeRabbit base

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

### Bug Fixes

* rounds 5-6 — session expiry, global bigint ordering, MySQL collation, agent bounds, CLI safety, SDK parity ([#544](https://github.com/anolilab/lunora/issues/544)) ([811de77](https://github.com/anolilab/lunora/commit/811de77004306ce4556a63b045628a9de2244202)), closes [#545](https://github.com/anolilab/lunora/issues/545)

## @lunora/errors [1.0.0-alpha.28](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.27...@lunora/errors@1.0.0-alpha.28) (2026-09-01)

### ⚠ BREAKING CHANGES

* `AuthLike.roles`, `TestIdentity.roles` and
`ShapeReadWhereRequest.roles` are removed. Roles come from the identity's
`roles` claim.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(codegen): compare validator interiors in the schema drift gate

`FieldSnapshot` recorded only `kind` and `optional`, so the drift gate was
blind inside a validator. Repointing a foreign key from `v.id("users")` to
`v.id("orgs")`, swapping a union member, changing an array's element type,
adding `.unique()` or removing `.nullable()` all produced a byte-identical
snapshot: zero drift, same hash, and a deploy that proceeded onto data the
new schema rejects.

The snapshot now records `ref`, `literal`, `of`, `key`, `fields`, `members`,
`unique`, `nullable` and `refined`, and the classifier walks them recursively.
Changes are graded rather than blanket-breaking: `changedFieldShape` and
`addedFieldConstraint` are breaking and want a backfill, while widening a
type or relaxing a constraint is safe.

Union members are ordered canonically, so `v.union(a, b)` and `v.union(b, a)`
stay the same snapshot. Top-level `fields`, `indexes` and `relations` keys are
sorted too: declaration order was load-bearing on a hashed, ledger-recorded
file, so moving a field up a line reported drift and burned a schema history
slot for an edit that changed nothing.

Deepening the snapshot changes every existing schema's hash. Each shard
appends one history row on its next cold start, whose diff against its
predecessor is empty. `SCHEMA_SNAPSHOT_VERSION` is deliberately NOT bumped —
every new field is optional, so old baselines still parse, where a bump would
hard-reject every stored snapshot with no upgrade path. To stop an upgrade
drift-storm, each new dimension is only compared when the BASELINE recorded
it, so a pre-deepening baseline reports exactly the drift it did before and
one successful deploy re-blesses it.

The studio's schema-diff view had the same shallow comparison and rendered all
of the above as unchanged while the gate blocked them. It now routes each
field through the shared differ rather than holding a second opinion, and
renders column types via `describeShape`, so a repointed key no longer shows
`id` on both sides of a row flagged as changed. Its `CHANGE_SHAPE` map was
also missing the new change types — already a `tsc` failure, and at runtime a
throw that blanked the entire change list, so a migration containing one of
these showed the operator nothing at all.

`emit.ts` and the golden fixtures move together here: the emitted `resolveShape`
drops the `roles` field that the RLS change removed, and the fixtures capture
both that and the deeper snapshot, so splitting them would leave a commit whose
fixture tests fail.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* perf(shard-engine): index the default sort and bound keyset seeks

Every declared index was created over its fields alone, and no index existed
for the default `_creationTime` order at all. So the common reads sorted their
whole match set into a temp B-tree to return one page: an unfiltered page cost
a full table sort (3593.8us -> 15.9us with a `(_creationTime, id)` index, 226x
at 50k rows), and a filtered-and-ordered read over a declared index cost the
same over every row sharing the key. Declared indexes now carry
`(<fields>, _creationTime, id)`; unique indexes deliberately do not, since the
sort keys would change what the constraint constrains.

The ORDER BY omitted `_creationTime` between the declared fields and the `id`
tiebreak, which skips the index's middle column and defeats the index that now
exists. Fixed in `normalizeOrderKeys` rather than in the two ORDER BY builders,
because that is the single place both builders AND `buildSeek` read their key
list from — fixing only the builders would give the seek a different total
order than the sort it pages, which skips or repeats rows across a page
boundary.

SQLite will not drop an equality-pinned EXPRESSION from an ORDER BY, so an
index-aligned sort still built a temp B-tree even though the index is built in
exactly that order. Reads now drop the leading run of index fields their range
pins with `.eq()` — only the leading run, since a two-field index with one
field pinned still has to order by the second (32622.9us -> 57.4us, 568x).

The keyset seek's lexicographic OR gave the planner no range on any single
column, so it walked the index testing every row. A redundant leading-column
bound, ANDed on, hands the range back and the walk becomes a seek. It is gated
on a non-nullable leading key with a non-null pivot — exactly when the seek
emits a bare comparator — because the `OR col IS NULL` arm turns the conjunct
into a second disjunction and the planner drops the range again. Row-value
comparison is no help: SQLite does not apply its range optimisation to an
expression index, and every shard index is on `json_extract(...)`.

`buildSeek` is now nested rather than flattened. The flat expansion repeats the
prefix equalities in every disjunct and binds `k(k+1)/2` parameters; a bounded
page ANDs two seeks, so ten columns bound 110 against Workerd's per-statement
cap of 100 and the statement failed to prepare. Factoring the shared prefix out
is the same predicate at `2k-1`: 40 instead of 112. The `where` compiler's list
budget also now subtracts what the rest of the tree already spent, instead of
assuming a list is the only thing binding parameters.

`with: { rel: { limit: n } }` bounded the result but not the fetch: a page of
100 parents asking for 5 children each read every child of all 100 and threw
the rest away. A capped relation now fans out one bounded read per parent
(50,000 rows -> 600). That costs one read per parent, and on a D1-backed
fetcher each is a Workers subrequest against a hard per-request cap, so past 32
parents it falls back to the single batched read and slices. Both branches
return the same rows.

sql-store gets the sort keys too, except on MySQL: `id` is `VARCHAR(768)` there,
which is 3072 bytes — InnoDB's entire index key limit — so appending it to any
other column fails `CREATE INDEX` and takes the migration down. A prefix would
create but buy nothing, since MySQL cannot satisfy an ORDER BY from a prefixed
column. An existing SQLite database is re-provisioned when an index's shape
changes, since `CREATE INDEX IF NOT EXISTS` would otherwise no-op and leave the
fix inert on every deployment that already ran.
* the pagination cursor prefix moves from `~2` to `~3` and
in-flight cursors are rejected with a 400. Dropping `.eq()`-pinned fields
changes a `.withIndex(q => q.eq(f, v)).paginate()` cursor from `[v, id]` to
`[creationTime, id]` — the same length, so the seek's arity check cannot catch
it and the old payload would page against a `_creationTime` pivot holding a
channel id, silently and shaped like a correct page.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(shard-engine): stop search answering from a half-built index

Two ways a search index served a confident, correctly-shaped, wrong answer.

An analyzer-profile change made `backfillSearchIndexPage` DELETE the whole FTS
companion before re-walking it, so the index was EMPTY for the entire duration
of the rebuild and every search over that table returned nothing. The re-walk
is DELETE-then-INSERT per row, so it converges in place instead: stale analysis
on a shrinking suffix beats no rows at all.

The sibling case is a NEWLY declared index over a table that already holds
rows. It covers a growing prefix (`id ASC`) while its backfill walks, and the
read queried the companion regardless — so a matching document past the cursor
was simply missing from a result set that looked complete. Reads now consult
`isSearchIndexComplete` and refuse.

Refusing rather than falling back to the LIKE scan is deliberate. That path has
no relevance index: it takes the newest `MAX_SEARCH_SCAN` candidate rows and
scores those, dropping older matches with no signal, and its own comment
justifies the approximation on the grounds that it never runs in a Durable
Object. The two partial answers are complementary — the backfill covers the
oldest prefix, the scan window the newest 1024 — so falling back would swap one
silent wrong answer for another on exactly the large tables the backfill is
paged for.

The refusal carries a new `SEARCH_INDEX_BUILDING` code rather than
`SERVICE_UNAVAILABLE`, whose catalog entry documents it as an upstream
dependency failing to respond. Nothing is down: one index on one table is
warming, and the backfill advances on every read, so a caller that retries
makes progress where a generic outage code invites it to back off.

One `__lunora_search_state` primary-key read per search call, placed after the
backfill page so it observes the progress that read just made, and never asked
per row or per hit. A table small enough to index in one page is complete from
its first migration and never reaches the branch.

Three existing tests asserted the partial behaviour, all on a `staged` index.
`staged` is an opt-in to ENTER the partial state; it does not make a partial
answer correct, and a staged index stopped mid-`maxPages` is the identical hole.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(shard-engine): keep data migrations and export round-trips truthful

A mid-batch failure re-applied the transform. The runner persisted the
page-start cursor, so a resume re-walked every row of the failed batch and ran
a non-idempotent transform (the `version + 1` shape) again over rows it had
already rewritten. The cursor now advances per row, and the counters increment
only once a row is fully handled, so the persisted state names the last
completed row rather than the last page.

The rewrite also lost concurrent writes. It ran off the page document, read up
to a whole batch of `await`s earlier, while `replace` compare-and-swaps only on
the snapshot it reads inside its own call — so a user mutation landing in that
gap was overwritten with the pre-mutation value, with no conflict and no error.
Each row is now re-read between the transform and the write, and the transform
re-applied against the fresh row up to three attempts before giving up. Failing
immediately would let one hot row abort a shard's run; skipping would leave
rows silently unmigrated.

A paused run could also never resume across the cursor prefix bump. The runner
mints its own cursor from a fixed key list that did not change, so the stored
payload is still valid and only its prefix is stale — but there is no reset
path, so every retry decoded the same dead cursor and failed again, with the
only escape being a full run in the opposite direction. The stale prefix is
restamped on the resume read alone, justified there by that key list being a
constant; the decoder itself stays strict, since a same-length page cursor is
exactly what it cannot afford to accept.

Export/import did not round-trip. `_commitSeq` rode into the import and was
rejected as an unexpected field; it is a per-shard counter, so replaying one
shard's numbering would break the monotonicity readers page on, and it is now
stripped so `insert` re-allocates it. An unset optional column also came back
as `null` instead of absent, contradicting its own declared type — fixed where
the row is decoded rather than at the import site, so every reader agrees, with
the import additionally normalising `null` so snapshots taken before this
restore.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(do): tear down socket state on error and bound what grows per shard

A Durable Object dispatches exactly ONE termination event per socket. On a
terminating exception it dispatches an error event, not a close one — so a
protocol error, an event timeout, or a `webSocketMessage` handler that threw
got `webSocketError` and never got `webSocketClose`. That handler rethrew and
tore nothing down, so the socket's shape-poke cursor row survived at its last
value and pinned op-log retention for the whole shard, permanently. It now
delegates to the close path with the 1006 shape the runtime synthesizes for
the disconnect half of the same branch, and logs rather than throws.

Relayed shape registrations were never released. A relay only detaches when it
loses its LAST socket, so every retired connection on a busy relay left a row
behind that kept the retention floor pinned at its cursor. Unsubscribing and
closing now release per socket, which covers the common case the detach never
reached. Cohort rows are deliberately untouched: they are keyed per shape, not
per socket, so no single connection may retire one.

`functionStats` grew without limit — one entry per distinct function path, on a
map that never evicted, so a shard accumulated them for its whole lifetime.
New paths are refused past a cap rather than evicting incumbents, matching the
argument the durable side already makes; the doc comment claiming a bound is
now true. The dedup GC's throttle stamp was written after the sweep it guards,
so a sweep that threw re-ran on every subsequent mutation instead of backing
off. Durable-stream runs now sweep expired state in a `finally`, so every
branch sweeps after its own work — sweeping first eats the transcript an
expired-but-replayable resume is about to read.

Sixteen unguarded `ws.send` calls under `webSocketMessage` threw on a socket
that had gone away mid-handler, and a throw there is fatal to the channel; they
now go through the guarded send. The stream loop's own sends are left alone,
since their throw is the loop-abort signal the enclosing catch consumes.

A queue message dropped for exceeding its retries vanished silently unless a
capture hook was configured, which is not the production shape; it is now
always logged with its id, queue and error. `restampIdentity` reported a
failure under the wrong operation and could lose the record entirely — it now
reports the operation that actually failed and re-appends under the original
stamp, making the docblock's claim true rather than aspirational.

The log and span ring buffers dropped entries with no signal, so a shard under
load showed a plausible-looking window with no indication anything was missing;
both now count drops and surface it on the admin reads. The OTLP batcher's
drop-oldest loop was audited for the same defect and is unreachable — it drains
at exactly its cap and reassigns synchronously before its first await — so it
keeps a comment saying it is a backstop and a test pinning that nothing is
dropped, rather than a counter that can only ever read zero.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* ci: cover shared/ in the generated-files filter

The `generated-files` job only runs when `files-changed` reports a match, and
the filter listed `packages/codegen/**` but nothing under `shared/`. Those files
are not a package — they are inlined into each consumer's bundle — so a change
confined to `shared/schema-snapshot.ts` reaches the `LUNORA_SCHEMA_SNAPSHOT`
literal in all 13 examples' generated output while the job is skipped and its
required check stays green. That is the same failure mode the filter's own
comment already describes one level up.

Also ignore `.netlify` for Prettier: it is a gitignored build output, so it only
exists in a checkout where the docs have been built, and then `lint:prettier`
fails on a bundle nobody wrote.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* chore(codegen): regenerate example generated files

Deepening `FieldSnapshot` changes every schema's hash, so all 13 committed
`lunora/_generated/shard.ts` trees carry a stale `LUNORA_SCHEMA_SNAPSHOT`.
One line each, from `pnpm run lint:generated`.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(server): restore middleware-contributed roles and read the singular claim

Deriving `auth.roles` from the identity claim alone silently disabled
`@lunora/cloudflare-access`. The Access envelope carries `groups`, never
`roles`, and `accessRoles()` exists precisely to map verified groups onto role
labels by setting `ctx.auth.roles` — which the claim-only path ignored. There
was no compile-time signal either, because that middleware declares its own
context type. A role-gated ALLOW branch stopped firing and Access users lost
rows they should see; a role-gated DENY branch stopped firing and rows LEAKED,
which is the defect the roles work set out to fix.

`AuthLike.roles` is back and the effective list is the union of the two
sources. What stays removed is the same field on the TEST harness: a middleware
setting `ctx.auth.roles` is a real request-path producer, while a test setting
it directly is a world with no producer at all, and that difference is the
whole point.

The claim reader also missed the shape the framework's own stack produces.
`@lunora/auth` mirrors better-auth's `admin()` plugin, which stores a multi-role
value comma-joined in a SINGULAR `role` column, so an app forwarding its user
record verbatim had a `role` claim and no `roles` claim. Both names are read
now. The emitted `resolveIdentity` returned `{ userId }` and nothing else, so
`.auth()` plus `rls(policies, { roles })` resolved to an empty list for every
app and all 13 examples while the docs said otherwise; it forwards `role` too.

The shape-read path is documented rather than changed. It has no middleware to
union with by construction, so an app deriving roles in middleware has them on
queries and not on live shapes. Closing that means moving the mapping onto the
identity, not adding a field the shape request has no producer for — and the
comment there claimed "same single source as the request path", which the union
makes false.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(server): guard every table's facade, not only the masked and policy ones

The mask where-scope guard and the RLS relation filter were both installed on
the wrapped writer, but each middleware re-bound only the tables it had a
policy for. The idiomatic per-table form therefore skipped both.

For masking: `mask({ users: { ssn } })` with a read on the UNMASKED `posts`
left `ctx.db.posts` on its raw binding, so `ctx.db.posts.findMany({ with: {
author: { where: { ssn } } } })` was served — the value oracle the guard was
written to close — and `relationMask` was absent too, so the masked column came
back in the clear. Every one of the guard's own tests used the flat
`ctx.db.findMany("posts", …)` form, which was guarded, so none of them could see
it.

For RLS the same narrow loop leaks rows rather than values: every wrapped read
threads `relationBaseWhere`, which is what applies a policy to `with`-hydrated
children, so `ctx.db.<nonPolicyTable>.findMany({ with: { <policyTable>: true }
})` reached the unwrapped writer with no relation filter and returned child
rows the policy exists to hide.

Both loops justified the exemption on the grounds that a `.global()` table's
facade entry is bound to the D1 writer and re-binding it would query the wrong
backend. That premise is false: codegen binds every table's entry through the
one shard ctx-db, `.global()` included, and says why — `createShardCtxDb` routes
global ops to D1 internally and stamps the subscription hooks, so binding a
global facade straight to `globalDb` would skip both. The exemption bought
nothing and cost a guard.

The two tests that pinned the old binding behaviour are rewritten, not deleted,
with the reason the previous expectation was wrong.

Also collapses the read guard, which was copy-pasted at three call sites, into
one helper — and states there why `count`/`aggregate`/`groupBy` deliberately get
less (none accepts an `orderBy` or a `with`, so there is no sort oracle and no
hop to walk), so the narrower scalar guard reads as a choice rather than an
omission.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* refactor: give the shared invariants one home each

Four places had grown a local copy of something that already had a canonical
owner, and the copies were not equivalent in consequence.

The relation-operator name set had four encodings, the newest of them inside a
security guard. That guard uses it to decide whether to DESCEND into a `where`
node, so an operator it does not know is a node it walks straight past — which
reopens the value oracle it exists to close, silently, on the new operator only,
with every existing test still green. The names now live in
`shared/relation-operators.ts`, which both `@lunora/server` guards and the
engine read; the engine's per-operator metadata is keyed by that union, so a
sixth name added on one side fails to compile rather than diverging.

The relay proxy key was built by hand at three sites — the write and two
reclamation paths, in two modules — with nothing enforcing that they agree. A
registration that is never reclaimed is exactly what pins op-log retention
forever, so a changed separator would reintroduce the leak the release path was
added to fix. One `relayProxyKey` now, beside the `shapeRoutingKey` whose
docblock already makes this argument.

`shapeForm` enumerated the interior keys it compares, so a dimension added to
`FieldSnapshot` and to the builder but forgotten there would be recorded and
never compared — a byte-identical diff over a changed shape, the exact bug the
snapshot deepening exists to catch, reintroduced one key at a time. It now
destructures the flags and compares the rest, which fails safe: a new interior
key is compared automatically, and a new flag over-reports until it is named.

The studio synthesised a one-field snapshot and ran the whole schema differ over
it, per field, to answer a boolean. `diffExistingField` is exported instead.

Also documents the invariant the relay release actually depends on — `subId`
unique per connection — rather than versioning the registration: clients mint
these monotonically and the key is scoped by connection, so a reused id is a
protocol violation whose blast radius is the offending client's own
subscription, and an incarnation field would have to reach every SDK's wire
format to buy a conforming client nothing.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(shard-engine): make the fan-out budget a total, not a per-level cap

The capped-relation fan-out was bounded at 32 parents per level, with a comment
claiming that also contained the nesting — that a level-2 fan-out would see
`MAX_FANOUT_READS * cap` parents and so fall back to one batched read.

It does not. Each level-1 read resolves its own nested `with` inside its own
`fetcher` call, seeing only its own `cap` parents, comfortably under any
per-level threshold. So the levels multiply instead of falling back:
`with: { a: { limit: 5, with: { b: { limit: 5 } } } }` over 32 parents costs
32 + 160 reads, and a third level another 800 — against a Workers subrequest cap
of 1000 paid and 50 free, where exceeding it is a hard request failure rather
than a slow page. A per-level bound is exactly the shape that looks safe and
multiplies anyway.

The allowance is now carried in a `FanOutBudget` shared by every level of one
read, threaded the way `relationBaseWhere` already is and for the same stated
reason. Measured with the old bound in place, the two-level case above spends 60
reads where the budget holds it to 32.

`buildOrderClause` also stopped restating the tiebreak rule and reads it from
`normalizeOrderKeys` instead. That was the one place the "single source" claim
was untrue, and the two had already drifted: the hand-rolled version took the
tiebreak direction from the stage while `normalizeOrderKeys` derives it from
`tiebreakDirectionFor`, which agree only because a staged read happens to have a
uniform direction.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(shard-engine): serve a rebuilding search index instead of refusing it

The search refusal conflated two states that deserve opposite answers, and in
doing so cancelled out the fix it shipped alongside.

Not wiping the companion on an analyzer-profile change was justified as "stale
analysis on a shrinking suffix beats no rows at all" — but completeness was
`planSearchBackfillPass(...).finished`, which is false for the WHOLE rebuild, so
the preserved rows were unreadable and every search 503'd until the re-walk
finished. On a large table that is thousands of reads' worth of refusals, and an
`ANALYZER_VERSION` bump became a fleet-wide search outage.

A NEW index covers a growing prefix, so a search over it returns a confidently
wrong subset and refusing is right. A REBUILDING index holds every row, just
some under the old analysis, and serving it is strictly better than a 503.

The two are only distinguishable at the instant of the profile flip: from the
rebuild's second page the state row is byte-identical to a new index mid-walk,
and keeping `done` set would make the plan report finished and stop the re-walk
half-analysed. So coverage is latched in the row that already exists — a
`covered` column written as `MAX(existing, done)`, seeded once from the rows
already completed, which is the upgrade path for indexes built before this
change. `planSearchBackfillPass` is untouched: sql-store DOES wipe on a profile
change, so an encoding that made a rebuild resumable cross-engine would make it
re-walk forever or serve an emptied index.

`staged` also refused forever on a table that had no rows to walk — the write
path had covered it from row one, so the operator backfill it directed you to
had nothing to do. Staged now skips only when there is something to skip.

The docs said a staged index makes a table "searchable progressively" and "only
finds documents written after the deploy". Both were false; they now state the
real contract and how an operator makes the index usable.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(client): stop a throwing handler, a raw error and a close from losing state

Four separate ways a failure path made things worse than the failure.

`reportPersistenceError` called the app-supplied handler unguarded, and every
one of its call sites is either a `.catch()` on a floating promise or a
compensating cleanup whose remaining steps get skipped. In `rewriteStamp` that
costs data outright: the remove has already succeeded, so a handler that throws
skips the re-append and a reload before the next flush loses the mutation — the
exact window that function was added to close. Guarded at the definition, since
all eight callers share the exposure, falling through to the same warning so the
failure it was reporting stays visible.

The queue's drop log wrote the raw handler error to the Workers log. The reach
is narrower than it looks — the error is always branded — but `toDispatchError`
turns a non-envelope 4xx into an `INTERNAL` carrying the upstream's raw response
text, which is how a token in an upstream body reaches stdout. Routed through
the same redaction every other error-to-output path uses. Its wording was also
checked against the code rather than against the commit that described it: only
a deterministic 4xx reaches that line, retry exhaustion never does, so the
message now says so instead of sending an operator to a dead-letter queue the
message never entered.

`webSocketClose` rethrew a failed relay post. That post is documented
fire-and-forget, recoverable by the coarser detach and full-drain reclamation,
while a rejection out of a Durable Object close handler breaks the actor and
takes every other live socket on the shard with it — and there is nobody to hand
it to, since the socket is already gone and nothing retries a close. Both relay
posts log and swallow now, matching the `webSocketMessage` sibling and the
branch that already downgraded a relay failure to a log when a dispatch error
won.

The log and span ring buffers accepted any capacity above zero, so a fractional
one truncated to a ring of zero that evicted everything handed to it, and
`Infinity` removed the memory bound on a buffer that lives as long as the DO.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(shard-engine): never drop a unique index it cannot re-create

Re-declaring a UNIQUE index over different columns dropped the old one so the
new one could be created. If the table already held rows that are duplicates
under the NEW column list, the create then failed — after the drop — leaving the
table with no unique constraint at all. The failed migration re-runs on every
wake and fails the same way, so nothing closes the gap on its own.

Both engines now probe for those duplicates first and refuse, naming what has to
be de-duplicated, with the previous index left in force. There is a TOCTOU
window between the probe and the create; it is acceptable, because this runs at
provisioning time only when an index's declared fields actually changed, and
losing the race costs a failed migration rather than a silently unprotected
table.

Applied to both twins deliberately. They already carry the same catalog-parsing
logic, and a guard on one destructive DDL path but not the other is worse than
the duplication it avoids.

Also removes a docblock that was committed twice in `schema-drift.ts`, the first
copy orphaned above the second.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(shard-engine): keep the fan-out budget internal and unspent by empty reads

Three follow-ups on the budget and the search-coverage migration.

The budget was a field on `QueryArgs`, which is the caller's own query surface.
It is internal accounting that happens to need to cross the injected `fetcher`
boundary — as a public argument it reads as a knob, and its obvious value
(`{ remaining: Infinity }`) disables the subrequest bound and turns a slow read
into a failed one. It travels under a `Symbol.for` key now: unnameable in the
public type, absent from the API surface, and still able to ride the args object
to the next level. `Symbol.for` rather than `Symbol()` because a package can
appear twice in a dependency graph and `shared/` is inlined per bundle, so a
module-local symbol could be written by one copy and read by another.

A `limit: 0` relation charged the budget for reads it never issued: it is
answered without touching the database, but still subtracted one unit per parent
key, so a zero-limit relation could exhaust the allowance and push a LATER
capped relation onto the unbounded batched path — the over-fetch the budget
exists to bound. It now short-circuits before the accounting.

The `covered` backfill ran inside the same `try` as the `ALTER TABLE` that adds
the column, so it executed only on the single call that added it. If the process
stopped in between, or the update itself failed, every later call took the
ALTER's catch and skipped the backfill forever — leaving an index completed
before this build permanently marked uncovered, refusing every search for the
length of its next rebuild. The two are separate statements now, with the update
scoped `AND covered = 0` so it is a matchless no-op after the first pass rather
than a write on every migration call.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

### Bug Fixes

* round 4 — RLS roles, mask oracle, schema drift depth, pagination indexes ([#542](https://github.com/anolilab/lunora/issues/542)) ([61c28eb](https://github.com/anolilab/lunora/commit/61c28eb650d97cdd9d427690fd275f5b0f011df7))

## @lunora/errors [1.0.0-alpha.27](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.26...@lunora/errors@1.0.0-alpha.27) (2026-09-01)

### ⚠ BREAKING CHANGES

* `ctx.scheduler.runAfter` and `runAt` resolve the bare job id
instead of `{ id, scheduledFor }`. Four gates — the type, the docs, the
platform contract and the generated surface — already said `Promise<string>`;
only `@lunora/scheduler` resolved an object, and the install is a cast, so
nothing caught the disagreement. `scheduler-host.ts` assembles the platform
contract's `ScheduledJob` from the instant it already computed, so no
information is lost. The one in-repo call site is updated.

`@lunora/ai`'s default model and embedding model were settable only through
options codegen does not thread, so an app could not change either. Both now
read `LUNORA_AI_DEFAULT_MODEL` / `LUNORA_AI_DEFAULT_EMBEDDING_MODEL` from
`env`, the seam codegen does thread, mirroring the existing
`LUNORA_AI_GATEWAY_*` convention; explicit options still win.

`SocketHost.idFor` is kept but its doc no longer claims the engine uses it to
reassociate a rehydrated socket — per-socket state is keyed on the handle
object and durable identity is the engine's own `connectionId`. It is the
conformance suite's identity oracle in 8 legs, which is a real consumer.

* fix(codegen): scan the worker entry so the security lints can fire

Five ERROR-level advisor lints could never fire. `listLunoraSourceFiles`
recurses only `lunora/`, but `createBrowser`, `createPayment` and
`createInboundEmailHandler` are called from the worker entry under `src/`,
so `discoverConfigCalls` found nothing and every lint keyed on it returned
clean regardless of the code. `mail_inbound_dispatch_without_verify`,
`payment_create_without_authorize`, `browser_allow_private_targets`,
`export_sink_misconfigured` and `browser_user_url_without_allowlist`'s
suppression arm are now live.

The fix is a second, explicitly-scoped walk rather than widening the
existing one: `listLunoraSourceFiles` also feeds `refreshCodegenProject`'s
add/remove reconciliation, which drops Project files under `lunoraDirectory`
that vanished from disk, so widening it globally would have changed that set
too. Only `config-calls.ts` and `export-sinks.ts` are switched over.

`apps/playground`'s inbound email handler declares no `verify`, so it now
produces a real ERROR advisory — which is the point, but it will surprise a
gate until it is fixed.

Also inert: the umbrella's `lunorash/flags/flagship` specifier was not in the
flagship provider set, so an app importing through the umbrella got no
binding inference; and `fsTool` never registered the sandbox dispatcher, so
declaring it produced an app whose tool had nothing to dispatch to.

`constraint_validator` is kept — `runAdvisor`, the lint and
`AdvisorTableSample` are all public API and the README's example is a caller
passing its own samples. What was false was the claim that the studio feeds
it: `LintContext.tableSamples` said the studio "reads up to the configured
row cap from each table via readTablePage", which nothing does. Building a
feeder needs a bounded-sample admin read that does not exist, so the docs now
state there is no shipped feeder rather than implying one.

The generated Drizzle schemas were documented nowhere despite
`@lunora/server/drizzle` existing as a published subpath whose own docs point
at them; they now have a section explaining the global/shard split.

* fix(templates): stop scaffolding insecure cookies and a shared rate-limit bucket

`templates/expo` set `AUTH_URL: "http://localhost:8787"` in wrangler's
`vars`, which is baked into the deployed Worker. better-auth derives
`useSecureCookies` from that URL, so every project scaffolded from this
template shipped session cookies without `Secure` in production. The value
moved to `.dev.vars.example`; unset, better-auth resolves per request and the
weak-secret guard throws. The README was actively instructing users to put it
in `vars`.

All 12 non-expo templates keyed their rate limiter
`(ctx) => ctx.auth.userId ?? "anon"`, so every unauthenticated caller shared
one bucket — one client could exhaust it for all of them. Now
`ctx.auth.userId ?? ctx.ip ?? "anon"`, verbatim from the advisor lint that
prescribes it. The hand-rolled inline limiter is replaced by the copy-in
`lunora/ratelimit/schema.ts`, whose `limits` map was previously dead config:
its only key was never read, so tuning it did nothing.

`templates/expo` had no `imports` map, so `lunora registry add` produced
files importing `#lunora/_generated/server.js` that could not resolve.

In examples: `auth-playground`'s document list claimed membership isolation
in a comment while reading every row for an organization the caller merely
named; the index now pins the equality prefix to the session's own ownerId.
A procedure context deliberately carries no raw Headers, so `getActiveMember`
is unreachable from a query — the doc says so and points at the httpAction
recipe rather than implying a check that cannot happen.

`blog`'s cron was documented but never wired: no `crons.ts`, no trigger, and
`scheduled()` was never exported, so it would have fired into nothing even
once declared. Its `drafts.save` patched any id the client sent, which is an
IDOR; it now re-reads and checks the author, returning an indistinguishable
NOT_FOUND. Its bare `Error` throws were becoming redacted 500s rather than
the 401s they read as. The unused `users` table carrying a `passwordHash`
column is gone — shipping a second, empty credential store teaches worse
than losing the `.global()` demo, and the README now points at `team-chat`
for that.

* fix(playground): take the message author from the verified identity

`lunora/mutators.ts` accepted `userId` as an argument and wrote it verbatim
as the author, so any caller could post as any user. It is publicly
dispatchable — codegen registers `mutators:sendMessage` and exposes it on the
`api` proxy — so this was not a local-only path. Fixed with the framework's
existing control, `owner: "userId"` on `defineMutator`, which requires a
verified identity, rejects a mismatched argument, and overwrites the column
before the authoritative impl runs.

The same path also bypassed `messages.send`'s rate limit and its 4096-char
cap by pushing an identical row through a second entry point; both now match.

`apps/studio` read `VITE_LUNORA_ADMIN_TOKEN` unconditionally, so a production
build inlined an admin bearer token into a shipped bundle. The neighbouring
`baseUrl` was already gated on `import.meta.env.PROD`; the token now sits
behind `import.meta.env.DEV`, which is statically false in a production
build, so the variable is never read and cannot be inlined.

The signed-upload content-type check ran only when the URL had pinned one,
so an unpinned URL accepted any content type — the guard is unconditional
now, and the e2e helper forwards `contentType` so it can still mint a usable
pinned PUT.

`seedKv` stays a public action deliberately. Making it internal was
considered and would have stranded it with no caller at all: the internal
gate reads `x-lunora-system`, set only by scheduler/cron/queue dispatch,
while the Studio runner and `lunora run --as` both re-enter through the
ordinary RPC path. It takes no caller input — fixed values at six fixed keys
— so the exposure is resetting demo data. The docstring records why, and
warns that a seeder writing caller-supplied keys must not copy the shape.

Deletes a 443-line throwaway spike the file itself labelled as such.

* docs: make the non-callable examples callable and correct the wrong claims

Nineteen snippets across the concept docs used the object form
`query({ args, handler })`, which is not callable — the same page set's
migration guide says so explicitly. Every one is now the chainable builder
form the code actually exposes.

The Hyperdrive recipes assigned `ctx.sql = …`, which does not work: the
facade is wired by codegen from the app's config, not assigned in a handler.
The caching page hand-rolled 110 lines of cache bookkeeping that
`defineActionCache` does in three.

Corrections where the prose was simply false: the payment integration
claimed 12 tables where it creates 5; the read-replica page described
fallback behaviour the implementation does not have; and the offline-first
page contradicted the `.meta()` documentation this round introduced.

`packages/hyperdrive`'s README documented "Tagged-template queries" and
"Unsafe / raw queries" sections for APIs that do not exist —
`fromPostgresJs()` returns a `SqlClient` whose only member is `query(text,
params)`; `.unsafe()` belongs to the raw postgres.js client it wraps.

`sdks/python`'s `stable_stringify` docstring was the last copy of the
"code-point order" claim; the sort is UTF-16 code-unit order, which its own
`_utf16_sort_key` already implemented correctly.

* fix(examples): sort the expo manifest after adding the imports map

The `imports` map that lets `lunora registry add` resolve
`#lunora/_generated/server.js` was inserted in the wrong position.
Key order is enforced by one CI job that nothing else covers.

* style(client): satisfy the lint rules the new code tripped

Mostly mechanical, but two are real changes rather than suppressions.

The deferred-close WebSocket double added for the teardown regression test
duplicated the shared one except for a single method, which sonarjs
correctly flagged twice. The shared double now takes a `deferClose` flag and
the copy is gone. Verified the test still fails with the teardown fix
reverted, so the consolidation kept its diagnostic power.

The offline-flush barrier chained off `.then()` without returning a value.
It is a sequencing barrier with nothing to pass along, so it is an async
IIFE now — no rule to satisfy, and it reads as what it is.

The stream drain discarded its chunks into an unused binding; it collects
them and asserts the torn-down stream yielded none, which is the property
the test is actually about.

The remaining jsdoc/no-secrets disables follow the convention already used
in `@lunora/advisor` and `@lunora/codegen`: intentional bullet lists, and
back-ticked identifiers in prose that the entropy heuristic reads as
credentials.

* docs(scheduler): correct the three places still destructuring the old return

`runAfter`/`runAt` resolve the bare job id now, so `const { id } = await
ctx.scheduler.runAfter(...)` binds `undefined`. The package README and the
`lunora-setup-scheduler` CLI skill both taught exactly that, and the skill
also stated the old `{ id, scheduledFor }` shape in prose.

These are the siblings of the call site that was already fixed —
`docs/index.mdx` was updated with the signature change and its neighbours
were not.

* style(server): drop the now-redundant casts on the middleware context

`validateArgs` already returns `Record<string, unknown>`, so the two
`parsed as Record<string, unknown>` assertions at the `withCallContext`
call sites became unnecessary once it took `parsed` directly.

* fix(client): model the browser's asynchronous close in the shared socket double

The double dispatched `close` synchronously inside `close()`, which no browser
does. That hid a whole class of teardown-ordering bug from all 148 tests using
it: `teardownConnection` clears `conn.socket` AFTER calling `close()`, so a
same-tick event still found the identity guard satisfied and reached
`handleDisconnect`. The teardown regression test added earlier in this branch
had to opt into deferred close to see its own bug — which left the unfaithful
behaviour as the default for everything else.

Deferred close is now the only behaviour. Flipping it turned four tests red,
and all four were the double's fault rather than the code's: `readyState` must
flip synchronously (a browser sets it before returning from `close()`) while
only the EVENT is deferred. Fixed there; 783 pass.

Verified the teardown regression test still fails with its fix reverted, so
consolidating on one double did not cost it its teeth.

Also from review:

- `resolveRunnableTargetOrThrow` was written twice — once in the CLI, once in
  the Vite plugin — with two hand-written messages that would drift. The
  predicate is a property of the driver registry, not of either tool, so
  `isRunnableTarget`/`runnableTargetIds` now live in `@lunora/config` beside
  `resolveTargetOrThrow`, whose own docblock already argued the Vite plugin
  needs the same guard. Both callers keep their own wording; neither keeps its
  own logic.

- `check-project-json-targets.js` floored only its TOTAL count, so a declared
  workspace group that exists but holds no members passed vacuously while its
  two sibling checks failed. Floored per group, on member directories rather
  than on `project.json` files — not every member has one, by design.

- `WORKER_ENTRY_ROOTS` claimed to mirror `@lunora/config`'s
  `WORKER_ENTRY_FALLBACKS` and does not. Kept separate deliberately — one picks
  THE entry file, the other decides what a security lint may see, and equal
  lists would be wrong for one of the two jobs — but the comment now says that
  instead of inviting the reader to assume equality.

- Two `{@link}` targets are qualified, which removes the need for the
  `jsdoc/no-undefined-types` half of a suppression.

* fix(client): restore follower subscribe, and reset backoff on a frame-less socket

Two regressions this branch introduced, both found by review.

**`crossTabSync` was broken for every follower tab.** `subscribe()` was added
to the leader-only guard on the reasoning that a follower's subscribe "reached
the server only when the leader happened to hold the same
`(fn, args, shardKey)`". That is not an accident — it is the mechanism. The
follower's registration is what puts a `SubscriptionState` in
`this.subscriptions`, and `onSubscriptionData` drops any broadcast whose key it
cannot find there. Guarding it did not make a silent failure loud; it made the
leader's entire broadcast path dead code and threw `NOT_IMPLEMENTED`
synchronously out of every `useQuery`, `useInfiniteQuery`, `@lunora/db`
collection and svelte `query` in every non-leader tab.

`subscribeShape`, `whisper*`, `setConnectionContext` and
`acquireConnectionContext` genuinely have no relay path and keep their throws.

The existing follower tests could not catch this: each calls `subscribe()`
without any other tab announcing leadership, so the client is still inside its
startup claim window and the guard never fires. The new test establishes the
leader FIRST, then subscribes, then asserts the broadcast is delivered —
re-adding the guard turns it red.

**A socket that receives no JSON frame never reset its reconnect backoff.**
Moving the reset off `onOpen` was right (an upgrade is accepted before the
credential is read, so resetting there turns a lapsed token into a storm), but
"first non-error frame" is unreachable for some clients: the server sends no ack
for the `connect` envelope, and the keepalive pong is a plain string answered by
the runtime without waking the DO, so `JSON.parse` rejects it before the reset.
A whisper sender, a presence-only client, or any `ensureSocket` warm-up with no
active subscription therefore doubled its delay on every blip with nothing ever
resetting it, parking a healthy connection at the 30s cap.

Surviving a 5s window is now the second proof of acceptance — a rejected
credential closes 4001 well inside it, and that path clears the timer. The test
covers both directions: a socket held open past the window reconnects at the
initial delay again, and one closed at 100ms does not.

**`apps/playground` could not build.** The worker-entry scan added earlier in
this branch makes `mail_inbound_dispatch_without_verify` fire on an inbound
handler that really does dispatch spoofable mail into a function running with
the admin bearer and RLS off. `vite build` fails unconditionally on an
ERROR-level advisory, and `lint:types` fails under CI only — which is why the
pre-flight gate run reported green. Added the `verify` gate the lint asks for:
DMARC pass, or SPF and DKIM both passing. Fails closed, since a `null` verdict
means the receiving MX stamped no `Authentication-Results` header at all.

* fix(codegen): type the emitted scheduler config so the compiler guards the install

The scheduler return type had drifted from `Promise<string>` across four gates
with nothing failing, and the fix earlier in this branch corrected the type
while leaving the mechanism intact: the emitted config field was
`(env) => unknown`, which forced `as SchedulerLike` at all four use sites and
made the compiler blind to exactly this class of drift. The field now carries
`SchedulerLike`, the casts are gone, and the next disagreement is a build
error. Golden fixtures and all 13 example `_generated` trees regenerated.

Also from review:

- The registry's new auth and target guards threw bare `Error`, which the
  templates commit in this same branch identified as becoming a redacted 500.
  An unauthenticated caller was told the server had faulted. They are coded
  now: `UNAUTHORIZED` for the auth gate, `BAD_REQUEST` for a malformed or
  non-`https:` URL, `FORBIDDEN` for a host outside the allowlist. The
  missing-binding throws stay bare — a misconfigured deployment IS a 500.

- `@lunora/container` telemetry is batched now, so nothing leaves the process
  until a timer elapses or `flush()` drains it. Every emit used to be its own
  POST, so an existing job that exits promptly without flushing went from
  reporting everything to reporting nothing. `flush()` is documented as
  required rather than as an optimisation, including the oldest-first drop at
  the item cap.

- `examples/auth-playground` memoised the init PROMISE, so one failed
  cold-start migration was replayed to every later request for the isolate's
  life with no path back. Cleared on failure so the next request retries.

- The SDK port-discovery gates treated every directory under `sdks/` except
  `smoke` as a port, so a stray `node_modules` or `.venv` would have failed
  both permanently on a difference that is not a missing port. Anchored on the
  README every real port ships. Demonstrated both ways: a stray directory no
  longer trips it, a genuine new port still does.

- `discoverSandboxUsage` drove its scan from `TOOL_FLAGS` but kept a
  hand-written conjunction for the early break; that is the third flag waiting
  to be forgotten, so it reads the table too.

- `registry/tsconfig.json`'s exclusion rationale had grown to a ~1,100-character
  JSON string — unwrappable, unreadable in review, unlintable. Moved to
  `registry/TYPECHECK.md` with a pointer left behind.

- Noted in `withCallContext`'s JSDoc that every builder procedure now receives a
  cloned context, not only those declaring `.meta()`.

* revert(codegen): keep the scheduler config field untyped, and record why

Typing the emitted `scheduler?: (env) => …` field as `SchedulerLike` — so the
compiler would guard the seam the `Promise<string>` drift slipped through —
does not compile. `@lunora/scheduler`'s public `Scheduler.runAfter`/`runAt` are
generic with a REQUIRED `args`, while `SchedulerLike` takes it optional, so a
function needing three parameters is not assignable to one callable with two.
Every app that calls `createScheduler` directly fails, `apps/playground` and
`examples/blog` among them.

So the `as SchedulerLike` cast was not a loose annotation over two agreeing
shapes; it was hiding a real incompatibility between the scheduler package's
public type and what the DO accepts. Reconciling those two signatures is the
fix, and it is an API change to `@lunora/scheduler` rather than a cast removal.

Reverted to `unknown`, with the exact cause written at the field so the next
reader learns why the cast is there instead of rediscovering it. The
`Promise<string>` correction itself stands — that was the actual defect.

Adds `isRunnableTarget` / `runnableTargetIds` to the `@lunora/config` snapshot.

* fix(client): keep the framework-called follower surfaces inert instead of throwing

A second review pass over the fixes the first one prompted. Its highest finding
is the same shape the branch keeps producing: the earlier commit un-guarded
`subscribe` because a follower's registration is what the leader's broadcast is
matched against, and stopped there. `acquireConnectionContext` and
`subscribeShape` are not app-level calls — all five `usePresence` adapters
(react, vue, svelte, solid, angular) call the first from a component effect, and
`@lunora/db`'s shape-backed `createCollection` calls the second from its sync
path. Neither is something an app can opt out of, so the guard threw
`NOT_IMPLEMENTED` out of an effect and unwound the entire tab to an error
boundary. Before this branch presence merely failed to update.

Both are inert on a follower now. The loud throw is kept for `whisper`,
`whisperSubscribe` and `setConnectionContext`, which no first-party package
calls — those are app code, which can handle a failure.

`@lunora/agent`'s inbound handler had the same call-site-vs-layer problem with
a security edge: it built `createInboundEmailHandler` with no `verify` and
`AgentEmailTarget` gave apps no way to add one, while its own header instructs
mappers not to trust `email.from`. A claimed message starts a durable run whose
tools execute RLS-bypassed, so the gate now runs before any mapper — the same
fail-closed DKIM/SPF/DMARC check the playground got. The advisor lint could
never have caught this: it scans user projects, not this repo's sources.

Also from the pass:

- `runnableTargetIds` repeated the predicate `isRunnableTarget` defines, five
  lines below it, in the commit whose purpose was removing that duplication.
  Both moved to `driver-registry.ts`, beside the registry they query rather than
  in the module that reads `lunora.json`, and `isRunnableTarget` answers `false`
  for an unregistered id instead of throwing.
- Three registry JSON files had every em dash rewritten to `—` and their
  arrays exploded by a serializer that was not the repo's Prettier, mangling
  user-facing `description` copy. Restored.
- The emitted `scheduler?:` docblock carried a ~600-character maintainer
  post-mortem into every user's `_generated/shard.ts`. One sentence there now;
  the explanation lives in `emit.ts` where maintainers read it.
- The SDK README marker added last round NARROWED the gate it was meant to
  protect: a new port shipping without a README was invisible to discovery AND
  absent from the list, so no drift fired. Replaced with an explicit ignore
  list — a non-port directory costs one deliberate line, anything else fails.
- `examples/auth-playground` still memoised a rejected promise if `buildAuth`
  threw, one line above the fix for exactly that.
- The browser item echoed the rejected hostname back to the caller, letting an
  authenticated caller enumerate `ALLOWED_RENDER_HOSTS` by probing. Logged
  server-side, generic to the client.
- `clearConnectionTimers` replaces three copies of the same clear block across
  two teardown paths, so a fourth timer cannot be half-remembered.
- Comment trimming where the prior review's "rationale as changelog" note
  applied again, and a `jsdoc/check-indentation` suppression deleted by removing
  the list that needed it.

* perf(server): skip the per-call context clone when no middleware can read it

CodSpeed flagged 15 regressed benchmarks on this branch, all in
`packages/server`, with `N=0: no .use (dispatch floor)` down 21.5% — a
procedure with no middleware at all. That is the tell: `withCallContext`
was cloning the dispatch context on every call, where the previous
`withMeta` cloned only when `.meta()` was declared.

`ctx.args` and `ctx.meta` exist for `.use()` steps to read; a handler already
receives `args` as its own parameter. So a procedure with no middleware and no
meta is handed the dispatch context unchanged.

Measured locally rather than inferred from the instruction-count delta:

  N=0 dispatch floor   3.06M -> 4.37M ops/s   (1.43x)
  empty args           3.06M -> 4.43M ops/s   (1.44x)
  single id arg        2.71M -> 4.04M ops/s   (1.49x)

Procedures that DO declare middleware still pay the clone, and that cost is
real — it is what makes `ctx.args` reach a `.use()` step, which is what fixed
`emailGateMiddleware` and `verifyTurnstileMiddleware` throwing FORBIDDEN on
every call. Prototype delegation would avoid the property copy, but
`@lunora/auth`'s own docs teach `next({ ctx: { ...ctx, … } })`, and a spread
drops inherited properties — so the full clone is required for correctness.

* test(vite): cover the runnable-target guard

Codecov put `packages/vite/src/index.ts` at 66% patch coverage: the guard
that stops `vite build --target node` running the Cloudflare pipeline had no
test at all. Verified the two positive cases fail with the guard reverted.

* ci: keep CodeRabbit under its file cap so it reviews the code at all

CodeRabbit skipped this PR entirely — "116 files, 16 over the limit of 100" —
so a change touching every package got no automated review. The cap counts
files that survive `path_filters`, and 44 of those were markdown.

Excluded two kinds that cost review budget without earning it:

- `**/CHANGELOG.md` — semantic-release writes them; reviewing generated
  release notes is noise.
- `**/docs/**` — the long-form prose docs under `packages/*/docs/` and
  `apps/docs/src/content/`.

That brings the reviewable set to 92. READMEs stay in deliberately: they are
what a user reads first, and a wrong snippet there costs the most — this
branch fixed several.

The trade is explicit. Prose review is worth less than code review, and the
previous setting bought neither: over the cap, CodeRabbit reviews nothing.
* `useFlag`, `useFlags`, `createFlag`, `createFlags` and `flag`/
`flags` no longer take a targeting `context`, and `FlagContext` is no longer
exported. Any call passing one was passing a value the server discarded.

`react-native.api.md` drifts too: it re-exports `@lunora/react` wholesale, so it
carried a `FlagContext` row nothing would think to look for.

* refactor(runtime): stop exporting four symbols nothing outside them uses

Audited as "dead exports". Only one was dead code; the other three have live
in-file callers, so it was the EXPORT that was unused, not the function — and
deleting them would have broken working paths. `readShardKey` is the only thing
that reads `?shardKey=` / `x-lunora-shard-key` for REST dispatch;
`exportShardTable` is what `exportShardRows` delegates to per table;
`hydrateDocsById` is the `IN (...)` hydration that keeps `computeRankPage` off
an N+1. All three are now module-private.

`DEFAULT_LOG_LIMIT` was genuinely dead: a public alias of the module-private
`DEFAULT_LIMIT = 500` that nothing read except one `{@link}`. Deleted, and the
`PipelineLogQuery.limit` doc states the default literally instead of linking a
symbol that no longer exists.

Also removes an unreachable diagnostic in the advisor command. It printed
"advisor evidence unavailable — codegen ran with linting disabled" when
`advisorContext` was undefined, which requires `CodegenOptions.lint` to be set —
and that option is set at 47 call sites, every one of them inside codegen's own
tests. No production caller passes it, so the branch could not run. Deleted
rather than given a `--no-lint` flag to justify it: a user running `lunora
advisor` wants the advisor evidence by definition. The option stays for library
callers.

* fix(codegen): gate `.commitOrdered()` against the target's capability matrix

`commitOrderedTables` was rated in every platform capability matrix and read by
nothing. A host rating it `unsupported` emitted the full `.commitOrdered()`
surface with no diagnostic and silently dropped the ordering guarantee — which
is the only thing that feature is.

Promoted to a real `PlatformSignals` entry, read off the same IR that already
feeds `globalTables`, so an unsupported rating now emits
`platform_unsupported_feature` at codegen time. The test fails without the
signal key wired in.

`@lunora/platform`'s docblock called this "the outstanding case"; it now records
that it was promoted, and that `memoryTables`, `objectStorageBackups` and
`objectStorageCdcArchive` remain unpromoted instances of the same shape — rated
in every matrix, consulted by nothing.

* fix(examples): re-bless the five schema baselines that reported deploy drift

`feedback-board`, `team-chat`, `kanban-board`, `chess` and `tanstack-start` all
call `.extend(ratelimit.extension)` but their committed
`lunora/.lunora-schema.json` had no `ratelimit_buckets`, so `lunora deploy`
reported drift on each. Refreshed through the documented path.

Two of them carried more than the ratelimit drift, and re-blessing accepts it:
`kanban-board` had a required `tasks.status`, `chess` had `games.drawOfferedBy`
and `lobbies.guestId` widening `string -> union`. Both were pre-existing and
breaking; naming them here beats letting them ride in silently.

`--update-schema-baseline` was reported as crashing with "Cannot read properties
of undefined (reading 'filter')". It does not, under any condition that could be
constructed — a refactor wrapped every reconcile step in try/catch, so a
TypeError there now surfaces as a warning rather than killing the command, and
the likely original home (`DeployDriver.provision`) is dead code no CLI path
calls. No speculative fix. What the path did lack was any coverage at all, so it
now has an end-to-end test: capture a baseline, age it into breaking drift,
assert `prepare` blocks, assert the flag re-blesses it. Neutering the flag turns
it red.

The rate-limit copy-in paths taught two names for one thing: `registry/ratelimit`
called its only bucket `default` while all 13 templates and all 9 example
schemas use operation-shaped names. Reconciled on `send`. `lunora init`'s overlay
was a third copy — and was internally inconsistent, emitting `default` while the
`LUNORA_MESSAGES` it writes alongside declared `send`.

`.lunora-schema.json` is now Prettier-ignored. `serializeSchemaSnapshot` writes
2-space and Prettier rewrites it to 4, so every re-bless produced a file that
failed `lint:prettier` until someone ran `--write`. The serializer owns that
format and cannot change: its exact output is the input to `hashSchemaSnapshot`,
which is a schema version's identity in the DO's `__lunora_schema_history`
ledger. Ignoring is safe because that hash is taken from the re-serialized
object, never from the file's bytes.

Docs: `plans/README.md` described a deleted playground prototype as a live spike
deliverable, and `protocol/README.md` documented the wire grammar without the
two fixture-schema additions that now drive all eight SDK suites — `reencoded`
(for shapes that are legitimately not fixed points of `encode(decode(x)) == x`)
and `rejected[]`. Two claims those additions falsified are corrected with them.

### Bug Fixes

* close the round-2 package audit findings across registry, protocol, client and CI ([#539](https://github.com/anolilab/lunora/issues/539)) ([e3dd702](https://github.com/anolilab/lunora/commit/e3dd70282af1aff606fe03a4ebd29c33d0029ce5)), closes [#540](https://github.com/anolilab/lunora/issues/540)

## @lunora/errors [1.0.0-alpha.26](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.25...@lunora/errors@1.0.0-alpha.26) (2026-08-28)

### ⚠ BREAKING CHANGES

* eleven packages now declare peerDependencies. Consumers that
relied on those packages resolving through hoisting must install them; the
alternative was shipping types that fail to resolve off this repo's node_modules.

`@lunora/workflow` is an optional peer of `@lunora/runtime`, so packem inlines
its types rather than importing them — the published `@lunora/runtime` carries no
`@lunora/workflow` dependency, as its source comments already promised.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01AWDgSnuBJaeQHfEitB2zeL

* fix: satisfy eslint and the template matrix after the packem gate

Two CI failures from making packem warnings fatal, each a gate that the local
packem sweep does not cover.

`@lunora/advisor` back to a real dependency on `@lunora/errors`. `ae-metrics.ts`
imports `LunoraError` as a VALUE, and import/no-extraneous-dependencies requires
that for anything under `src/` regardless of whether the module reaches the
bundle. packem cannot see it because that module's value exports are
quarantined — `src/index.ts` re-exports only its types — so the throwing code is
tree-shaken out. The two rules disagree by construction; the packem side is now a
commented `unused` exclusion that says which condition would end it.

`@lunora/workflow` becomes a REQUIRED peer of `@lunora/runtime`. As an optional
peer it was auto-installed anyway, and every one of the twelve templates then
resolved `@lunora/workflow` from the npm REGISTRY instead of this checkout — the
scaffold matrix builds its local-tarball map from required peers only, on the
assumption that optional ones are never pulled in. Forcing the type to inline
instead (`resolveExternals.exclude`) does not work: that option governs the JS
bundle, and the declaration build has its own resolver, so the import survived.
A required peer matches the other seven packages here and keeps the type
resolvable for consumers.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01AWDgSnuBJaeQHfEitB2zeL

### Build System

* ship .mjs everywhere and make packem warnings fatal ([#526](https://github.com/anolilab/lunora/issues/526)) ([b3eaacc](https://github.com/anolilab/lunora/commit/b3eaacc5a31fe4634a5f4a6c59fda6fbbc8315e1))

## @lunora/errors [1.0.0-alpha.25](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.24...@lunora/errors@1.0.0-alpha.25) (2026-08-28)

### Bug Fixes

* close nine copied-helper divergences across eight packages ([#522](https://github.com/anolilab/lunora/issues/522)) ([a2455bb](https://github.com/anolilab/lunora/commit/a2455bb0f58b9873633504c3f1e9bfeb44a5870e))

## @lunora/errors [1.0.0-alpha.24](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.23...@lunora/errors@1.0.0-alpha.24) (2026-08-26)

### Features

* **errors:** add raise() for expression-position throws ([#481](https://github.com/anolilab/lunora/issues/481)) ([260c74a](https://github.com/anolilab/lunora/commit/260c74a67ee06841820f16c9bbc51fb364cedcd6))

## @lunora/errors [1.0.0-alpha.23](https://github.com/anolilab/lunora/compare/@lunora/errors@1.0.0-alpha.22...@lunora/errors@1.0.0-alpha.23) (2026-08-26)

### ⚠ BREAKING CHANGES

* **do:** `trimCdcChanges` and `compactCdcDocs` take a per-pass row
bound. `minCdcDocSeq` is replaced by `minCdcReplayableSeq`, `countCdcChanges`
is removed, and `shapeProbeKey`/`shapeRangeKey` are no longer exported.
`ShapeDiffCache` is a class with methods instead of a record with public
mutable fields. `cdcChangedTables`, `readSqlCdcChangedTables` and
`readGlobalChangedTables` take a `cursorOnly` argument.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* fix(shard-engine): let a failed cdc index build degrade rather than brick

`CREATE INDEX IF NOT EXISTS` is idempotent, not cheap. On a deployment
upgrading into the new `("table", seq)` index, the first cold start builds it
over everything the changelog accumulated while it had no retention —
synchronously, on the request path. A failure there aborted the whole table
migration, so every subsequent request restarted the build from scratch and
the shard was unbootable rather than slow.

The index build now fails alone. Reads fall back to the `seq` scan they used
before it existed, the retention sweep bounds the log over the following
minutes, and the next cold start retries against a smaller table.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* feat(sql-store): bound the .global() changelog with a leased retention sweep

The `.global()` `__cdc_log` had no retention at all, and could not simply
copy the shard-local sweep: that log has an owner, this one does not. Every
shard in every region writes it, so nothing knows a `seq` that is safe for
all of them, and left alone each would trim it at once.

The cross-shard floor turns out not to need a cursor registry. Its two
consumer classes want opposite things and each is served exactly:

Shape pollers hold in-memory cursors the store cannot see, so the read path
reports the retained floor and a poller below it treats the tick as no
visibility and re-reads every shape — the same self-healing path a changelog
error already takes. A trimmed poller is slow for one tick, never wrong, and
no assumption is made about how far behind a shard can be. The floor is read
only when retention is configured, so a deployment that never trims pays
nothing on a two-second poll.

Streaming-export consumers hold opaque cursors issued outside the
deployment. Nothing here can see them, so nothing guesses: retention is
opt-in (`LUNORA_GLOBAL_CDC_RETENTION_MS`), and `readSqlCdcChanges` refuses a
page below the floor with `CDC_LOG_TRIMMED` rather than serving the
surviving tail behind an advanced cursor.

The window is time, not rows. A row count is a memory bound on one object;
this log is shared, so it is not a bound any single consumer can reason
about, while "older than N" is exactly what they compare their lag against.

A one-row lease settles who sweeps: whoever wins the compare-and-set does,
everyone else returns, and the lease doubles as the interval so the sweep
rate is a property of the log rather than of the shard count. A per-isolate
throttle keeps the lease attempt off every changelog append.

The log this protects was also never written. `createSqlCtxDb` gates its
changelog on `options.cdc`, and codegen passed that flag to the three
shard-local writers and to neither global one — so the global `__cdc_log`
did not exist in any generated app, and the poll's changed-tables fast path
was unreachable while looking, from the shard side, exactly like a backend
with CDC disabled. The shard's own `cdc` config now threads through to both
global writers, so one switch governs both changelogs.
* **do:** `trimSqlCdcChanges` / `trimD1CdcChanges` are replaced by
`sweepSqlCdcRetention` / `sweepD1CdcRetention`, which take a time window
instead of a `seq` checkpoint no caller could compute. `cdcChangedTables`
and `readSqlCdcChangedTables` may now report a `floor`, and the `d1` /
`hyperdriveGlobal` config thunks accept `cdc` and `cdcRetentionMs`.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* fix(codegen): wire the .global() export, cdc-sync and apply worker options

Three worker options the runtime consumes were never set by codegen, and
each fails silently rather than loudly when absent.

`exportGlobals` is the worst of them: `export-stream.ts` guards on
`wantGlobals && exportGlobalsFunction`, so with no function the loop is
skipped, no row is written, and the response is a 200. `lunora export`,
`lunora backup create` and the scheduled R2 backup therefore emitted
shard-local rows only — while `importGlobals` WAS wired, so an
export/import round trip restored cleanly having lost every `.global()`
row. The docs describe the opposite.

`syncGlobals` and `applyGlobals` are the same shape on the admin CDC
endpoints: the sync endpoint returned shard-local changes at 200 and the
apply endpoint reported `globalApplied: 0`. `create-worker.ts` even
documents "wire it to @lunora/d1's readD1CdcChanges" — an instruction
nothing followed, which is why that reader had no production caller.

The emitted sync helper probes `sqlite_master` for `__cdc_log` and returns
an empty page when it is absent, matching `runShardCdcSync`, so an app that
has not enabled CDC reports "no changes" instead of throwing.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* fix(do): refuse resume for dependencies the changelog cannot speak for

`evaluateResume` reasoned entirely from `__cdc_log`, but the log records
shard-local table writes only. Anything else a query reads is invisible to
it, and the verdict was optimistic about all of them.

The concrete case is `.global()` tables: `onRead` stamps them into the
read-set, but `insertGlobal` and its twins write to D1 and broadcast — they
never reach `recordCdc`, so no CDC row exists for a global table from any
DO. `cdcTouchesTables` therefore answered `false` for a table that had just
changed, and the client kept a stale value until some shard-local table in
its read-set happened to move. The old `CDC_RESUME_SCAN_LIMIT` masked this
by re-snapshotting long-offline clients outright; removing that cap removed
the accidental safety net with it.

The fix is one rule rather than a case per source. `cdcCanVouchFor` defines
the vouchable set positively — a dependency is vouchable iff a table of that
name exists in this DO's SQLite, which is exactly the namespace `recordCdc`
appends for. `.global()` tables are never created locally, the flags/admin
wildcard `"*"` is not a table, and anything unrecognised falls to the same
default: cannot vouch, re-snapshot. The empty read-set becomes an instance
of the rule instead of its own branch, and the next capability added is safe
by construction rather than by remembering. The gate runs before the
at-the-high-watermark fast path, because a `.global()` write bumps no cursor
here — "already at the watermark" is precisely the state a client that
missed one arrives in.

A PITR restore reverts all of SQLite including the epoch row meant to detect
it, so the proactive bump is rolled back with the data. The one record the
restore cannot reach is the cursor each client cached, so the existing
per-client `sinceSeq > cursor` refusal now also re-mints the epoch
shard-wide: the first client to prove the rollback seals it for everyone who
reconnects later, after post-restore writes have climbed the cursor back
past their own and the per-client guard no longer fires.

That proof is client-supplied, and the epoch it must match rides on every
frame the client already holds — so any subscriber can forge it. The seal is
latched to once per wake: unbounded, each forged frame would cost a write
and invalidate every other subscriber's cached resume, turning one cheap
request into N full snapshots. One seal is all a real fork needs, so the cap
costs the genuine case nothing.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* fix(shard-engine): keep relayed shape subscribers recoverable

Two ways a relayed subscriber went permanently stale, both silent.

The cohort cursor advanced synchronously before a best-effort multicast
that swallows failures, so one failed POST to a relay left the frontier at
the new checkpoint while every socket on that relay still memoed the old
one. The relay gates delivery on `memo.cursor === poke.fromCursor`, so no
future poke ever matched again and those sockets sat on stale rows until
they happened to reconnect.

The owner now rewinds the frontier — in memory and durably, min-only — when
a leg fails, and the relay admits a poke whose range it has partly applied
(`memo.cursor >= fromCursor && memo.cursor < checkpoint`) instead of
demanding equality. Rewinding is safe because a shape diff is not a log
replay: `buildShapeDiff` ships each changed key's CURRENT membership and
value, so a wider range is the same answer plus redundant keys. The
synchronous advance stays, so an interleaving seed still cannot double-apply.
Recovery is now bounded by the next write rather than by a reconnect.

Second, the cohort registry and per-socket proxies were plain in-memory
Maps on the owner — and an owner in relay mode holds no sockets of its own,
so it is freely evictable between writes. After eviction the multicast
returned immediately on an empty registry and NO relayed subscriber
received anything again, for any write, until each reconnected. It also
blinded the retention floor: `minShapeCursor()` returned undefined at
exactly the moment the registry was lost, so the sweep was free to trim the
range those cohorts still needed. Both now live in
`__lunora_relay_shapes`, hydrated once per wake — one row per cohort, which
is cheaper per subscriber than the `__shape_poke_cursor` row the local path
already writes per socket. Proxy rows carry the forwarded identity, without
which a rehydrated proxy would resolve anonymously.

Reclamation stays deliberate: rows drop on relay detach and when the relay
set empties, and nothing else. A per-subscription staleness heuristic would
trade a bounded leak for a silent delete of a live subscriber's range.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* fix(client): stop a full re-seed merging into the stale view it replaces

Four defects on the live-sync path, all silent.

A full shape re-seed was byte-identical on the wire to a delta poke, and
the client cleared its view only on a forked epoch or a diverged base — so
a seed was spliced onto whatever rows it already held. A seed emits only
inserts, so nothing the client kept could ever leave. `.global()` shapes
full-re-seed on every reconnect, and an op-log shape past retention does
too with the epoch unchanged, so both guards were inert. A row deleted
while a tab was away survived for the life of that tab. Pokes now carry a
per-shape `reset` flag, set at every full-seed site (local, global and
relayed), and a reset part clears before applying.

The delta path had none of the poke path's atomicity: `subscriptionFrames`
stamped the same cursor on every frame of a run and the client advanced on
each. A socket dying mid-run left a partly-applied value behind a fully
advanced cursor, and the next reconnect resumed on it — permanently wrong,
never re-snapshotted. The cursor now rides only the last frame of a run.

`pokeBuffers` was keyed by `pokeId` alone and is client-global, but
`pokeId` comes from a per-DO counter that also resets on eviction. Two
shards emitting `poke-1` interleaved: one applied with the other's epoch
and wiped its view, the other found no buffer and dropped its rows while
its cursor stood still. Keyed by `(connection, pokeId)` now.

`baseCheckpoint` was stamped on only one of six poke paths — the one where
a gap is least likely — so the divergence check was armed exactly where it
could not fire and disarmed on every path where a poke actually goes
missing. The live local path now stamps the last checkpoint that carried
rows, and the relayed path stamps `fromCursor`, which the delivery gate
already proves the socket holds.

Also: a cross-tab follower no longer replays a resume cursor with no value
behind it (it would resume into an empty view and hang), and a recognised
row delta that cannot merge re-subscribes for a snapshot instead of
replacing the query value with the raw delta object.

Every field is additive and optional, so a stale client or SDK against a
new server keeps today's behaviour rather than breaking; `protocol/` and
its fixtures record the new keys for the eight non-JS SDKs.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* fix(do): give staged search indexes the backfill their docs promise

`.searchIndex(..., { staged: true })` is documented as "skip the
migration-time backfill on this large table, run it out-of-band later", and
`backfillSearchIndexes` carries a docblock naming the out-of-band caller as
"a one-shot admin RPC, a migration step". No such caller existed on
Cloudflare — the only production caller anywhere was the experimental Node
host. So a staged index indexed rows written after the deploy and nothing
before it, permanently, with no supported repair. Non-staged indexes
self-heal a page per migration pass, which is why this stayed hidden.

Wired to the machinery that already exists rather than building more:
`backfillSearchIndexes` takes a page budget and reports progress, a
`backfillSearch` admin RPC drives it, and `lunora run` already forwards any
`__lunora_admin__:` path with the admin bearer — so there is no new CLI
surface. A finished index costs no budget, so a schema whose complete
indexes outnumber the budget still reaches the one that needs work.

Separately: `ctx.scheduler` threw inside every `.global()` table trigger.
`createSqlCtxDb` defaults an absent scheduler to `throwingScheduler`, and
codegen passed one to the shard writer and to neither global writer — while
the same generated object literal resolved the scheduler a few entries
below. A `defineTrigger` on a global table calling `runAfter` failed at
runtime in an app that had a scheduler configured, and nothing rejected it
at build time.

Known gap, documented rather than papered over: a staged index on a
`.global()` table is still stranded. The backfill needs a raw exec and the
DO holds only a writer, so closing it needs a new seam.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* docs(search): name the command that backfills a staged index

The page told readers to "run backfillSearchIndexes from a one-shot admin
path", which described the exact gap the previous commit closed: no such
path existed. It now names the real command, says the backfill is not
optional, and explains the page budget and its resumability — and is honest
that a `.global()` staged index still has no equivalent entry point.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* fix(sql-store): the .global() retention sweep threw on every MySQL deployment

MySQL rejects a `LIMIT` inside an `IN (subquery)` outright — "This version of
MySQL doesn't yet support 'LIMIT & IN/ALL/ANY/SOME subquery'" — so the
bounded DELETE the sweep issues worked on SQLite and Postgres and threw on
every Hyperdrive-MySQL deployment. Materialising the bounded select through
a derived table is the one form all three accept; MySQL's own
`DELETE … ORDER BY … LIMIT` would need a dialect split, since Postgres has
no such syntax, and Postgres requires the alias so it is not optional.

The dialect split in the sweep lease had no test at all: the SQLite suite
only ever exercised `supportsReturning: true`, leaving the MySQL
affected-rows compare-and-set and its `ON DUPLICATE KEY UPDATE` seed to ship
unexecuted. Both engines now carry the sweep case against a real server —
pglite for Postgres, mysql-memory-server for MySQL — and it was the MySQL
one that found this.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* fix(sdks): honour pokePart.reset in all eight non-JS clients

A full shape (re)seed carries the shape's complete membership and is
inserts-only, so a client that splices it onto the view it already holds
keeps every row that left the shape while it was disconnected — for the life
of the client. `.global()` shapes full-reseed on every reconnect and an
op-log shape past changelog retention does too, so this is the common path,
not an edge case. The TypeScript client and the server were fixed with a
`pokePart.reset` flag; the eight ports still merged.

Each client now records the flag per shape while buffering a poke — sticky,
so a seed split across several parts still replaces — and clears that
shape's rows before applying at `pokeEnd`. Each carries a conformance case
driving `resetPokeSequence` to `resetExpectedRows` from the shared fixture,
and each was confirmed to fail without its fix.

The cursor-omission risk that came with the same server change (a delta
frame may now legitimately arrive with no `cursor`, since only the last
frame of a run carries one) turned out to be already handled in all eight:
every port narrows through a presence check into a nullable slot rather than
decoding into a primitive that would silently become 0 and drive the cursor
backwards. An existing manifest case already pins it.

The Dart suite was reporting PASS without running. Case 16 awaited
`StreamIterator.moveNext()` only after feeding the frame it consumes, but
`watch()` is a `Stream.multi` that registers on listen and a `StreamIterator`
listens on its first `moveNext` — so the frame reached no listener, the event
loop emptied, and the isolate exited 0 having run 16 of 70 cases and printed
nothing at all. The runner read that as a pass. Starting each `moveNext`
before its frame is what lets cases 17-70 run.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* test(sdks): require the reset case of every port, not just the eight that have it

`protocol/conformance-cases.json` is the list every SDK suite reads at run
time and fails against, so a name added there turns every language red until
it is covered — which is how the repo stops coverage drifting between ports.
The `reset` case was deliberately left off it while the eight fixes landed
one group at a time, since adding it early would have failed the ports that
had not been written yet.

All eight now assert it, so it becomes required. Verified the gate actually
bites by removing Go's `covers(...)` and watching the suite fail with the
missing name, rather than trusting that listing it was enough.

Rust and Swift dispatch by manifest name rather than declaring standalone
tests, so both drop the "plain test because the manifest would red the other
ports" comment along with the `#[test]` attribute — that reason has expired.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* fix(client): an unseeded delta is not a merge failure

The unmergeable-delta guard treated "no cached base" and "a base the delta
will not splice into" as the same thing, and re-subscribed for both. The
first is the legacy `ShardDO.broadcastDelta` fan-out, which stamps no cursor
at all — its own comment says the path "has no diff baseline to protect" —
so handing the change to a subscriber that has not been seeded strands
nothing, and is what that path has always done. Collapsing the two turned
every broadcast to an unseeded subscriber into a re-subscribe, which the
workerd integration suite caught and no unit test did.

Only the second case is dangerous, and it stays guarded: wholesale
replacement there publishes the `{ key, op, table, row }` envelope over a
real query result, and a frame carrying a cursor advances it, so nothing
would ever reconcile it.

The regression got in because the fix was speculative — its author said
plainly they could not construct a path where the current server sends an
unmergeable delta. It shipped anyway and broke a demonstrable one. The new
unit test pins the distinction so the mocks suite catches it next time
rather than a real workerd.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* feat(codegen): let an app turn CDC on, and cover delta-sync in a fixture

`config.cdc` was permanently `undefined` for every `defineApp()` project —
and every template uses `defineApp()`. The builder never assigns it, no
capability row produces a `.cdc()` method, and `.extend()` merges
`WorkerOptions` rather than `ShardConfig`, so the emitted `createShardDO({…})`
call had no way to carry it.

That is wider than the `.global()` half already fixed. `runShardMigrations`
gates FIVE tables on the flag — `__cdc_log`, `__cdc_meta`,
`__client_watermark`, `__shape_poke_cursor`, `__lunora_relay_shapes` — and
`ShardDO.cdcEnabled()` probes `sqlite_master` for `__cdc_log`, which
`computeOpLogShapeSeed` requires to resume. So on the templated path even
SHARD-LOCAL shapes could never resume: every reconnect re-seeded full
membership, and custom mutators had no watermark table.

The builder gains `.cdc()`, defaulting OFF. Inferring it from
`hasShapes && hasGlobalTables` was the tempting alternative and is wrong:
one flag governs both changelogs, so a project declaring only a `.global()`
shape would silently start paying a changelog row on every shard write too.

The reason this survived a PR, two reviews and an audit is that nothing
exercised it: no example or fixture declared a shape, none set `cdc`, and
the codegen suite asserts substrings of emitted text without ever compiling
it. The new `delta-sync` fixture declares both a shard-local and a
`.global()` shape, commits its generated output, and is imported by its test
so `tsc` pulls the emitted `shard.ts` into the program and actually compiles
it. Verified by breaking the golden's types on purpose and watching tsc fail.

Verified the fixture earns its place: reverting the cdc threading fails
three tests naming exactly that change.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* perf(shard-engine): memoize the table catalog the resume vouch reads

`cdcCanVouchFor` scanned `sqlite_master` on every resume evaluation, and that
question is asked on the hot path the two-stage read exists to keep flat.
Measured against a stubbed baseline on the `cdc-resume-probe` bench: 25.9k hz
with the scan against 31.5k without, so it cost ~18% of `evaluateResume` —
which is what CodSpeed flagged.

The catalog moves only when a migration runs, so it is memoized per `sql`
handle. That restores the baseline exactly (31.4k) with the correctness
intact.

Only POSITIVE answers are cached. A dep the memo does not know re-reads the
catalog once and retries, so a table created by a later migration is picked
up rather than refused forever — a stale negative would silently deny every
resume for it, which nothing else would notice. The reverse case, a table
dropped after being cached, would leave a stale vouch, but a query whose
dependency no longer exists cannot read it, so no live subscription can hold
one. The re-read path has its own test, confirmed to fail against a naive
cache.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* fix(do): refuse resume for a query that read outside the changelog

`cdcCanVouchFor` can only judge dependencies that reach the read-set, and
`ctx.kv`, `ctx.storage`, `ctx.vectors`, `ctx.db.system` and `ctx.flags`
stamped nothing at all. So a query reading a local table AND one of them
arrived with a fully-vouchable read-set and resumed clean while the external
value had moved — the same silent-stale class as the `.global()` case, just
through a door the rule could not see.

Those reads now stamp `UNVOUCHABLE_DEP`, so the existing rule does the work
rather than a second mechanism appearing.

Stamped on CALL, not property access: `createShardCtxDb` probes
`typeof scheduler.list === "function"` while building the ctx, so an eager
`get` trap would mark every query in a scheduler-enabled app unresumable
before a handler read anything.

Deliberately NOT stamped, each for a reason: `ctx.storage.getUrl` /
`getSignedUrl` are pure URL construction with no I/O — and they are what real
handlers call, so stamping them would have made the common storage query
never-resumable for nothing; `ctx.secrets` cannot legitimately move a
subscriber's result; `ctx.analytics` / `ctx.notify` are write-only;
`ctx.env` is static; the action-only surfaces are never subscription-cached.

The sentinel is deliberately NOT `ADMIN_WILDCARD`. That value carries a
second meaning — `writeTouchesMemo` short-circuits on it, re-running the
query on every write-flush — so reusing it would have added a permanent
per-write tax. A distinct name can never appear in a written-table set, so
the live refresh path is bit-for-bit unchanged and a query that read KV
still re-runs exactly when one of its real tables moves.

It also must not escape: the delta frame picked its `table` from the
insertion-ordered read-set, so a query touching KV first would have put the
sentinel on the wire for every client and all eight SDK ports. The frame now
picks the first real dependency.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* test(do): pin the relay registry against real workerd eviction

The relay fixes were verified with a `RelayHost` double over `node:sqlite`,
with eviction simulated by constructing a second `OwnerRelay` over the same
storage. That is faithful to the mechanism but not to the transition, and
the registry-loss defect IS the transition: an owner in relay mode holds no
sockets of its own, so it is freely evictable between writes, and the
in-memory Maps went with it.

Two tests now drive `evictDurableObject` against a real owner+relay pair: a
relayed cohort still receives its poke after the owner is evicted, and
`minShapeCursor()` still reports a real floor rather than `undefined` — the
input `ShardDO.retentionFloor` folds in, so losing it lets the changelog
sweep trim the range those cohorts still need. Confirmed failing without the
hydration: `expected undefined to be 1` is the floor literally gone.

The floor is read through a test-only accessor rather than by driving the
sweep, which sits behind two env knobs and a 60s interval — a sweep-driven
test would prove the sweep works, not that the floor exists.

Deliberately NOT covered, and stated rather than faked: the failed-multicast
leg. `requestRelayMessage` yields one on exactly three conditions, and each
is closed under workerd — an unresolvable binding fails every leg and is
already caught by `canAddressSiblings()`, a same-namespace DO fetch throws
only on an uncaught callee exception with no fault injection available, and
every well-formed relay poke answers 204. Probed empirically rather than
read: a poke to a never-announced relay index, and one to an owner-role DO,
both return 204. So the rewind path stays covered by the double alone.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* fix(sdks): bound the pending poke buffers, and say why pokeId needs no scoping

Went looking for the `(connection, pokeId)` requirement `protocol/README.md`
§5.3 imposes and found the eight ports already satisfy it by construction:
every one holds exactly one socket (`attach_socket` REPLACES the sender, no
`handleFrame` carries connection identity), and the frames carry no shard
identity to key on anyway. Two connections means two client instances with
their own buffers, so the collision is unreachable everywhere.

Adding a synthetic key would have fixed a tenth of an already-broken
configuration — routing two sockets into one client also orphans the first at
the second attach, and `resendSubscriptions` then sends every shard's
subscriptions down whichever attached last — while implying multi-socket
support that does not exist. Recorded in the SDK capability matrix instead,
and §5.3 now says the requirement binds a multiplexing client rather than
reading as blanket.

The reachable half of the same paragraph WAS failing. "A socket that drops
mid-poke discards the buffer" — but a buffer is released only at `pokeEnd`,
and an abandoned poke never sends one, so seven of eight accumulated buffers
for the client's lifetime: one per reconnect, unbounded against a peer that
opens pokes it never closes. Rust alone had a cap; the TS client caps at 256.
Classic manifest drift — one port hardened, seven not, every gate green.

It is worse than a leak. `pokeId` resets on DO eviction, so a stale buffer
can be reached by a later poke's `pokeEnd` and APPLY ITS ROWS. Confirmed by
deleting the eviction in the Python port: the ghost row reaches the view.

Rust's oldest-first eviction ported to the other seven. Go and Swift needed
an explicit order list, their maps being unordered, and prune it at `pokeEnd`.
Enforced fleet-wide by `pending_poke_buffers_are_bounded` in the manifest,
asserted black-box in all eight since an evicted buffer is indistinguishable
from one never opened. Gate confirmed to bite on both mechanisms — the
`covers()` call and the dispatcher arm.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* fix(do): keep the relay binding through an empty header and a cold alarm wake

Two ways `shardBinding` went missing, both taking the whole relay tier
silently dark — `siblingStub` resolves nothing, `canAddressSiblings()` is
false, and `onFlush` returns before the multicast.

An EMPTY header overwrote a known binding. A sibling POST stamps
`shardBinding() ?? ""`, so a peer that does not yet know its own binding
sends the empty string — and `headers.get` returns `""` rather than `null`,
so the `??` on the receiving side treated it as a value. `siblingStub` then
resolved `env[""]` to nothing, and the tier stayed dark until some later
request happened to carry a real value. Now an empty header is "not
supplied". The test asserts a relay detach still reaches its owner after one
arrives; without the fix it goes nowhere.

The binding also did not survive an alarm-only wake. An owner in relay mode
holds no sockets of its own, so it is evicted freely, and the TTL sweep and
external-source poll both end in `flushChangedTables` → `onFlush`. An alarm
carries no request, so the per-request binding is gone. No rows are lost —
the cohort cursor never advances, so the next flush that can address
siblings covers the widened range and `buildShapeDiff` ships current values
— but a shard whose subscribers all sit on relays and whose data changes
only on a timer generates no relay→owner traffic to re-supply it, so "until
the next request" can mean indefinitely. The owner now records the binding
when it learns one and reads it back at most once per wake.

The read deliberately does not create its table first: it sits behind the
`canAddressSiblings` guard that exists to keep a single-DO shard's flush off
SQLite entirely, so a missing table just means "nothing recorded".

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* feat(advisor): warn when a query branches on a flag it cannot be invalidated by

Completes the flags decision. `ctx.flags` reads no longer force a
re-snapshot on reconnect — that converged only the reconnect moment while
leaving the query stale for as long as the client stayed connected, paying a
permanent cost for half the property.

Flags are an input the invalidation system does not model: flipping one
appends nothing to `__cdc_log`, so it re-runs no live subscription either.
The reactive path already exists and is correct — a `useFlag` subscription is
tagged `ADMIN_WILDCARD` and re-evaluated on every write-flush. Branching on a
flag inside a cached query is a point-in-time evaluation, and the right
answer is to say so, which is exactly how this repo already handles
`Date.now()` in a query.

WARN rather than the precedent's INFO half: that half exists because a
mutation genuinely has no hazard, running once. Here the hazard is real and
its failure mode is silence — a stale flag branch is indistinguishable from
a correct one client-side, and INFO is filtered out of most surfaces. It also
cannot flood a codebase the way the mutation half did: queries only, and only
on an explicit `ctx.flags` touch.

Known limit, pinned by its own test rather than left implicit: a destructured
receiver (`const { flags } = ctx`) is not detected. That matches
`receiverNameOf`, which misses `const { random } = Math` identically —
following the binding needs the type checker and would make this one lint
behave unlike its siblings.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JF7rdHhB5w99j85dT3sy3a

* test(codegen): recapture the delta-sync goldens after the rebase

The committed `lunora/_generated` goldens predate alpha's emitter work, so
the snapshot test failed once this branch was rebased onto it — the emitted
output now carries alpha's `lifecycle` hook manifest and prototype guard as
well as this branch's search-backfill override.

Regenerated with the repo's own `__tests__/capture-expected.ts` rather than
hand-merged, since the goldens are emitter output by definition. Codegen is
green again at 1343 tests.

* fix(shard-engine): close the delta-sync review findings

**The relay registry stored identity outside the wire codec.** `args` round-trip
through `encodeWire`/`decodeWire` because a value can be a `bigint`, `Date` or
`Uint8Array`; `identity` went through bare JSON on both legs. A `bigint` claim
therefore threw on the seed path, and — the quieter half — a `Date` claim came
back a string, so a rehydrated shape resolved RLS under a claim of a different
type than the live registry used. Not an error, a different answer. Both legs now
use the codec; two regression tests cover the throw and the silent retype, and
both fail against the previous code. The table is new in this branch, so there is
nothing stored to migrate.

**The membership cache did not collapse concurrent reads.** `rows()` awaited
`load()` before publishing its entry, so every caller arriving in that window
started its own backend read — the exact fan-out the cache exists to prevent, and
it inflated `readCount` while doing it. It now caches the in-flight promise and
drops the entry if the read rejects, so a failure is retried next tick rather
than served for the object's life.

**The schema-less backfill hook threw an internal code.** `INTERNAL` is
catalogued `internal`, so `errorToResponse` replaced "this shard was built
without a generated schema" with "internal error" and the caller got a bare 501.
`NOT_IMPLEMENTED` carries the same status and keeps the reason.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_016xX4FTtqmhWH97TomT8uww

* test(shard-engine): use the real SubscriptionIdentity shape

The round-trip test put claims at the top level, but `SubscriptionIdentity` is
`{ identity?: Record<string, unknown>; userId?: string }` — the claims live in
the nested `identity`, which is what the review's `Record<string, unknown>` note
was pointing at. `lint:types` failed with TS2353 on the invented keys.

Nesting them exercises the same defect: `JSON.stringify` still throws on a
nested bigint, and a nested `Date` still round-trips to a string. Re-verified
against `HEAD~1` — both cases fail there and pass with the codec fix.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_016xX4FTtqmhWH97TomT8uww

* chore(shard-engine): refresh the api snapshot after the rebase

The rebase onto alpha left the committed snapshot behind this branch's own
surface, so `Lint (api surface)` failed. Regenerated off a fresh build.

Everything in the diff is this branch's work: the new delta-sync exports
(`GlobalPollTick`, `ShapeDiffCache`, `CdcChangeKey`, `ShapeProbeCounters`,
`ReadShapeCdcKeys`, `CDC_LOG_TABLE_SEQ_INDEX`, `SearchBackfillProgress`) plus
three signature changes its commits already describe — `backfillSearchIndexes`
takes `maxPages` and reports progress, `trimCdcChanges` takes the retention
bound, and `selectShapeMemberIds` became `selectShapeMembers` returning each
surviving row's document from the same SELECT that tests membership. No export
was dropped.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_016xX4FTtqmhWH97TomT8uww

* fix(shard-engine): correct the review fixes the audit found overclaimed

A thermo pass over yesterday's three fixes found the code correct but two of
them justified by comments that are wrong about the call graph. Both reviewers
converged on the same three items independently.

**The single-flight cache guarded a race the design forbids.** `rows()` grew a
promise-publish-before-await, a try/catch and a rethrow to collapse concurrent
callers. There are none, and there deliberately cannot be: `tick.rows` has one
call site, reached through two serial loops that both carry `no-await-in-loop`
disables saying concurrency there is unwanted, and the tick is discarded at the
end of each poll. The catch's claim that a cached rejection would persist "for
the rest of the object's life" was wrong for the same reason. Simplified to the
five-line form, and the docblock now says what is true — the map holds the
in-flight promise so an entry exists from the moment a read starts, which keeps
serialization a property of the caller rather than a requirement here. Failure
recovery stays with `requestResync()`, which already owns it.

**The identity codec claim was overstated.** Routing `identity` through the wire
codec is right for consistency, but the authorization divergence the previous
message described cannot occur: claims reach a shard only through the
`x-lunora-identity` header, which is itself `JSON.stringify`d, so a bigint claim
already throws at the worker and a `Date` is already a string. The transport
half is also still asymmetric — `seedRelayShape` encodes `args` across the
relay→owner hop and forwards `identity` raw. The docblock now records both
facts. Closing the hop is a wire-format change on the relay path and is
deliberately not done here.

Both columns now go through a named `encodeColumn`/`decodeColumn` pair, mirroring
`encodeDocJson`/`decodeDocJson` in `do-sql.ts`, so the halves cannot drift apart
the way they already did once.

**The tests pinned the wrong row shape.** Both seeded cohort rows, which
`OwnerRelay.relayShapes` hydrates while discarding identity entirely. Only a
proxy row carries it, so both cases now set `relayIndex`/`connectionId`, and one
asserts that addressing survives the round trip.

Also from the audit: the `flagsClient` alias the rebase left behind is gone (it
existed only while it was wrapped, and that wrapping was reversed), its 18-line
rationale moved out of the emitted template into the emitter's docblock so it
stops shipping into every generated app, the `no-secrets` suppression now wraps
the whole function instead of sitting between two object properties,
`read-footprint.ts` no longer lists `ctx.flags` among the stamped reads, the
redundant `{ status: 501 }` on a catalog code that already carries it is dropped,
and the protocol table's `delta` row documents the `lastMutationId` that rides
every frame.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_016xX4FTtqmhWH97TomT8uww

* fix(shard-engine): close the relay-shape seed and probe review findings

Three defects and four hardenings from the outstanding review notes on the
delta-sync read path.

A relayed shape seed reported its checkpoint at the op-log cursor it was
computed at while memoing the socket at the cohort frontier. Any joiner to a
cohort whose frontier already lagged — which an unrelated write is enough to
cause — was therefore told a base the next multicast poke would not stamp, so
its very first poke failed the client's divergence check and re-seeded it. The
seed now reports the frontier it memos; the poke stamps the socket's own memo
rather than the range's opening cursor, which the admission rule (a range, not
an equality) allows to differ.

A non-uniform relay shape whose subscribe carried no connection id registered
no proxy and wrote no row, but still returned seed frames. The subscriber
rendered one snapshot and was never poked again for the life of the socket,
with nothing logged. It is now refused with RELAY_SHAPE_UNROUTABLE.

`cdcTouchesTables` bound one parameter per table in the read-set, and the
read-set is however many tables one query happened to read. Past workerd's
100-parameter statement cap the resume probe threw instead of answering. It is
chunked now.

Also: the search backfill decided its page budget after walking the page, so a
call arriving with nothing left wrote 500 more rows than the caller asked for;
the shared per-flush scan and membership map are typed read-only, since every
subscriber of a shape in one flush is handed the same objects; the changed-key
read no longer aliases `MAX(seq)` to the column it aggregates; and the backfill
docs name the `.global()` twin, which the shard-local entry point silently
skips.

* test(codegen): recapture the delta-sync golden after the rebase

The base branch added a `head` method to the no-storage `ctx.storage` stub;
the fixture this branch introduced predates it.

* fix(do): close the delta-sync audit findings

Two silent data-divergence paths, one inert feature, and the maintainability
findings from the same audit round.

**A shape over a quiet table pinned the whole retention floor.** A shape whose
table saw no write in a flush was skipped without advancing its cursor, and
`retentionFloor` is a MIN over every recorded cursor — so one subscriber to a
quiet table held the log's floor at its seed cursor indefinitely, and an
operator who set `LUNORA_CDC_LOG_RETENTION` watched the log keep growing with no
error, no metric, and nothing to grep. Such a shape now advances anyway: its
diff over that range is empty without reading the log. The relay tier cannot do
the same — advancing a cohort cursor with no delivered poke puts every relay
socket below the next poke's base and freezes them — so that ceiling is written
down at the floor computation instead.

**The `.global()` PITR applier and bulk importer wrote with CDC off.** Restored
rows reached the tables and nothing else: a warehouse connector's cursor walked
past a range with no entries and its mirror diverged from the database with
nothing on either side able to notice. Both writers now carry the app's own
`cdc` setting.

**A shard-local shape with CDC off seeded once and then never updated.** The
seed reads the table, not the log, so it succeeded; every later diff threw `no
such table` into a per-shape catch and the client rendered one snapshot and went
silent for the life of the socket, reported only on a counter. The subscribe is
now refused with `SHAPE_REQUIRES_CDC`, naming the switch. The playground shipped
in exactly this state and is fixed.

Also: the unvouchable-read sentinel no longer reaches the Studio's reactor
watched-table list; `backfillSearch` rejects a malformed `maxPages` instead of
reading it as "no cap"; the retained-floor predicate and its refusal are stated
once rather than six times across three packages; the two `CDC_SWEEP_MAX_ROWS`
constants no longer share a name at different values; `.global()` poll counters
get their own type, since they are not membership probes and were rendered
through the same component; the instrumented `sql` getter returns one handle per
dispatch, which is what the resume path's table-catalog memo was keyed on; and
the `sealForkedTimeline` threat model no longer understates what a forged frame
buys.

### Performance Improvements

* **do:** rebuild the delta-sync read path — metadata scan, hydrate last ([#432](https://github.com/anolilab/lunora/issues/432)) ([f98847d](https://github.com/anolilab/lunora/commit/f98847df4605b3e20b51c13904411138f434a9bc))

## @lunora/errors [1.0.0-alpha.22](https://github.com/anolilab/lunora/compare/%40lunora%2Ferrors%401.0.0-alpha.21...%40lunora%2Ferrors%401.0.0-alpha.22) (2026-08-14)

## @lunora/errors [1.0.0-alpha.21](https://github.com/anolilab/lunora/compare/%40lunora%2Ferrors%401.0.0-alpha.20...%40lunora%2Ferrors%401.0.0-alpha.21) (2026-08-11)

## @lunora/errors [1.0.0-alpha.20](https://github.com/anolilab/lunora/compare/%40lunora%2Ferrors%401.0.0-alpha.19...%40lunora%2Ferrors%401.0.0-alpha.20) (2026-08-10)

## @lunora/errors [1.0.0-alpha.19](https://github.com/anolilab/lunora/compare/%40lunora%2Ferrors%401.0.0-alpha.18...%40lunora%2Ferrors%401.0.0-alpha.19) (2026-08-10)

## @lunora/errors [1.0.0-alpha.18](https://github.com/anolilab/lunora/compare/%40lunora%2Ferrors%401.0.0-alpha.17...%40lunora%2Ferrors%401.0.0-alpha.18) (2026-08-09)

## @lunora/errors [1.0.0-alpha.17](https://github.com/anolilab/lunora/compare/%40lunora%2Ferrors%401.0.0-alpha.16...%40lunora%2Ferrors%401.0.0-alpha.17) (2026-08-09)

## @lunora/errors [1.0.0-alpha.16](https://github.com/anolilab/lunora/compare/%40lunora%2Ferrors%401.0.0-alpha.15...%40lunora%2Ferrors%401.0.0-alpha.16) (2026-08-07)

## @lunora/errors [1.0.0-alpha.15](https://github.com/anolilab/lunora/compare/%40lunora%2Ferrors%401.0.0-alpha.14...%40lunora%2Ferrors%401.0.0-alpha.15) (2026-08-07)

## @lunora/errors [1.0.0-alpha.14](https://github.com/anolilab/lunora/compare/%40lunora%2Ferrors%401.0.0-alpha.13...%40lunora%2Ferrors%401.0.0-alpha.14) (2026-08-04)

## @lunora/errors [1.0.0-alpha.13](https://github.com/anolilab/lunora/compare/%40lunora%2Ferrors%401.0.0-alpha.12...%40lunora%2Ferrors%401.0.0-alpha.13) (2026-08-04)

## @lunora/errors [1.0.0-alpha.12](https://github.com/anolilab/lunora/compare/%40lunora%2Ferrors%401.0.0-alpha.11...%40lunora%2Ferrors%401.0.0-alpha.12) (2026-08-02)

## @lunora/errors [1.0.0-alpha.11](https://github.com/anolilab/lunora/compare/%40lunora%2Ferrors%401.0.0-alpha.10...%40lunora%2Ferrors%401.0.0-alpha.11) (2026-08-01)

## @lunora/errors [1.0.0-alpha.10](https://github.com/anolilab/lunora/compare/%40lunora%2Ferrors%401.0.0-alpha.9...%40lunora%2Ferrors%401.0.0-alpha.10) (2026-07-31)

## @lunora/errors [1.0.0-alpha.9](https://github.com/anolilab/lunora/compare/%40lunora%2Ferrors%401.0.0-alpha.8...%40lunora%2Ferrors%401.0.0-alpha.9) (2026-07-28)

## @lunora/errors [1.0.0-alpha.8](https://github.com/anolilab/lunora/compare/%40lunora%2Ferrors%401.0.0-alpha.7...%40lunora%2Ferrors%401.0.0-alpha.8) (2026-07-25)

## @lunora/errors [1.0.0-alpha.7](https://github.com/anolilab/lunora/compare/%40lunora%2Ferrors%401.0.0-alpha.6...%40lunora%2Ferrors%401.0.0-alpha.7) (2026-07-22)

## @lunora/errors [1.0.0-alpha.6](https://github.com/anolilab/lunora/compare/%40lunora%2Ferrors%401.0.0-alpha.5...%40lunora%2Ferrors%401.0.0-alpha.6) (2026-07-20)

## @lunora/errors [1.0.0-alpha.5](https://github.com/anolilab/lunora/compare/%40lunora%2Ferrors%401.0.0-alpha.4...%40lunora%2Ferrors%401.0.0-alpha.5) (2026-07-17)

## @lunora/errors [1.0.0-alpha.4](https://github.com/anolilab/lunora/compare/%40lunora%2Ferrors%401.0.0-alpha.3...%40lunora%2Ferrors%401.0.0-alpha.4) (2026-07-11)

## @lunora/errors [1.0.0-alpha.3](https://github.com/anolilab/lunora/compare/%40lunora%2Ferrors%401.0.0-alpha.2...%40lunora%2Ferrors%401.0.0-alpha.3) (2026-07-08)

## @lunora/errors [1.0.0-alpha.2](https://github.com/anolilab/lunora/compare/%40lunora%2Ferrors%401.0.0-alpha.1...%40lunora%2Ferrors%401.0.0-alpha.2) (2026-07-04)

## @lunora/errors 1.0.0-alpha.1 (2026-07-03)
